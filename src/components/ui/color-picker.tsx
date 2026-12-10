"use client";

import { Check } from "lucide-react";
import type { ColorName } from "@/lib/database.types";
import { COLOR_NAMES, colorStyle } from "@/lib/colors";
import { cn } from "@/lib/utils";

export function ColorPicker({
  value,
  onChange,
  label = "Color",
}: {
  value: ColorName;
  onChange: (color: ColorName) => void;
  label?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {COLOR_NAMES.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          onClick={() => onChange(c)}
          style={colorStyle(c)}
          className={cn(
            "inline-flex size-8 items-center justify-center rounded-full fill-c transition-transform hover:scale-110",
            value === c && "ring-2 ring-[var(--c)] ring-offset-2 ring-offset-surface",
          )}
        >
          {value === c ? <Check className="size-4 text-white" strokeWidth={3} /> : null}
        </button>
      ))}
    </div>
  );
}
