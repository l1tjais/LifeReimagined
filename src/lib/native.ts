import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { StatusBar, Style } from '@capacitor/status-bar';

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
export function hapticTap(): void {
  if (!Capacitor.isNativePlatform()) return;
  try {
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  } catch {
    // ignore
  }
}

export function hapticTick(): void {
  if (!Capacitor.isNativePlatform()) return;
  try {
    void Haptics.selectionChanged().catch(() => {});
  } catch {
    // ignore
  }
}

export function hapticSuccess(): void {
  if (!Capacitor.isNativePlatform()) return;
  try {
    void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
  } catch {
    // ignore
  }
}

// ==================== System bars sync ====================
export async function syncSystemBars(dark: boolean, bgHex: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
  } catch {
    // ignore
  }
  try {
    await StatusBar.setBackgroundColor({ color: bgHex });
  } catch {
    // ignore (e.g. Android 15+ edge-to-edge ignores background color)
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
