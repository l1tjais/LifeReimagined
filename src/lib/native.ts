import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { StatusBar, Style } from '@capacitor/status-bar';
import { playSound } from './sound';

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
export function hapticTap(): void {
  playSound('tap');
  if (!Capacitor.isNativePlatform()) return;
  try {
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  } catch {
    // ignore
  }
}

export function hapticTick(): void {
  playSound('tick');
  if (!Capacitor.isNativePlatform()) return;
  try {
    void Haptics.selectionChanged().catch(() => {});
  } catch {
    // ignore
  }
}

export function hapticSuccess(): void {
  playSound('success');
  if (!Capacitor.isNativePlatform()) return;
  try {
    void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
  } catch {
    // ignore
  }
}

/** A switch turning on or off: a soft two-note step up or down, with a light tap. */
export function hapticToggle(on: boolean): void {
  playSound(on ? 'on' : 'off');
  if (!Capacitor.isNativePlatform()) return;
  try {
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  } catch {
    // ignore
  }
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
