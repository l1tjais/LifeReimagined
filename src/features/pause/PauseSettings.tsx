// Settings for the pause (Android only): turn it on, allow the two Android
// permissions with a plain explanation of each, pick which apps it covers,
// and switch it off any time.
import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { useStore } from '../../lib/store';
import { Button, Card, Icon, Segmented, Toggle } from '../../ui/bits';
import { Sheet } from '../../ui/Sheet';
import { listPhoneApps, openAppSettings, openShowOnTop, openUsageAccess, pauseAvailable, pauseStatus } from '../../lib/pauseGuard';
import type { PauseStatus, PhoneApp } from '../../lib/pauseGuard';
import type { AppPauseSettings } from '../../types';
import { KIND_LABEL, appKind, kindOrder } from './appKinds';

const DEFAULTS: AppPauseSettings = { enabled: false, apps: [], askAgainMin: 30 };

/** Re-reads the Android permission state now and whenever you come back to the app. */
function usePauseStatus(): [PauseStatus | null, () => void] {
  const [status, setStatus] = useState<PauseStatus | null>(null);
  const refresh = useCallback(() => { void pauseStatus().then(setStatus); }, []);
  useEffect(() => {
    refresh();
    let remove: (() => void) | null = null;
    void CapacitorApp.addListener('resume', refresh).then((h) => { remove = () => void h.remove(); }).catch(() => {});
    const onVis = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { remove?.(); document.removeEventListener('visibilitychange', onVis); };
  }, [refresh]);
  return [status, refresh];
}

export function PauseSettingsCard({ onTry, children }: { onTry: () => void; children?: ReactNode }) {
  const { data, update } = useStore();
  const s = data.settings.appPause ?? DEFAULTS;
  const [status] = usePauseStatus();
  const [picking, setPicking] = useState(false);
  const [feedApps, setFeedApps] = useState<PhoneApp[]>([]);

  // Once: if social media apps on this phone aren't covered yet, offer to add them.
  useEffect(() => {
    if (!pauseAvailable() || !s.enabled || s.feedsOffered || s.apps.length === 0) return;
    let live = true;
    void listPhoneApps().then((list) => {
      if (!live) return;
      const chosen = new Set(s.apps.map((a) => a.pkg));
      setFeedApps(list.filter((a) => appKind(a) === 'feed' && !chosen.has(a.pkg)));
    });
    return () => { live = false; };
  }, [s.enabled, s.feedsOffered, s.apps]);

  if (!pauseAvailable()) return null;

  const set = (fn: (p: AppPauseSettings) => void) => update((d) => {
    const p = d.settings.appPause ?? { ...DEFAULTS };
    fn(p);
    d.settings.appPause = p;
  });

  const ready = Boolean(status?.usageAccess && status?.showOnTop);

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
        <div style={{ display: 'flex', gap: 11 }}>
          <span style={{ width: 34, height: 34, borderRadius: 'var(--r-sm)', flexShrink: 0, background: 'var(--accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="Leaf" size={17} style={{ color: 'var(--accent)' }} />
          </span>
          <div>
            <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>The pause</p>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.5, maxWidth: 340 }}>
              Before a game or an app you pick, it asks what you need right now. A gentle question, never a lock.
            </p>
          </div>
        </div>
        <Toggle
          checked={s.enabled}
          onChange={(v) => {
            set((p) => { p.enabled = v; });
            if (v && s.apps.length === 0) setPicking(true);
          }}
          label="The pause"
        />
      </div>

      {s.enabled && status && !ready && (
        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p className="eyebrow">Two steps so the app can notice</p>
          <PermissionStep
            done={status.usageAccess}
            icon="Activity"
            title="See which app is open"
            android='Android calls this "Usage access".'
            why="Only the app's name and when it opened. Never what's on screen. It stays on this phone."
            action="Allow usage access"
            onAllow={() => void openUsageAccess()}
          />
          <PermissionStep
            done={status.showOnTop}
            icon="Sparkles"
            title="Show the pause on top"
            android='Android calls this "Display over other apps".'
            why="Lets the question come up over the game for a moment."
            action="Allow showing on top"
            onAllow={() => void openShowOnTop()}
          />
          <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Find LifeReimagined in the list Android opens, switch it on, then come back here.
          </p>
        </div>
      )}

      {s.enabled && !s.feedsOffered && feedApps.length > 0 && (
        <div style={{ marginTop: 16, background: 'var(--accent-soft)', borderRadius: 'var(--r-md)', padding: '12px 14px' }}>
          <p style={{ fontSize: 14, fontWeight: 600 }}>Add social media too?</p>
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.5 }}>
            {feedApps.slice(0, 4).map((a) => a.label).join(', ')}{feedApps.length > 4 ? ` and ${feedApps.length - 4} more` : ''}. The pause will say "The feed can wait." before them.
          </p>
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <Button onClick={() => set((p) => {
              p.apps = [...p.apps, ...feedApps.map((a) => ({ pkg: a.pkg, label: a.label, game: false }))];
              p.feedsOffered = true;
            })}>Add them</Button>
            <Button variant="ghost" onClick={() => set((p) => { p.feedsOffered = true; })}>No thanks</Button>
          </div>
        </div>
      )}

      {s.enabled && (
        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div>
              <p style={{ fontSize: 14 }}>Apps it covers</p>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {s.apps.length === 0 ? 'None picked yet' : s.apps.slice(0, 3).map((a) => a.label).join(', ') + (s.apps.length > 3 ? ` and ${s.apps.length - 3} more` : '')}
              </p>
            </div>
            <Button variant="ghost" onClick={() => setPicking(true)}>Pick apps</Button>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <p style={{ fontSize: 14 }}>Ask again after</p>
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>When you open an app without choosing</p>
            </div>
            <Segmented
              value={String(s.askAgainMin)}
              onChange={(v) => set((p) => { p.askAgainMin = Number(v); })}
              options={[{ value: '15', label: '15 min' }, { value: '30', label: '30 min' }, { value: '60', label: '1 h' }]}
            />
          </div>
          {ready && status && !status.batteryUnrestricted && (
            <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-sm)', padding: '12px 14px', fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Some phones stop apps in the background to save battery. If the pause stops showing up, set this app's battery use to "Unrestricted".
              <div style={{ marginTop: 8 }}><Button variant="ghost" onClick={() => void openAppSettings()}>Open app settings</Button></div>
            </div>
          )}
          {ready && (
            <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              A small quiet notification stays in the tray while the pause is on. Android needs it to keep the pause working. What you tap or write in the pause stays on this phone.
            </p>
          )}
          {children && <div style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>{children}</div>}
          <div><Button variant="ghost" onClick={onTry}><Icon name="Bolt" size={14} /> Try the pause</Button></div>
        </div>
      )}

      <AppPicker open={picking} onClose={() => setPicking(false)} />
    </Card>
  );
}

