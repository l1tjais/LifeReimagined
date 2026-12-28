// The daily energy quest's goal level. Lives on Body next to the energy quest
// (it used to sit in Settings).
import { useStore } from '../../lib/store';
import { Card, Segmented } from '../../ui/bits';

export function EnergyGoalCard() {
  const { data, update } = useStore();
  return (
    <Card style={{ padding: 20 }}>
      <p style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Your energy goal</p>
      <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 16, lineHeight: 1.5 }}>
        One check-in a day, a streak for showing up. Your goal is the level a "good day" means for you.
      </p>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <span style={{ fontSize: 14, color: 'var(--text-secondary)' }}>Goal level (1–5)</span>
        <Segmented
          value={String(data.settings.energyGoal)}
          onChange={(v) => update((d) => { d.settings.energyGoal = Math.max(1, Math.min(5, parseInt(v, 10) || 4)); })}
          options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))}
        />
      </div>
    </Card>
  );
}
