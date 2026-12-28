import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { prettyDate, isoOf } from '../../lib/date';
import { deletePhoto, getPhotos, isPhotoRef, photoKeyFromRef, savePhoto, toPhotoRef } from '../../lib/photoStore';
import { Card, Chip, Icon } from '../../ui/bits';
import { springSnappy } from '../../ui/motion';
import { useScrub } from '../../ui/Scrub';
import { trendSeries } from '../food/foodLogic';

/**
 * Weight journey v2: an interactive line chart with hover crosshair, a range
 * toggle (30/90/all), and a progress-photo strip attached to weigh-ins.
 */
export function WeightChart() {
  const { data, update } = useStore();
  const toast = useToast();
  const [range, setRange] = useState<'30' | '90' | 'all'>('90');
  const [photoFor, setPhotoFor] = useState<string | null>(null);
  const [photoMap, setPhotoMap] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  // Resolve IndexedDB photo references to displayable data URLs.
  useEffect(() => {
    const refs = data.weighIns
      .filter((w) => isPhotoRef(w.photo))
      .map((w) => photoKeyFromRef(w.photo!));
    if (!refs.length) {
      setPhotoMap({});
      return;
    }
    let cancelled = false;
    void getPhotos(refs).then((loaded) => {
      if (!cancelled) setPhotoMap(loaded);
    });
    return () => { cancelled = true; };
  }, [data.weighIns]);

  const resolvePhoto = (ref?: string): string | undefined => {
    if (!ref) return undefined;
    if (isPhotoRef(ref)) return photoMap[photoKeyFromRef(ref)];
    return ref;
  };

  const W = 560; const H = 190; const PADL = 34; const PADR = 14; const PADT = 14; const PADB = 26;

  // Each weigh-in with its trend: the trend leads, the day's scale number sits softly behind it.
  const series = useMemo(() => {
    const all = trendSeries(data.weighIns);
    if (range === 'all') return all;
    const days = range === '30' ? 30 : 90;
    const from = new Date(); from.setDate(from.getDate() - days);
    return all.filter((w) => w.date >= isoOf(from));
  }, [data.weighIns, range]);

  const pts = series.map((w) => w.trend);
  const raw = series.map((w) => w.kg);
  const min = Math.min(...raw, ...pts, data.profile.goalWeightKg ?? Infinity);
  const max = Math.max(...raw, ...pts);
  const span = (max - min) || 1;

  const xOf = (i: number) => PADL + (i / Math.max(1, series.length - 1)) * (W - PADL - PADR);
  const yOf = (v: number) => PADT + (1 - (v - min) / span) * (H - PADT - PADB);

  let line = '';
  series.forEach((w, i) => {
    const x = xOf(i); const y = yOf(w.trend);
    if (i === 0) line = `M ${x} ${y}`;
    else {
      const px = xOf(i - 1); const py = yOf(series[i - 1].trend);
      const mx = (px + x) / 2;
      line += ` C ${mx} ${py}, ${mx} ${y}, ${x} ${y}`;
    }
  });
  const area = series.length > 1 ? `${line} L ${xOf(series.length - 1)} ${H - PADB} L ${PADL} ${H - PADB} Z` : '';

  const goalY = data.profile.goalWeightKg ? yOf(data.profile.goalWeightKg) : null;

  // Slide a finger (or the mouse) along the line to read each weigh-in.
  const scrub = useScrub({ count: series.length, points: true, inset: [PADL / W, PADR / W] });
  const hover = scrub.active;

  const hovered = hover !== null ? series[hover] : null;
  const withPhotos = data.weighIns.filter((w) => w.photo).sort((a, b) => a.date.localeCompare(b.date));

  const pickPhoto = (weighInId: string) => {
    setPhotoFor(weighInId);
    fileRef.current?.click();
  };

  const onPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !photoFor) return;
    const targetId = photoFor;
    const reader = new FileReader();
    reader.onload = () => {
      // Downscale to keep localStorage sane (~320px wide)
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 320 / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
        const url = canvas.toDataURL('image/jpeg', 0.72);
        const existing = data.weighIns.find((x) => x.id === targetId);
        if (!existing) {
          setPhotoFor(null);
          toast('That weigh-in no longer exists');
          return;
        }
        void savePhoto(targetId, url).then(() => {
          const ref = toPhotoRef(targetId);
          setPhotoMap((m) => ({ ...m, [targetId]: url }));
          update((d) => {
            const w = d.weighIns.find((x) => x.id === targetId);
            if (w) w.photo = ref;
          });
          setPhotoFor(null);
          toast('Progress photo attached');
        });
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  // Attach to the most recent weigh-in (by date) — never overwrite an older photo.
  const attachPhoto = () => {
    const latest = [...data.weighIns].sort((a, b) => a.date.localeCompare(b.date)).pop();
    if (!latest) {
      toast('Log a weigh-in first, then attach a photo to it');
      return;
    }
    pickPhoto(latest.id);
  };

  const removePhoto = (weighInId: string) => {
    const w = data.weighIns.find((x) => x.id === weighInId);
    if (!w || !w.photo) return;
    const prevRef = w.photo;
    const prevUrl = resolvePhoto(prevRef);
    const idbKey = isPhotoRef(prevRef) ? photoKeyFromRef(prevRef) : null;
    update((d) => {
      const target = d.weighIns.find((x) => x.id === weighInId);
      if (target) delete target.photo;
    });
    if (idbKey) void deletePhoto(idbKey);
    toast('Photo removed', () => {
      if (idbKey && prevUrl) {
        void savePhoto(idbKey, prevUrl).then(() => {
          setPhotoMap((m) => ({ ...m, [idbKey]: prevUrl }));
        });
      }
      update((d) => {
        const target = d.weighIns.find((x) => x.id === weighInId);
        if (target) target.photo = prevRef;
      });
    });
  };

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <p style={{ fontSize: 15, fontWeight: 500 }}>Trend weight</p>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {pts.length > 1 && (
            <Chip tone={pts[pts.length - 1] <= pts[0] ? 'good' : 'warn'}>
              {(pts[pts.length - 1] - pts[0]).toFixed(1)} kg
            </Chip>
          )}
          {(['30', '90', 'all'] as const).map((r) => (
            <button
              key={r}
              onClick={() => { setRange(r); scrub.clear(); }}
              className="press"
              style={{
                fontSize: 12, fontWeight: 500, padding: '4px 10px', borderRadius: 'var(--r-pill)',
                background: range === r ? 'var(--accent)' : 'var(--surface-tint)',
                color: range === r ? 'var(--accent-contrast)' : 'var(--text-secondary)',
              }}
            >
              {r === 'all' ? 'All' : r + 'd'}
            </button>
          ))}
        </div>
      </div>

      {series.length < 2 ? (
        <p style={{ fontSize: 13, color: 'var(--text-muted)', padding: '24px 0 8px' }}>
          Log a couple of weigh-ins and the trend draws itself.
        </p>
      ) : (
        <div style={{ marginTop: 16, position: 'relative' }}>
          <svg
            {...scrub.bind}
            viewBox={`0 0 ${W} ${H}`}
            style={{ ...scrub.bind.style, width: '100%', display: 'block' }}
            aria-label="Your weight over time. Slide along to read each weigh-in."
          >
            {/* goal line */}
            {goalY !== null && goalY > 0 && goalY < H && (
              <>
                <line x1={PADL} y1={goalY} x2={W - PADR} y2={goalY} stroke="var(--sand)" strokeWidth={1} strokeDasharray="4 4" opacity={0.6} />
                <text x={W - PADR - 2} y={goalY - 5} textAnchor="end" fontSize={10} fill="var(--sand)">
                  goal {data.profile.goalWeightKg} kg
                </text>
              </>
            )}
            {/* min/max labels */}
            <text x={4} y={yOf(max) + 4} fontSize={10} fill="var(--text-muted)">{max.toFixed(1)}</text>
            <text x={4} y={yOf(min) + 4} fontSize={10} fill="var(--text-muted)">{min.toFixed(1)}</text>

            {/* the day's scale numbers, soft dots behind the trend */}
            {series.map((w, i) => (
              <circle key={`raw${w.id}`} cx={xOf(i)} cy={yOf(w.kg)} r={2.6} fill="var(--text-muted)" opacity={0.35} />
            ))}
            <motion.path d={area} fill="var(--accent)" opacity={0.10} initial={{ opacity: 0 }} animate={{ opacity: 0.1 }} />
            <motion.path
              d={line}
              fill="none" stroke="var(--accent)" strokeWidth={2.4} strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 1.1, ease: [0.3, 0.9, 0.3, 1] }}
            />
            {/* hover crosshair */}
            {hover !== null && series[hover] && (
              <>
                <line x1={xOf(hover)} y1={PADT} x2={xOf(hover)} y2={H - PADB} stroke="var(--line-strong)" strokeWidth={1} />
                <circle cx={xOf(hover)} cy={yOf(series[hover].kg)} r={3.5} fill="var(--text-muted)" />
                <circle cx={xOf(hover)} cy={yOf(series[hover].trend)} r={5} fill="var(--accent)" stroke="var(--surface-solid)" strokeWidth={2} />
              </>
            )}
            {/* photos on the line: small suns */}
            {series.map((w, i) => w.photo && (
              <circle key={w.id} cx={xOf(i)} cy={yOf(w.trend)} r={4} fill="var(--sand)" stroke="var(--surface-solid)" strokeWidth={1.5} />
            ))}
            {/* date axis (first & last) */}
            {series.length > 1 && (
              <>
                <text x={PADL} y={H - 8} fontSize={10} fill="var(--text-muted)">{prettyDate(series[0].date)}</text>
                <text x={W - PADR} y={H - 8} textAnchor="end" fontSize={10} fill="var(--text-muted)">{prettyDate(series[series.length - 1].date)}</text>
              </>
            )}
          </svg>

          {/* hover tooltip */}
          <AnimatePresence>
            {hovered && (
              <motion.div
                key={hovered.id}
                initial={{ opacity: 0, y: 6, x: '-50%' }}
                animate={{ opacity: 1, y: 0, x: '-50%' }}
                exit={{ opacity: 0, x: '-50%' }}
                transition={{ duration: 0.15 }}
                className="card-solid"
                style={{
                  position: 'absolute',
                  left: `${(xOf(hover!) / W) * 100}%`,
                  top: 0,
                  padding: '7px 12px', borderRadius: 'var(--r-sm)', pointerEvents: 'none',
                  whiteSpace: 'nowrap', boxShadow: 'var(--shadow-lift)',
                }}
              >
                <p className="num" style={{ fontSize: 14, fontWeight: 500 }}>{hovered.trend.toFixed(1)} kg trend</p>
                <p className="num" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Scale said {hovered.kg.toFixed(1)}</p>
                <p style={{ fontSize: 11, color: 'var(--text-muted)' }}>{prettyDate(hovered.date)}</p>
                {resolvePhoto(hovered.photo) && (
                  <img src={resolvePhoto(hovered.photo)} alt="Progress" style={{ width: 64, borderRadius: 8, marginTop: 6, display: 'block' }} />
                )}
              </motion.div>
            )}
          </AnimatePresence>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.45 }}>
            The line is your trend. The grey dots are what the scale said each day: water and salt move them, the trend barely.
          </p>
        </div>
      )}

      {/* progress photo strip */}
      <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <p style={{ fontSize: 14, fontWeight: 500 }}>Progress photos</p>
          <button onClick={attachPhoto} style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500 }}>
            Attach photo
          </button>
          <input ref={fileRef} type="file" accept="image/*" onChange={onPhoto} style={{ display: 'none' }} />
        </div>
        {withPhotos.length === 0 ? (
          <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Same pose, same light, every few weeks. Photos show what the scale can't.
          </p>
        ) : (
          <div style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 4 }} className="scroll-y">
            {withPhotos.map((w, i) => {
              const src = resolvePhoto(w.photo);
              return (
                <motion.div
                  key={w.id}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ ...springSnappy, delay: i * 0.04 }}
                  whileHover={{ y: -4, scale: 1.03 }}
                  style={{ flexShrink: 0, textAlign: 'center', position: 'relative' }}
                >
                  {src ? (
                    <img src={src} alt={`Progress ${prettyDate(w.date)}`} style={{ width: 74, height: 96, objectFit: 'cover', borderRadius: 'var(--r-sm)', border: '1px solid var(--line)', display: 'block' }} />
                  ) : (
                    <div style={{ width: 74, height: 96, borderRadius: 'var(--r-sm)', border: '1px solid var(--line)', background: 'var(--surface-tint)' }} />
                  )}
                  <button
                    type="button"
                    onClick={() => removePhoto(w.id)}
                    aria-label={`Remove photo from ${prettyDate(w.date)}`}
                    className="press"
                    style={{
                      position: 'absolute', top: 4, right: 4, width: 20, height: 20, borderRadius: '50%',
                      background: 'rgba(16,20,30,0.68)', color: '#fff',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                  >
                    <Icon name="X" size={11} />
                  </button>
                  <p className="num" style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 4 }}>{w.kg.toFixed(1)}</p>
                  <p style={{ fontSize: 10, color: 'var(--text-muted)' }}>{w.date.slice(5)}</p>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
}

// Also used by Health quick button
export function WeightButton() {
  return null;
}

export {};
