import { isSplashSoundEnabled } from "../../data/preferencesStore";

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx || sharedCtx.state === "closed") {
    sharedCtx = new Ctor();
  }
  return sharedCtx;
}

/**
 * Call inside a user gesture (Start, Resume, Preview) so browsers unlock the
 * shared AudioContext before a phase ends 25 minutes later.
 */
export function unlockAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === "suspended") {
      void ctx.resume().catch(() => {
        // Autoplay policy or audio hardware unavailable.
      });
    }
  } catch {
    // Ignore audio errors.
  }
}

/**
 * Plays a gentle 3-note chime and returns a `stop()` handle that silences any
 * scheduled repeats immediately (e.g. when the user skips the splash screen).
 */
export function playChime(options: {
  descending?: boolean;
  repeats?: number;
  respectPreference?: boolean;
} = {}): () => void {
  const { descending = false, repeats = 5, respectPreference = true } = options;
  if (respectPreference && !isSplashSoundEnabled()) return () => {};

  const activeOscillators: OscillatorNode[] = [];
  const activeGains: GainNode[] = [];

  try {
    const ctx = getAudioContext();
    if (!ctx) return () => {};
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {
        // Ignore if still blocked.
      });
    }

    const baseNotes = [523.25, 659.25, 783.99]; // C5, E5, G5
    const notes = descending ? [...baseNotes].reverse() : baseNotes;
    const chimeDuration = notes.length * 0.15 + 0.35;
    const gap = 0.5;
    const baseTime = ctx.currentTime + 0.02;

    for (let r = 0; r < repeats; r++) {
      const offset = r * (chimeDuration + gap);
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        const t = baseTime + offset + i * 0.15;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.22, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.36);
        activeOscillators.push(osc);
        activeGains.push(gain);
      });
    }
  } catch {
    // Audio not available.
  }

  return () => {
    const ctx = sharedCtx;
    const now = ctx?.currentTime ?? 0;
    for (const gain of activeGains) {
      try {
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(0.0001, now);
      } catch {
        // Already disconnected.
      }
    }
    for (const osc of activeOscillators) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Already stopped.
      }
    }
  };
}
