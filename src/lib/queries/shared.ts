"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useUser } from "@/components/app/session";
import type { Database, SharedExpense, SharedGroup, SharedGroupInvite, SharedGroupMember } from "@/lib/database.types";
import type { SplitMode } from "@/lib/shared";
import { getSupabase } from "@/lib/supabase/client";
import { newId } from "@/lib/utils";
import { optimistic, removeById, toastError, unwrap, unwrapVoid } from "./core";
import { qk } from "./keys";

const sb = getSupabase;
type ExpenseInsert = Database["public"]["Tables"]["shared_expenses"]["Insert"];

export type GroupWithMembers = SharedGroup & { members: SharedGroupMember[]; invites: SharedGroupInvite[] };

/** Groups you belong to, with their members and open invites. */
export function useSharedGroups() {
  return useQuery({
    queryKey: qk.sharedGroups,
    queryFn: async () => {
      const groups = unwrap(await sb().from("shared_groups").select("*").order("created_at")) as SharedGroup[];
      if (!groups.length) return [] as GroupWithMembers[];
      const ids = groups.map((g) => g.id);
      const [members, invites] = await Promise.all([
        sb().from("shared_group_members").select("*").in("group_id", ids).order("joined_at"),
        sb().from("shared_group_invites").select("*").in("group_id", ids),
      ]);
      const m = unwrap(members) as SharedGroupMember[];
      const inv = unwrap(invites) as SharedGroupInvite[];
      return groups.map((g) => ({
        ...g,
        members: m.filter((x) => x.group_id === g.id),
        invites: inv.filter((x) => x.group_id === g.id),
      }));
    },
  });
}

/** Invites sent to your email address by someone else. */
export function useMyInvites() {
  const { email } = useUser();
  return useQuery({
    queryKey: qk.sharedInvites,
    queryFn: async () =>
      unwrap(await sb().from("shared_group_invites").select("*").eq("email", email.toLowerCase())) as SharedGroupInvite[],
  });
}

export function useSharedExpenses(groupId: string | undefined) {
  return useQuery({
    queryKey: qk.sharedExpenses(groupId ?? "none"),
    enabled: Boolean(groupId),
    queryFn: async () =>
      unwrap(
        await sb()
          .from("shared_expenses")
          .select("*")
          .eq("group_id", groupId!)
          .order("occurred_on", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(1000),
      ) as SharedExpense[],
  });
}

function useRefreshShared() {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: ["shared"] });
}

export function useCreateSharedGroup() {
  const refresh = useRefreshShared();
  return useMutation({
    mutationFn: async (name: string) => unwrap(await sb().rpc("create_shared_group", { p_name: name })) as string,
    onSuccess: refresh,
    onError: (e) => toastError(e, "Could not create the shared space."),
  });
}

export function useInviteToGroup() {
  const refresh = useRefreshShared();
  return useMutation({
    mutationFn: async ({ groupId, email }: { groupId: string; email: string }) =>
      unwrapVoid(await sb().rpc("invite_to_shared_group", { p_group: groupId, p_email: email })),
    onSuccess: (_d, { email }) => {
      toast.success(`Invite sent to ${email.trim().toLowerCase()}`, {
        description: "They see it on this page when they sign in to LIFEOS with that email.",
      });
      refresh();
    },
    onError: (e) => {
      const code = (e as { code?: string }).code;
      toastError(
        e,
        code === "22023" ? "You can't invite yourself." : code === "23514" ? "This space already has two parents." : "Could not send the invite.",
      );
    },
  });
}

export function useAcceptInvite() {
  const refresh = useRefreshShared();
  return useMutation({
    mutationFn: async (inviteId: string) => unwrap(await sb().rpc("accept_shared_group_invite", { p_invite: inviteId })) as string,
    onSuccess: () => {
      toast.success("You joined the shared space");
      refresh();
    },
    onError: (e) => {
      const code = (e as { code?: string }).code;
      toastError(e, code === "23514" ? "That space already has two parents." : "Could not join. The invite may have been withdrawn.");
      refresh();
    },
  });
}

export function useDeleteInvite() {
  const refresh = useRefreshShared();
  return useMutation({
    mutationFn: async (inviteId: string) => unwrapVoid(await sb().from("shared_group_invites").delete().eq("id", inviteId)),
    onSuccess: refresh,
    onError: (e) => toastError(e, "Could not remove the invite."),
  });
}

export function useLeaveGroup() {
  const refresh = useRefreshShared();
  return useMutation({
    mutationFn: async (groupId: string) => unwrapVoid(await sb().rpc("leave_shared_group", { p_group: groupId })),
    onSuccess: () => {
      toast.success("You left the shared space");
      refresh();
    },
    onError: (e) => toastError(e, "Could not leave the space."),
  });
}

export function useSetSplit() {
  const qc = useQueryClient();
  const { id: me } = useUser();
  return useMutation({
    mutationFn: async ({ groupId, mode, myShare }: { groupId: string; mode: SplitMode; myShare: number }) =>
      unwrapVoid(await sb().rpc("set_shared_group_split", { p_group: groupId, p_mode: mode, p_my_share: myShare })),
    onMutate: ({ groupId, mode, myShare }) =>
      optimistic<GroupWithMembers[]>(qc, qk.sharedGroups, (old) =>
        old?.map((g) =>
          g.id !== groupId
            ? g
            : {
                ...g,
                split_mode: mode,
                members:
                  mode === "custom"
                    ? g.members.map((m) => ({ ...m, share: m.user_id === me ? myShare : 100 - myShare }))
                    : g.members,
              },
        ),
      ),
    onError: (e, _v, rollback) => {
      rollback?.();
      toastError(e, "Could not change the split.");
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.sharedGroups }),
  });
}

export type SharedExpenseValues = Pick<SharedExpense, "kind" | "paid_by" | "paid_to" | "amount" | "category" | "description" | "occurred_on">;

export function useSaveSharedExpense(groupId: string) {
  const qc = useQueryClient();
  const { id: me } = useUser();
  const key = qk.sharedExpenses(groupId);
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: SharedExpenseValues }) => {
      if (id) return unwrap(await sb().from("shared_expenses").update(values).eq("id", id).select("*").single()) as SharedExpense;
      const row: ExpenseInsert = { ...values, id: newId(), group_id: groupId };
      return unwrap(await sb().from("shared_expenses").insert(row).select("*").single()) as SharedExpense;
    },
    onMutate: ({ id, values }) =>
      optimistic<SharedExpense[]>(qc, key, (old) => {
        const list = old ?? [];
        if (id) return list.map((e) => (e.id === id ? { ...e, ...values } : e));
        const now = new Date().toISOString();
        const temp: SharedExpense = { ...values, id: `temp-${now}`, group_id: groupId, created_by: me, created_at: now, updated_at: now };
        return [temp, ...list];
      }),
    onError: (e, _v, rollback) => {
      rollback?.();
      toastError(e, "Could not save. Only the parent who added an entry can change it.");
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: key }),
  });
}

export function useDeleteSharedExpense(groupId: string) {
  const qc = useQueryClient();
  const key = qk.sharedExpenses(groupId);
  return useMutation({
    mutationFn: async (id: string) => unwrapVoid(await sb().from("shared_expenses").delete().eq("id", id)),
    onMutate: (id) => optimistic<SharedExpense[]>(qc, key, (old) => removeById(old, id) ?? old),
    onError: (e, _v, rollback) => {
      rollback?.();
      toastError(e, "Could not delete the entry.");
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: key }),
  });
}
