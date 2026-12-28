// The app icon on the home screen (Android): always the same, following the
// season, or following your chapter. The same sunrise mark each time, only the
// colors change. The phone swaps it the next time the app goes out of sight.
import { useEffect } from 'react';
import { useStore } from '../../lib/store';
import { Segmented } from '../../ui/bits';
import { todayISO } from '../../lib/date';
import { canChangeIcon, setAppIcon } from '../../lib/calm';
import type { AppIconName } from '../../lib/calm';
import type { AppData, ChapterLean } from '../../types';
import { currentChapter, leanInfo, seasonOf } from '../chapters/chapterLogic';

type IconLook = { bg: [string, string]; sun: [string, string]; line: string; cy: number; name: string };

/** Colors for the little previews; the phone's own icons are in android/.../res/drawable/ic_icon_*. */
export const ICON_LOOKS: Record<AppIconName, IconLook> = {
  default: { name: 'Evening', bg: ['#3a4a6b', '#252e3d'], sun: ['#f2d9ae', '#d6ad83'], line: '#e7c9a5', cy: 54 },
  winter: { name: 'Winter', bg: ['#4d5f7d', '#2a3345'], sun: ['#f4f6fa', '#c3cedd'], line: '#dde5ef', cy: 56.5 },
  spring: { name: 'Spring', bg: ['#5e8f78', '#30564a'], sun: ['#fde6d8', '#f1a796'], line: '#f7d3c4', cy: 54 },
  summer: { name: 'Summer', bg: ['#2f80a5', '#1b4c6c'], sun: ['#ffe7a3', '#f6b84f'], line: '#ffdf9c', cy: 51.5 },
  autumn: { name: 'Autumn', bg: ['#a25e3c', '#5c3323'], sun: ['#f8d48e', '#df8f3e'], line: '#f3c78c', cy: 55 },
  pine: { name: 'Pine', bg: ['#3f7b5d', '#22432f'], sun: ['#f2d9ae', '#d6ad83'], line: '#e7c9a5', cy: 54 },
  coral: { name: 'Coral', bg: ['#c8664f', '#7b372c'], sun: ['#ffe4bf', '#f5b886'], line: '#ffd9b5', cy: 54 },
  dusk: { name: 'Dusk', bg: ['#5b4b88', '#2c234d'], sun: ['#eee4ff', '#b7a3ea'], line: '#d9cdf7', cy: 54 },
  sand: { name: 'Sand', bg: ['#b48d5d', '#6b4f33'], sun: ['#fff3da', '#f0d09c'], line: '#fbe6c3', cy: 54 },
  teal: { name: 'Teal', bg: ['#2f8b86', '#19514d'], sun: ['#f2d9ae', '#d6ad83'], line: '#e7c9a5', cy: 54 },
};

/** Which color each kind of chapter gets. */
const LEAN_ICON: Record<ChapterLean, AppIconName | 'season'> = {
  outside: 'pine',
  calm: 'pine',
  move: 'coral',
  sleep: 'dusk',
  screens: 'default',
  people: 'sand',
  learn: 'sand',
  money: 'teal',
  own: 'season',
};

const seasonIcon = (today: string): AppIconName => seasonOf(today).toLowerCase() as AppIconName;

/** The icon the settings ask for today. */
export function wantedIcon(data: AppData, today = todayISO()): AppIconName {
  const mode = data.settings.appIcon ?? 'same';
  if (mode === 'same') return 'default';
  if (mode === 'chapter') {
    const c = currentChapter(data, today);
    const pick = c ? LEAN_ICON[c.lean] : 'season';
    return pick === 'season' ? seasonIcon(today) : pick;
  }
  return seasonIcon(today);
}

/** Keeps the phone's icon in step with the setting. Drawn once in App. */
export function useAppIconSync(data: AppData): void {
  const want = wantedIcon(data);
  const chosen = data.settings.appIcon !== undefined;
  useEffect(() => {
    // Nobody has touched the setting: leave the icon exactly as it was installed.
    if (!chosen || !canChangeIcon()) return;
    void setAppIcon(want);
  }, [want, chosen]);
}

function IconPreview({ icon, size = 40 }: { icon: AppIconName; size?: number }) {
  const l = ICON_LOOKS[icon];
  const id = `lr-ic-${icon}`;
  const r = 14.2;
  return (
    <svg width={size} height={size} viewBox="18 18 72 72" aria-hidden="true" style={{ borderRadius: '28%', flexShrink: 0 }}>
      <defs>
        <linearGradient id={`${id}-b`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={l.bg[0]} /><stop offset="1" stopColor={l.bg[1]} /></linearGradient>
        <linearGradient id={`${id}-s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={l.sun[0]} /><stop offset="1" stopColor={l.sun[1]} /></linearGradient>
      </defs>
      <rect x="0" y="0" width="108" height="108" fill={`url(#${id}-b)`} />
      <circle cx="54" cy={l.cy} r={r} fill={`url(#${id}-s)`} />
      <rect x="36.5" y="60" width="35" height="1.9" rx="0.95" fill={l.line} />
      <rect x="40.6" y="65.2" width="26.8" height="1.6" rx="0.8" fill={l.line} opacity="0.55" />
      <rect x="45" y="70.1" width="18.1" height="1.4" rx="0.7" fill={l.line} opacity="0.3" />
    </svg>
  );
}

/** The row in Settings > Look and layout. Shows only where the icon can change. */
export function AppIconSetting() {
  const { data, update } = useStore();
  if (!canChangeIcon()) return null;
  const mode = data.settings.appIcon ?? 'same';
  const now = wantedIcon(data);
  const c = currentChapter(data);
  const why = mode === 'same'
    ? 'The evening sunrise, all year.'
    : mode === 'season'
      ? `${ICON_LOOKS[now].name} colors now. It changes with each season.`
      : c && LEAN_ICON[c.lean] !== 'season'
        ? `${ICON_LOOKS[now].name} for your “${leanInfo(c.lean).name.toLowerCase()}” chapter.`
        : `No chapter running, so it follows the season (${ICON_LOOKS[now].name.toLowerCase()}).`;
  return (
    <>
      <div style={{ height: 1, background: 'var(--line)', margin: '16px 0' }} />
      <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
        <IconPreview icon={now} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>App icon</p>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.5 }}>
            {why} It changes when you leave the app. Some phones move the icon off the home screen when it changes; add it back once and it stays.
          </p>
          <div style={{ marginTop: 10 }}>
            <Segmented
              value={mode}
              onChange={(v) => update((d) => { d.settings.appIcon = v; })}
              options={[
                { value: 'same', label: 'Same' },
                { value: 'season', label: 'Season' },
                { value: 'chapter', label: 'Chapter' },
              ]}
            />
          </div>
        </div>
      </div>
    </>
  );
}
