import type { AuthError } from "@supabase/supabase-js";

/** Plain-language messages for the auth errors people actually hit. */
export function authErrorMessage(error: AuthError | Error | null | undefined): string {
  if (!error) return "";
  const code = (error as AuthError).code;
  switch (code) {
    case "invalid_credentials":
      return "Email or password is incorrect.";
    case "email_not_confirmed":
      return "Confirm your email first. The link is in your inbox.";
    case "user_already_exists":
    case "email_exists":
      return "An account with this email already exists. Sign in instead.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many attempts. Wait a minute, then try again.";
    case "weak_password":
      return error.message || "Choose a stronger password.";
    case "email_address_invalid":
      return "That email address is not valid.";
    case "signup_disabled":
      return "New sign-ups are turned off for this LIFEOS.";
    case "same_password":
      return "The new password must be different from the old one.";
    case "session_not_found":
    case "refresh_token_not_found":
      return "Your session expired. Request a new link.";
  }
  if (/failed to fetch|network/i.test(error.message)) return "Could not reach the server. Check your connection.";
  return error.message || "Something went wrong. Try again.";
}

/** Only allow redirects to paths inside this app ("/tasks"), never to other sites. */
export function safeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
