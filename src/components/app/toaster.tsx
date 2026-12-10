"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner } from "sonner";

export function Toaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Sonner
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      position="bottom-center"
      offset={{ bottom: 24 }}
      mobileOffset={{ bottom: 88 }}
      gap={8}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-[14px] !border !border-line !bg-surface !text-ink !shadow-pop !font-sans !text-sm !gap-2.5",
          description: "!text-ink-2",
          actionButton: "!bg-accent !text-accent-ink !rounded-[8px] !font-medium",
          cancelButton: "!bg-surface-2 !text-ink-2 !rounded-[8px]",
          error: "!text-danger [&_[data-icon]]:!text-danger",
          success: "[&_[data-icon]]:!text-success",
        },
      }}
    />
  );
}
