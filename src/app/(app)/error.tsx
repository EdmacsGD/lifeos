"use client";

import { RotateCcw } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto flex max-w-md flex-col items-start gap-4 px-6 py-24">
      <h1 className="font-display text-2xl font-semibold tracking-[-0.02em]">This screen hit a problem</h1>
      <p className="text-sm leading-relaxed text-ink-2">
        Your data is safe: nothing was lost. Try again, and if it keeps happening, reload the page.
        {error.digest ? <span className="mt-2 block text-[12px] text-ink-3">Reference: {error.digest}</span> : null}
      </p>
      <Button onClick={reset}>
        <RotateCcw /> Try again
      </Button>
    </div>
  );
}
