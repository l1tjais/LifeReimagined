// Automatic "where are you" (Home / Work / Commute / Outdoors).
// Phone: compares your position to the Home and Work spots you saved
// (only while the app is open; positions never leave the device).
// Everywhere, and whenever location isn't available: your work days and hours.
// A manual pick always wins for a while, then automatic takes over again.
import { useEffect, useRef } from 'react';
import type { AppData, ContextMode, PlaceAuto, SavedPlace } from '../types';
import { parseHHMM } from './date';

export const DEFAULT_PLACE_AUTO: PlaceAuto = {
  enabled: true,
  useLocation: false,
  workDays: [1, 2, 3, 4, 5],
  workStart: '09:00',
  workEnd: '17:00',
  commuteMin: 40,
};

/** How long a manual pick wins before automatic switching resumes. */
export const MANUAL_HOLD_MS = 3 * 60 * 60 * 1000;
const NEAR_M = 250;

export const placeSettings = (d: AppData): PlaceAuto => ({ ...DEFAULT_PLACE_AUTO, ...d.settings.placeAuto });

export function distanceM(a: SavedPlace, b: SavedPlace): number {
  const R = 6371000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface PlaceGuess { mode: ContextMode; reason: string }

/** Pure: decide the place from the clock, your schedule and (optionally) a position. */
export function guessPlace(p: PlaceAuto, now: Date, pos?: SavedPlace | null): PlaceGuess {
  const min = now.getHours() * 60 + now.getMinutes();
  const start = parseHHMM(p.workStart) ?? 9 * 60;
  const end = parseHHMM(p.workEnd) ?? 17 * 60;
  const workday = p.workDays.includes(now.getDay());
  const inWork = workday && min >= start && min < end;
  const nearCommute = workday && ((min >= start - p.commuteMin && min < start) || (min >= end && min < end + p.commuteMin));

  if (pos && (p.home || p.work)) {
    if (p.home && distanceM(pos, p.home) <= NEAR_M) return { mode: 'home', reason: 'You’re at home' };
    if (p.work && distanceM(pos, p.work) <= NEAR_M) return { mode: 'work', reason: 'You’re at work' };
    if (nearCommute) return { mode: 'commute', reason: 'On your way, by your work hours' };
    return { mode: 'outdoors', reason: 'Away from home and work' };
  }
  if (inWork) return { mode: 'work', reason: 'Your work hours' };
  if (nearCommute) return { mode: 'commute', reason: 'Around your commute time' };
  return { mode: 'home', reason: workday ? 'Outside your work hours' : 'Day off' };
}

export function getPosition(timeoutMs = 8000): Promise<SavedPlace | null> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) { resolve(null); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 5 * 60 * 1000 },
    );
  });
}

/** Keeps settings.contextMode in step with where you are, while the app is open. */
export function usePlaceAuto(data: AppData, update: (fn: (d: AppData) => void) => void) {
  const ref = useRef(data);
  ref.current = data;
  const lastPos = useRef<SavedPlace | null>(null);

  useEffect(() => {
    if (!ref.current.settings.onboarded) return;
    let alive = true;
    const run = async () => {
      const d = ref.current;
      const p = placeSettings(d);
      if (!p.enabled) return;
      if (p.manualUntil && Date.now() < p.manualUntil) return;
      let pos: SavedPlace | null = null;
      if (p.useLocation && (p.home || p.work)) {
        pos = await getPosition();
        if (pos) lastPos.current = pos;
        else pos = lastPos.current;
      }
      if (!alive) return;
      const g = guessPlace(p, new Date(), pos);
      if (g.mode !== ref.current.settings.contextMode) {
        update((x) => { x.settings.contextMode = g.mode; });
      }
    };
    void run();
    const id = window.setInterval(run, 5 * 60 * 1000);
    const onVis = () => { if (!document.hidden) void run(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { alive = false; window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
    // re-arm when the user changes the auto settings
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.settings.onboarded, JSON.stringify(data.settings.placeAuto ?? null)]);
}

/** A manual pick: switch now and hold it for a few hours. */
export function setPlaceManually(update: (fn: (d: AppData) => void) => void, mode: ContextMode) {
  update((d) => {
    d.settings.contextMode = mode;
    d.settings.placeAuto = { ...DEFAULT_PLACE_AUTO, ...d.settings.placeAuto, manualUntil: Date.now() + MANUAL_HOLD_MS };
  });
}

export function resumeAutoPlace(update: (fn: (d: AppData) => void) => void) {
  update((d) => {
    d.settings.placeAuto = { ...DEFAULT_PLACE_AUTO, ...d.settings.placeAuto, manualUntil: undefined };
  });
}
