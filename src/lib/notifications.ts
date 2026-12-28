import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { AppData } from '../types';
import { useStore } from './store';
import { parseHHMM, reviewWeekOf, todayISO } from './date';
import { syncMoneyNotifications } from '../features/money/MoneyPlus';
import { featureOn } from './features';
import { learningOn, pullWindow } from '../features/about/learn';
import { quietAtMinute } from '../features/quiet/quietLogic';
import { nextPeopleNudge } from '../features/people/peopleLogic';
import { WATER_IDS, syncStretch, waterLoggedOn, waterReminders } from './bodyNudges';

// Repeating reminders from earlier versions. Still cancelled so they stop.
const OLD_OUTSIDE_ID = 1001;
const SUNSET_ID = 1002;
const OLD_REVIEW_ID = 1003;
const TEST_ID = 1099;
// One reminder per day for the next week, so a day that's already done can be skipped.
const OUTSIDE_IDS = [1101, 1102, 1103, 1104, 1105, 1106, 1107];
const REVIEW_IDS = [1201, 1202];
const HEADS_UP_ID = 1301;
const PEOPLE_ID = 1401;
const MORNING_ID = 1501;
const EVENING_ID = 1502;
const PEOPLE_KEY = 'lr-people-nudge'; // { day, at } of the last gentle people nudge planned

/**
 * A daily heads-up 15 minutes before the time games and apps usually pull at
 * you. Only once you've said "That's me" to that pattern in Life → About you.
 * Minutes since midnight, or null for none.
 */
export function headsUpMinute(data: AppData): number | null {
  if (!learningOn(data) || !data.about?.confirmed?.includes('pull-time') || data.about?.dismissed?.includes('pull-time')) return null;
  const w = pullWindow(data);
  return w ? (w.start - 15 + 1440) % 1440 : null;
}
const OUTSIDE_HOUR = 15;
const REVIEW_HOUR = 18;

const outsideMinutesOn = (data: AppData, date: string) =>
  data.outdoor.filter((o) => o.date === date).reduce((s, o) => s + o.minutes, 0);

const atLocal = (base: Date, addDays: number, hour: number): Date => {
  const d = new Date(base);
  d.setDate(d.getDate() + addDays);
  d.setHours(hour, 0, 0, 0);
  return d;
};

const WEB_NOTIFY_KEY = (kind: string, day: string) => `lr-web-notify-${kind}-${day}`;

function claimWebNotify(kind: string, day: string): boolean {
  try {
    const key = WEB_NOTIFY_KEY(kind, day);
    if (localStorage.getItem(key) === '1') return false;
    localStorage.setItem(key, '1');
    return true;
  } catch {
    return false;
  }
}

/** The day of the last people nudge that has already gone out (its time has passed). */
function lastPeopleNudgeDay(now: Date): string | null {
  try {
    const raw = JSON.parse(localStorage.getItem(PEOPLE_KEY) ?? 'null') as { day: string; at: number; sent?: string } | null;
    if (!raw) return null;
    if (raw.at <= now.getTime()) return raw.day;
    return raw.sent ?? null;
  } catch { return null; }
}

function rememberPeopleNudge(day: string, at: number): void {
  try {
    const raw = JSON.parse(localStorage.getItem(PEOPLE_KEY) ?? 'null') as { day: string; at: number; sent?: string } | null;
    // Keep the day of the one that already went out, so a re-plan still waits the gap after it.
    const sent = raw ? (raw.at <= Date.now() ? raw.day : raw.sent) : undefined;
    localStorage.setItem(PEOPLE_KEY, JSON.stringify({ day, at, sent }));
  } catch { /* fine */ }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await LocalNotifications.requestPermissions();
      return res.display === 'granted';
    } catch {
      return false;
    }
  }
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    const res = await Notification.requestPermission();
    return res === 'granted';
  } catch {
    return false;
  }
}

