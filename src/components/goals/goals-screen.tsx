"use client";

import { CalendarClock, Plus, Target } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/misc";
import { Page, PageHeader } from "@/components/ui/page";
import { ProgressRing } from "@/components/ui/progress";
import { Segmented } from "@/components/ui/segmented";
import type { Goal, GoalMilestone, GoalStatus } from "@/lib/database.types";
import { colorStyle } from "@/lib/colors";
import { daysBetween, type DateKey } from "@/lib/dates";
import { formatGoalValue, goalProgress, GOAL_CATEGORY_LABELS } from "@/lib/goals";
import { useToday } from "@/lib/hooks/use-today";
import { useGoals, useMilestones } from "@/lib/queries/goals";
import { cn, groupBy, plural } from "@/lib/utils";
import { GoalDialog } from "./goal-dialog";

export function deadlineLabel(target: DateKey | null, today: DateKey, status: GoalStatus) {
  if (!target || status !== "active") return null;
  const d = daysBetween(today, target);
  if (d < 0) return { text: `${-d} day${d === -1 ? "" : "s"} past the deadline`, tone: "danger" as const };
  if (d === 0) return { text: "Due today", tone: "warning" as const };
  return { text: `${d} day${d === 1 ? "" : "s"} left`, tone: d <= 7 ? ("warning" as const) : ("muted" as const) };
}

export function GoalCard({ goal, milestones, today }: { goal: Goal; milestones: GoalMilestone[]; today: DateKey }) {
  const progress = goalProgress(goal, milestones);
  const deadline = deadlineLabel(goal.target_date, today, goal.status);
  const done = milestones.filter((m) => m.completed_at).length;
  return (
    <Link
      href={`/goals/${goal.id}`}
      style={colorStyle(goal.color)}
      className="group panel relative flex flex-col gap-4 overflow-hidden p-5 transition-[border-color,transform] hover:-translate-y-0.5 hover:border-line-strong"
    >
      <span className="absolute inset-x-0 top-0 h-1 fill-c" aria-hidden />
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-medium text-c">{GOAL_CATEGORY_LABELS[goal.category]}</p>
          <h3 className="mt-0.5 line-clamp-2 font-display text-[18px] font-semibold leading-snug tracking-[-0.01em]">{goal.title}</h3>
        </div>
        <ProgressRing value={progress} size={52} stroke={5} color="var(--c)" aria-label={`${goal.title} progress`}>
          <span className="text-[12px] font-semibold tabular">{Math.round(progress * 100)}%</span>
        </ProgressRing>
      </div>
      <div className="mt-auto flex items-center justify-between gap-2 text-[13px]">
        <span className="text-ink-2">
          {goal.progress_type === "numeric" && goal.target_value !== null
            ? `${formatGoalValue(goal.current_value, "")} of ${formatGoalValue(goal.target_value, goal.unit)}`
            : milestones.length
              ? `${done} of ${plural(milestones.length, "milestone")}`
              : "No milestones yet"}
        </span>
        {deadline ? (
          <span className={cn("inline-flex items-center gap-1 font-medium", deadline.tone === "danger" ? "text-danger" : deadline.tone === "warning" ? "text-warning" : "text-ink-3")}>
            <CalendarClock className="size-3.5" />
            {deadline.text}
          </span>
        ) : goal.status === "completed" ? (
          <span className="font-medium text-success">Completed</span>
        ) : null}
      </div>
    </Link>
  );
}

export function GoalsScreen() {
  const today = useToday();
  const router = useRouter();
  const goals = useGoals();
  const milestones = useMilestones();
  const [status, setStatus] = useState<GoalStatus>("active");
  const [creating, setCreating] = useState(false);

  const byGoal = useMemo(() => groupBy(milestones.data ?? [], (m) => m.goal_id), [milestones.data]);
  const all = goals.data ?? [];
  const visible = all.filter((g) => g.status === status);
  const counts = { active: 0, completed: 0, archived: 0 };
  for (const g of all) counts[g.status]++;

  return (
    <Page>
      <PageHeader
        title="Goals"
        description={counts.active ? `${counts.active} active, ${counts.completed} reached` : "Big things, broken into steps."}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus /> New goal
          </Button>
        }
      />
      {all.length > 0 ? (
        <Segmented
          className="mb-5"
          aria-label="Goal status"
          value={status}
          onChange={setStatus}
          options={[
            { value: "active", label: `Active ${counts.active || ""}`.trim() },
            { value: "completed", label: `Reached ${counts.completed || ""}`.trim() },
            { value: "archived", label: "Archived" },
          ]}
        />
      ) : null}

      {goals.isError ? (
        <ErrorState message="Your goals could not be loaded." onRetry={() => goals.refetch()} />
      ) : goals.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-40 rounded-panel" />
          ))}
        </div>
      ) : all.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={Target}
            title="Set a goal worth working toward"
            description="Track it with milestones (steps you tick off) or a number (pages read, money saved, km run). Link tasks and habits to it and the progress shows up here."
            action={
              <Button onClick={() => setCreating(true)}>
                <Plus /> Create a goal
              </Button>
            }
          />
        </div>
      ) : visible.length === 0 ? (
        <p className="rounded-panel border border-dashed border-line px-6 py-12 text-center text-sm text-ink-2">
          {status === "completed" ? "No goals reached yet. The first one is the best one." : status === "archived" ? "Nothing archived." : "No active goals. Create one or reopen a reached goal."}
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((g) => (
            <GoalCard key={g.id} goal={g} milestones={byGoal.get(g.id) ?? []} today={today} />
          ))}
        </div>
      )}
      <GoalDialog open={creating} onOpenChange={setCreating} onCreated={(g) => router.push(`/goals/${g.id}`)} />
    </Page>
  );
}
