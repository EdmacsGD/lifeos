"use client";

import { Select as S } from "radix-ui";
import { Check, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { useFieldControl } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type SelectOption = { value: string; label: ReactNode; icon?: ReactNode; disabled?: boolean };

/** Radix select with the app's field styling. Use "__none" as a value for "no selection". */
export function Select({
  value,
  onValueChange,
  options,
  placeholder = "Select",
  className,
  id,
  "aria-label": ariaLabel,
  disabled,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  className?: string;
  id?: string;
  "aria-label"?: string;
  disabled?: boolean;
}) {
  const field = useFieldControl({ id, "aria-label": ariaLabel });
  return (
    <S.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <S.Trigger
        id={id}
        aria-label={ariaLabel}
        {...field}
        className={cn(
          "flex h-10 w-full items-center justify-between gap-2 rounded-control border border-line bg-surface-2/60 px-3 text-left text-[15px] text-ink outline-none transition-colors hover:border-line-strong focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/15 data-[placeholder]:text-ink-3 sm:text-sm [&>span]:flex [&>span]:min-w-0 [&>span]:items-center [&>span]:gap-2 [&>span]:truncate",
          className,
        )}
      >
        <S.Value placeholder={placeholder} />
        <S.Icon>
          <ChevronDown className="size-4 text-ink-3" />
        </S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content
          position="popper"
          sideOffset={6}
          className="z-[60] max-h-[min(360px,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[14px] border border-line bg-surface shadow-pop data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in"
        >
          <S.Viewport className="p-1">
            {options.map((o) => (
              <S.Item
                key={o.value}
                value={o.value}
                disabled={o.disabled}
                className="relative flex h-9 cursor-pointer select-none items-center gap-2 rounded-[9px] pl-2.5 pr-8 text-sm text-ink outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-2"
              >
                {o.icon}
                <S.ItemText>{o.label}</S.ItemText>
                <S.ItemIndicator className="absolute right-2.5">
                  <Check className="size-4 text-accent" />
                </S.ItemIndicator>
              </S.Item>
            ))}
          </S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  );
}
