import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/server";

/** Email links (sign-up confirmation, password reset) land here with a one-time code. */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));
  const origin = publicOrigin(request, url);

  const linkError = url.searchParams.get("error_description");
  if (linkError) return NextResponse.redirect(`${origin}/auth/error?reason=${encodeURIComponent(linkError)}`);

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
    return NextResponse.redirect(`${origin}/auth/error?reason=${encodeURIComponent(error.message)}`);
  }
  return NextResponse.redirect(`${origin}/auth/error?reason=missing_code`);
}

/** Behind a proxy (like Vercel), x-forwarded-host is the address the user actually opened. */
export function publicOrigin(request: NextRequest, url: URL) {
  const forwardedHost = request.headers.get("x-forwarded-host");
  if (forwardedHost && process.env.NODE_ENV === "production") {
    const proto = request.headers.get("x-forwarded-proto") ?? "https";
    return `${proto}://${forwardedHost}`;
  }
  return url.origin;
}
