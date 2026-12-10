"use client";

import { AlertDialog as A } from "radix-ui";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Button } from "./button";

type ConfirmOptions = {
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};

const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null);

/** const confirm = useConfirm(); if (await confirm({ title: "Delete note?" })) ... */
export function useConfirm() {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm must be used inside <ConfirmProvider>");
  return confirm;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback((next: ConfirmOptions) => {
    resolver.current?.(false);
    setOptions(next);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const close = (value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <A.Root open={options !== null} onOpenChange={(open) => !open && close(false)}>
        <A.Portal>
          <A.Overlay className="fixed inset-0 z-[80] bg-[var(--overlay)] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
          <A.Content className="fixed left-1/2 top-1/2 z-[80] w-[min(400px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-panel border border-line bg-surface p-5 shadow-pop data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in">
            <A.Title className="font-display text-[18px] font-semibold tracking-[-0.01em]">{options?.title}</A.Title>
            {options?.description ? (
              <A.Description className="mt-2 text-sm leading-relaxed text-ink-2">{options.description}</A.Description>
            ) : (
              <A.Description className="sr-only">{options?.title}</A.Description>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <A.Cancel asChild>
                <Button variant="ghost">{options?.cancelLabel ?? "Cancel"}</Button>
              </A.Cancel>
              <A.Action asChild>
                <Button variant={options?.destructive ? "danger" : "primary"} onClick={() => close(true)}>
                  {options?.confirmLabel ?? "Confirm"}
                </Button>
              </A.Action>
            </div>
          </A.Content>
        </A.Portal>
      </A.Root>
    </ConfirmContext.Provider>
  );
}
