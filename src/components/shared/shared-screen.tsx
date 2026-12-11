"use client";

import { ArrowRightLeft, Baby, Check, Lock, LogOut, Mail, MoreHorizontal, Plus, Trash2, X } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { useSettings, useUser } from "@/components/app/session";
import { RankedBars, StatTile } from "@/components/charts/charts";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { CategoryIcon } from "@/components/ui/icons";
import { Field, Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/menu";
import { Badge, Skeleton } from "@/components/ui/misc";
import { Page, PageHeader, Section } from "@/components/ui/page";
import { Segmented } from "@/components/ui/segmented";
import type { SharedExpense, SharedGroupInvite } from "@/lib/database.types";
import { colorStyle } from "@/lib/colors";
import { fromDateKey, monthLabel, shortDate, type DateKey } from "@/lib/dates";
import { useToday } from "@/lib/hooks/use-today";
import { formatMoney, parseAmount } from "@/lib/money";
import {
  type GroupWithMembers,
  useAcceptInvite,
  useCreateSharedGroup,
  useDeleteInvite,
  useDeleteSharedExpense,
  useInviteToGroup,
  useLeaveGroup,
  useMyInvites,
  useSaveSharedExpense,
  useSetSplit,
  useSharedExpenses,
  useSharedGroups,
} from "@/lib/queries/shared";
import { CHILD_CATEGORIES, childCategory, sharedSummary, type ChildCategory, type SplitMode } from "@/lib/shared";
import { cn, groupBy, plural } from "@/lib/utils";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SharedScreen() {
  const groups = useSharedGroups();
  const myInvites = useMyInvites();

  if (groups.isError) return <Page><ErrorState message="The shared space could not be loaded." onRetry={() => void groups.refetch()} /></Page>;
  if (groups.isPending) {
    return (
      <Page>
        <Skeleton className="mb-6 h-10 w-64" />
        <div className="grid gap-3 sm:grid-cols-3">
          <Skeleton className="h-24 rounded-panel" />
          <Skeleton className="h-24 rounded-panel" />
          <Skeleton className="h-24 rounded-panel" />
        </div>
      </Page>
    );
  }

  const group = groups.data[0];
  const pending = (myInvites.data ?? []).filter((i) => !groups.data.some((g) => g.id === i.group_id));

  return (
    <Page>
      {pending.map((invite) => (
        <InviteBanner key={invite.id} invite={invite} />
      ))}
      {group ? <GroupView group={group} /> : <NoGroup hasInvite={pending.length > 0} />}
    </Page>
  );
}

function InviteBanner({ invite }: { invite: SharedGroupInvite }) {
  const accept = useAcceptInvite();
  const decline = useDeleteInvite();
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-panel border border-accent/40 bg-accent/8 p-4">
      <Mail className="size-5 text-accent" />
      <p className="min-w-0 flex-1 text-sm">
        <span className="font-medium">You are invited to share child costs.</span>{" "}
        <span className="text-ink-2">Join to see and add expenses together with the other parent.</span>
      </p>
      <Button variant="ghost" size="sm" loading={decline.isPending} onClick={() => decline.mutate(invite.id)}>
        Decline
      </Button>
      <Button size="sm" loading={accept.isPending} onClick={() => accept.mutate(invite.id)}>
        <Check /> Join
      </Button>
    </div>
  );
}

function NoGroup({ hasInvite }: { hasInvite: boolean }) {
  const create = useCreateSharedGroup();
  return (
    <>
      <PageHeader title="Child costs" description="Track what you and the other parent spend on your children." />
      <EmptyState
        icon={Baby}
        title={hasInvite ? "Join the invite above, or start your own" : "Share child costs with the other parent"}
        description="Both of you log what you buy for the children, like clothes, school things and sports. LIFEOS shows who has paid more and how much evens it out."
        action={
          <Button loading={create.isPending} onClick={() => create.mutate("Children")}>
            <Plus /> Create a shared space
          </Button>
        }
      />
    </>
  );
}