function PermissionStep({ done, icon, title, android, why, action, onAllow }: {
  done: boolean; icon: 'Activity' | 'Sparkles'; title: string; android: string; why: string; action: string; onAllow: () => void;
}) {
  return (
    <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: '12px 14px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Icon name={icon} size={17} style={{ color: 'var(--accent)' }} />
        <div style={{ flex: 1 }}>
          <p style={{ fontSize: 14, fontWeight: 600 }}>{title}</p>
          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>{android}</p>
        </div>
        {done && <Icon name="Check" size={18} style={{ color: 'var(--good)' }} />}
      </div>
      <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 8, lineHeight: 1.5 }}>{why}</p>
      {!done && <div style={{ marginTop: 10 }}><Button onClick={onAllow}>{action}</Button></div>}
    </div>
  );
}

function AppPicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, update } = useStore();
  const chosen = new Set((data.settings.appPause?.apps ?? []).map((a) => a.pkg));
  const [apps, setApps] = useState<PhoneApp[] | null>(null);

  useEffect(() => {
    if (!open || apps) return;
    void listPhoneApps().then((raw) => {
      const list = raw.slice().sort((a, b) => kindOrder(appKind(a)) - kindOrder(appKind(b)) || a.label.localeCompare(b.label));
      setApps(list);
      // First time: start with games and social media already picked.
      if ((data.settings.appPause?.apps ?? []).length === 0) {
        const start = list.filter((a) => appKind(a) === 'game' || appKind(a) === 'feed').map((a) => ({ pkg: a.pkg, label: a.label, game: a.game }));
        if (start.length) update((d) => { d.settings.appPause = { ...(d.settings.appPause ?? DEFAULTS), apps: start, feedsOffered: true }; });
      }
    });
  }, [open, apps, data.settings.appPause?.apps, update]);

  const toggle = (a: PhoneApp, on: boolean) => update((d) => {
    const p = d.settings.appPause ?? { ...DEFAULTS };
    p.apps = on ? [...p.apps.filter((x) => x.pkg !== a.pkg), { pkg: a.pkg, label: a.label, game: a.game }] : p.apps.filter((x) => x.pkg !== a.pkg);
    d.settings.appPause = p;
  });

  return (
    <Sheet open={open} onClose={onClose} title="Pause before these apps">
      {apps === null && <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Looking at your apps…</p>}
      {apps && apps.length === 0 && <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Couldn't list your apps on this phone.</p>}
      {apps && apps.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8, lineHeight: 1.5 }}>Games and social media are at the top and already picked. Add any app that pulls you in. Android only says which app is open, not which website, so adding a browser covers every site in it.</p>
          {apps.map((a) => (
            <div key={a.pkg} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0', borderBottom: '1px solid var(--line)' }}>
              {a.icon ? <img src={a.icon} alt="" width={32} height={32} style={{ borderRadius: 9 }} /> : <span style={{ width: 32, height: 32, borderRadius: 9, background: 'var(--surface-tint)' }} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.label}</p>
                {KIND_LABEL[appKind(a)] && <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>{KIND_LABEL[appKind(a)]}</p>}
              </div>
              <Toggle checked={chosen.has(a.pkg)} onChange={(v) => toggle(a, v)} label={a.label} />
            </div>
          ))}
        </div>
      )}
      <div style={{ marginTop: 14 }}><Button onClick={onClose} style={{ width: '100%' }}>Done</Button></div>
    </Sheet>
  );
}
