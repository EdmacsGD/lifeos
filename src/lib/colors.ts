import type { CSSProperties } from "react";
import type { ColorName } from "@/lib/database.types";

export const COLOR_NAMES: readonly ColorName[] = [
  "slate",
  "red",
  "orange",
  "amber",
  "lime",
  "green",
  "teal",
  "sky",
  "blue",
  "indigo",
  "violet",
  "pink",
];

export function isColorName(value: unknown): value is ColorName {
  return typeof value === "string" && (COLOR_NAMES as readonly string[]).includes(value);
}

/** Sets the --c variable used by the tint / fill-c / text-c / stroke-c utilities. */
export function colorStyle(color: string | null | undefined): CSSProperties {
  const name = isColorName(color) ? color : "slate";
  return { "--c": `var(--c-${name})` } as CSSProperties;
}
