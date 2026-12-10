/** Turns Supabase, PostgREST, fetch and validation errors into short, actionable messages. */
export function errorMessage(error: unknown, fallback = "Something went wrong. Try again."): string {
  if (!error) return fallback;
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "You are offline. Check your connection and try again.";
  }
  const e = error as { code?: string; message?: string; status?: number; name?: string };
  switch (e.code) {
    case "23505":
      return "That already exists.";
    case "23503":
      return "A linked item no longer exists. Refresh and try again.";
    case "23514":
      return "Some values are out of range. Check the form and try again.";
    case "22001":
      return "One of the fields is too long.";
    case "42501":
      return "You do not have access to that. Sign in again if this keeps happening.";
    case "PGRST116":
      return "That item no longer exists.";
    case "PGRST301":
    case "PGRST303":
      return "Your session expired. Sign in again.";
  }
  if (e.name === "AbortError") return "The request was cancelled.";
  const message = typeof e.message === "string" ? e.message : "";
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return "Could not reach the server. Check your connection and try again.";
  }
  if (message && message.length < 160 && !/^[A-Z0-9]{5}$/.test(message)) return message;
  return fallback;
}