export async function syncNotifications(data: AppData): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({
      notifications: [OLD_OUTSIDE_ID, SUNSET_ID, OLD_REVIEW_ID, HEADS_UP_ID, PEOPLE_ID, MORNING_ID, EVENING_ID, ...OUTSIDE_IDS, ...REVIEW_IDS, ...WATER_IDS].map((id) => ({ id })),
    });
  } catch {
    return;
  }

  if (!data.settings.notificationsEnabled) return;

  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;
  } catch {
    return;
  }

  const notifications: Parameters<typeof LocalNotifications.schedule>[0]['notifications'] = [];

  const now = new Date();
  if (data.settings.outsideNotify && data.settings.outdoorGoalMin > 0 && featureOn(data, 'life.outside')) {
    // Today's only goes out if the goal is still open; the app re-plans this whenever you log time outside.
    const metToday = outsideMinutesOn(data, todayISO()) >= data.settings.outdoorGoalMin;
    OUTSIDE_IDS.forEach((id, i) => {
      const at = atLocal(now, i, OUTSIDE_HOUR);
      if (at.getTime() <= now.getTime() || (i === 0 && metToday)) return;
      notifications.push({
        id,
        title: 'Step outside for a bit',
        body: `Aim for ${data.settings.outdoorGoalMin} min of fresh air today. A short walk counts.`,
        schedule: { at, allowWhileIdle: true },
      });
    });
  }

  const sunsetMin = parseHHMM(data.settings.sunsetTime);
  if (data.settings.guardEnabled && sunsetMin !== null) {
    const hour = Math.floor(sunsetMin / 60);
    const minute = sunsetMin % 60;
    notifications.push({
      id: SUNSET_ID,
      title: 'Digital sunset',
      body: `It's ${data.settings.sunsetTime}. Time to wind down and put the screen away.`,
      schedule: { on: { hour, minute }, allowWhileIdle: true },
    });
  }

  const heads = headsUpMinute(data);
  // No heads-up during a phone-free morning or bedtime.
  if (heads !== null && !quietAtMinute(data, heads)) {
    const thing = data.about?.pulls?.[0]?.toLowerCase() ?? 'games and apps';
    notifications.push({
      id: HEADS_UP_ID,
      title: 'Heads-up',
      body: `This is about when ${thing} usually pull at you. Pick something better before they do.`,
      schedule: { on: { hour: Math.floor(heads / 60), minute: heads % 60 }, allowWhileIdle: true },
    });
  }

  // A glass of water, only while you're at home and nothing is logged yet that day.
  for (const w of waterReminders(data, now)) {
    notifications.push({
      id: w.id,
      title: 'A glass of water?',
      body: 'Nothing logged yet today. Have one while you’re home, then tap +1 in the app.',
      schedule: { at: w.at, allowWhileIdle: true },
    });
  }

  // The next two Sundays at 18:00, skipping a week you've already reviewed.
  const toSunday = (7 - now.getDay()) % 7;
  REVIEW_IDS.forEach((id, i) => {
    if (!featureOn(data, 'plans.week')) return;
    const at = atLocal(now, toSunday + i * 7, REVIEW_HOUR);
    if (at.getTime() <= now.getTime()) return;
    if (data.reviews.some((r) => r.weekOf === reviewWeekOf(at))) return;
    notifications.push({
      id,
      title: 'Sunday review',
      body: 'Five quiet minutes to look back at your week and pick one focus.',
      schedule: { at, allowWhileIdle: true },
    });
  });
  // Morning launch and evening wind-down: the next one only, skipped when today's is already done.
  const rhythm = data.settings.rhythm;
  if (rhythm && featureOn(data, 'plans.rhythm')) {
    const next = (hhmm: string, doneToday: boolean): Date | null => {
      const m = parseHHMM(hhmm);
      if (m === null) return null;
      const at = new Date(now); at.setHours(Math.floor(m / 60), m % 60, 0, 0);
      if (at.getTime() <= now.getTime() || doneToday) at.setDate(at.getDate() + 1);
      return quietAtMinute(data, m) ? null : at;
    };
    const today = data.checkins.find((c) => c.date === todayISO());
    const morningAt = rhythm.morning ? next(rhythm.morningAt ?? '08:00', !!(today?.launchedAt || today?.skippedLaunch)) : null;
    if (morningAt) notifications.push({ id: MORNING_ID, title: 'Morning launch', body: 'Twenty seconds: pick today’s 3 wins.', schedule: { at: morningAt, allowWhileIdle: true } });
    const eveningAt = rhythm.evening ? next(rhythm.eveningAt ?? '21:00', !!(today?.windDownAt || today?.skippedWindDown)) : null;
    if (eveningAt) notifications.push({ id: EVENING_ID, title: 'Wind down', body: 'A minute to close the day, then put the screen away.', schedule: { at: eveningAt, allowWhileIdle: true } });
  }
  // A gentle nudge about someone you miss: one at a time, a few days apart.
  const people = nextPeopleNudge(data, now, lastPeopleNudgeDay(now));
  if (people) {
    notifications.push({
      id: PEOPLE_ID,
      title: people.title,
      body: people.body,
      extra: { open: 'people' },
      schedule: { at: people.at, allowWhileIdle: true },
    });
    rememberPeopleNudge(people.day, people.at.getTime());
  }
  if (notifications.length === 0) return;

  try {
    await LocalNotifications.schedule({ notifications });
  } catch {
    // ignore schedule errors on unsupported emulators
  }
}

