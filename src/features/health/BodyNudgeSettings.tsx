// Settings → Body nudges: water at home, and a stretch after long sitting.
import { useEffect, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { Card, Segmented, Toggle } from '../../ui/bits';
import { featureOn } from '../../lib/features';
import { requestNotificationPermission } from '../../lib/notifications';
import { STRETCH_CHOICES, WATER_TIMES, bodyNudges, requestStretchPermission, stretchAvailable, stretchStatus, stretchWindow } from '../../lib/bodyNudges';
import type { AppData, BodyNudges } from '../../types';

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

export function bodyNudgesSummary(d: AppData): string {
  const b = bodyNudges(d);
  const on = [b.water && featureOn(d, 'health.water') ? 'water at home' : '', b.stretch && stretchAvailable() ? `stretch after ${b.stretchMin} min` : ''].filter(Boolean);
  if (!on.length) return 'Off';
  const text = on.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function BodyNudgeSettingsCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const b = bodyNudges(data);
  const [noSensor, setNoSensor] = useState(false);
  const win = stretchWindow(data);
  const waterPart = featureOn(data, 'health.water');

  useEffect(() => {
    void stretchStatus().then((s) => { if (s && !s.sensor) setNoSensor(true); });
  }, []);

  const set = (patch: Partial<BodyNudges>) => update((d) => { d.settings.bodyNudges = { ...d.settings.bodyNudges, ...patch }; });

  const needNotifications = async (): Promise<boolean> => {
    if (data.settings.notificationsEnabled) return true;
    const ok = await requestNotificationPermission();
    if (ok) update((d) => { d.settings.notificationsEnabled = true; });
    else toast('Notifications are blocked for the app');
    return ok;
  };

  const toggleWater = async (v: boolean) => {
    if (v && !(await needNotifications())) return;
    set({ water: v });
  };

  const toggleStretch = async (v: boolean) => {
    if (!v) { set({ stretch: false }); return; }
    if (!(await needNotifications())) return;
    const s = await requestStretchPermission();
    if (!s) { toast('The stretch nudge needs the newest app from Updates'); return; }
    if (!s.sensor) { setNoSensor(true); toast('This phone has no step counter'); return; }
    if (!s.permission) { toast('Allow “Physical activity” so the phone can count steps'); return; }
    set({ stretch: true });
    toast('Stretch nudge on');
  };

  const row = { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 } as const;
  const desc = { fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.5, maxWidth: 360 } as const;

  return (
    <Card style={{ padding: 20 }}>
      <div style={row}>
        <div>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>A glass of water at home</p>
          <p style={desc}>
            {waterPart
              ? `At ${WATER_TIMES.join(', ')}, only when you're expected at home and no water is logged yet that day. One glass and they stop for the day.`
              : 'Water is switched off in What you use.'}
          </p>
        </div>
        <Toggle checked={b.water && waterPart && data.settings.notificationsEnabled} onChange={(v) => { void toggleWater(v); }} label="A glass of water at home" />
      </div>

      <div style={{ height: 1, background: 'var(--line)', margin: '14px 0' }} />

      <div style={row}>
        <div>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>Stretch after long sitting</p>
          <p style={desc}>
            {!stretchAvailable()
              ? 'On your Android phone only.'
              : noSensor
                ? 'This phone has no step counter, so it can’t tell when you’ve been sitting.'
                : `When your phone counts almost no steps for ${b.stretchMin} minutes between ${clock(win.from)} and ${clock(win.to)}, one nudge to stand up. Uses the phone's own step counter; nothing leaves the phone.`}
          </p>
        </div>
        {stretchAvailable() && !noSensor && (
          <Toggle checked={b.stretch && data.settings.notificationsEnabled} onChange={(v) => { void toggleStretch(v); }} label="Stretch after long sitting" />
        )}
      </div>
      {stretchAvailable() && b.stretch && !noSensor && (
        <div style={{ marginTop: 12 }}>
          <Segmented
            value={String(b.stretchMin)}
            onChange={(v) => set({ stretchMin: Number(v) })}
            options={STRETCH_CHOICES.map((m) => ({ value: String(m), label: `${m} min` }))}
          />
        </div>
      )}
      <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 14, lineHeight: 1.5 }}>
        Your day comes from your phone-free mornings and bedtimes, and "at home" from Where you are.
      </p>
    </Card>
  );
}
