// Mind > Looking back: big wins, how your days went, then and now, the memory jar,
// what drives your energy and your year in squares. (It used to sit on Life.)
import { motion } from 'framer-motion';
import { useStore } from '../../lib/store';
import { lastNDays, todayISO } from '../../lib/date';
import { Card, Chip } from '../../ui/bits';
import { featureCheck } from '../../lib/features';
import { WinsJournal } from '../rough/Wins';
import { ThenAndNowCard } from '../about/AboutYou';
import { MemoryJar } from '../life/PlacesWaterJar';
import { InsightsCard } from '../health/HealthExtras';
import { YourYear } from '../year/YourYear';
import type { AppData } from '../../types';

export const LOOK_BACK_FOLD = 'mind-back';

export function lookingBackSummary(data: AppData): string {
  const on = featureCheck(data);
  const ratingToday = data.ratings.find((r) => r.date === todayISO());
  return [
    on('focus.lookingBack') ? (ratingToday ? `Today rated ${ratingToday.rating} of 5` : 'Your days') : null,
    on('focus.wins') && data.wins.length ? `${data.wins.length} big win${data.wins.length === 1 ? '' : 's'}` : null,
    on('focus.lookingBack') ? `${data.memories.length} in the memory jar` : null,
  ].filter(Boolean).join(' · ') || 'Big wins';
}

export function LookingBack() {
  const { data } = useStore();
  const on = featureCheck(data);
  const ratingToday = data.ratings.find((r) => r.date === todayISO());
  // last 14 days rating mosaic
  const mosaic = lastNDays(14).map((d) => ({ date: d, r: data.ratings.find((x) => x.date === d)?.rating ?? 0 }));
  return (
                  <div className="lr-fold-stack">
                  {on('focus.wins') && <WinsJournal />}
                  {on('focus.lookingBack') && <>
                  <Card style={{ padding: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <p style={{ fontSize: 15, fontWeight: 500 }}>How was today, really?</p>
                      <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                        Rated in the check-in at the top of Mind. Over weeks, this shows the shape of your life.
                      </p>
                    </div>
                    {ratingToday ? (
                      <Chip tone="good">Logged: {'★'.repeat(ratingToday.rating)}{'☆'.repeat(5 - ratingToday.rating)}</Chip>
                    ) : (
                      <Chip>Not rated yet</Chip>
                    )}
                  </div>
                  {mosaic.some((m) => m.r > 0) && (
                    <div style={{ display: 'flex', gap: 7, marginTop: 18, flexWrap: 'wrap' }}>
                      {mosaic.map((m) => (
                        <motion.div key={m.date} whileHover={{ scale: 1.2 }} title={`${m.date}: ${m.r ? m.r + '/5' : 'not logged'}`}
                          style={{
                            width: 26, height: 26, borderRadius: 8,
                            background: m.r === 0 ? 'var(--surface-tint-strong)'
                              : m.r <= 2 ? 'var(--bad-soft)' : m.r === 3 ? 'var(--warn-soft)' : 'var(--good-soft)',
                            border: m.r === 0 ? '1px dashed var(--line-strong)' : '1px solid transparent',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: 11, color: m.r >= 4 ? 'var(--good)' : m.r === 3 ? 'var(--warn)' : m.r > 0 ? 'var(--bad)' : 'var(--text-muted)',
                          }}>
                          {m.r > 0 ? m.r : '·'}
                        </motion.div>
                      ))}
                    </div>
                  )}
                </Card>
                
                  <ThenAndNowCard />

                  <MemoryJar />

                  <InsightsCard />

                  <YourYear />
                  </>}
                  </div>
  );
}
