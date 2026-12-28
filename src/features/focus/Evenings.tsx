// Evenings: when the tech day ends, and what the app does after that.
// Lives on Mind (it used to sit in Settings > Life rhythms).
import { useStore } from '../../lib/store';
import { Card, Toggle } from '../../ui/bits';
import { Field, TextInput } from '../../ui/Sheet';
import { parseHHMM } from '../../lib/date';
import type { AppData } from '../../types';

export const eveningsSummary = (d: AppData): string =>
  [`Digital sunset ${d.settings.sunsetTime}`, d.settings.guardEnabled ? 'wind-down pause on' : null].filter(Boolean).join(' · ');

function Row({ title, body, checked, onChange }: { title: string; body: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
      <div>
        <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>{title}</p>
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.5, maxWidth: 340 }}>{body}</p>
      </div>
      <Toggle checked={checked} onChange={onChange} label={title} />
    </div>
  );
}

export function EveningsCard() {
  const { data, update } = useStore();
  return (
    <Card style={{ padding: 20 }}>
      <p style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Digital sunset</p>
      <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 16, lineHeight: 1.5 }}>
        When the tech day ends. After this the app gets quieter and helps you put the phone down.
      </p>
      <Field label="Digital sunset">
        <TextInput
          type="time"
          value={data.settings.sunsetTime}
          onChange={(e) => {
            const next = e.target.value;
            if (parseHHMM(next) !== null) update((d) => { d.settings.sunsetTime = next; });
          }}
        />
      </Field>
      <div style={{ height: 1, background: 'var(--line)', margin: '6px 0 14px' }} />
      <Row
        title="Evening wind-down guard"
        body="After your digital sunset, shows a gentle full-screen pause once per evening asking what you came for."
        checked={data.settings.guardEnabled}
        onChange={(v) => update((d) => { d.settings.guardEnabled = v; })}
      />
      <div style={{ height: 1, background: 'var(--line)', margin: '14px 0' }} />
      <Row
        title="Evening soft curtain"
        body="After sunset, tucks Money and Plans away on the Today screen so you can wind down peacefully."
        checked={data.settings.softCurtainEnabled}
        onChange={(v) => update((d) => { d.settings.softCurtainEnabled = v; })}
      />
    </Card>
  );
}
