"use client";

import { Suspense, use, type ReactNode } from "react";
import { browser } from "react-dom";

function BrowserGate({ children }: { children: ReactNode }) {
  // Suspends during server rendering, so the content renders only in the browser.
  use(browser("Uses the viewer's local time zone and browser-side data."));
  return children;
}

/**
 * Renders children only in the browser. Module screens depend on the user's clock
 * and on data fetched in the browser, so rendering them on the server would only
 * produce mismatches. The fallback (a skeleton) is what the server sends.
 */
export function ClientOnly({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  return (
    <Suspense fallback={fallback}>
      <BrowserGate>{children}</BrowserGate>
    </Suspense>
  );
}
