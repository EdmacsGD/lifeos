import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/server";
import { publicOrigin } from "../callback/route";

/**
 * For custom email templates that link to /auth/confirm?token_hash=...&type=...
 * Unlike the code flow, this also works when the link is opened on another device.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const origin = publicOrigin(request, url);
  const next = safeNext(url.searchParams.get("next"), type === "recovery" ? "/reset-password" : "/dashboard");

  if (tokenHash && type) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(`${origin}${next}`);
    return NextResponse.redirect(`${origin}/auth/error?reason=${encodeURIComponent(error.message)}`);
  }
  return NextResponse.redirect(`${origin}/auth/error?reason=missing_token`);
}
