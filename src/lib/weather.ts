// Weather from Open-Meteo (free, no API key for non-commercial use). The browser
// calls it directly; the place is kept in localStorage, never on our server.

export type Place = { name: string; lat: number; lon: number };

export type WeatherKind = "clear" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "snow" | "thunder";

/** WMO weather codes as Open-Meteo returns them, in plain words. */
export function describeWeather(code: number): { kind: WeatherKind; label: string } {
  if (code === 0) return { kind: "clear", label: "Clear" };
  if (code === 1) return { kind: "clear", label: "Mostly clear" };
  if (code === 2) return { kind: "partly", label: "Partly cloudy" };
  if (code === 3) return { kind: "cloudy", label: "Cloudy" };
  if (code === 45 || code === 48) return { kind: "fog", label: "Foggy" };
  if (code >= 51 && code <= 55) return { kind: "drizzle", label: "Drizzling" };
  if (code === 56 || code === 57) return { kind: "drizzle", label: "Freezing drizzle" };
  if (code === 61 || code === 80) return { kind: "rain", label: "Light rain" };
  if (code === 63 || code === 81) return { kind: "rain", label: "Raining" };
  if (code === 65 || code === 82) return { kind: "rain", label: "Heavy rain" };
  if (code === 66 || code === 67) return { kind: "rain", label: "Freezing rain" };
  if (code === 71 || code === 85) return { kind: "snow", label: "Light snow" };
  if (code === 73 || code === 77) return { kind: "snow", label: "Snowing" };
  if (code === 75 || code === 86) return { kind: "snow", label: "Heavy snow" };
  if (code >= 95 && code <= 99) return { kind: "thunder", label: code === 95 ? "Thunderstorm" : "Thunderstorm with hail" };
  return { kind: "cloudy", label: "Unknown" };
}

export type Weather = {
  temperature: number;
  feelsLike: number;
  code: number;
  isDay: boolean;
  wind: number;
  high: number;
  low: number;
  rainChance: number | null;
  /** The next hours, starting with the current one. */
  hours: { time: string; temperature: number; code: number; rainChance: number | null }[];
};

type ForecastResponse = {
  current: { time: string; temperature_2m: number; apparent_temperature: number; weather_code: number; is_day: number; wind_speed_10m: number };
  hourly: { time: string[]; temperature_2m: number[]; weather_code: number[]; precipitation_probability?: (number | null)[] };
  daily: { temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max?: (number | null)[] };
};

export function forecastUrl({ lat, lon }: Pick<Place, "lat" | "lon">) {
  const p = new URLSearchParams({
    latitude: lat.toFixed(3),
    longitude: lon.toFixed(3),
    current: "temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m",
    hourly: "temperature_2m,weather_code,precipitation_probability",
    daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    timezone: "auto",
    forecast_days: "2",
    wind_speed_unit: "ms",
  });
  return `https://api.open-meteo.com/v1/forecast?${p}`;
}

/** Turns the API response into what the dashboard shows. Times stay in the place's local time. */
export function parseForecast(data: ForecastResponse, hoursAhead = 6): Weather {
  const c = data.current;
  const currentHour = c.time.slice(0, 13); // "2026-12-12T09"
  let start = data.hourly.time.findIndex((t) => t.slice(0, 13) === currentHour);
  if (start < 0) start = 0;
  // The first slot is "now": it shows the live reading so it always matches the button.
  const hours = data.hourly.time.slice(start, start + hoursAhead).map((time, i) => ({
    time: time.slice(11, 16),
    temperature: i === 0 ? c.temperature_2m : data.hourly.temperature_2m[start + i],
    code: i === 0 ? c.weather_code : data.hourly.weather_code[start + i],
    rainChance: data.hourly.precipitation_probability?.[start + i] ?? null,
  }));
  return {
    temperature: c.temperature_2m,
    feelsLike: c.apparent_temperature,
    code: c.weather_code,
    isDay: c.is_day === 1,
    wind: c.wind_speed_10m,
    high: data.daily.temperature_2m_max[0],
    low: data.daily.temperature_2m_min[0],
    rainChance: data.daily.precipitation_probability_max?.[0] ?? null,
    hours,
  };
}

export async function fetchWeather(place: Pick<Place, "lat" | "lon">, signal?: AbortSignal): Promise<Weather> {
  const res = await fetch(forecastUrl(place), { signal });
  if (!res.ok) throw new Error(`Weather service answered ${res.status}`);
  return parseForecast((await res.json()) as ForecastResponse);
}

type GeoResult = { name: string; latitude: number; longitude: number; country?: string; admin1?: string };

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const p = new URLSearchParams({ name: query.trim(), count: "5", language: "en" });
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${p}`, { signal });
  if (!res.ok) throw new Error(`Place search answered ${res.status}`);
  const data = (await res.json()) as { results?: GeoResult[] };
  return (data.results ?? []).map((r) => ({
    name: [r.name, r.country].filter(Boolean).join(", "),
    lat: r.latitude,
    lon: r.longitude,
  }));
}

/** Rounds to a whole degree and avoids "-0". */
export function degrees(value: number) {
  const n = Math.round(value);
  return `${n === 0 ? 0 : n}°`;
}
