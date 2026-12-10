"use client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "6rem 1.5rem", maxWidth: 480, margin: "0 auto" }}>
        <h1 style={{ fontSize: 24, marginBottom: 12 }}>LIFEOS could not start</h1>
        <p style={{ color: "#666", lineHeight: 1.6 }}>Something failed while loading the app. Your data is safe.</p>
        <button onClick={reset} style={{ marginTop: 16, padding: "10px 16px", borderRadius: 10, border: 0, background: "#3155f5", color: "white" }}>
          Try again
        </button>
      </body>
    </html>
  );
}
