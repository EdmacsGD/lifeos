"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  LocateFixed,
  MapPin,
  Moon,
  Search,
  Sun,
  Wind,
  type LucideIcon,
} from "lucide-react";
import { createElement, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/menu";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { degrees, describeWeather, fetchWeather, searchPlaces, type Place, type WeatherKind } from "@/lib/weather";

const PLACE_KEY = "lifeos-weather-place";

function weatherIcon(kind: WeatherKind, isDay: boolean): LucideIcon {
  switch (kind) {
    case "clear":
      return isDay ? Sun : Moon;
    case "partly":
      return isDay ? CloudSun : CloudMoon;
    case "fog":
      return CloudFog;
    case "drizzle":
      return CloudDrizzle;
    case "rain":
      return CloudRain;
    case "snow":
      return CloudSnow;
    case "thunder":
      return CloudLightning;
    default:
      return Cloud;
  }
}

function WeatherIcon({ kind, isDay = true, className, label }: { kind: WeatherKind; isDay?: boolean; className?: string; label?: string }) {
  return createElement(weatherIcon(kind, isDay), { className, style: { color: KIND_COLOR[kind] }, "aria-label": label, "aria-hidden": label ? undefined : true });
}

/** Icon tint per kind of weather, from the app's color palette. */
const KIND_COLOR: Record<WeatherKind, string> = {
  clear: "var(--c-amber)",
  partly: "var(--c-amber)",
  cloudy: "var(--c-slate)",
  fog: "var(--c-slate)",
  drizzle: "var(--c-sky)",
  rain: "var(--c-blue)",
  snow: "var(--c-sky)",
  thunder: "var(--c-violet)",
};

function readPlace(): Place | null {
  try {
    const raw = localStorage.getItem(PLACE_KEY);
    const p = raw ? (JSON.parse(raw) as Place) : null;
    return p && Number.isFinite(p.lat) && Number.isFinite(p.lon) ? p : null;
  } catch {
    return null;
  }
}

function savePlace(place: Place) {
  try {
    localStorage.setItem(PLACE_KEY, JSON.stringify(place));
  } catch {
    // Storage can be blocked (private mode). The place then lasts for this visit only.
  }
}

/**
 * Current weather as a button on the dashboard. Clicking it shows the next hours
 * and lets you change the place. No page of its own.
 */
export function WeatherButton() {
  const [place, setPlace] = useState<Place | null>(readPlace);
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);

  const weather = useQuery({
    queryKey: ["weather", place?.lat, place?.lon],
    enabled: Boolean(place),
    queryFn: ({ signal }) => fetchWeather(place!, signal),
    staleTime: 10 * 60_000,
    refetchInterval: 15 * 60_000,
    retry: 1,
  });

  const choose = (p: Place) => {
    savePlace(p);
    setPlace(p);
    setPicking(false);
  };

  const w = weather.data;
  const info = w ? describeWeather(w.code) : null;

  let label: string;
  if (!place) label = "Show weather";
  else if (weather.isPending) label = "Loading weather";
  else if (weather.isError || !w || !info) label = "Weather unavailable";
  else label = `${info.label}, ${degrees(w.temperature)}`;

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setPicking(false);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={place ? `${label} in ${place.name}. Show details` : label}
          className="flex h-11 shrink-0 items-center gap-2.5 rounded-full border border-line bg-surface pl-3 pr-4 shadow-soft transition-colors hover:border-line-strong focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-accent/25"
        >
          {place && weather.isPending ? (
            <Spinner className="size-5" />
          ) : info && w ? (
            <WeatherIcon kind={info.kind} isDay={w.isDay} className="size-5" />
          ) : (
            <Cloud className="size-5 text-ink-3" />
          )}
          {w && info ? (
            <span className="flex items-baseline gap-1.5">
              <span className="text-[15px] font-semibold tabular">{degrees(w.temperature)}</span>
              <span className="text-sm text-ink-2">{info.label}</span>
            </span>
          ) : (
            <span className="text-sm text-ink-2">{label}</span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,340px)] p-4">
        {!place || picking ? (
          <PlacePicker onPick={choose} onCancel={place ? () => setPicking(false) : undefined} />
        ) : weather.isError ? (
          <div className="space-y-3 text-sm">
            <p className="text-ink-2">The weather couldn&apos;t be loaded. Check your connection and try again.</p>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => void weather.refetch()}>
                Try again
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setPicking(true)}>
                Change place
              </Button>
            </div>
          </div>
        ) : w && info ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <WeatherIcon kind={info.kind} isDay={w.isDay} className="mt-1 size-9" />
              <div className="min-w-0 flex-1">
                <p className="font-display text-[32px] font-semibold leading-none tabular">{degrees(w.temperature)}</p>
                <p className="mt-1 text-sm font-medium">{info.label}</p>
                <p className="flex items-center gap-1 truncate text-[12px] text-ink-3">
                  <MapPin className="size-3 shrink-0" /> {place.name}
                </p>
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">
              <dt className="text-ink-3">Feels like</dt>
              <dd className="text-right tabular">{degrees(w.feelsLike)}</dd>
              <dt className="text-ink-3">Today</dt>
              <dd className="text-right tabular">
                {degrees(w.low)} to {degrees(w.high)}
              </dd>
              {w.rainChance !== null ? (
                <>
                  <dt className="text-ink-3">Chance of rain</dt>
                  <dd className="text-right tabular">{w.rainChance}%</dd>
                </>
              ) : null}
              <dt className="flex items-center gap-1 text-ink-3">
                <Wind className="size-3.5" /> Wind
              </dt>
              <dd className="text-right tabular">{Math.round(w.wind)} m/s</dd>
            </dl>
            <ol className="grid grid-cols-6 gap-1 border-t border-line pt-3" aria-label="Next hours">
              {w.hours.map((h, i) => {
                const hi = describeWeather(h.code);
                return (
                  <li key={h.time} className="flex flex-col items-center gap-1 text-center" title={hi.label}>
                    <span className="text-[11px] text-ink-3 tabular">{i === 0 ? "Now" : h.time}</span>
                    <WeatherIcon kind={hi.kind} className="size-4" label={hi.label} />
                    <span className="text-[12px] font-medium tabular">{degrees(h.temperature)}</span>
                    <span className={cn("text-[10px] tabular", (h.rainChance ?? 0) >= 40 ? "font-medium" : "text-ink-3")} style={(h.rainChance ?? 0) >= 40 ? { color: "var(--c-blue)" } : undefined}>
                      {h.rainChance !== null ? `${h.rainChance}%` : ""}
                    </span>
                  </li>
                );
              })}
            </ol>
            <div className="flex items-center justify-between border-t border-line pt-3">
              <Button size="sm" variant="ghost" className="-ml-2" onClick={() => setPicking(true)}>
                <MapPin /> Change place
              </Button>
              <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="text-[11px] text-ink-3 hover:text-ink">
                Weather data by Open-Meteo.com
              </a>
            </div>
          </div>
        ) : (
          <div className="flex justify-center py-6">
            <Spinner />
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function PlacePicker({ onPick, onCancel }: { onPick: (p: Place) => void; onCancel?: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState<"search" | "locate" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setBusy("search");
    setError(null);
    try {
      const found = await searchPlaces(query);
      setResults(found);
      if (!found.length) setError(`No place called "${query.trim()}" was found.`);
    } catch {
      setError("The place search isn't reachable right now.");
    } finally {
      setBusy(null);
    }
  };

  const locate = () => {
    if (!("geolocation" in navigator)) return setError("This browser can't share your location. Search for your town instead.");
    setBusy("locate");
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBusy(null);
        onPick({ name: "Your location", lat: pos.coords.latitude, lon: pos.coords.longitude });
      },
      () => {
        setBusy(null);
        setError("Location access was blocked. Search for your town instead.");
      },
      { timeout: 10_000, maximumAge: 30 * 60_000 },
    );
  };

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-semibold">Where are you?</p>
        <p className="text-[12px] text-ink-3">The place is saved in this browser only.</p>
      </div>
      <Button size="sm" variant="secondary" className="w-full" loading={busy === "locate"} onClick={locate}>
        <LocateFixed /> Use my location
      </Button>
      <form onSubmit={search} className="flex gap-2">
        <Input aria-label="Town or city" placeholder="Town or city, e.g. Oslo" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Button type="submit" size="icon" variant="outline" aria-label="Find place" loading={busy === "search"}>
          <Search />
        </Button>
      </form>
      {error ? <p className="text-[12px] text-danger">{error}</p> : null}
      {results?.length ? (
        <ul className="-mx-1 space-y-0.5">
          {results.map((p) => (
            <li key={`${p.lat},${p.lon}`}>
              <button type="button" onClick={() => onPick(p)} className="flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-sm hover:bg-surface-2">
                <MapPin className="size-3.5 shrink-0 text-ink-3" /> <span className="truncate">{p.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {onCancel ? (
        <Button size="sm" variant="ghost" className="-ml-2" onClick={onCancel}>
          Cancel
        </Button>
      ) : null}
    </div>
  );
}
