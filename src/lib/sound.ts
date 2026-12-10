"use client";

let ctx: AudioContext | null = null;

/** Browsers only allow audio after a user gesture, so call this from a click. */
export function unlockAudio() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    ctx = null;
  }
}

/** A short chime generated with Web Audio, so no sound files are needed. */
export function playChime(kind: "focus-done" | "break-done") {
  if (!ctx) return;
  const notes = kind === "focus-done" ? [659.25, 783.99, 1046.5] : [1046.5, 783.99];
  const start = ctx.currentTime + 0.02;
  notes.forEach((freq, i) => {
    const osc = ctx!.createOscillator();
    const gain = ctx!.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const t = start + i * 0.17;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    osc.connect(gain).connect(ctx!.destination);
    osc.start(t);
    osc.stop(t + 1.2);
  });
}
