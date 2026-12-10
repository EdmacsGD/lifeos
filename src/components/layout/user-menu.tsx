"use client";

import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Monitor, Moon, Settings, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useSettings, useUser } from "@/components/app/session";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { errorMessage } from "@/lib/errors";
import { getSupabase } from "@/lib/supabase/client";
import { useTimer } from "@/stores/timer";

export function useDisplayName() {
  const { display_name } = useSettings();
  const { email } = useUser();
  return display_name.trim() || email.split("@")[0] || "You";
}

export function useSignOut() {
  const qc = useQueryClient();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const signOut = async () => {
    setPending(true);
    const { error } = await getSupabase().auth.signOut();
    if (error) {
      setPending(false);
      toast.error(errorMessage(error, "Could not sign out."));
      return;
    }
    // A running timer belongs to this account; never let it log into the next one.
    useTimer.getState().reset();
    try {
      localStorage.removeItem("lifeos-timer");
    } catch {}
    qc.clear();
    router.replace("/login");
    router.refresh();
  };
  return { signOut, pending };
}

export function UserMenu({ children, side = "bottom" }: { children: ReactNode; side?: "top" | "bottom" }) {
  const name = useDisplayName();
  const { email } = useUser();
  const { setTheme } = useTheme();
  const { signOut } = useSignOut();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent side={side} align={side === "top" ? "start" : "end"} className="w-60">
        <div className="px-2.5 py-2">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p className="truncate text-[12px] text-ink-3">{email}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings">
            <Settings /> Settings
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTheme("light")}>
          <Sun /> Light theme
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTheme("dark")}>
          <Moon /> Dark theme
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTheme("system")}>
          <Monitor /> Match system
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
