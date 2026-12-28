// Settings for phone-free mornings and bedtimes: on or off, when you wake and
// go to bed, how long the morning lasts, and a later wake-up for weekends.
import type { ReactNode } from 'react';
import { useStore } from '../../lib/store';
import { Button, Card, Segmented, Toggle } from '../../ui/bits';
import { hasScreenSaverClock, openScreenSaverSettings } from '../../lib/calm';
import { Field, TextInput } from '../../ui/Sheet';
import { parseHHMM } from '../../lib/date';
import type { AppData, QuietSettings } from '../../types';
import { clockText, quietSettings, wakeFor } from './quietLogic';

/** One line for the folded row in Settings. */
export function quietSummary(data: AppData): string {
  const s = quietSettings(data);
  if (!s.enabled || (!s.morning && !s.night)) return 'Off';
  const end = new Date();
  const w = wakeFor(s, end);
  end.setHours(0, w + (s.morning ? s.morningMin : 0), 0, 0);
  if (s.night) return `${s.bed} to ${clockText(end)}`;
  return `${s.wake} to ${clockText(end)}`;
}

function Row({ title, desc, children }: { title: string; desc: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
      <div>
        <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>{title}</p>
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.5, maxWidth: 340 }}>{desc}</p>
      </div>
      {children}
    </div>
  );
}

const Divider = () => <div style={{ height: 1, background: 'var(--line)', margin: '14px 0' }} />;

export function QuietSettingsCard() {
  const { data, update } = useStore();
  const s = quietSettings(data);
  // Saving once fixes the times, so they stop following the sleep log.
  const set = (fn: (q: QuietSettings) => void) => update((d) => {
    const q = { ...quietSettings(d) };
    fn(q);
    d.settings.quiet = q;
  });
  const setTime = (key: 'wake' | 'bed' | 'weekendWake', v: string) => {
    if (key === 'weekendWake' && v === '') { set((q) => { q.weekendWake = undefined; }); return; }
    if (parseHHMM(v) !== null) set((q) => { q[key] = v; });
  };

  return (
    <Card style={{ padding: 20 }}>
      <Row
        title="Phone-free mornings and bedtimes"
        desc="From bedtime until a little after you wake up, the app is only a clock with one gentle line. You can always get in for ten minutes."
      >
        <Toggle checked={s.enabled} onChange={(v) => set((q) => { q.enabled = v; })} label="Phone-free mornings and bedtimes" />
      </Row>

      {s.enabled && (
        <>
          <Divider />
          <Row title="Morning" desc="The first minutes after you wake up.">
            <Toggle checked={s.morning} onChange={(v) => set((q) => { q.morning = v; })} label="Phone-free morning" />
          </Row>
          {s.morning && (
            <div style={{ marginTop: 12 }}>
              <Segmented
                value={String(s.morningMin)}
                onChange={(v) => set((q) => { q.morningMin = Number(v); })}
                options={[
                  { value: '15', label: '15 min' },
                  { value: '30', label: '30 min' },
                  { value: '45', label: '45 min' },
                  { value: '60', label: '1 hour' },
                ]}
              />
            </div>
          )}
          <Divider />
          <Row title="Bedtime" desc="From the time you go to bed until you wake up.">
            <Toggle checked={s.night} onChange={(v) => set((q) => { q.night = v; })} label="Phone-free bedtime" />
          </Row>
          <Divider />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 14 }}>
            <Field label="I wake up at">
              <TextInput type="time" value={s.wake} onChange={(e) => setTime('wake', e.target.value)} />
            </Field>
            <Field label="Weekends (optional)">
              <TextInput type="time" value={s.weekendWake ?? ''} onChange={(e) => setTime('weekendWake', e.target.value)} />
            </Field>
            {s.night && (
              <Field label="I go to bed at">
                <TextInput type="time" value={s.bed} onChange={(e) => setTime('bed', e.target.value)} />
              </Field>
            )}
          </div>
          {!data.settings.quiet && (
            <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              {data.sleepLogs.length >= 3
                ? 'These times come from your sleep log until you change them.'
                : 'These are starting times. Change them to fit you.'}
            </p>
          )}
        </>
      )}

      <Divider />
      <Row
        title="Bedside clock while charging"
        desc="From bedtime until you wake, if the phone is charging and the app is open, it turns into a dim amber clock and the screen stays on. Works even with the phone-free times off."
      >
        <Toggle
          checked={data.settings.bedsideClock !== false}
          onChange={(v) => update((d) => { d.settings.bedsideClock = v; })}
          label="Bedside clock while charging"
        />
      </Row>
      {hasScreenSaverClock() && (
        <>
          <Divider />
          <Row
            title="Also as the screen saver"
            desc="Android can show a calm clock whenever the phone charges, even with the app closed. Pick “LifeReimagined calm clock” in the screen saver settings. It turns dim amber at bedtime."
          >
            <Button variant="ghost" onClick={() => { void openScreenSaverSettings(); }}>Open</Button>
          </Row>
        </>
      )}
    </Card>
  );
}
