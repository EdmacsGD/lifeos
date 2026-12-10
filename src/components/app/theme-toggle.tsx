"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { Segmented } from "@/components/ui/segmented";

const subscribe = () => () => {};

export function ThemeSegmented() {
  const { theme, setTheme } = useTheme();
  // next-themes only knows the theme in the browser.
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return (
    <Segmented
      aria-label="Theme"
      value={mounted ? ((theme as "light" | "dark" | "system") ?? "system") : "system"}
      onChange={setTheme}
      options={[
        { value: "light", label: "Light", icon: <Sun /> },
        { value: "dark", label: "Dark", icon: <Moon /> },
        { value: "system", label: "System", icon: <Monitor /> },
      ]}
    />
  );
}
