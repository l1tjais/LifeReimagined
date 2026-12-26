// Settings → Where you are: automatic Home / Work / Commute / Outdoors.
import { useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { Button, Card, Segmented, Toggle } from '../../ui/bits';
import { StaggerItem } from '../../ui/motion';
import { TextInput } from '../../ui/Sheet';
import { CONTEXT_META } from '../../lib/seed';
import type { ContextMode, PlaceAuto } from '../../types';
import { DEFAULT_PLACE_AUTO, getPosition, guessPlace, placeSettings, resumeAutoPlace, setPlaceManually } from '../../lib/place';
import { fmtMinute } from '../../lib/dayplan';

const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function PlaceSettingsCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const p = placeSettings(data);
  const [saving, setSaving] = useState<'home' | 'work' | null>(null);
  const manual = !!p.manualUntil && Date.now() < p.manualUntil;
  const guess = guessPlace(p, new Date());

  const set = (patch: Partial<PlaceAuto>) =>
    update((d) => { d.settings.placeAuto = { ...DEFAULT_PLACE_AUTO, ...d.settings.placeAuto, ...patch }; });

  const saveSpot = async (which: 'home' | 'work') => {
    setSaving(which);
    const pos = await getPosition(12000);
    setSaving(null);
    if (!pos) {
      toast('Couldn’t get your location. Allow location for LifeReimagined and try again.');
      return;
    }
    set({ [which]: pos, useLocation: true } as Partial<PlaceAuto>);
    toast(which === 'home' ? 'Saved this spot as Home' : 'Saved this spot as Work');
  };

  const until = p.manualUntil ? new Date(p.manualUntil) : null;

  return (
    <StaggerItem>
      <Card style={{ padding: 20 }}>
        <p style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Where you are</p>
        <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 16, lineHeight: 1.5 }}>
          Today changes what it shows for Home, Work, Commute and Outdoors. The app can switch by itself using your
          work hours, and on your phone also your saved spots. Your location is only checked while the app is open and
          never leaves this device.
        </p>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <div>
            <p style={{ fontSize: 13.5, fontWeight: 500 }}>Switch automatically</p>
            <p style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 1 }}>
              {!p.enabled
                ? 'Off — you pick on Today.'
                : manual && until
                  ? `Your pick holds until ${fmtMinute(until.getHours() * 60 + until.getMinutes())}.`
                  : `By your hours right now: ${CONTEXT_META[guess.mode].label.toLowerCase()} (${guess.reason.toLowerCase()}).`}
            </p>
          </div>
          <Toggle checked={p.enabled} label="Switch automatically" onChange={(v) => set({ enabled: v, manualUntil: undefined })} />
        </div>
        {manual && p.enabled && (
          <Button variant="ghost" style={{ marginBottom: 14, padding: '6px 12px', fontSize: 12.5 }} onClick={() => resumeAutoPlace(update)}>
            Back to automatic now
          </Button>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
          <span style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Work days</span>
          <div style={{ display: 'flex', gap: 4 }}>
            {DAYS.map((label, i) => {
              const on = p.workDays.includes(i);
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={on}
                  aria-label={['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][i]}
                  onClick={() => set({ workDays: on ? p.workDays.filter((x) => x !== i) : [...p.workDays, i].sort() })}
                  className="press"
                  style={{
                    width: 32, height: 32, borderRadius: 10, fontSize: 12.5, fontWeight: 600,
                    background: on ? 'var(--accent)' : 'var(--surface-tint)', color: on ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10, marginBottom: 16 }}>
          <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Start
            <TextInput type="time" value={p.workStart} onChange={(e) => set({ workStart: e.target.value || '09:00' })} />
          </label>
          <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>End
            <TextInput type="time" value={p.workEnd} onChange={(e) => set({ workEnd: e.target.value || '17:00' })} />
          </label>
          <label style={{ fontSize: 12, color: 'var(--text-muted)' }}>Commute (min)
            <TextInput type="number" min={0} max={180} value={String(p.commuteMin)} onChange={(e) => set({ commuteMin: Math.max(0, Math.min(180, parseInt(e.target.value, 10) || 0)) })} />
          </label>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 10 }}>
          <div>
            <p style={{ fontSize: 13.5, fontWeight: 500 }}>Use my location</p>
            <p style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 1 }}>Best on your phone. Away from both spots counts as Outdoors.</p>
          </div>
          <Toggle checked={p.useLocation} label="Use my location" onChange={(v) => set({ useLocation: v })} />
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
          <Button variant="ghost" onClick={() => void saveSpot('home')} disabled={saving !== null}>
            {saving === 'home' ? 'Finding you…' : p.home ? 'Home saved · update' : 'I’m home — save this spot'}
          </Button>
          <Button variant="ghost" onClick={() => void saveSpot('work')} disabled={saving !== null}>
            {saving === 'work' ? 'Finding you…' : p.work ? 'Work saved · update' : 'I’m at work — save this spot'}
          </Button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Where are you now?</span>
          <Segmented
            value={data.settings.contextMode}
            onChange={(v) => setPlaceManually(update, v as ContextMode)}
            options={(Object.keys(CONTEXT_META) as ContextMode[]).map((m) => ({ value: m, label: CONTEXT_META[m].label }))}
          />
        </div>
      </Card>
    </StaggerItem>
  );
}
