"use client";

import { Plus, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { ColorPicker } from "@/components/ui/color-picker";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import type { ColorName, Goal, GoalCategory, GoalProgressType } from "@/lib/database.types";
import { GOAL_CATEGORY_LABELS } from "@/lib/goals";
import { useCreateGoal, useUpdateGoal } from "@/lib/queries/goals";
import type { DateKey } from "@/lib/dates";

function parseNumber(value: string): number | null {
  const n = Number(value.replace(",", ".").trim());
  return value.trim() !== "" && Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

export function GoalDialog({
  open,
  onOpenChange,
  goal,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  goal?: Goal | null;
  onCreated?: (goal: Goal) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <GoalForm key={goal?.id ?? "new"} goal={goal ?? null} onDone={() => onOpenChange(false)} onCreated={onCreated} /> : null}
    </Dialog>
  );
}

function GoalForm({ goal, onDone, onCreated }: { goal: Goal | null; onDone: () => void; onCreated?: (goal: Goal) => void }) {
  const create = useCreateGoal();
  const update = useUpdateGoal();
  const [title, setTitle] = useState(goal?.title ?? "");
  const [description, setDescription] = useState(goal?.description ?? "");
  const [category, setCategory] = useState<GoalCategory>(goal?.category ?? "personal");
  const [color, setColor] = useState<ColorName>(goal?.color ?? "violet");
  const [type, setType] = useState<GoalProgressType>(goal?.progress_type ?? "milestones");
  const [startValue, setStartValue] = useState(goal ? String(goal.start_value) : "0");
  const [targetValue, setTargetValue] = useState(goal?.target_value != null ? String(goal.target_value) : "");
  const [unit, setUnit] = useState(goal?.unit ?? "");
  const [targetDate, setTargetDate] = useState<DateKey | null>(goal?.target_date ?? null);
  const [milestones, setMilestones] = useState<string[]>([]);
  const [draftMilestone, setDraftMilestone] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = title.trim();
    if (!t) return setError("Name the goal.");
    let numeric: { start_value: number; target_value: number | null; unit: string } = { start_value: 0, target_value: null, unit: "" };
    if (type === "numeric") {
      const s = parseNumber(startValue) ?? 0;
      const target = parseNumber(targetValue);
      if (target === null) return setError("Set a target number, like 10 books or 500 EUR.");
      if (target === s) return setError("The target has to differ from the starting value.");
      numeric = { start_value: s, target_value: target, unit: unit.trim() };
    }
    const values = { title: t, description: description.trim(), category, color, progress_type: type, target_date: targetDate, ...numeric };
    if (goal) {
      // current_value is the real measured value, so editing keeps it. Only a goal that
      // switches to numeric tracking starts from its starting value.
      const switching = type === "numeric" && goal.progress_type !== "numeric";
      update.mutate({ id: goal.id, patch: switching ? { ...values, current_value: numeric.start_value } : values });
      onDone();
    } else {
      const list = [...milestones, draftMilestone.trim()].filter(Boolean);
      create.mutate(
        { goal: { ...values, current_value: numeric.start_value }, milestones: type === "milestones" ? list : [] },
        {
          onSuccess: (g) => {
            onCreated?.(g);
            onDone();
          },
        },
      );
    }
  };

  const addMilestone = () => {
    const m = draftMilestone.trim();
    if (!m) return;
    setMilestones((list) => [...list, m]);
    setDraftMilestone("");
  };

  return (
    <DialogContent
      title={goal ? "Edit goal" : "New goal"}
      footer={
        <>
          <Button variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" form="goal-form" loading={create.isPending}>
            {goal ? "Save changes" : "Create goal"}
          </Button>
        </>
      }
    >
      <form id="goal-form" onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Goal" htmlFor="goal-title" error={error}>
          <Input id="goal-title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus maxLength={120} placeholder="Run a 5K, save for a bike, learn Spanish..." />
        </Field>
        <Field label="Why it matters (optional)">
          <Textarea autoGrow value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} className="min-h-16" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Area">
            <Select
              aria-label="Area"
              value={category}
              onValueChange={(v) => setCategory(v as GoalCategory)}
              options={(Object.keys(GOAL_CATEGORY_LABELS) as GoalCategory[]).map((c) => ({ value: c, label: GOAL_CATEGORY_LABELS[c] }))}
            />
          </Field>
          <Field label="Target date (optional)">
            <DatePicker value={targetDate} onChange={setTargetDate} placeholder="No deadline" />
          </Field>
        </div>

        <Field label="Track progress with">
          <Segmented
            aria-label="Progress type"
            className="w-full"
            value={type}
            onChange={setType}
            options={[
              { value: "milestones", label: "Milestones" },
              { value: "numeric", label: "A number" },
            ]}
          />
        </Field>

        {type === "numeric" ? (
          <div className="grid grid-cols-3 gap-3">
            <Field label="Start at">
              <Input inputMode="decimal" value={startValue} onChange={(e) => setStartValue(e.target.value)} />
            </Field>
            <Field label="Target">
              <Input inputMode="decimal" value={targetValue} onChange={(e) => setTargetValue(e.target.value)} placeholder="10" />
            </Field>
            <Field label="Unit">
              <Input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={20} placeholder="books" />
            </Field>
          </div>
        ) : !goal ? (
          <Field label="Milestones" hint="Steps on the way. You can add more later.">
            <ul className="space-y-1">
              {milestones.map((m, i) => (
                <li key={i} className="flex items-center gap-2 rounded-[10px] bg-surface-2/70 py-1.5 pl-3 pr-1 text-sm">
                  <span className="flex-1 truncate">{m}</span>
                  <button type="button" aria-label={`Remove ${m}`} onClick={() => setMilestones((l) => l.filter((_, j) => j !== i))} className="inline-flex size-7 items-center justify-center rounded-[8px] text-ink-3 hover:bg-surface-3">
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Input
                value={draftMilestone}
                onChange={(e) => setDraftMilestone(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addMilestone();
                  }
                }}
                maxLength={200}
                placeholder="Add a milestone and press Enter"
                aria-label="New milestone"
              />
              <Button type="button" variant="secondary" size="icon" aria-label="Add milestone" onClick={addMilestone}>
                <Plus />
              </Button>
            </div>
          </Field>
        ) : null}

        <Field label="Color">
          <ColorPicker value={color} onChange={setColor} />
        </Field>
      </form>
    </DialogContent>
  );
}
