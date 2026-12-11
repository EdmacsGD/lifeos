import type { ColorName } from "@/lib/database.types";
import { roundMoney } from "@/lib/utils";

export type SplitMode = "equal" | "custom" | "none";

export const CHILD_CATEGORIES = [
  { value: "clothes", label: "Clothes", icon: "shirt", color: "pink" },
  { value: "food", label: "Food", icon: "utensils", color: "orange" },
  { value: "school", label: "School", icon: "graduation-cap", color: "indigo" },
  { value: "activities", label: "Sports and hobbies", icon: "gamepad", color: "violet" },
  { value: "health", label: "Health", icon: "heart-pulse", color: "red" },
  { value: "toys", label: "Toys and gifts", icon: "gift", color: "teal" },
  { value: "pocket_money", label: "Pocket money", icon: "wallet", color: "green" },
  { value: "transport", label: "Transport", icon: "bus", color: "sky" },
  { value: "other", label: "Other", icon: "tag", color: "slate" },
] as const satisfies readonly { value: string; label: string; icon: string; color: ColorName }[];

export type ChildCategory = (typeof CHILD_CATEGORIES)[number]["value"];

export function childCategory(value: string) {
  return CHILD_CATEGORIES.find((c) => c.value === value) ?? CHILD_CATEGORIES[CHILD_CATEGORIES.length - 1];
}

type Member = { user_id: string; share: number };
type Entry = { kind: "expense" | "settlement"; paid_by: string; paid_to: string | null; amount: number };

export type SharedSummary = {
  /** Spent on the children, per parent (settlements not included). */
  spent: Map<string, number>;
  total: number;
  /** What each parent should carry, as a fraction (0 to 1). */
  shareOf: Map<string, number>;
  /** Positive: this parent has paid more than their share and should get money back. */
  balance: Map<string, number>;
  /** Who should pay whom to even out, or null when the parents are even or no split is used. */
  owed: { from: string; to: string; amount: number } | null;
};

/**
 * Totals and the balance between the parents.
 * balance = what you paid for the children - your share of everything
 *         + what you paid the other parent back - what they paid you back.
 */
export function sharedSummary(mode: SplitMode, members: Member[], entries: Entry[]): SharedSummary {
  const spent = new Map(members.map((m) => [m.user_id, 0]));
  const shareOf = new Map<string, number>();
  for (const m of members) {
    shareOf.set(m.user_id, mode === "custom" ? m.share / 100 : 1 / Math.max(members.length, 1));
  }
  let total = 0;
  const settled = new Map(members.map((m) => [m.user_id, 0]));
  for (const e of entries) {
    const amount = Number(e.amount);
    if (!Number.isFinite(amount)) continue;
    if (e.kind === "expense") {
      total += amount;
      spent.set(e.paid_by, (spent.get(e.paid_by) ?? 0) + amount);
    } else if (e.paid_to) {
      settled.set(e.paid_by, (settled.get(e.paid_by) ?? 0) + amount);
      settled.set(e.paid_to, (settled.get(e.paid_to) ?? 0) - amount);
    }
  }
  total = roundMoney(total);
  for (const [id, v] of spent) spent.set(id, roundMoney(v));

  const balance = new Map<string, number>();
  for (const m of members) {
    const b = (spent.get(m.user_id) ?? 0) - total * (shareOf.get(m.user_id) ?? 0) + (settled.get(m.user_id) ?? 0);
    balance.set(m.user_id, roundMoney(b));
  }

  let owed: SharedSummary["owed"] = null;
  if (mode !== "none" && members.length === 2) {
    const [a, b] = members.map((m) => m.user_id);
    const ba = balance.get(a) ?? 0;
    const amount = roundMoney(Math.abs(ba));
    if (amount >= 0.01) owed = ba > 0 ? { from: b, to: a, amount } : { from: a, to: b, amount };
  }
  return { spent, total, shareOf, balance, owed };
}
