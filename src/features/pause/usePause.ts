// Keeps the Android side in step with your pause settings, and hands the app
// a trigger whenever a picked app was opened (or its play time ran out).
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppData } from '../../types';
import { configurePause, onPauseTrigger, pauseAvailable } from '../../lib/pauseGuard';
import type { PauseTrigger } from '../../lib/pauseGuard';

export function usePause(data: AppData, onTrigger: () => void) {
  const [trigger, setTriggerRaw] = useState<(PauseTrigger & { n: number }) | null>(null);
  const count = useRef(0);
  const setTrigger = useCallback((t: PauseTrigger | null) => {
    count.current += 1;
    setTriggerRaw(t ? { ...t, n: count.current } : null);
  }, []);
  const s = data.settings.appPause;
  const enabled = Boolean(s?.enabled) && data.settings.onboarded;
  const pkgKey = (s?.apps ?? []).map((a) => a.pkg).sort().join(',');

  useEffect(() => {
    if (!pauseAvailable()) return;
    void configurePause(enabled, pkgKey ? pkgKey.split(',') : []);
  }, [enabled, pkgKey]);

  useEffect(() => onPauseTrigger((t) => { setTrigger(t); onTrigger(); }), [onTrigger, setTrigger]);

  const tryIt = useCallback((mode: 'open' | 'timeup' = 'open', pkg = '', label = 'a game') => setTrigger({ pkg, label, mode, at: Date.now() }), [setTrigger]);
  const close = useCallback(() => setTrigger(null), [setTrigger]);
  /** A link to a distracting site, caught inside this app, gets the same two steps. */
  const fromLink = useCallback((url: string) => setTrigger({ pkg: '', label: 'a site', mode: 'open', at: Date.now(), url }), [setTrigger]);
  return { trigger, tryIt, close, fromLink };
}
