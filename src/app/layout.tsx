import "@fontsource-variable/instrument-sans/wght.css";
import "@fontsource-variable/bricolage-grotesque/opsz.css";
import "./globals.css";

import type { Metadata, Viewport } from "next";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/app/toaster";

export const metadata: Metadata = {
  title: { default: "LIFEOS", template: "%s | LIFEOS" },
  description: "Tasks, calendar, habits, notes, study plans, money, focus and goals in one place, with an assistant that can act on all of it.",
  applicationName: "LIFEOS",
  appleWebApp: { capable: true, title: "LIFEOS", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f4f6" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0d12" },
  ],
};

// Applies the saved accent before first paint, so the page never flashes the default color.
const accentScript = `try{var a=localStorage.getItem("lifeos-accent");if(a&&a!=="cobalt")document.documentElement.dataset.accent=a}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: accentScript }} />
      </head>
      <body className="min-h-dvh">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