export async function sendTestNotification(): Promise<boolean> {
  const granted = await requestNotificationPermission();
  if (!granted) return false;

  if (Capacitor.isNativePlatform()) {
    try {
      await LocalNotifications.schedule({
        notifications: [
          {
            id: TEST_ID,
            title: 'LifeReimagined',
            body: 'Gentle reminders are working. Now go live your day.',
            schedule: { at: new Date(Date.now() + 1000) },
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }

  try {
    new Notification('LifeReimagined', {
      body: 'Gentle reminders are working. Now go live your day.',
    });
    return true;
  } catch {
    return false;
  }
}

export function useNotifications() {
  const { data } = useStore();
  const dataRef = useRef(data);
  dataRef.current = data;

  // Keep native schedules aligned with settings changes, the day, time outside and reviews.
  const today = todayISO();
  const outsideMet = outsideMinutesOn(data, today) >= data.settings.outdoorGoalMin;
  const reviewCount = data.reviews.length;
  const headsUp = headsUpMinute(data);
  const pullThing = data.about?.pulls?.[0];
  const peopleKey = JSON.stringify([data.settings.people?.nudges, data.people.map((p) => [p.id, p.contact, p.lastContact, p.lastMet, p.everyDays, p.cadence, p.nudge])]);
  const waterToday = waterLoggedOn(data, today);
  const rhythmKey = JSON.stringify([data.settings.rhythm ?? null, data.checkins.find((c) => c.date === today) ?? null]);
  useEffect(() => {
    void syncNotifications(data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    today,
    outsideMet,
    reviewCount,
    data.settings.notificationsEnabled,
    data.settings.outsideNotify,
    data.settings.guardEnabled,
    data.settings.sunsetTime,
    JSON.stringify(data.settings.quiet ?? null),
    data.settings.outdoorGoalMin,
    data.settings.features,
    headsUp,
    pullThing,
    peopleKey,
    waterToday,
    data.settings.contextMode,
    JSON.stringify(data.settings.placeAuto ?? null),
    JSON.stringify(data.settings.bodyNudges ?? null),
    rhythmKey,
  ]);

  // The stretch nudge runs on the phone itself (Android); tell it what you picked.
  useEffect(() => {
    void syncStretch(data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.settings.notificationsEnabled, JSON.stringify(data.settings.bodyNudges ?? null), JSON.stringify(data.settings.quiet ?? null), data.settings.features]);

  // Bill heads-ups and "still want it?" reminders (Android).
  useEffect(() => {
    void syncMoneyNotifications(data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.settings.notificationsEnabled, data.settings.billHeadsUpDays, data.fixedBills, data.wants, data.profile.currency, data.settings.features]);

  // Web / Electron desktop fallback: check every 60s and send once-per-day Notifications.
  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;
    if (!data.settings.notificationsEnabled) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

    const check = () => {
      const d = dataRef.current;
      const now = new Date();
      const nowMin = now.getHours() * 60 + now.getMinutes();
      const t = todayISO();

      // Afternoon outside nudge (15:00–19:59) if goal isn't met yet
      if (d.settings.outsideNotify && featureOn(d, 'life.outside') && now.getHours() >= 15 && now.getHours() < 20) {
        const mins = d.outdoor.filter((o) => o.date === t).reduce((s, o) => s + o.minutes, 0);
        if (mins < d.settings.outdoorGoalMin && claimWebNotify('outside', t)) {
          try {
            new Notification('Step outside for a bit', {
              body: `${d.settings.outdoorGoalMin - mins} min left on today's outside goal.`,
            });
          } catch { /* ignore */ }
        }
      }

      // Digital sunset reminder (within 30 min after sunsetTime)
      const sunsetMin = parseHHMM(d.settings.sunsetTime);
      if (d.settings.guardEnabled && sunsetMin !== null && nowMin >= sunsetMin && nowMin < sunsetMin + 30) {
        if (claimWebNotify('sunset', t)) {
          try {
            new Notification('Digital sunset', {
              body: `It's past ${d.settings.sunsetTime}. Close the screen and rest.`,
            });
          } catch { /* ignore */ }
        }
      }

      // Sunday review reminder (Sunday 18:00+)
      if (now.getDay() === 0 && now.getHours() >= 18 && featureOn(d, 'plans.week')) {
        const weekOf = reviewWeekOf(now);
        const reviewed = d.reviews.some((r) => r.weekOf === weekOf);
        if (!reviewed && claimWebNotify('review', weekOf)) {
          try {
            new Notification('Sunday review pending', {
              body: 'Five quiet minutes to close the week properly.',
            });
          } catch { /* ignore */ }
        }
      }
    };

    check();
    const iv = window.setInterval(check, 60_000);
    return () => window.clearInterval(iv);
  }, [data.settings.notificationsEnabled]);
}
