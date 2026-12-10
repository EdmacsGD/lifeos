import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  // Without Supabase settings the app shows a setup screen instead of crashing.
  if (!isSupabaseConfigured) return NextResponse.next({ request });
  return updateSession(request);
}

export const config = {
  matcher: [
    {
      // Skip static files and images. Everything else refreshes the session.
      source: "/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|manifest.webmanifest|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)",
      // Prefetches skip the proxy too. Answering a segment prefetch with a redirect
      // (for example /login after signing in) makes the router ask the target page
      // for a segment it does not have, which ends in a 404. Prefetched shells hold
      // no user data, and the real navigation still passes through here.
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
