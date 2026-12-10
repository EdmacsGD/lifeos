"use client";

import { Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useSettings } from "@/components/app/session";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { CategoryIcon } from "@/components/ui/icons";
import { Field, Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import type { MoneyKind, Transaction } from "@/lib/database.types";
import { colorStyle } from "@/lib/colors";
import { type DateKey } from "@/lib/dates";
import { useToday } from "@/lib/hooks/use-today";
import { formatMoney, parseAmount } from "@/lib/money";
import { useCategories, useDeleteTransaction, useSaveTransaction } from "@/lib/queries/expenses";
import { cn } from "@/lib/utils";

export function TransactionDialog({
  open,
  onOpenChange,
  transaction,
  defaultKind,
  defaultDate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  transaction?: Transaction | null;
  defaultKind?: MoneyKind;
  defaultDate?: DateKey;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <TransactionForm
          key={transaction?.id ?? "new"}
          transaction={transaction ?? null}
          defaultKind={defaultKind}
          defaultDate={defaultDate}
          onDone={() => onOpenChange(false)}
        />
      ) : null}
    </Dialog>
  );
}

function TransactionForm({
  transaction,
  defaultKind,
  defaultDate,
  onDone,
}: {
  transaction: Transaction | null;
  defaultKind?: MoneyKind;
  defaultDate?: DateKey;
  onDone: () => void;
}) {
  const today = useToday();
  const { currency } = useSettings();
  const confirm = useConfirm();
  const categories = useCategories().data ?? [];
  const save = useSaveTransaction();
  const remove = useDeleteTransaction();

  const [kind, setKind] = useState<MoneyKind>(transaction?.kind ?? defaultKind ?? "expense");
  const [amount, setAmount] = useState(transaction ? String(transaction.amount) : "");
  const [categoryId, setCategoryId] = useState<string | null>(transaction?.category_id ?? null);
  const [description, setDescription] = useState(transaction?.description ?? "");
  const [date, setDate] = useState<DateKey>(transaction?.occurred_on ?? defaultDate ?? today);
  const [error, setError] = useState<string | null>(null);

  const options = categories.filter((c) => c.kind === kind);
  const parsed = parseAmount(amount);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (parsed === null) return setError("Enter an amount above zero, like 12.50.");
    const category = options.find((c) => c.id === categoryId) ? categoryId : null;
    save.mutate({
      id: transaction?.id,
      values: { kind, amount: parsed, category_id: category, description: description.trim(), occurred_on: date },
    });
    onDone();
  };

  const onDelete = async () => {
    if (!transaction) return;
    if (await confirm({ title: "Delete this transaction?", description: "You can undo right after.", confirmLabel: "Delete", destructive: true })) {
      remove.mutate(transaction);
      onDone();
    }
  };

  return (
    <DialogContent
      title={transaction ? "Edit transaction" : kind === "expense" ? "Log an expense" : "Log income"}
      footer={
        <>
          {transaction ? (
            <Button type="button" variant="danger-ghost" className="mr-auto" onClick={onDelete}>
              <Trash2 /> Delete
            </Button>
          ) : null}
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" form="tx-form">
            {transaction ? "Save changes" : "Save"}
          </Button>
        </>
      }
    >
      <form id="tx-form" onSubmit={submit} className="space-y-4" noValidate>
        <Segmented
          aria-label="Type"
          className="w-full"
          value={kind}
          onChange={(k) => {
            setKind(k);
            setCategoryId(null);
          }}
          options={[
            { value: "expense", label: "Expense" },
            { value: "income", label: "Income" },
          ]}
        />
        <Field error={error}>
          <div className="flex items-baseline gap-2 rounded-[14px] border border-line bg-surface-2/60 px-4 py-3 focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/15">
            <span className="text-lg font-medium text-ink-3">{currency}</span>
            <input
              aria-label="Amount"
              inputMode="decimal"
              autoFocus
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={cn(
                "min-w-0 flex-1 bg-transparent font-display text-[34px] font-semibold tabular outline-none placeholder:text-ink-3/50",
                kind === "income" && "text-success",
              )}
            />
          </div>
          {parsed !== null && amount.trim() !== String(parsed) ? (
            <p className="text-[12px] text-ink-3">Saved as {formatMoney(parsed, currency)}</p>
          ) : null}
        </Field>

        <Field label="Category">
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {options.map((c) => {
              const on = c.id === categoryId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategoryId(on ? null : c.id)}
                  style={colorStyle(c.color)}
                  aria-pressed={on}
                  className={cn(
                    "flex flex-col items-center gap-1.5 rounded-[12px] border px-1 py-2.5 text-[12px] font-medium transition-colors",
                    on ? "border-[var(--c)] tint" : "border-line text-ink-2 hover:bg-surface-2",
                  )}
                >
                  <CategoryIcon name={c.icon} className="size-5 text-c" />
                  <span className="w-full truncate px-1 text-center">{c.name}</span>
                </button>
              );
            })}
          </div>
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Description">
            <Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} placeholder={kind === "expense" ? "Lunch, bus ticket..." : "Paycheck, gift..."} />
          </Field>
          <Field label="Date">
            <DatePicker value={date} onChange={(v) => v && setDate(v)} allowClear={false} />
          </Field>
        </div>
      </form>
    </DialogContent>
  );
}
