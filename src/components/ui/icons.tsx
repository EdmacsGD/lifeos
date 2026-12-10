import {
  Apple, Banknote, Bed, Bike, Book, BookOpen, Brain, Briefcase, Bus, Calculator, Camera, Car, Check,
  Code, Coffee, Coins, CreditCard, Droplets, Dumbbell, Film, FlaskConical, Footprints, Gamepad2, Gift,
  Globe, GraduationCap, Guitar, Heart, HeartPulse, House, Languages, Leaf, Lightbulb,
  Moon, Mountain, Music, Palette, PenLine, PiggyBank, Pill, Plane, Receipt, Rocket, Shirt,
  ShoppingBag, ShoppingBasket, Smartphone, Smile, Sparkles, Star, Sun, Tag, Trophy, Tv, Utensils,
  Wallet, Waves, Wifi, Zap, type LucideIcon, type LucideProps,
} from "lucide-react";
import { createElement } from "react";

/** Icons a user can pick for habits. Stored by name in habits.icon. */
export const HABIT_ICONS: Record<string, LucideIcon> = {
  check: Check,
  droplets: Droplets,
  dumbbell: Dumbbell,
  footprints: Footprints,
  bike: Bike,
  "heart-pulse": HeartPulse,
  bed: Bed,
  apple: Apple,
  leaf: Leaf,
  pill: Pill,
  "book-open": BookOpen,
  "pen-line": PenLine,
  languages: Languages,
  brain: Brain,
  code: Code,
  music: Music,
  guitar: Guitar,
  palette: Palette,
  camera: Camera,
  coffee: Coffee,
  sun: Sun,
  moon: Moon,
  smile: Smile,
  sparkles: Sparkles,
  "piggy-bank": PiggyBank,
  house: House,
  smartphone: Smartphone,
  gamepad: Gamepad2,
  mountain: Mountain,
  waves: Waves,
  star: Star,
  trophy: Trophy,
};

/** Icons for expense and income categories. Stored by name in expense_categories.icon. */
export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  utensils: Utensils,
  "shopping-basket": ShoppingBasket,
  bus: Bus,
  car: Car,
  plane: Plane,
  "shopping-bag": ShoppingBag,
  shirt: Shirt,
  gamepad: Gamepad2,
  film: Film,
  tv: Tv,
  music: Music,
  receipt: Receipt,
  wifi: Wifi,
  smartphone: Smartphone,
  zap: Zap,
  house: House,
  "heart-pulse": HeartPulse,
  dumbbell: Dumbbell,
  "graduation-cap": GraduationCap,
  book: Book,
  calculator: Calculator,
  "flask-conical": FlaskConical,
  gift: Gift,
  heart: Heart,
  coffee: Coffee,
  globe: Globe,
  lightbulb: Lightbulb,
  rocket: Rocket,
  tag: Tag,
  briefcase: Briefcase,
  wallet: Wallet,
  coins: Coins,
  banknote: Banknote,
  "credit-card": CreditCard,
  "piggy-bank": PiggyBank,
};

/** Renders a habit icon by name. A component (not a lookup in render) keeps React's rules happy. */
export function HabitIcon({ name, ...props }: { name: string } & LucideProps) {
  return createElement(HABIT_ICONS[name] ?? Check, props);
}

export function CategoryIcon({ name, ...props }: { name: string | null | undefined } & LucideProps) {
  return createElement((name && CATEGORY_ICONS[name]) || Tag, props);
}

export function habitIcon(name: string): LucideIcon {
  return HABIT_ICONS[name] ?? Check;
}

export function categoryIcon(name: string | null | undefined): LucideIcon {
  return (name && CATEGORY_ICONS[name]) || Tag;
}

export function IconPicker({
  icons,
  value,
  onChange,
  color,
}: {
  icons: Record<string, LucideIcon>;
  value: string;
  onChange: (name: string) => void;
  color?: React.CSSProperties;
}) {
  return (
    <div role="radiogroup" aria-label="Icon" className="grid grid-cols-8 gap-1.5" style={color}>
      {Object.entries(icons).map(([name, icon]) => (
        <button
          key={name}
          type="button"
          role="radio"
          aria-checked={value === name}
          aria-label={name}
          onClick={() => onChange(name)}
          className={
            value === name
              ? "inline-flex aspect-square items-center justify-center rounded-[10px] tint ring-2 ring-[var(--c,var(--accent))]"
              : "inline-flex aspect-square items-center justify-center rounded-[10px] text-ink-2 hover:bg-surface-2"
          }
        >
          {createElement(icon, { className: "size-[18px]" })}
        </button>
      ))}
    </div>
  );
}
