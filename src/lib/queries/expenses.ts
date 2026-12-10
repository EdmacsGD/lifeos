"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Database, ExpenseCategory, Transaction } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase/client";
import { newId } from "@/lib/utils";
import { optimistic, removeById, replaceById, toastError, unwrap, unwrapVoid } from "./core";
import { qk } from "./keys";

type TxInsert = Database["public"]["Tables"]["transactions"]["Insert"];
type TxPatch = Database["public"]["Tables"]["transactions"]["Update"];
type CategoryValues = Partial<Pick<ExpenseCategory, "name" | "kind" | "icon" | "color" | "monthly_budget">>;
const sb = getSupabase;

export function useCategories() {
  return useQuery({
    queryKey: qk.categories,
    queryFn: async () =>
      unwrap(await sb().from("expense_categories").select("*").order("kind").order("position").order("name")) as ExpenseCategory[],
    staleTime: 5 * 60_000,
  });
}

export function useSaveCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: CategoryValues }) => {
      if (id) return unwrap(await sb().from("expense_categories").update(values).eq("id", id).select("*").single()) as ExpenseCategory;
      const count = (qc.getQueryData<ExpenseCategory[]>(qk.categories) ?? []).length;
      return unwrap(
        await sb()
          .from("expense_categories")
          .insert({ name: values.name ?? "", ...values, position: count })
          .select("*")
          .single(),
      ) as ExpenseCategory;
    },
    onMutate: ({ id, values }) =>
      id ? optimistic<ExpenseCategory[]>(qc, qk.categories, (old) => replaceById<ExpenseCategory>(old, id, values) ?? old) : undefined,
    onSuccess: (cat) =>
      qc.setQueryData<ExpenseCategory[]>(qk.categories, (old) => {
        const list = old ?? [];
        return list.some((c) => c.id === cat.id) ? list.map((c) => (c.id === cat.id ? cat : c)) : [...list, cat];
      }),
    onError: (error, _v, rollback) => {
      rollback?.();
      const code = (error as { code?: string }).code;
      toastError(error, code === "23505" ? "A category with that name already exists." : "Could not save the category.");
    },
  });
}

export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrapVoid(await sb().from("expense_categories").delete().eq("id", id)),
    onMutate: async (id) => {
      const r1 = await optimistic<ExpenseCategory[]>(qc, qk.categories, (old) => removeById(old, id) ?? old);
      const r2 = await optimistic<Transaction[]>(qc, qk.transactions, (old) =>
        old.map((t) => (t.category_id === id ? { ...t, category_id: null } : t)),
      );
      return () => {
        r1();
        r2();
      };
    },
    onError: (error, _id, rollback) => {
      rollback?.();
      toastError(error, "Could not delete the category.");
    },
  });
}

/** Transactions with occurred_on in [from, to) (date keys). */
export function useTransactions(from: string, to: string) {
  return useQuery({
    queryKey: qk.transactionsRange(from, to),
    placeholderData: keepPreviousData,
    queryFn: async () =>
      unwrap(
        await sb()
          .from("transactions")
          .select("*")
          .gte("occurred_on", from)
          .lt("occurred_on", to)
          .order("occurred_on", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(5000),
      ) as Transaction[],
  });
}

export function useSaveTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: TxInsert | TxPatch }) =>
      id
        ? (unwrap(await sb().from("transactions").update(values).eq("id", id).select("*").single()) as Transaction)
        : (unwrap(await sb().from("transactions").insert({ id: newId(), ...(values as TxInsert) }).select("*").single()) as Transaction),
    onMutate: ({ id, values }) =>
      id ? optimistic<Transaction[]>(qc, qk.transactions, (old) => replaceById(old, id, values as Partial<Transaction>) ?? old) : undefined,
    onError: (error, _v, rollback) => {
      rollback?.();
      toastError(error, "Could not save the transaction.");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: qk.transactions }),
  });
}

export function useDeleteTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (tx: Transaction) => unwrapVoid(await sb().from("transactions").delete().eq("id", tx.id)),
    onMutate: (tx) => optimistic<Transaction[]>(qc, qk.transactions, (old) => removeById(old, tx.id) ?? old),
    onError: (error, _t, rollback) => {
      rollback?.();
      toastError(error, "Could not delete the transaction.");
    },
    onSuccess: (_d, tx) =>
      toast("Transaction deleted", {
        description: tx.description || undefined,
        action: {
          label: "Undo",
          onClick: async () => {
            const { error } = await sb().from("transactions").insert(tx);
            if (error) toastError(error, "Could not restore it.");
            await qc.invalidateQueries({ queryKey: qk.transactions });
          },
        },
      }),
  });
}
