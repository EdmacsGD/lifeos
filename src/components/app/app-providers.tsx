"use client";

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { useState, type ReactNode } from "react";
import { ConfirmProvider } from "@/components/ui/confirm";
import { TooltipProvider } from "@/components/ui/misc";
import type { UserSettings } from "@/lib/database.types";
import { AccentSync, SessionProvider, TimeZoneSync, type SessionUser } from "./session";

function makeClient() {
  return new QueryClient({
    queryCache: new QueryCache(),
    mutationCache: new MutationCache(),
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 10 * 60_000,
        refetchOnWindowFocus: true,
        retry: (count, error) => {
          const code = (error as { code?: string }).code;
          // Permission and validation errors will not fix themselves on retry.
          if (code && /^(42|23|22|PGRST)/.test(code)) return false;
          return count < 2;
        },
      },
      mutations: { retry: 0 },
    },
  });
}

export function AppProviders({
  user,
  settings,
  children,
}: {
  user: SessionUser;
  settings: UserSettings;
  children: ReactNode;
}) {
  const [client] = useState(makeClient);
  return (
    <QueryClientProvider client={client}>
      <SessionProvider user={user} initialSettings={settings}>
        <MotionConfig reducedMotion="user">
          <TooltipProvider>
            <ConfirmProvider>
              <AccentSync />
              <TimeZoneSync />
              {children}
            </ConfirmProvider>
          </TooltipProvider>
        </MotionConfig>
      </SessionProvider>
    </QueryClientProvider>
  );
}
