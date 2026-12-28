import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { StatusBar, Style } from '@capacitor/status-bar';
import { CUES, playSound, recentlyPressed } from './sound';
import type { SoundKind } from './sound';

/** Send the app to the background on Android. Does nothing elsewhere. */
export function minimizeApp(): void {
  if (!isAndroidNative()) return;
  try { void CapacitorApp.minimizeApp(); } catch { /* ignore */ }
}

export function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function useIsCompact(): boolean {
  const [compact, setCompact] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)');
    const onChange = () => setCompact(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return compact;
}

// ==================== Haptics (native only, silent fallback) ====================
// Each one also asks for its matching soft sound (see sound.ts), which can be turned off in Settings.
// Each kind of moment has its own feel, and the buzzes land on the same beats as the sound's notes:
//   tap     one light tick
//   toggle  two light ticks, one for each note
//   done    light, light, then a firmer one on the last note of the chime
//   ring    a firm one, a light one, then a strong one as the bell lands
//   win     a quick rising roll that ends in one long, full buzz

let vibrationOn = true;

/** Turned on or off from Settings ("Vibration"). */
export function setVibrationEnabled(on: boolean): void {
  vibrationOn = on;
}

type Feel = 'light' | 'medium' | 'heavy' | 'select' | 'long';

function buzz(feel: Feel): void {
  try {
    const p =
      feel === 'select' ? Haptics.selectionChanged()
      : feel === 'long' ? Haptics.vibrate({ duration: 180 })
      : Haptics.impact({ style: feel === 'light' ? ImpactStyle.Light : feel === 'medium' ? ImpactStyle.Medium : ImpactStyle.Heavy });
    void p.catch(() => {});
  } catch {
    // ignore
  }
}

/** Plays one buzz on each beat of a sound (CUES in sound.ts). */
function pattern(kind: SoundKind, feels: Feel[]): void {
  if (!vibrationOn || !Capacitor.isNativePlatform()) return;
  CUES[kind].forEach((at, i) => {
    const feel = feels[i];
    if (!feel) return;
    if (at <= 0) buzz(feel);
    else window.setTimeout(() => buzz(feel), at * 1000);
  });
}

export function hapticTap(): void {
  playSound('tap');
  pattern('tap', ['light']);
}

export function hapticTick(): void {
  playSound('tick');
  pattern('tick', ['select']);
}

/** Something finished: the warm chime, a short three-beat buzz, and a small pulse on the button you pressed. */
export function hapticSuccess(): void {
  playSound('success');
  pattern('success', ['light', 'light', 'medium']);
  donePulse();
}

/** A ring just closed. Plays as the ring fills, not on the tap. */
export function hapticRing(): void {
  playSound('ring');
  pattern('ring', ['medium', 'light', 'heavy']);
}

/** A big win, like every ring on Today closing. */
export function hapticWin(): void {
  playSound('win');
  pattern('win', ['light', 'light', 'medium', 'medium', 'long']);
}

/** A switch turning on or off: a soft two-note step up or down, with a light tick on each note. */
export function hapticToggle(on: boolean): void {
  playSound(on ? 'on' : 'off');
  pattern(on ? 'on' : 'off', ['light', 'light']);
}

// The pressed button gives a little bounce in time with the chime (see .lr-done-pulse in global.css).
function donePulse(): void {
  if (typeof document === 'undefined') return;
  const el = recentlyPressed();
  if (!el) return;
  el.classList.remove('lr-done-pulse');
  void el.offsetWidth; // restart the animation if it is still playing
  el.classList.add('lr-done-pulse');
  window.setTimeout(() => el.classList.remove('lr-done-pulse'), 600);
}

// ==================== System bars sync ====================
export async function syncSystemBars(dark: boolean, _bgHex: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: true });
  } catch {
    // ignore
  }
  try {
    await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
  } catch {
    // ignore
  }
}

// ==================== Single-listener LIFO Android Back stack ====================
type BackHandler = () => boolean;
const backStack: BackHandler[] = [];
let backListenerInitialized = false;

function ensureBackListener(): void {
  if (backListenerInitialized || !Capacitor.isNativePlatform()) return;
  backListenerInitialized = true;
  try {
    void CapacitorApp.addListener('backButton', () => {
      for (let i = backStack.length - 1; i >= 0; i--) {
        try {
          if (backStack[i]()) return;
        } catch {
          // continue down stack
        }
      }
      try {
        void CapacitorApp.minimizeApp();
      } catch {
        // ignore
      }
    });
  } catch {
    // ignore
  }
}

/**
 * Registers a LIFO handler for the Android hardware Back button / gesture.
 * Return `true` to consume the press, or `false` to let lower handlers / minimize run.
 */
export function useAndroidBackButton(handler: BackHandler, active = true): void {
  const ref = useRef<BackHandler>(handler);
  ref.current = handler;

  useEffect(() => {
    if (!active || !Capacitor.isNativePlatform()) return;
    ensureBackListener();
    const wrapped: BackHandler = () => ref.current();
    backStack.push(wrapped);
    return () => {
      const idx = backStack.lastIndexOf(wrapped);
      if (idx !== -1) backStack.splice(idx, 1);
    };
  }, [active]);
}
