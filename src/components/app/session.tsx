"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import type { UserSettings } from "@/lib/database.types";
import { getSupabase } from "@/lib/supabase/client";
import { optimistic, toastError, unwrap } from "@/lib/queries/core";
import { qk } from "@/lib/queries/keys";

export type SessionUser = { id: string; email: string };

const SessionContext = createContext<SessionUser | null>(null);

export function SessionProvider({
  user,
  initialSettings,
  children,
}: {
  user: SessionUser;
  initialSettings: UserSettings;
  children: ReactNode;
}) {
  const qc = useQueryClient();
  // Seed the cache once with the settings the server already loaded.
  useState(() => qc.setQueryData(qk.settings, initialSettings));
  return <SessionContext.Provider value={user}>{children}</SessionContext.Provider>;
}

export function useUser(): SessionUser {
  const user = useContext(SessionContext);
  if (!user) throw new Error("useUser must be used inside <SessionProvider>");
  return user;
}

export function useSettings(): UserSettings {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: qk.settings,
    queryFn: async () =>
      unwrap(await getSupabase().from("user_settings").select("*").single()) as UserSettings,
    initialData: () => qc.getQueryData<UserSettings>(qk.settings),
    staleTime: 5 * 60_000,
  });
  if (!data) throw new Error("Settings are not loaded yet");
  return data;
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  const user = useContext(SessionContext);
  return useMutation({
    mutationFn: async (patch: Partial<UserSettings>) =>
      unwrap(
        await getSupabase().from("user_settings").update(patch).eq("user_id", user!.id).select("*").single(),
      ) as UserSettings,
    onMutate: (patch) => optimistic<UserSettings>(qc, qk.settings, (old) => ({ ...old, ...patch })),
    onError: (error, _patch, rollback) => {
      rollback?.();
      toastError(error, "Could not save settings.");
    },
    onSuccess: (data) => qc.setQueryData(qk.settings, data),
  });
}

/** Applies the user's accent color to <html> and remembers it for the next page load. */
export function AccentSync() {
  const { accent } = useSettings();
  useEffect(() => {
    if (accent === "cobalt") delete document.documentElement.dataset.accent;
    else document.documentElement.dataset.accent = accent;
    try {
      localStorage.setItem("lifeos-accent", accent);
    } catch {
      // Storage can be unavailable (private mode). The accent still applies for this visit.
    }
  }, [accent]);
  return null;
}

/** Saves the browser's time zone the first time, so the assistant knows the user's "today". */
export function TimeZoneSync() {
  const settings = useSettings();
  const update = useUpdateSettings();
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone && settings.time_zone === "UTC" && zone !== "UTC" && !update.isPending) {
      update.mutate(
        { time_zone: zone },
        { onSuccess: () => toast.message(`Time zone set to ${zone}`, { description: "Change it any time in Settings." }) },
      );
    }
    // Only on first load: the user may set UTC on purpose later.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
