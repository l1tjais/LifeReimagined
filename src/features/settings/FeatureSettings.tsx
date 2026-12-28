// Settings > What you use: switch whole screens and parts of screens on and off.
// Switching off only hides things. Nothing is deleted, and switching back on
// brings everything back where it was.
import { AnimatePresence, motion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { Card, Icon, Toggle } from '../../ui/bits';
import { FEATURE_AREAS, featureOn } from '../../lib/features';
import type { FeatureId } from '../../lib/features';
import { springSnappy } from '../../ui/motion';

export function featuresSummary(off: Partial<Record<string, boolean>> | undefined): string {
  const hidden = Object.values(off ?? {}).filter((v) => v === false).length;
  return hidden === 0 ? 'Everything is on. Switch off what you don’t use' : `${hidden} switched off · change it any time`;
}

export function FeatureSettingsCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const off = data.settings.features ?? {};
  const anyOff = Object.values(off).some((v) => v === false);

  const set = (id: FeatureId, value: boolean, name: string) => {
    const before = data.settings.features;
    update((d) => {
      const next = { ...d.settings.features };
      if (value) delete next[id]; else next[id] = false;
      d.settings.features = Object.keys(next).length ? next : undefined;
    });
    if (!value) {
      toast(`${name} is hidden. Nothing was deleted.`, () => update((d) => { d.settings.features = before; }));
    }
  };

  const showAll = () => {
    const before = data.settings.features;
    update((d) => { d.settings.features = undefined; });
    toast('Everything is back on', () => update((d) => { d.settings.features = before; }));
  };

  return (
    <Card style={{ padding: 20 }}>
      <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: 14 }}>
        Switch off what you don’t use and it leaves the app: the tab bar, Today, the + button and suggestions.
        It only hides it. Everything you saved stays, and switching it back on brings it all back.
      </p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="lr-feature-area" style={{ opacity: 0.75 }}>
          <span className="lr-fold-icon" style={{ color: 'var(--accent)', background: 'var(--accent-soft)' }}>
            <Icon name="Home" size={17} />
          </span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>Today and Settings</span>
            <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>Always there. Arrange Today’s cards with the sliders button on Today.</span>
          </span>
        </div>

        {FEATURE_AREAS.map((area) => {
          const areaOn = off[area.id] !== false;
          return (
            <div key={area.id} className="lr-feature-group">
              <div className="lr-feature-area">
                <span
                  className="lr-fold-icon"
                  style={{ color: areaOn ? 'var(--accent)' : 'var(--text-muted)', background: areaOn ? 'var(--accent-soft)' : 'var(--surface-tint)' }}
                >
                  <Icon name={area.icon} size={17} />
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: areaOn ? 'var(--text)' : 'var(--text-muted)' }}>{area.name}</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>{areaOn ? area.desc : 'Hidden. Your data is kept.'}</span>
                </span>
                <Toggle checked={areaOn} onChange={(v) => set(area.id, v, area.name)} label={`Use ${area.name}`} />
              </div>
              <AnimatePresence initial={false}>
                {areaOn && area.parts.length > 0 && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={springSnappy}
                    style={{ overflow: 'hidden' }}
                  >
                    <div className="lr-feature-parts">
                      {area.parts.map((p) => {
                        const partOn = featureOn(data, p.id);
                        return (
                          <div key={p.id} className="lr-feature-part">
                            <span style={{ flex: 1, minWidth: 0 }}>
                              <span style={{ display: 'block', fontSize: 13.5, fontWeight: 500, color: partOn ? 'var(--text)' : 'var(--text-muted)' }}>{p.name}</span>
                              <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-muted)' }}>{p.desc}</span>
                            </span>
                            <Toggle checked={partOn} onChange={(v) => set(p.id, v, p.name)} label={`Use ${p.name}`} />
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>

      {anyOff && (
        <button type="button" className="lr-fold-less" onClick={showAll} style={{ marginTop: 12, color: 'var(--accent)' }}>
          <Icon name="Refresh" size={14} /> Switch everything back on
        </button>
      )}
    </Card>
  );
}
