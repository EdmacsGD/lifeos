import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/app/logo";
import { AuthArt } from "@/components/auth/auth-art";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <AuthArt />
      <main className="flex flex-col px-5 py-8 sm:px-10">
        <Link href="/" className="mb-10 self-start lg:hidden" aria-label="LIFEOS home">
          <Logo />
        </Link>
        <div className="m-auto w-full max-w-[380px]">{children}</div>
      </main>
    </div>
  );
}
