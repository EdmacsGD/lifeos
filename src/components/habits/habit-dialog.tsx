"use client";

import { Minus, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useSettings } from "@/components/app/session";
import { Button } from "@/components/ui/button";
import { ColorPicker } from "@/components/ui/color-picker";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { HABIT_ICONS, IconPicker } from "@/components/ui/icons";
import { Field, Input } from "@/components/ui/input";
import { ColorDot } from "@/components/ui/misc";
import { Select } from "@/components/ui/select";
import type { ColorName, Habit } from "@/lib/database.types";
import { colorStyle } from "@/lib/colors";
import { weekdayLabels } from "@/lib/dates";
import { useGoals } from "@/lib/queries/goals";
import { useCreateHabit, useUpdateHabit } from "@/lib/queries/habits";
import { cn } from "@/lib/utils";

export type HabitPreset = { name: string; icon: string; color: ColorName; target?: number; unit?: string };

export const HABIT_PRESETS: HabitPreset[] = [
  { name: "Drink water", icon: "droplets", color: "sky", target: 8, unit: "glasses" },
  { name: "Read", icon: "book-open", color: "violet", target: 20, unit: "pages" },
  { name: "Exercise", icon: "dumbbell", color: "orange" },
  { name: "Sleep before 23:00", icon: "moon", color: "indigo" },
  { name: "Practice an instrument", icon: "guitar", color: "pink" },
  { name: "No phone after 22:00", icon: "smartphone", color: "slate" },
];

export function scheduleLabel(days: number[], weekStartsOn: 0 | 1) {
  if (days.length === 7) return "Every day";
  const sorted = [...days].sort((a, b) => ((a - weekStartsOn + 7) % 7) - ((b - weekStartsOn + 7) % 7));
  if (sorted.join() === "1,2,3,4,5") return "Weekdays";
  if (sorted.join() === "6,0" || sorted.join() === "0,6") return "Weekends";
  const names = weekdayLabels(0, "short");
  return sorted.map((d) => names[d]).join(", ");
}

export function HabitDialog({
  open,
  onOpenChange,
  habit,
  preset,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  habit?: Habit | null;
  preset?: HabitPreset | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <HabitForm key={habit?.id ?? preset?.name ?? "new"} habit={habit ?? null} preset={preset ?? null} onDone={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

function HabitForm({ habit, preset, onDone }: { habit: Habit | null; preset: HabitPreset | null; onDone: () => void }) {
  const { week_starts_on } = useSettings();
  const goals = (useGoals().data ?? []).filter((g) => g.status === "active" || g.id === habit?.goal_id);
  const create = useCreateHabit();
  const update = useUpdateHabit();

  const [name, setName] = useState(habit?.name ?? preset?.name ?? "");
  const [description, setDescription] = useState(habit?.description ?? "");
  const [icon, setIcon] = useState(habit?.icon ?? preset?.icon ?? "check");
  const [color, setColor] = useState<ColorName>(habit?.color ?? preset?.color ?? "green");
  const [days, setDays] = useState<number[]>(habit?.schedule_days ?? [0, 1, 2, 3, 4, 5, 6]);
  const [target, setTarget] = useState(habit?.target_per_day ?? preset?.target ?? 1);
  const [unit, setUnit] = useState(habit?.unit ?? preset?.unit ?? "");
  const [goalId, setGoalId] = useState<string | null>(habit?.goal_id ?? null);
  const [error, setError] = useState<string | null>(null);

  const order = Array.from({ length: 7 }, (_, i) => (i + week_starts_on) % 7);
  const labels = weekdayLabels(week_starts_on, "narrow");

  const toggleDay = (d: number) =>
    setDays((cur) => (cur.includes(d) ? (cur.length === 1 ? cur : cur.filter((x) => x !== d)) : [...cur, d]));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return setError("Name the habit.");
    const values = {
      name: n,
      description: description.trim(),
      icon,
      color,
      schedule_days: [...days].sort(),
      target_per_day: Math.min(99, Math.max(1, Math.round(target) || 1)),
      unit: unit.trim(),
      goal_id: goalId,
    };
    if (habit) update.mutate({ id: habit.id, patch: values });
    else create.mutate(values);
    onDone();
  };

  return (
    <DialogContent
      title={habit ? "Edit habit" : "New habit"}
      footer={
        <>
          <Button variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" form="habit-form">
            {habit ? "Save changes" : "Add habit"}
          </Button>
        </>
      }
    >
      <form id="habit-form" onSubmit={submit} className="space-y-5" noValidate>
        <Field label="Name" htmlFor="habit-name" error={error}>
          <Input id="habit-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} placeholder="Read, stretch, practice..." />
        </Field>
        <Field label="Why it matters (optional)">
          <Input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder="A reminder for the days it feels hard" />
        </Field>

        <Field label="Days">
          <div className="flex gap-1.5" role="group" aria-label="Scheduled days">
            {order.map((d, i) => {
              const on = days.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  aria-label={weekdayLabels(0, "short")[d]}
                  onClick={() => toggleDay(d)}
                  style={colorStyle(color)}
                  className={cn(
                    "inline-flex size-10 items-center justify-center rounded-full text-sm font-semibold transition-colors",
                    on ? "fill-c text-white" : "bg-surface-2 text-ink-3 hover:text-ink",
                  )}
                >
                  {labels[i]}
                </button>
              );
            })}
          </div>
          <p className="text-[12px] text-ink-3">{scheduleLabel(days, week_starts_on)}. Days off never break a streak.</p>
        </Field>

        <div className="grid grid-cols-[auto_1fr] gap-4">
          <Field label="Times per day">
            <div className="flex h-10 items-center rounded-control border border-line bg-surface-2/60">
              <button type="button" aria-label="Fewer" onClick={() => setTarget((t) => Math.max(1, t - 1))} className="inline-flex h-full w-10 items-center justify-center text-ink-2 hover:text-ink">
                <Minus className="size-4" />
              </button>
              <input
                aria-label="Target per day"
                inputMode="numeric"
                value={target}
                onChange={(e) => setTarget(Number(e.target.value.replace(/\D/g, "")) || 1)}
                className="w-10 bg-transparent text-center text-sm font-semibold tabular outline-none"
              />
              <button type="button" aria-label="More" onClick={() => setTarget((t) => Math.min(99, t + 1))} className="inline-flex h-full w-10 items-center justify-center text-ink-2 hover:text-ink">
                <Plus className="size-4" />
              </button>
            </div>
          </Field>
          <Field label="Unit (optional)">
            <Input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={20} placeholder="glasses, pages, minutes" />
          </Field>
        </div>

        <Field label="Icon">
          <IconPicker icons={HABIT_ICONS} value={icon} onChange={setIcon} color={colorStyle(color)} />
        </Field>
        <Field label="Color">
          <ColorPicker value={color} onChange={setColor} />
        </Field>

        {goals.length > 0 ? (
          <Field label="Supports a goal">
            <Select
              aria-label="Goal"
              value={goalId ?? "__none"}
              onValueChange={(v) => setGoalId(v === "__none" ? null : v)}
              options={[{ value: "__none", label: "No goal" }, ...goals.map((g) => ({ value: g.id, label: g.title, icon: <ColorDot color={g.color} /> }))]}
            />
          </Field>
        ) : null}
      </form>
    </DialogContent>
  );
}
