"use client";

import { create } from "zustand";
import type { DateKey } from "@/lib/dates";

export type QuickAddKind = "task" | "event" | "expense";

type QuickAddState =
  | { kind: "task"; defaults?: { dueDate?: DateKey | null; listId?: string | null; goalId?: string | null } }
  | { kind: "event"; defaults?: { date?: DateKey; start?: string } }
  | { kind: "expense"; defaults?: { kind?: "expense" | "income" } };

type UiState = {
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  quickAdd: QuickAddState | null;
  openQuickAdd: (state: QuickAddState) => void;
  closeQuickAdd: () => void;
  moreOpen: boolean;
  setMoreOpen: (open: boolean) => void;
};

export const useUi = create<UiState>((set) => ({
  paletteOpen: false,
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  quickAdd: null,
  openQuickAdd: (quickAdd) => set({ quickAdd, paletteOpen: false, moreOpen: false }),
  closeQuickAdd: () => set({ quickAdd: null }),
  moreOpen: false,
  setMoreOpen: (moreOpen) => set({ moreOpen }),
}));