function GroupView({ group }: { group: GroupWithMembers }) {
  const { id: me } = useUser();
  const confirm = useConfirm();
  const leave = useLeaveGroup();
  const expenses = useSharedExpenses(group.id);
  const [editing, setEditing] = useState<SharedExpense | null>(null);
  const [adding, setAdding] = useState(false);
  const [settling, setSettling] = useState(false);

  const fmt = (v: number) => formatMoney(v, group.currency);
  const partner = group.members.find((m) => m.user_id !== me);
  const nameOf = (id: string | null) => (id === me ? "You" : group.members.find((m) => m.user_id === id)?.display_name || "The other parent");
  const list = useMemo(() => expenses.data ?? [], [expenses.data]);
  const summary = useMemo(() => sharedSummary(group.split_mode, group.members, list), [group.split_mode, group.members, list]);

  const byCategory = useMemo(() => {
    const totals = new Map<string, number>();
    for (const e of list) if (e.kind === "expense") totals.set(e.category, (totals.get(e.category) ?? 0) + Number(e.amount));
    return [...totals.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([key, value]) => {
        const c = childCategory(key);
        return { key, text: c.label, label: c.label, value, icon: <CategoryIcon name={c.icon} style={colorStyle(c.color)} className="size-4 text-c" /> };
      });
  }, [list]);

  const months = useMemo(() => groupBy(list, (e) => e.occurred_on.slice(0, 7)), [list]);

  const onLeave = async () => {
    const ok = await confirm({
      title: "Leave this shared space?",
      description: partner
        ? "You won't see these expenses anymore. The other parent keeps them."
        : "You're the only member, so the space and all its entries will be deleted.",
      confirmLabel: "Leave",
      destructive: true,
    });
    if (ok) leave.mutate(group.id);
  };

  const owedText = summary.owed
    ? summary.owed.from === me
      ? `You owe ${nameOf(summary.owed.to)} ${fmt(summary.owed.amount)}`
      : `${nameOf(summary.owed.from)} owes you ${fmt(summary.owed.amount)}`
    : null;

  return (
    <>
      <PageHeader
        title="Child costs"
        description={partner ? `Shared with ${partner.display_name || "the other parent"}` : "Invite the other parent to start sharing."}
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon-sm" aria-label="More options">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem destructive onSelect={() => void onLeave()}>
                  <LogOut /> Leave shared space
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {summary.owed ? (
              <Button variant="secondary" onClick={() => setSettling(true)}>
                <ArrowRightLeft /> Settle up
              </Button>
            ) : null}
            <Button onClick={() => setAdding(true)}>
              <Plus /> Expense
            </Button>
          </>
        }
      />

      {!partner ? <InvitePartner group={group} /> : null}

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Spent in total" value={fmt(summary.total)} detail={plural(list.filter((e) => e.kind === "expense").length, "purchase")} />
        {group.members.map((m) => (
          <StatTile
            key={m.user_id}
            label={m.user_id === me ? "You paid" : `${m.display_name || "Other parent"} paid`}
            value={fmt(summary.spent.get(m.user_id) ?? 0)}
            detail={group.split_mode === "none" ? undefined : `Share: ${Math.round((summary.shareOf.get(m.user_id) ?? 0) * 100)}%`}
          />
        ))}
        <StatTile
          label="Balance"
          className={cn(summary.owed && summary.owed.from === me && "bg-warning/10")}
          value={group.split_mode === "none" ? "Not split" : summary.owed ? fmt(summary.owed.amount) : "Even"}
          detail={group.split_mode === "none" ? "Totals only" : (owedText ?? "Nobody owes anything")}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Section title="Entries" action={<span className="text-[13px] tabular text-ink-3">{list.length}</span>}>
          {expenses.isError ? (
            <ErrorState message="The entries could not be loaded." onRetry={() => void expenses.refetch()} />
          ) : expenses.isPending ? (
            <div className="space-y-2">
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </div>
          ) : list.length === 0 ? (
            <EmptyState
              compact
              icon={Baby}
              title="Nothing logged yet"
              description="Add the first thing you bought for the children, like new shoes or a school trip."
              action={
                <Button size="sm" onClick={() => setAdding(true)}>
                  <Plus /> Add expense
                </Button>
              }
            />
          ) : (
            <div className="space-y-5">
              {[...months.entries()].map(([month, items]) => (
                <div key={month}>
                  <h3 className="mb-1.5 text-[13px] font-medium text-ink-3">{monthLabel(fromDateKey(`${month}-01`))}</h3>
                  <ul className="space-y-0.5">
                    {items.map((e) => (
                      <EntryRow key={e.id} entry={e} mine={e.created_by === me} nameOf={nameOf} fmt={fmt} onOpen={() => setEditing(e)} />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Section>

        <div className="space-y-5">
          <Section title="How costs are split">
            <SplitSettings group={group} />
          </Section>
          <Section title="By category">
            {byCategory.length ? (
              <RankedBars title="Spending by category" data={byCategory} formatValue={fmt} />
            ) : (
              <p className="text-sm text-ink-3">Categories show up here once you add expenses.</p>
            )}
          </Section>
        </div>
      </div>

      <ExpenseDialog
        open={adding || Boolean(editing)}
        entry={editing}
        group={group}
        onOpenChange={(o) => {
          if (!o) {
            setAdding(false);
            setEditing(null);
          }
        }}
      />
      {summary.owed ? <SettleDialog open={settling} onOpenChange={setSettling} group={group} owed={summary.owed} nameOf={nameOf} /> : null}
    </>
  );
}

function EntryRow({
  entry,
  mine,
  nameOf,
  fmt,
  onOpen,
}: {
  entry: SharedExpense;
  mine: boolean;
  nameOf: (id: string | null) => string;
  fmt: (v: number) => string;
  onOpen: () => void;
}) {
  const settlement = entry.kind === "settlement";
  const c = childCategory(entry.category);
  const title = settlement ? `${nameOf(entry.paid_by)} paid ${nameOf(entry.paid_to).replace(/^You$/, "you")} back` : entry.description || c.label;
  const content = (
    <>
      <span
        style={colorStyle(settlement ? "green" : c.color)}
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] tint"
      >
        {settlement ? <ArrowRightLeft className="size-[18px]" /> : <CategoryIcon name={c.icon} className="size-[18px]" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{title}</span>
        <span className="block truncate text-[12px] text-ink-3">
          {settlement ? "Settlement" : `${c.label}, paid by ${nameOf(entry.paid_by).replace(/^You$/, "you")}`}, {shortDate(fromDateKey(entry.occurred_on))}
        </span>
      </span>
      <span className={cn("shrink-0 text-sm font-semibold tabular", settlement && "text-success")}>{fmt(Number(entry.amount))}</span>
      {!mine ? <Lock aria-label="Added by the other parent" className="size-3.5 shrink-0 text-ink-3" /> : null}
    </>
  );
  return (
    <li>
      {mine ? (
        <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 rounded-[12px] px-2 py-2 text-left transition-colors hover:bg-surface-2/70">
          {content}
        </button>
      ) : (
        <div className="flex items-center gap-3 px-2 py-2" title="Only the parent who added this can change it">
          {content}
        </div>
      )}
    </li>
  );
}

function InvitePartner({ group }: { group: GroupWithMembers }) {
  const invite = useInviteToGroup();
  const remove = useDeleteInvite();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = email.trim();
    if (!EMAIL_RE.test(value)) return setError("Enter an email address, like name@example.com.");
    setError(null);
    invite.mutate({ groupId: group.id, email: value }, { onSuccess: () => setEmail("") });
  };

  return (
    <div className="mb-5 rounded-panel border border-line bg-surface p-4">
      <h2 className="text-sm font-semibold">Invite the other parent</h2>
      <p className="mt-1 text-[13px] text-ink-2">
        Use the email they sign in to LIFEOS with. When they sign in, they see the invite at the top of this page.
      </p>
      <form onSubmit={submit} className="mt-3 flex flex-wrap items-start gap-2" noValidate>
        <Field error={error} className="min-w-56 flex-1">
          <Input type="email" aria-label="Email of the other parent" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Button type="submit" loading={invite.isPending}>
          <Mail /> Send invite
        </Button>
      </form>
      {group.invites.length ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {group.invites.map((i) => (
            <li key={i.id}>
              <Badge>
                Waiting for {i.email}
                <button type="button" aria-label={`Cancel invite to ${i.email}`} onClick={() => remove.mutate(i.id)} className="-mr-1 rounded-full p-0.5 hover:bg-surface-3">
                  <X className="size-3" />
                </button>
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function SplitSettings({ group }: { group: GroupWithMembers }) {
  const { id: me } = useUser();
  const setSplit = useSetSplit();
  const myShare = group.members.find((m) => m.user_id === me)?.share ?? 50;
  const partner = group.members.find((m) => m.user_id !== me);
  const [draft, setDraft] = useState(String(myShare));

  const saveCustom = (e: FormEvent) => {
    e.preventDefault();
    const n = Math.round(Number(draft));
    if (!Number.isFinite(n) || n < 0 || n > 100) return;
    setSplit.mutate({ groupId: group.id, mode: "custom", myShare: n });
  };

  return (
    <div className="space-y-3">
      <Segmented<SplitMode>
        aria-label="Split"
        className="w-full"
        value={group.split_mode}
        onChange={(mode) => setSplit.mutate({ groupId: group.id, mode, myShare })}
        options={[
          { value: "equal", label: "50/50" },
          { value: "custom", label: "Custom" },
          { value: "none", label: "Totals only" },
        ]}
      />
      {group.split_mode === "custom" ? (
        <form onSubmit={saveCustom} className="flex flex-wrap items-end gap-2">
          <Field label="Your share (%)" className="w-32">
            <Input type="number" inputMode="numeric" min={0} max={100} value={draft} onChange={(e) => setDraft(e.target.value)} />
          </Field>
          <p className="pb-2.5 text-[13px] text-ink-2">
            {partner?.display_name || "The other parent"}: {100 - Math.min(100, Math.max(0, Math.round(Number(draft) || 0)))}%
          </p>
          <Button type="submit" variant="secondary" size="sm" className="mb-1" loading={setSplit.isPending}>
            Save
          </Button>
        </form>
      ) : (
        <p className="text-[13px] text-ink-2">
          {group.split_mode === "equal"
            ? "Each parent pays half. The balance shows who should pay the other back."
            : "Only totals are shown, no balance between you."}
        </p>
      )}
    </div>
  );
}

function ExpenseDialog({
  open,
  onOpenChange,
  entry,
  group,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entry: SharedExpense | null;
  group: GroupWithMembers;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <ExpenseForm key={entry?.id ?? "new"} entry={entry} group={group} onDone={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

function ExpenseForm({ entry, group, onDone }: { entry: SharedExpense | null; group: GroupWithMembers; onDone: () => void }) {
  const { id: me } = useUser();
  const today = useToday();
  const confirm = useConfirm();
  const save = useSaveSharedExpense(group.id);
  const remove = useDeleteSharedExpense(group.id);
  const settlement = entry?.kind === "settlement";

  const [amount, setAmount] = useState(entry ? String(entry.amount) : "");
  const [category, setCategory] = useState<ChildCategory>((entry?.category as ChildCategory) ?? "clothes");
  const [description, setDescription] = useState(entry?.description ?? "");
  const [date, setDate] = useState<DateKey>(entry?.occurred_on ?? today);
  const [paidBy, setPaidBy] = useState(entry?.paid_by ?? me);
  const [error, setError] = useState<string | null>(null);
  const parsed = parseAmount(amount);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (parsed === null) return setError("Enter an amount above zero, like 24.90.");
    save.mutate({
      id: entry?.id,
      values: {
        kind: entry?.kind ?? "expense",
        paid_by: paidBy,
        paid_to: entry?.paid_to ?? null,
        amount: parsed,
        category: settlement ? "other" : category,
        description: description.trim(),
        occurred_on: date,
      },
    });
    onDone();
  };

  const onDelete = async () => {
    if (!entry) return;
    if (await confirm({ title: "Delete this entry?", description: "The other parent will no longer see it either.", confirmLabel: "Delete", destructive: true })) {
      remove.mutate(entry.id);
      onDone();
    }
  };

  return (
    <DialogContent
      title={entry ? (settlement ? "Edit settlement" : "Edit expense") : "Add a child expense"}
      footer={
        <>
          {entry ? (
            <Button type="button" variant="danger-ghost" className="mr-auto" onClick={onDelete}>
              <Trash2 /> Delete
            </Button>
          ) : null}
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" form="shared-expense-form">
            {entry ? "Save changes" : "Add expense"}
          </Button>
        </>
      }
    >
      <form id="shared-expense-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field error={error}>
          <div className="flex items-baseline gap-2 rounded-[14px] border border-line bg-surface-2/60 px-4 py-3 focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/15">
            <span className="text-lg font-medium text-ink-3">{group.currency}</span>
            <input
              aria-label="Amount"
              inputMode="decimal"
              autoFocus
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="min-w-0 flex-1 bg-transparent font-display text-[34px] font-semibold tabular outline-none placeholder:text-ink-3/50"
            />
          </div>
        </Field>

        {!settlement ? (
          <>
            <Field label="What was it for?">
              <div className="grid grid-cols-3 gap-2">
                {CHILD_CATEGORIES.map((c) => {
                  const on = c.value === category;
                  return (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setCategory(c.value)}
                      style={colorStyle(c.color)}
                      aria-pressed={on}
                      className={cn(
                        "flex flex-col items-center gap-1.5 rounded-[12px] border px-1 py-2.5 text-[12px] font-medium transition-colors",
                        on ? "border-[var(--c)] tint" : "border-line text-ink-2 hover:bg-surface-2",
                      )}
                    >
                      <CategoryIcon name={c.icon} className="size-5 text-c" />
                      <span className="w-full truncate px-1 text-center">{c.label}</span>
                    </button>
                  );
                })}
              </div>
            </Field>
            {group.members.length > 1 ? (
              <Field label="Who paid?">
                <Segmented
                  aria-label="Who paid"
                  className="w-full"
                  value={paidBy}
                  onChange={setPaidBy}
                  options={group.members.map((m) => ({ value: m.user_id, label: m.user_id === me ? "You" : m.display_name || "Other parent" }))}
                />
              </Field>
            ) : null}
          </>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Description">
            <Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} placeholder="Winter boots, class trip..." />
          </Field>
          <Field label="Date">
            <DatePicker value={date} onChange={(v) => v && setDate(v)} allowClear={false} />
          </Field>
        </div>
      </form>
    </DialogContent>
  );
}

function SettleDialog({
  open,
  onOpenChange,
  group,
  owed,
  nameOf,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  group: GroupWithMembers;
  owed: { from: string; to: string; amount: number };
  nameOf: (id: string | null) => string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Mounted only while open, so the amount starts from the current balance every time. */}
      {open ? <SettleForm group={group} owed={owed} nameOf={nameOf} onDone={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

function SettleForm({
  group,
  owed,
  nameOf,
  onDone,
}: {
  group: GroupWithMembers;
  owed: { from: string; to: string; amount: number };
  nameOf: (id: string | null) => string;
  onDone: () => void;
}) {
  const today = useToday();
  const save = useSaveSharedExpense(group.id);
  const settings = useSettings();
  const [amount, setAmount] = useState(String(owed.amount));
  const parsed = parseAmount(amount);
  const from = nameOf(owed.from);
  const to = nameOf(owed.to).replace(/^You$/, "you");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (parsed === null) return;
    save.mutate({
      values: { kind: "settlement", paid_by: owed.from, paid_to: owed.to, amount: parsed, category: "other", description: "", occurred_on: today },
    });
    onDone();
  };

  return (
    <DialogContent
      title="Settle up"
      description={`Record that ${from === "You" ? "you" : from} paid ${to} back, for example by bank transfer. LIFEOS doesn't move any money.`}
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" form="settle-form" disabled={parsed === null}>
            <Check /> Record payment
          </Button>
        </>
      }
    >
      <form id="settle-form" onSubmit={submit} className="space-y-2" noValidate>
        <Field label={`Amount (${group.currency})`}>
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <p className="text-[12px] text-ink-3">
          The full amount evens you out: {formatMoney(owed.amount, group.currency || settings.currency)}.
        </p>
      </form>
    </DialogContent>
  );
}
