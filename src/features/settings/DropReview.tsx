// Settings > What you use: "Not used lately" (the monthly "what to drop") and
// Settings > Try new things early. Both only hide things; nothing is ever deleted.
import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { Button, Card, Chip, Icon, Toggle } from '../../ui/bits';
import { springSnappy } from '../../ui/motion';
import { hapticSuccess, hapticTap } from '../../lib/native';
import { todayISO } from '../../lib/date';
import { KEEP_DAYS, UNUSED_DAYS, dropIdeas } from '../../lib/dropReview';
import type { DropIdea } from '../../lib/dropReview';
import { EARLY_FEATURES, earlyEnabled } from '../../lib/early';

export function dropSummary(n: number): string {
  return n === 0 ? '' : ` · ${n} not used lately`;
}

/** The "Not used lately" box at the top of What you use. */
export function DropReviewCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const t = todayISO();
  const ideas = dropIdeas(data, t);
  const paused = data.habits.filter((h) => h.archived);

  // Seeing the list here counts as this month's look, so Today stops offering it.
  const month = t.slice(0, 7);
  const seen = data.settings.dropReview?.seen;
  useEffect(() => {
    if (ideas.length && seen !== month) update((d) => { d.settings.dropReview = { ...d.settings.dropReview, seen: month }; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ideas.length > 0, seen, month]);

  const hideAll = (list: DropIdea[]) => {
    hapticSuccess();
    const before = { features: data.settings.features, paused: data.habits.filter((h) => h.archived).map((h) => h.id) };
    update((d) => {
      for (const i of list) {
        if (i.feature) d.settings.features = { ...d.settings.features, [i.feature]: false };
        if (i.habitId) { const h = d.habits.find((x) => x.id === i.habitId); if (h) h.archived = true; }
      }
    });
    const what = list.length === 1
      ? (list[0].kind === 'habit' ? `${list[0].name} is paused.` : `${list[0].name} is hidden.`)
      : `${list.length} things are hidden.`;
    toast(`${what} Nothing was deleted.`, () => update((d) => {
      d.settings.features = before.features;
      for (const h of d.habits) h.archived = before.paused.includes(h.id) || undefined;
    }));
  };

  const keep = (i: DropIdea) => {
    hapticTap();
    update((d) => {
      const st = d.settings.dropReview ?? {};
      d.settings.dropReview = { ...st, kept: { ...st.kept, [i.key]: t } };
    });
    toast(`Kept. The app won't ask about ${i.name} for ${Math.round(KEEP_DAYS / 30)} months.`, () => update((d) => {
      const kept = { ...d.settings.dropReview?.kept };
      delete kept[i.key];
      d.settings.dropReview = { ...d.settings.dropReview, kept };
    }));
  };

  const bringBack = (id: string, name: string) => {
    hapticSuccess();
    update((d) => { const h = d.habits.find((x) => x.id === id); if (h) h.archived = undefined; });
    toast(`${name} is back on your list, with all its days`);
  };

  return (
    <Card style={{ padding: 20 }}>
      <div id="drop-review" style={{ scrollMarginTop: 'calc(env(safe-area-inset-top) + 16px)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <span className="lr-fold-icon" style={{ color: 'var(--good)', background: 'var(--good-soft)' }}><Icon name="Leaf" size={17} /></span>
          <p style={{ fontSize: 14, fontWeight: 600, flex: 1 }}>Not used lately</p>
          {ideas.length > 1 && (
            <button type="button" className="lr-fold-less" style={{ color: 'var(--accent)', margin: 0 }} onClick={() => hideAll(ideas)}>
              Hide all {ideas.length}
            </button>
          )}
        </div>
        <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.55, marginBottom: ideas.length || paused.length ? 12 : 0 }}>
          {ideas.length
            ? `Things you haven't used in ${UNUSED_DAYS} days. Hide them to keep the app light: nothing is deleted, and you can switch them back on below.`
            : `Nothing to drop right now. Once a month the app looks for things you haven't used in ${UNUSED_DAYS} days and offers to hide them.`}
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <AnimatePresence initial={false}>
            {ideas.map((i) => (
              <motion.div
                key={i.key}
                layout
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={springSnappy}
                style={{ overflow: 'hidden' }}
              >
                <div className="lr-feature-group lr-feature-area" style={{ flexWrap: 'wrap' }}>
                  <span style={{ flex: '1 1 160px', minWidth: 0 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 600 }}>
                      {i.name}
                      {i.kind === 'habit' && <Chip>Habit</Chip>}
                    </span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>{i.why}</span>
                  </span>
                  <span style={{ display: 'flex', gap: 6 }}>
                    <Button variant="ghost" onClick={() => keep(i)} style={{ padding: '7px 14px', fontSize: 12 }}>Keep</Button>
                    <Button onClick={() => hideAll([i])} style={{ padding: '7px 14px', fontSize: 12 }}>{i.kind === 'habit' ? 'Pause' : 'Hide'}</Button>
                  </span>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {paused.length > 0 && (
          <div style={{ marginTop: ideas.length ? 14 : 0 }}>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Paused habits (their days are kept)</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {paused.map((h) => (
                <div key={h.id} className="lr-feature-group lr-feature-area" style={{ padding: '8px 12px' }}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 14, color: 'var(--text-secondary)' }}>{h.name}</span>
                  <button type="button" className="lr-fold-less" style={{ color: 'var(--accent)', margin: 0 }} onClick={() => bringBack(h.id, h.name)}>
                    <Icon name="Refresh" size={14} /> Bring back
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

/** Settings > Try new things early. */
export function EarlyFeaturesCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const on = earlyEnabled(data);
  const off = data.settings.early?.off ?? {};

  const setMain = (v: boolean) => {
    update((d) => { d.settings.early = { ...d.settings.early, on: v }; });
    if (v) toast(EARLY_FEATURES.length ? 'You’ll see new things before they’re finished' : 'You’ll see new things here first, as soon as there are some');
    else toast('Early things are hidden. Anything they saved is kept.');
  };
  const setOne = (id: string, v: boolean) => {
    update((d) => {
      const next = { ...d.settings.early?.off };
      if (v) delete next[id]; else next[id] = true;
      d.settings.early = { ...d.settings.early, off: Object.keys(next).length ? next : undefined };
    });
  };

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
        <div>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>Try new features early</p>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.5, maxWidth: 380 }}>
            See new things before they’re finished. They may change or go away. Switch any of them off below,
            or turn this off to hide them all. Nothing you save in them is deleted.
          </p>
        </div>
        <Toggle checked={on} onChange={setMain} label="Try new features early" />
      </div>
      <AnimatePresence initial={false}>
        {on && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={springSnappy}
            style={{ overflow: 'hidden' }}
          >
            <div style={{ height: 1, background: 'var(--line)', margin: '16px 0 12px' }} />
            {EARLY_FEATURES.length === 0 ? (
              <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.55 }}>
                Nothing to try right now. New things show up here first, marked Early.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {EARLY_FEATURES.map((f) => {
                  const fOn = off[f.id] !== true;
                  return (
                    <div key={f.id} className="lr-feature-group lr-feature-area">
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 600, color: fOn ? 'var(--text)' : 'var(--text-muted)' }}>
                          {f.name} <Chip tone="accent">Early</Chip>
                        </span>
                        <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>{f.desc} · {f.where}</span>
                      </span>
                      <Toggle checked={fOn} onChange={(v) => setOne(f.id, v)} label={`Use ${f.name}`} />
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}
