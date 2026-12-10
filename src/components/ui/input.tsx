"use client";

import { createContext, useContext, useId, useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const fieldBase =
  "w-full rounded-control border border-line bg-surface-2/60 px-3 text-[15px] text-ink outline-none transition-[border-color,background-color,box-shadow] duration-150 placeholder:text-ink-3 hover:border-line-strong focus:border-accent focus:bg-surface focus:ring-3 focus:ring-accent/15 disabled:opacity-60 aria-[invalid=true]:border-danger sm:text-sm";

type FieldContextValue = { id: string; labelId?: string; describedBy?: string; invalid: boolean };
const FieldContext = createContext<FieldContextValue | null>(null);

type ControlProps = { id?: string; "aria-label"?: string; "aria-describedby"?: string; "aria-invalid"?: ComponentProps<"input">["aria-invalid"] };

/**
 * Connects a control to the Field around it: the label points at it, and the hint or
 * error describes it. A control with its own aria-label names itself, so it is left
 * alone (a Field can hold two of those, such as start and end time).
 */
export function useFieldControl(props: ControlProps) {
  const ctx = useContext(FieldContext);
  if (!ctx || props["aria-label"]) return {};
  return {
    id: props.id ?? ctx.id,
    "aria-describedby": props["aria-describedby"] ?? ctx.describedBy,
    "aria-invalid": props["aria-invalid"] ?? (ctx.invalid || undefined),
  };
}

/** The id of the surrounding Field's label, for groups (radiogroups) that a <label> cannot point at. */
export function useFieldLabelId() {
  return useContext(FieldContext)?.labelId;
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  const field = useFieldControl(props);
  return <input className={cn(fieldBase, "h-10", className)} {...props} {...field} />;
}

export function Textarea({
  className,
  autoGrow,
  value,
  ...props
}: ComponentProps<"textarea"> & { autoGrow?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const field = useFieldControl(props);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!autoGrow || !el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [autoGrow, value]);
  return (
    <textarea
      ref={ref}
      value={value}
      className={cn(fieldBase, "min-h-20 resize-y py-2.5 leading-relaxed", autoGrow && "resize-none overflow-hidden", className)}
      {...props}
      {...field}
    />
  );
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cn("text-[13px] font-medium text-ink-2", className)} {...props} />;
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
  className,
}: {
  label?: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
}) {
  const autoId = useId();
  const id = htmlFor ?? autoId;
  const labelId = label ? `${id}-label` : undefined;
  const noteId = error || hint ? `${id}-note` : undefined;
  return (
    <FieldContext.Provider value={{ id, labelId, describedBy: noteId, invalid: Boolean(error) }}>
      <div className={cn("flex flex-col gap-1.5", className)}>
        {label ? (
          <Label id={labelId} htmlFor={id}>
            {label}
          </Label>
        ) : null}
        {children}
        {error ? (
          <p id={noteId} role="alert" className="text-[13px] text-danger">
            {error}
          </p>
        ) : hint ? (
          <p id={noteId} className="text-[13px] text-ink-3">
            {hint}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}

export const nativeSelectClass = cn(fieldBase, "h-10 appearance-none pr-8");
