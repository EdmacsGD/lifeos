"use client";

import { addMonths, endOfMonth, format, startOfMonth } from "date-fns";
import { ChevronLeft, ChevronRight, Download, Pencil, Plus, Receipt, Search, Settings2, Trash2, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { useSettings, useUpdateSettings } from "@/components/app/session";
import { BarChart, RankedBars, StatTile } from "@/components/charts/charts";
import { Button } from "@/components/ui/button";
import { ColorPicker } from "@/components/ui/color-picker";
import { useConfirm } from "@/components/ui/confirm";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { CATEGORY_ICONS, CategoryIcon, IconPicker } from "@/components/ui/icons";
import { Field, Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/misc";
import { Page, PageHeader, Section } from "@/components/ui/page";
import { ProgressBar } from "@/components/ui/progress";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import type { ColorName, ExpenseCategory, MoneyKind, Transaction } from "@/lib/database.types";
import { colorStyle } from "@/lib/colors";
import { addDaysToKey, fromDateKey, longDate, monthLabel, shortDate, toDateKey } from "@/lib/dates";
import { useToday } from "@/lib/hooks/use-today";
import { formatMoney, parseAmount } from "@/lib/money";
import { useCategories, useDeleteCategory, useSaveCategory, useTransactions } from "@/lib/queries/expenses";
import { cn, downloadFile, plural, roundMoney, sum } from "@/lib/utils";
import { TransactionDialog } from "./transaction-dialog";

function csvCell(value: string | number) {
  const s = String(value);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportCsv(rows: Transaction[], categories: ExpenseCategory[], currency: string, name: string) {
  const byId = new Map(categories.map((c) => [c.id, c.name]));
  const lines = [
    ["Date", "Type", "Category", "Description", "Amount", "Currency"].join(","),
    ...rows.map((t) =>
      [t.occurred_on, t.kind, (t.category_id && byId.get(t.category_id)) || "", t.description, t.kind === "expense" ? -t.amount : t.amount, currency].map(csvCell).join(","),
    ),
  ];
  // The byte-order mark makes Excel open the file as UTF-8.
  downloadFile(`${name}.csv`, `﻿${lines.join("\n")}`, "text/csv;charset=utf-8");
}

export function ExpensesScreen() {
  const today = useToday();
  const { currency, monthly_budget } = useSettings();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const monthParam = params.get("month");
  const [month, setMonth] = useState(() => (monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? startOfMonth(fromDateKey(`${monthParam}-01`)) : startOfMonth(fromDateKey(today))));
  const from = toDateKey(month);
  const to = toDateKey(addMonths(month, 1));
  const txs = useTransactions(from, to);
  const categories = useCategories();
  const [kindFilter, setKindFilter] = useState<"all" | MoneyKind>("all");
  const [categoryFilter, setCategoryFilter] = useState("__all");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [adding, setAdding] = useState<MoneyKind | null>(null);
  const [managing, setManaging] = useState(false);

  // Deep link from search: /expenses?month=...&tx=id opens that transaction.
  const txParam = params.get("tx");
  const linkedTx = txParam ? (txs.data?.find((t) => t.id === txParam) ?? null) : null;
  const dialogTx = editing ?? linkedTx;

  const cats = useMemo(() => categories.data ?? [], [categories.data]);
  const catById = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats]);
  const all = useMemo(() => txs.data ?? [], [txs.data]);
  const expenses = useMemo(() => all.filter((t) => t.kind === "expense"), [all]);
  const spent = roundMoney(sum(expenses.map((t) => t.amount)));
  const income = roundMoney(sum(all.filter((t) => t.kind === "income").map((t) => t.amount)));
  const isCurrentMonth = from === toDateKey(startOfMonth(fromDateKey(today)));
  const fmt = (v: number) => formatMoney(v, currency);

  const daily = useMemo(() => {
    const days = endOfMonth(month).getDate();
    const totals = new Map<string, number>();
    for (const t of expenses) totals.set(t.occurred_on, (totals.get(t.occurred_on) ?? 0) + t.amount);
    return Array.from({ length: days }, (_, i) => {
      const key = addDaysToKey(from, i);
      const value = roundMoney(totals.get(key) ?? 0);
      return {
        key,
        label: String(i + 1),
        value,
        highlight: !isCurrentMonth || key <= today,
        tooltip: (
          <>
            <span className="font-semibold">{formatMoney(value, currency)}</span> <span className="opacity-70">{shortDate(fromDateKey(key))}</span>
          </>
        ),
      };
    });
  }, [expenses, month, from, today, currency, isCurrentMonth]);

  const byCategory = useMemo(() => {
    const totals = new Map<string, number>();
    for (const t of expenses) totals.set(t.category_id ?? "__none", (totals.get(t.category_id ?? "__none") ?? 0) + t.amount);
    const rows = [...totals.entries()].map(([id, value]) => {
      const c = catById.get(id);
      return {
        key: id,
        text: c?.name ?? "Uncategorized",
        label: c?.name ?? "Uncategorized",
        icon: <CategoryIcon name={c?.icon} style={colorStyle(c?.color)} className="size-4 text-c" />,
        value: roundMoney(value),
        limit: c?.monthly_budget ?? null,
      };
    });
    // Categories with a budget but no spending still show, so the budget is visible.
    for (const c of cats) {
      if (c.kind === "expense" && c.monthly_budget && !totals.has(c.id)) {
        rows.push({ key: c.id, text: c.name, label: c.name, icon: <CategoryIcon name={c.icon} style={colorStyle(c.color)} className="size-4 text-c" />, value: 0, limit: c.monthly_budget });
      }
    }
    return rows.sort((a, b) => b.value - a.value);
  }, [expenses, catById, cats]);

  const visible = all.filter((t) => {
    if (kindFilter !== "all" && t.kind !== kindFilter) return false;
    if (categoryFilter !== "__all" && (t.category_id ?? "__none") !== categoryFilter) return false;
    const q = query.trim().toLowerCase();
    if (q && !t.description.toLowerCase().includes(q) && !(catById.get(t.category_id ?? "")?.name.toLowerCase().includes(q) ?? false)) return false;
    return true;
  });
  const byDay = useMemo(() => {
    const m = new Map<string, Transaction[]>();
    for (const t of visible) m.set(t.occurred_on, [...(m.get(t.occurred_on) ?? []), t]);
    return [...m.entries()];
  }, [visible]);

  const budgetUsed = monthly_budget ? spent / monthly_budget : 0;
  const dayOfMonth = isCurrentMonth ? fromDateKey(today).getDate() : endOfMonth(month).getDate();
  const dailyAverage = dayOfMonth ? spent / dayOfMonth : 0;

  return (
    <Page>
      <PageHeader
        title="Expenses"
        description="Where your money goes, month by month."
        actions={
          <>
            <Button variant="outline" size="icon-sm" aria-label="Manage categories and budgets" onClick={() => setManaging(true)}>
              <Settings2 />
            </Button>
            <Button variant="outline" size="sm" disabled={all.length === 0} onClick={() => exportCsv(all, cats, currency, `lifeos-${format(month, "yyyy-MM")}`)}>
              <Download /> CSV
            </Button>
            <Button variant="secondary" onClick={() => setAdding("income")}>
              <TrendingUp /> Income
            </Button>
            <Button onClick={() => setAdding("expense")}>
              <Plus /> Expense
            </Button>
          </>
        }
      />

      <div className="mb-5 flex items-center gap-2">
        <Button variant="outline" size="icon-sm" aria-label="Previous month" onClick={() => setMonth((m) => addMonths(m, -1))}>
          <ChevronLeft />
        </Button>
        <h2 className="min-w-40 text-center font-display text-[18px] font-semibold">{monthLabel(month)}</h2>
        <Button variant="outline" size="icon-sm" aria-label="Next month" onClick={() => setMonth((m) => addMonths(m, 1))}>
          <ChevronRight />
        </Button>
        {!isCurrentMonth ? (
          <Button variant="ghost" size="sm" onClick={() => setMonth(startOfMonth(fromDateKey(today)))}>
            This month
          </Button>
        ) : null}
      </div>

      {txs.isError || categories.isError ? (
        <ErrorState message="Your transactions could not be loaded." onRetry={() => void Promise.all([txs.refetch(), categories.refetch()])} />
      ) : txs.isPending ? (
        <div className="grid gap-4 md:grid-cols-3">
          <Skeleton className="h-24 rounded-panel" />
          <Skeleton className="h-24 rounded-panel" />
          <Skeleton className="h-24 rounded-panel" />
        </div>
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Spent" value={fmt(spent)} detail={`${fmt(roundMoney(dailyAverage))} a day on average`} />
            <StatTile label="Income" value={fmt(income)} detail={plural(all.filter((t) => t.kind === "income").length, "payment")} />
            <StatTile
              label="Balance"
              value={<span className={income - spent < 0 ? "text-danger" : "text-success"}>{formatMoney(roundMoney(income - spent), currency, { signed: true })}</span>}
              detail="Income minus spending"
            />
            {monthly_budget ? (
              <div className="rounded-[14px] bg-surface-2/70 p-3.5">
                <p className="text-[12px] font-medium text-ink-3">Budget left</p>
                <p className={cn("mt-1 font-display text-[24px] font-semibold leading-none tabular", budgetUsed > 1 && "text-danger")}>{fmt(roundMoney(monthly_budget - spent))}</p>
                <ProgressBar value={budgetUsed} tone={budgetUsed > 1 ? "danger" : budgetUsed > 0.85 ? "warning" : undefined} className="mt-2.5" aria-label="Monthly budget used" />
                <p className="mt-1.5 text-[12px] text-ink-3">
                  {Math.round(budgetUsed * 100)}% of {fmt(monthly_budget)}
                  {budgetUsed > 1 ? ", over budget" : ""}
                </p>
              </div>
            ) : (
              <button type="button" onClick={() => setManaging(true)} className="rounded-[14px] border border-dashed border-line-strong p-3.5 text-left text-sm text-ink-2 hover:bg-surface-2">
                <Wallet className="mb-1 size-5 text-accent" />
                Set a monthly budget to see how much is left.
              </button>
            )}
          </div>

          {all.length === 0 ? (
            <div className="panel">
              <EmptyState
                icon={Receipt}
                title={isCurrentMonth ? "Nothing logged this month" : `Nothing logged in ${monthLabel(month)}`}
                description="Log spending as it happens: it takes five seconds, and patterns show up within a couple of weeks."
                action={
                  <Button onClick={() => setAdding("expense")}>
                    <Plus /> Log an expense
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
              <div className="space-y-5">
                <Section title="Spending per day">
                  <BarChart title={`Spending per day in ${monthLabel(month)}`} data={daily} formatValue={fmt} labelEvery={5} emptyLabel="No spending this month" />
                </Section>
                <Section
                  title="Transactions"
                  action={<span className="text-[13px] tabular text-ink-3">{visible.length}</span>}
                >
                  <div className="mb-3 flex flex-wrap gap-2">
                    <Segmented
                      size="sm"
                      aria-label="Type"
                      value={kindFilter}
                      onChange={setKindFilter}
                      options={[
                        { value: "all", label: "All" },
                        { value: "expense", label: "Spent" },
                        { value: "income", label: "Income" },
                      ]}
                    />
                    <div className="w-44">
                      <Select
                        aria-label="Category"
                        value={categoryFilter}
                        onValueChange={setCategoryFilter}
                        options={[{ value: "__all", label: "All categories" }, { value: "__none", label: "Uncategorized" }, ...cats.map((c) => ({ value: c.id, label: c.name }))]}
                      />
                    </div>
                    <div className="relative min-w-40 flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
                      <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search transactions" className="pl-8" />
                    </div>
                  </div>
                  {byDay.length === 0 ? (
                    <p className="py-6 text-center text-sm text-ink-2">No transactions match the filters.</p>
                  ) : (
                    <div className="space-y-4">
                      {byDay.map(([day, list]) => {
                        const net = roundMoney(sum(list.map((t) => (t.kind === "income" ? t.amount : -t.amount))));
                        return (
                          <div key={day}>
                            <div className="mb-1 flex justify-between px-1 text-[12px] font-medium text-ink-3">
                              <span>{day === today ? "Today" : longDate(fromDateKey(day))}</span>
                              <span className="tabular">{formatMoney(net, currency, { signed: true })}</span>
                            </div>
                            <ul className="divide-y divide-line rounded-[12px] border border-line">
                              {list.map((t) => (
                                <TxRow key={t.id} tx={t} category={t.category_id ? catById.get(t.category_id) : undefined} currency={currency} onOpen={() => setEditing(t)} />
                              ))}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Section>
              </div>
              <Section title="By category">
                {byCategory.length === 0 ? (
                  <p className="text-sm text-ink-2">No spending this month.</p>
                ) : (
                  <RankedBars title={`Spending by category in ${monthLabel(month)}`} data={byCategory} formatValue={fmt} />
                )}
                <p className="mt-4 text-[12px] text-ink-3">A black tick marks a category budget. Bars turn red when a budget is exceeded.</p>
              </Section>
            </div>
          )}
        </>
      )}

      <TransactionDialog
        open={Boolean(dialogTx) || adding !== null}
        transaction={dialogTx}
        defaultKind={adding ?? undefined}
        defaultDate={isCurrentMonth ? today : from}
        onOpenChange={(o) => {
          if (!o) {
            setEditing(null);
            setAdding(null);
            if (txParam) router.replace(`${pathname}?month=${format(month, "yyyy-MM")}`, { scroll: false });
          }
        }}
      />
      <CategoriesDialog open={managing} onOpenChange={setManaging} />
    </Page>
  );
}

function TxRow({ tx, category, currency, onOpen }: { tx: Transaction; category?: ExpenseCategory; currency: string; onOpen: () => void }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-surface-2/60">
        <span style={colorStyle(category?.color)} className="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] tint">
          <CategoryIcon name={category?.icon} className="size-[18px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{tx.description || category?.name || (tx.kind === "income" ? "Income" : "Expense")}</span>
          <span className="block truncate text-[12px] text-ink-3">{category?.name ?? "Uncategorized"}</span>
        </span>
        <span className={cn("shrink-0 text-sm font-semibold tabular", tx.kind === "income" ? "text-success" : "text-ink")}>
          {tx.kind === "income" ? "+" : "-"}
          {formatMoney(tx.amount, currency)}
        </span>
      </button>
    </li>
  );
}

function CategoriesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <CategoriesManager onDone={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

function CategoriesManager({ onDone }: { onDone: () => void }) {
  const { currency, monthly_budget } = useSettings();
  const updateSettings = useUpdateSettings();
  const categories = useCategories().data ?? [];
  const save = useSaveCategory();
  const remove = useDeleteCategory();
  const confirm = useConfirm();
  const [kind, setKind] = useState<MoneyKind>("expense");
  const [editing, setEditing] = useState<ExpenseCategory | "new" | null>(null);
  const [budget, setBudget] = useState(monthly_budget ? String(monthly_budget) : "");
  const list = categories.filter((c) => c.kind === kind);

  const saveBudget = () => {
    if (!budget.trim()) return updateSettings.mutate({ monthly_budget: null });
    const v = parseAmount(budget);
    if (v !== null && v !== monthly_budget) updateSettings.mutate({ monthly_budget: v });
  };

  return (
    <DialogContent title="Categories and budgets" size="md" footer={<Button onClick={onDone}>Done</Button>}>
      <div className="space-y-5">
        <Field label={`Monthly spending budget (${currency})`} hint="Leave empty for no overall budget.">
          <Input inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} onBlur={saveBudget} placeholder="300" />
        </Field>
        <Segmented
          className="w-full"
          aria-label="Category type"
          value={kind}
          onChange={(k) => {
            setKind(k);
            setEditing(null);
          }}
          options={[
            { value: "expense", label: "Spending", icon: <TrendingDown /> },
            { value: "income", label: "Income", icon: <TrendingUp /> },
          ]}
        />
        <ul className="divide-y divide-line rounded-[14px] border border-line">
          {list.map((c) => {
            return editing !== null && editing !== "new" && editing.id === c.id ? (
              <li key={c.id} className="p-3">
                <CategoryForm category={c} kind={kind} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <li key={c.id} className="flex items-center gap-3 px-3 py-2">
                <span style={colorStyle(c.color)} className="inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] tint">
                  <CategoryIcon name={c.icon} className="size-4" />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.name}</span>
                {kind === "expense" ? (
                  <span className="shrink-0 text-[12px] text-ink-3">{c.monthly_budget ? `${formatMoney(c.monthly_budget, currency)} / month` : "No budget"}</span>
                ) : null}
                <Button variant="ghost" size="icon-sm" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)}>
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Delete ${c.name}`}
                  onClick={async () => {
                    if (await confirm({ title: `Delete ${c.name}?`, description: "Its transactions are kept as Uncategorized.", confirmLabel: "Delete", destructive: true })) remove.mutate(c.id);
                  }}
                >
                  <Trash2 />
                </Button>
              </li>
            );
          })}
          {editing === "new" ? (
            <li className="p-3">
              <CategoryForm category={null} kind={kind} onDone={() => setEditing(null)} />
            </li>
          ) : null}
        </ul>
        {editing !== "new" ? (
          <Button variant="secondary" onClick={() => setEditing("new")} disabled={save.isPending}>
            <Plus /> New {kind === "expense" ? "spending" : "income"} category
          </Button>
        ) : null}
      </div>
    </DialogContent>
  );
}

function CategoryForm({ category, kind, onDone }: { category: ExpenseCategory | null; kind: MoneyKind; onDone: () => void }) {
  const { currency } = useSettings();
  const save = useSaveCategory();
  const [name, setName] = useState(category?.name ?? "");
  const [icon, setIcon] = useState(category?.icon ?? "tag");
  const [color, setColor] = useState<ColorName>(category?.color ?? "slate");
  const [budget, setBudget] = useState(category?.monthly_budget ? String(category.monthly_budget) : "");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return setError("Name the category.");
    const b = budget.trim() ? parseAmount(budget) : null;
    if (budget.trim() && b === null) return setError("The budget must be a positive amount.");
    save.mutate({ id: category?.id, values: { name: n, icon, color, kind, monthly_budget: kind === "expense" ? b : null } }, { onSuccess: onDone });
  };

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <Field label="Name" error={error}>
          <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={40} />
        </Field>
        {kind === "expense" ? (
          <Field label={`Budget (${currency})`}>
            <Input inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="Optional" />
          </Field>
        ) : null}
      </div>
      <IconPicker icons={CATEGORY_ICONS} value={icon} onChange={setIcon} color={colorStyle(color)} />
      <ColorPicker value={color} onChange={setColor} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="sm" loading={save.isPending}>
          {category ? "Save" : "Add category"}
        </Button>
      </div>
    </form>
  );
}
