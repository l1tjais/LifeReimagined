// Soft sounds for taps, switches and finished things.
// Every sound is made right here with the Web Audio API (no sound files), so they are ours to use.
// They are quiet on purpose: short, warm and low, like a soft wooden tap or a small bell.

export type SoundKind = 'tap' | 'tick' | 'on' | 'off' | 'open' | 'success' | 'ring' | 'win';

// When several things ask for a sound on the same press, the most meaningful one wins.
const PRIORITY: Record<SoundKind, number> = { tick: 0, tap: 1, open: 2, off: 3, on: 3, success: 4, ring: 5, win: 6 };

/**
 * When each note of a sound starts, in seconds from the moment it plays.
 * Vibrations (native.ts) and animations (ring bursts, the "done" pulse, switches) read these,
 * so what you see, hear and feel land on the same beat.
 */
export const CUES: Record<SoundKind, readonly number[]> = {
  tap: [0],
  tick: [0],
  on: [0, 0.055],
  off: [0, 0.055],
  open: [0],
  success: [0, 0.07, 0.14],
  ring: [0, 0.09, 0.18],
  win: [0, 0.08, 0.16, 0.24, 0.38],
};

let enabled = true;
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let pending: SoundKind | null = null;
let flushTimer: number | null = null;
let lastPlayed = 0;
let lastKind: SoundKind | null = null;

/** Turned on or off from Settings ("Sounds"). */
export function setSoundsEnabled(on: boolean): void {
  enabled = on;
  if (!on) pending = null;
}

export function soundsEnabled(): boolean {
  return enabled;
}

function audio(): { ctx: AudioContext; out: GainNode } | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC({ latencyHint: 'interactive' });
      master = ctx.createGain();
      master.gain.value = 0.55;
      // A gentle low-pass keeps every sound round and never sharp.
      const soften = ctx.createBiquadFilter();
      soften.type = 'lowpass';
      soften.frequency.value = 4200;
      master.connect(soften).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    return master ? { ctx, out: master } : null;
  } catch {
    return null;
  }
}

/** One soft note: a sine (plus an optional quiet overtone) with a quick rise and a smooth fade. */
function note(
  a: { ctx: AudioContext; out: GainNode },
  freq: number,
  at: number,
  dur: number,
  vol: number,
  opts: { glideTo?: number; overtone?: number; type?: OscillatorType } = {},
): void {
  const { ctx: c, out } = a;
  const t = c.currentTime + at;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(out);

  const o = c.createOscillator();
  o.type = opts.type ?? 'sine';
  o.frequency.setValueAtTime(freq, t);
  if (opts.glideTo) o.frequency.exponentialRampToValueAtTime(opts.glideTo, t + Math.min(dur, 0.08));
  o.connect(g);
  o.start(t);
  o.stop(t + dur + 0.02);

  if (opts.overtone) {
    const g2 = c.createGain();
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.exponentialRampToValueAtTime(vol * opts.overtone, t + 0.004);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.5);
    g2.connect(out);
    const o2 = c.createOscillator();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(freq * 2.76, t); // a bell-like partial
    o2.connect(g2);
    o2.start(t);
    o2.stop(t + dur * 0.5 + 0.02);
  }
}

