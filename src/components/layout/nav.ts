import {
  Baby, CalendarDays, Flame, GraduationCap, LayoutDashboard, ListTodo, NotebookPen, Settings, Sparkles, Target, Timer, Wallet,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; description: string };

/** Grouped by how often people reach for them; the groups are separated by a divider. */
export const NAV_GROUPS: NavItem[][] = [
  [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, description: "Your day at a glance" },
    { href: "/assistant", label: "Assistant", icon: Sparkles, description: "Ask and act on your data" },
  ],
  [
    { href: "/tasks", label: "Tasks", icon: ListTodo, description: "To-dos, lists and subtasks" },
    { href: "/calendar", label: "Calendar", icon: CalendarDays, description: "Events and schedule" },
    { href: "/goals", label: "Goals", icon: Target, description: "Long-term progress" },
  ],
  [
    { href: "/habits", label: "Habits", icon: Flame, description: "Daily routines and streaks" },
    { href: "/focus", label: "Focus", icon: Timer, description: "Pomodoro timer" },
    { href: "/study", label: "Study", icon: GraduationCap, description: "Subjects, deadlines, sessions" },
  ],
  [
    { href: "/notes", label: "Notes", icon: NotebookPen, description: "Rich-text notes" },
    { href: "/expenses", label: "Expenses", icon: Wallet, description: "Spending and budgets" },
    { href: "/shared", label: "Child costs", icon: Baby, description: "Shared with the other parent" },
  ],
];

export const NAV_ITEMS = NAV_GROUPS.flat();

export const SETTINGS_ITEM: NavItem = { href: "/settings", label: "Settings", icon: Settings, description: "Account and preferences" };

export function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function pageTitle(pathname: string) {
  if (pathname.startsWith("/search")) return "Search";
  return [...NAV_ITEMS, SETTINGS_ITEM].find((item) => isActive(pathname, item.href))?.label ?? "LIFEOS";
}
