import type { Goal, GoalMilestone } from "@/lib/database.types";
import { clamp } from "@/lib/utils";

/** Progress from 0 to 1. Numeric goals may count down (start 80, target 75). */
export function goalProgress(
  goal: Pick<Goal, "progress_type" | "start_value" | "current_value" | "target_value" | "status">,
  milestones: readonly Pick<GoalMilestone, "completed_at">[] = [],
): number {
  if (goal.progress_type === "numeric") {
    if (goal.target_value === null || goal.target_value === goal.start_value) return 0;
    return clamp((goal.current_value - goal.start_value) / (goal.target_value - goal.start_value), 0, 1);
  }
  if (milestones.length === 0) return goal.status === "completed" ? 1 : 0;
  return milestones.filter((m) => m.completed_at).length / milestones.length;
}

export function formatGoalValue(value: number, unit: string) {
  const n = Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  return unit ? `${n} ${unit}` : n;
}

export const GOAL_CATEGORY_LABELS: Record<Goal["category"], string> = {
  personal: "Personal",
  health: "Health",
  learning: "Learning",
  career: "Career",
  finance: "Money",
  creative: "Creative",
  other: "Other",
};