function render(kind: SoundKind): void {
  const a = audio();
  if (!a) return;
  switch (kind) {
    case 'tap': // soft wooden "tok"
      note(a, 520, 0, 0.07, 0.16, { glideTo: 340 });
      break;
    case 'tick': // the lightest click, for sliders and small picks
      note(a, 1250, 0, 0.025, 0.05, { type: 'triangle' });
      break;
    case 'on': // two notes stepping up
      note(a, 587, 0, 0.09, 0.11);
      note(a, 880, 0.055, 0.14, 0.11);
      break;
    case 'off': // the same two notes stepping down
      note(a, 784, 0, 0.09, 0.09);
      note(a, 523, 0.055, 0.14, 0.09);
      break;
    case 'open': // a small lift, for menus and sheets
      note(a, 440, 0, 0.12, 0.07, { glideTo: 660 });
      break;
    case 'success': { // a short, warm chime (C, E, G, rising) with a soft bell overtone
      const [a1, a2, a3] = CUES.success;
      note(a, 523.25, a1, 0.32, 0.1, { overtone: 0.18 });
      note(a, 659.25, a2, 0.34, 0.09, { overtone: 0.16 });
      note(a, 783.99, a3, 0.55, 0.09, { overtone: 0.2 });
      break;
    }
    case 'ring': { // a ring closed: a bright little bell run (G, C, E) over a soft low C
      const [b1, b2, b3] = CUES.ring;
      note(a, 261.63, b1, 0.7, 0.06);
      note(a, 783.99, b1, 0.4, 0.08, { overtone: 0.22 });
      note(a, 1046.5, b2, 0.45, 0.075, { overtone: 0.2 });
      note(a, 1318.5, b3, 0.85, 0.07, { overtone: 0.24 });
      break;
    }
    case 'win': { // every ring closed: a rising run that opens into a held chord
      const [c1, c2, c3, c4, c5] = CUES.win;
      note(a, 523.25, c1, 0.3, 0.08, { overtone: 0.15 });
      note(a, 659.25, c2, 0.3, 0.08, { overtone: 0.15 });
      note(a, 783.99, c3, 0.3, 0.08, { overtone: 0.15 });
      note(a, 1046.5, c4, 0.35, 0.075, { overtone: 0.18 });
      note(a, 261.63, c5, 1.3, 0.06);
      note(a, 523.25, c5, 1.2, 0.055, { overtone: 0.12 });
      note(a, 659.25, c5, 1.15, 0.05);
      note(a, 783.99, c5, 1.1, 0.05);
      note(a, 1318.5, c5 + 0.02, 1.0, 0.045, { overtone: 0.2 });
      break;
    }
  }
}

function flush(): void {
  flushTimer = null;
  const kind = pending;
  pending = null;
  if (!kind || !enabled || document.hidden) return;
  const now = performance.now();
  // Don't stack the same sound when things fire in a burst (fast slider drags, double taps).
  const gap = kind === 'tick' ? 55 : 45;
  if (kind === lastKind && now - lastPlayed < gap) return;
  lastPlayed = now;
  lastKind = kind;
  render(kind);
}

/**
 * Ask for a sound. Requests made during the same press are merged into one sound,
 * so a button that also says "done" plays only the chime, never a tap on top of it.
 */
export function playSound(kind: SoundKind): void {
  // "Enabled" is checked when the sound plays, so turning Sounds on from its own switch still plays the "on" notes.
  if (typeof window === 'undefined') return;
  if (!pending || PRIORITY[kind] >= PRIORITY[pending]) pending = kind;
  if (flushTimer === null) flushTimer = window.setTimeout(flush, 0);
}

let lastPress: { el: HTMLElement; at: number } | null = null;

/** The button pressed a moment ago (within `withinMs`), so a "done" can pulse right where you tapped. */
export function recentlyPressed(withinMs = 700): HTMLElement | null {
  if (!lastPress || performance.now() - lastPress.at > withinMs || !lastPress.el.isConnected) return null;
  return lastPress.el;
}

const PRESSABLE = 'button, [role="button"], [role="switch"], [role="tab"], [role="menuitem"], [role="option"], a[href], .press, label';

/**
 * Gives every button in the app a soft tap without touching each screen.
 * Screens and shared controls can still ask for a richer sound (switch, chime) on the same press.
 * Also wakes the audio on the first touch, since phones only allow sound after one.
 */
export function installTapSounds(): () => void {
  if (typeof document === 'undefined') return () => {};
  const onClick = (e: MouseEvent) => {
    const el = (e.target as Element | null)?.closest?.(PRESSABLE) as HTMLElement | null;
    if (!el) return;
    if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return;
    lastPress = { el, at: performance.now() };
    if (el.closest('[data-silent]')) return;
    playSound('tap');
  };
  const wake = () => { if (enabled) audio(); };
  document.addEventListener('click', onClick, true);
  document.addEventListener('pointerdown', wake, { capture: true, passive: true });
  return () => {
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('pointerdown', wake, true);
  };
}
