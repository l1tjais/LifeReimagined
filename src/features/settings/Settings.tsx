import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { Button, Card, Chip, Icon, Segmented, Toggle } from '../../ui/bits';
import { Stagger, StaggerItem } from '../../ui/motion';
import { Field, Select, TextInput } from '../../ui/Sheet';
import type { ContextMode, DistractionSite } from '../../types';
import { blankData, seedData, CONTEXT_META } from '../../lib/seed';
import { PALETTES } from '../../lib/palettes';
import { getSavedSyncUrl, ingestTransferData, prepareTransferData, pullFromSyncHost, pushToSyncHost } from '../../lib/sync';
import { QrScannerSheet, SyncQrCode } from '../../ui/QrSync';
import { listPreSyncSnapshots, loadPreSyncSnapshot, savePreSyncSnapshot, SNAPSHOT_REASON_LABEL } from '../../lib/syncBackup';
import type { SnapshotInfo } from '../../lib/syncBackup';
import { isAndroidNative } from '../../lib/native';
import { APP_VERSION, GITHUB_RELEASES_URL } from '../../lib/version';
import { applyAndroidOtaUpdate, checkForGitHubUpdate, downloadAndInstallApk, hasInAppApkInstaller } from '../../lib/updater';
import type { UpdateCheckResult } from '../../lib/updater';
import { requestNotificationPermission, sendTestNotification } from '../../lib/notifications';
import { AutomationsCard, PauseWeekStrip } from '../automations/Automations';
import { useInterceptor } from '../interceptor/AntiBrowser';
import { uid } from '../../lib/format';
import { parseHHMM, todayISO } from '../../lib/date';

function DraftNumberInput({
  value, allowDecimal = false, allowEmpty = false, min, max, fallback, placeholder, onCommit,
}: {
  value: number | undefined;
  allowDecimal?: boolean;
  allowEmpty?: boolean;
  min?: number;
  max?: number;
  fallback?: number;
  placeholder?: string;
  onCommit: (v: number | undefined) => void;
}) {
  const [draft, setDraft] = useState(value !== undefined ? String(value) : '');
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(value !== undefined ? String(value) : '');
    }
  }, [value]);

  const pattern = allowDecimal ? /^\d+(\.\d+)?$/ : /^\d+$/;
  const clamp = (n: number) => {
    let out = n;
    if (min !== undefined) out = Math.max(min, out);
    if (max !== undefined) out = Math.min(max, out);
    return out;
  };

  return (
    <TextInput
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      placeholder={placeholder}
      value={draft}
      onFocus={() => { focusedRef.current = true; }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const trimmed = raw.trim().replace(',', '.');
        if (trimmed === '') {
          if (allowEmpty) onCommit(undefined);
          return;
        }
        if (!pattern.test(trimmed)) return;
        const n = allowDecimal ? parseFloat(trimmed) : parseInt(trimmed, 10);
        if (!Number.isFinite(n)) return;
        if (allowEmpty && n <= 0) return;
        if ((min !== undefined && n < min) || (max !== undefined && n > max)) return;
        onCommit(n);
      }}
      onBlur={() => {
        focusedRef.current = false;
        const trimmed = draft.trim().replace(',', '.');
        if (trimmed === '' && allowEmpty) {
          onCommit(undefined);
          setDraft('');
          return;
        }
        const n = allowDecimal ? parseFloat(trimmed) : parseInt(trimmed, 10);
        if (!Number.isFinite(n) || (allowEmpty && n <= 0)) {
          if (allowEmpty) {
            onCommit(undefined);
            setDraft('');
          } else {
            const final = fallback ?? value ?? min ?? 0;
            onCommit(final);
            setDraft(String(final));
          }
          return;
        }
        const clamped = clamp(n);
        onCommit(clamped);
        setDraft(String(clamped));
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}

export function Settings() {
  const { data, update } = useStore();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  // Local Wi-Fi sync state (Feature 4)
  const syncShell = (window as unknown as {
    lrShell?: {
      startSync?: () => Promise<{ url: string; pin: string; port: number }>;
      stopSync?: () => Promise<{ ok: boolean }>;
      updateSyncSnapshot?: (json: string) => void;
      onSyncStopped?: (cb: (info: { reason?: string }) => void) => () => void;
    };
  }).lrShell;
  const canHostSync = Boolean(syncShell?.startSync);
  const [hostInfo, setHostInfo] = useState<{ url: string; pin: string } | null>(null);
  const [syncUrl, setSyncUrl] = useState(() => getSavedSyncUrl());
  const [syncPin, setSyncPin] = useState('');
  const [syncBusy, setSyncBusy] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  // The PC stops hosting by itself after 10 minutes or after too many wrong
  // PINs. Clear the address and PIN on screen so they don't look still usable.
  useEffect(() => {
    const off = syncShell?.onSyncStopped?.((info) => {
      setHostInfo(null);
      toast(info?.reason === 'too-many-attempts'
        ? 'Sync stopped after too many wrong PINs. Start it again to get a new PIN.'
        : 'Wi-Fi sync timed out. Start it again when you need it.');
    });
    return () => off?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep Electron's hosted snapshot fresh whenever data changes while hosting.
  useEffect(() => {
    if (!hostInfo || !syncShell?.updateSyncSnapshot) return;
    let cancelled = false;
    void prepareTransferData(data).then((payload) => {
      if (!cancelled) syncShell.updateSyncSnapshot?.(JSON.stringify(payload));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hostInfo, data]);

  const startHosting = async () => {
    if (!syncShell?.startSync) return;
    try {
      const payload = await prepareTransferData(data);
      syncShell.updateSyncSnapshot?.(JSON.stringify(payload));
      const info = await syncShell.startSync();
      setHostInfo({ url: info.url, pin: info.pin });
      toast('Wi-Fi sync hosting started (10 min)');
    } catch {
      toast("Couldn't start sync server");
    }
  };

  const stopHosting = async () => {
    try { await syncShell?.stopSync?.(); } catch { /* ignore */ }
    setHostInfo(null);
    toast('Sync hosting stopped');
  };

  const pullSync = async () => {
    setSyncBusy(true);
    try {
      const clean = await pullFromSyncHost(syncUrl, syncPin);
      const backup = structuredClone(data);
      await savePreSyncSnapshot(backup, 'sync-from-pc');
      update((d) => { Object.assign(d, clean); });
      toast('Pulled latest data from PC', () => { update((d) => { Object.assign(d, backup); }); });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncBusy(false);
    }
  };

  const pushSync = async () => {
    setSyncBusy(true);
    try {
      await pushToSyncHost(syncUrl, syncPin, data);
      toast('Pushed data to PC');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncBusy(false);
    }
  };

  // Settings shares the app-wide interceptor hook so "Test intercept" opens
  // the same full-screen pause the real thing uses (without re-patching window.open).
  const interceptor = useInterceptor({ patch: false });

  const exportData = async () => {
    const exported = await prepareTransferData(data);
    const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lifereimagined-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('Backup exported');
  };

  const importData = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      void (async () => {
        try {
          const parsed = JSON.parse(reader.result as string) as unknown;
          const clean = await ingestTransferData(parsed);
          const backup = structuredClone(data);
          await savePreSyncSnapshot(backup, 'import');
          update((d) => { Object.assign(d, clean); });
          toast('Backup restored', () => { update((d) => { Object.assign(d, backup); }); });
        } catch {
          toast("That file didn't look right");
        }
      })();
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const addSite = () => {
    const name = window.prompt('Site to intercept (e.g. reddit.com)');
    if (!name) return;
    const clean = name.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
    if (!clean) return;
    update((d) => {
      d.settings.distractionSites.push({ id: uid(), name: clean } as DistractionSite);
    });
    toast(`${clean} will be intercepted`);
  };

  const removeSite = (id: string) => {
    update((d) => { d.settings.distractionSites = d.settings.distractionSites.filter((s) => s.id !== id); });
  };

  return (
    <div style={{ maxWidth: 760, margin: '0 auto' }}>
      <Stagger style={{ display: 'flex', flexDirection: 'column', gap: 'var(--page-gap)' }}>
        <StaggerItem>
          <p className="eyebrow">Settings</p>
          <h1 style={{ fontSize: 26, fontWeight: 500, letterSpacing: '-0.02em' }}>Make it yours</h1>
        </StaggerItem>

        <StaggerItem>
          <Card style={{ padding: 20 }}>
            <p style={{ fontSize: 14, fontWeight: 500, marginBottom: 14 }}>Appearance</p>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Theme</span>
              <Segmented
                value={data.settings.theme}
                onChange={(v) => update((d) => { d.settings.theme = v; })}
                options={[
                  { value: 'system', label: 'System' },
                  { value: 'light', label: 'Light' },
                  { value: 'dark', label: 'Dark' },
                ]}
              />
            </div>
            <div style={{ height: 1, background: 'var(--line)', margin: '16px 0' }} />
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 10 }}>Color palette</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 9 }}>
              {PALETTES.map((p) => {
                const active = data.settings.accentPalette === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => update((d) => { d.settings.accentPalette = p.id; })}
                    className="press"
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left',
                      padding: '9px 11px', borderRadius: 'var(--r-md)',
                      background: active ? 'var(--surface-glass-strong)' : 'var(--surface-tint)',
                      border: active ? `1.5px solid ${p.accent}` : '1.5px solid transparent',
                    }}
                  >
                    <span style={{ display: 'flex', flexShrink: 0, position: 'relative', width: 28, height: 18 }}>
                      <span style={{ width: 18, height: 18, borderRadius: '50%', background: p.accent, border: '2px solid var(--surface-solid)' }} />
                      <span style={{ width: 15, height: 15, borderRadius: '50%', background: p.secondary, border: '2px solid var(--surface-solid)', position: 'absolute', left: 11, top: 1.5 }} />
                    </span>
                    <span style={{ fontSize: 12.5, fontWeight: 500 }}>{p.label}</span>
                  </button>
                );
              })}
            </div>
            <div style={{ height: 1, background: 'var(--line)', margin: '16px 0' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
              <div>
                <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Immersive Mode</p>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.5, maxWidth: 340 }}>
                  The room around the app follows the sun — a warm dawn tint in the morning,
                  clear light at midday, and a moonlit indigo after dark.
                </p>
              </div>
              <Toggle
                checked={data.settings.immersiveMode}
                onChange={(v) => update((d) => { d.settings.immersiveMode = v; })}
                label="Immersive Mode"
              />
            </div>
            <div style={{ height: 1, background: 'var(--line)', margin: '16px 0' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
              <div>
                <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Reduced motion</p>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.5, maxWidth: 340 }}>
                  Calms every animation in the app — springs become fades. Also follows your
                  system's reduce-motion setting automatically.
                </p>
              </div>
              <Toggle
                checked={data.settings.reducedMotion}
                onChange={(v) => update((d) => { d.settings.reducedMotion = v; })}
                label="Reduced motion"
              />
            </div>
            <div style={{ height: 1, background: 'var(--line)', margin: '16px 0' }} />
            <p style={{ fontSize: 14, fontWeight: 500, marginBottom: 12 }}>Layout</p>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <span style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Card density</span>
              <Segmented
                value={data.settings.layoutDensity}
                onChange={(v) => update((d) => { d.settings.layoutDensity = v; })}
                options={[
                  { value: 'comfortable', label: 'Comfortable' },
                  { value: 'compact', label: 'Compact' },
                ]}
              />
            </div>
            <div style={{ height: 1, background: 'var(--line)', margin: '16px 0' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <span style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Content width</span>
              <Segmented
                value={data.settings.contentWidth}
                onChange={(v) => update((d) => { d.settings.contentWidth = v; })}
                options={[
                  { value: 'centered', label: 'Centered' },
                  { value: 'full', label: 'Full width' },
                ]}
              />
            </div>
          </Card>
        </StaggerItem>

        {/* ---- Anti-browser interceptor ---- */}
        <StaggerItem>
          <Card style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
              <div style={{ display: 'flex', gap: 11 }}>
                <span style={{
                  width: 34, height: 34, borderRadius: 12, flexShrink: 0,
                  background: 'var(--accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Icon name="Shield" size={17} style={{ color: 'var(--accent)' }} />
                </span>
                <div>
                  <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Anti-browser interceptor</p>
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.5, maxWidth: 340 }}>
                    When you head to a distracting site, the app asks for one breath first.
                    Every pause you take is counted as a win.
                  </p>
                </div>
              </div>
              <Toggle
                checked={data.settings.interceptorEnabled}
                onChange={(v) => update((d) => { d.settings.interceptorEnabled = v; })}
                label="Interceptor"
              />
            </div>

            {data.settings.interceptorEnabled && (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginTop: 14 }}>
                  {data.settings.distractionSites.length === 0 && (
                    <p style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>No sites watched yet.</p>
                  )}
                  {data.settings.distractionSites.map((s) => (
                    <span
                      key={s.id}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 6,
                        background: 'var(--surface-tint)', borderRadius: 'var(--r-pill)',
                        padding: '4px 10px', fontSize: 12, fontWeight: 500, color: 'var(--text-secondary)',
                      }}
                    >
                      {s.name}
                      <button
                        onClick={() => removeSite(s.id)}
                        aria-label={`Remove ${s.name}`}
                        style={{ display: 'flex', color: 'var(--text-muted)' }}
                      >
                        <Icon name="X" size={12} />
                      </button>
                    </span>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
                  <Button variant="ghost" onClick={addSite}><Icon name="Plus" size={14} /> Watch a site</Button>
                  <Button variant="ghost" onClick={() => interceptor.intercept('demo')}>
                    <Icon name="Bolt" size={14} /> Try the pause
                  </Button>
                </div>
                <p className="eyebrow" style={{ margin: '16px 0 8px' }}>Pauses this week</p>
                <PauseWeekStrip />
              </>
            )}
          </Card>
        </StaggerItem>

        {/* ---- Daily energy quest ---- */}
        <StaggerItem>
          <Card style={{ padding: 20 }}>
            <p style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Daily energy quest</p>
            <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 16, lineHeight: 1.5 }}>
              The energy graph, gamified gently: one check-in a day, a streak for showing up.
              Your goal is the level a "good day" means for you.
            </p>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <span style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Goal level (1–5)</span>
              <Segmented
                value={String(data.settings.energyGoal)}
                onChange={(v) => update((d) => { d.settings.energyGoal = Math.max(1, Math.min(5, parseInt(v, 10) || 4)); })}
                options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))}
              />
            </div>
          </Card>
        </StaggerItem>

        {/* ---- Quiet automations ---- */}
        <AutomationsCard />

        {/* ---- Living context ---- */}
        <StaggerItem>
          <Card style={{ padding: 20 }}>
            <p style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Living context</p>
            <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 16, lineHeight: 1.5 }}>
              The dashboard re-aims its one daily prompt around where you actually are.
              You can also switch context by tapping the chip right on the dashboard.
            </p>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Where are you now?</span>
              <Segmented
                value={data.settings.contextMode}
                onChange={(v) => update((d) => { d.settings.contextMode = v as ContextMode; })}
                options={(Object.keys(CONTEXT_META) as ContextMode[]).map((m) => ({ value: m, label: CONTEXT_META[m].label }))}
              />
            </div>
          </Card>
        </StaggerItem>

        <StaggerItem>
          <Card style={{ padding: 20 }}>
            <p style={{ fontSize: 14, fontWeight: 500, marginBottom: 16 }}>Profile</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
              <Field label="Name">
                <TextInput value={data.profile.name} onChange={(e) => update((d) => { d.profile.name = e.target.value; })} />
              </Field>
              <Field label="Currency">
                <Select value={data.profile.currency} onChange={(e) => update((d) => { d.profile.currency = e.target.value; })}>
                  {['USD', 'EUR', 'GBP', 'RON', 'CAD', 'AUD'].map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </Field>
              <Field label="Goal weight (kg)">
                <DraftNumberInput
                  value={data.profile.goalWeightKg}
                  allowDecimal
                  allowEmpty
                  onCommit={(v) => update((d) => { d.profile.goalWeightKg = v; })}
                />
              </Field>
              <Field label="Payday (day of month)">
                <DraftNumberInput
                  value={data.profile.payday}
                  min={1}
                  max={28}
                  fallback={1}
                  onCommit={(v) => update((d) => { d.profile.payday = v ?? 1; })}
                />
              </Field>
              <Field label={`Monthly income (${data.profile.currency})`}>
                <DraftNumberInput
                  value={Math.round(data.profile.monthlyIncomeCents / 100)}
                  allowDecimal
                  min={0}
                  fallback={0}
                  onCommit={(v) => update((d) => { d.profile.monthlyIncomeCents = Math.round((v ?? 0) * 100); })}
                />
              </Field>
            </div>
          </Card>
        </StaggerItem>

        <StaggerItem>
          <Card style={{ padding: 20 }}>
            <p style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Life rhythms</p>
            <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 16, lineHeight: 1.5 }}>
              The quiet guardrails: when the tech day ends, and how much time outside you're aiming for.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
              <Field label="Digital sunset">
                <TextInput
                  type="time"
                  value={data.settings.sunsetTime}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (parseHHMM(next) !== null) {
                      update((d) => { d.settings.sunsetTime = next; });
                    }
                  }}
                />
              </Field>
              <Field label="Outdoor goal (minutes per day)">
                <DraftNumberInput
                  value={data.settings.outdoorGoalMin}
                  min={5}
                  fallback={20}
                  onCommit={(v) => update((d) => { d.settings.outdoorGoalMin = v ?? 20; })}
                />
              </Field>
            </div>
            <div style={{ height: 1, background: 'var(--line)', margin: '6px 0 14px' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
              <div>
                <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Outside reminder</p>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.5, maxWidth: 340 }}>
                  After 14:00, one quiet nudge if the outside goal is still open. Never more than once a day.
                </p>
              </div>
              <Toggle
                checked={data.settings.outsideNotify}
                onChange={(v) => update((d) => { d.settings.outsideNotify = v; })}
                label="Outside reminder"
              />
            </div>
            <div style={{ height: 1, background: 'var(--line)', margin: '14px 0' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
              <div>
                <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Evening wind-down guard</p>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.5, maxWidth: 340 }}>
                  After your digital sunset, shows a gentle full-screen pause once per evening asking what you came for.
                </p>
              </div>
              <Toggle
                checked={data.settings.guardEnabled}
                onChange={(v) => update((d) => { d.settings.guardEnabled = v; })}
                label="Evening wind-down guard"
              />
            </div>
            <div style={{ height: 1, background: 'var(--line)', margin: '14px 0' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
              <div>
                <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Evening soft curtain</p>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.5, maxWidth: 340 }}>
                  After sunset, tucks Money and Plans away on the Today screen so you can wind down peacefully.
                </p>
              </div>
              <Toggle
                checked={data.settings.softCurtainEnabled}
                onChange={(v) => update((d) => { d.settings.softCurtainEnabled = v; })}
                label="Evening soft curtain"
              />
            </div>
            <div style={{ height: 1, background: 'var(--line)', margin: '14px 0' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
              <div>
                <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>Gentle notifications</p>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.5, maxWidth: 340 }}>
                  On Android and desktop, sends quiet reminders for your afternoon outside goal, digital sunset, and Sunday review.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    void sendTestNotification().then((ok) => {
                      toast(ok ? 'Test notification sent' : 'Notification permission was blocked');
                    });
                  }}
                  className="press"
                  style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500, marginTop: 6 }}
                >
                  Send test notification
                </button>
              </div>
              <Toggle
                checked={data.settings.notificationsEnabled}
                onChange={(v) => {
                  if (!v) {
                    update((d) => { d.settings.notificationsEnabled = false; });
                    return;
                  }
                  void requestNotificationPermission().then((ok) => {
                    update((d) => { d.settings.notificationsEnabled = ok; });
                    toast(ok ? 'Gentle notifications enabled' : 'Notification permission was denied');
                  });
                }}
                label="Gentle notifications"
              />
            </div>
          </Card>
        </StaggerItem>

        <StaggerItem>
          <Card style={{ padding: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 4 }}>
              <Icon name="Wifi" size={16} style={{ color: 'var(--accent)' }} />
              <p style={{ fontSize: 14, fontWeight: 500 }}>Local Wi-Fi sync</p>
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 14, lineHeight: 1.5 }}>
              Sync PC and phone directly over your home Wi-Fi with a temporary 6-digit PIN — zero cloud accounts.
            </p>
            {canHostSync && (
              <div style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 14, marginBottom: 14 }}>
                {hostInfo ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                    <div style={{ flex: 1, minWidth: 180 }}>
                      <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Scan the QR code on your phone, or enter these manually:</p>
                      <p className="num" style={{ fontSize: 14.5, fontWeight: 500, marginTop: 4 }}>{hostInfo.url}</p>
                      <p className="num" style={{ fontSize: 22, fontWeight: 500, color: 'var(--accent)', letterSpacing: '0.12em', marginTop: 4 }}>
                        PIN {hostInfo.pin}
                      </p>
                      <Button variant="ghost" onClick={() => { void stopHosting(); }} style={{ marginTop: 10 }}>
                        Stop hosting
                      </Button>
                    </div>
                    <SyncQrCode url={hostInfo.url} pin={hostInfo.pin} />
                  </div>
                ) : (
                  <Button onClick={() => { void startHosting(); }}>
                    <Icon name="Wifi" size={15} /> Start hosting sync
                  </Button>
                )}
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
              <Field label="PC sync address">
                <TextInput placeholder="http://192.168.1.10:54321" value={syncUrl} onChange={(e) => setSyncUrl(e.target.value)} />
              </Field>
              <Field label="6-digit PIN">
                <TextInput placeholder="123456" value={syncPin} onChange={(e) => setSyncPin(e.target.value)} />
              </Field>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button disabled={syncBusy} onClick={() => { void pullSync(); }}>
                <Icon name="Download" size={15} /> Pull from PC
              </Button>
              <Button variant="ghost" disabled={syncBusy} onClick={() => { void pushSync(); }}>
                <Icon name="Upload" size={15} /> Push to PC
              </Button>
              <Button variant="ghost" disabled={syncBusy} onClick={() => setQrOpen(true)}>
                <Icon name="Compass" size={15} /> Scan PC QR
              </Button>
            </div>
          </Card>
        </StaggerItem>
        <QrScannerSheet
          open={qrOpen}
          onClose={() => setQrOpen(false)}
          onScanned={({ url, pin }) => {
            setSyncUrl(url);
            setSyncPin(pin);
            toast('Paired — tap Pull or Push to sync');
          }}
        />

        <UpdatesCard />

        <StaggerItem>
          <Card style={{ padding: 20 }}>
            <p style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Your data</p>
            <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 16, lineHeight: 1.5 }}>
              Everything lives on this device. Export a backup to move it to another device, or keep it safe.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Button onClick={() => { void exportData(); }}><Icon name="Download" size={15} /> Export backup</Button>
              <Button variant="ghost" onClick={() => fileRef.current?.click()}><Icon name="Upload" size={15} /> Import backup</Button>
              <Button variant="ghost" onClick={() => update((d) => { d.settings.tourSeen = false; })}>
                <Icon name="Sparkles" size={15} /> Replay tour
              </Button>
              <input ref={fileRef} type="file" accept="application/json" onChange={importData} style={{ display: 'none' }} />
            </div>
            <SafetyCopies />
          </Card>
        </StaggerItem>

        <StaggerItem>
          <Card style={{ padding: 20 }}>
            <p style={{ fontSize: 14, fontWeight: 500, marginBottom: 4 }}>Setup &amp; Reset</p>
            <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 14, lineHeight: 1.5 }}>
              Re-run setup replays the opening animation and Day 0 wizard. Start clean clears items while keeping your profile and settings. Load demo data fills sample entries for testing.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Button variant="ghost" onClick={() => update((d) => { d.settings.onboarded = false; })}>
                <Icon name="Sun" size={15} /> Re-run setup
              </Button>
              <Button variant="ghost" onClick={() => {
                const backup = structuredClone(data);
                const clean = blankData(data);
                update((d) => { Object.assign(d, clean); });
                toast('Cleared to a blank slate', () => { update((d) => { Object.assign(d, backup); }); });
              }}>
                <Icon name="Refresh" size={15} /> Start clean
              </Button>
              <Button variant="danger" onClick={() => {
                const backup = structuredClone(data);
                const fresh = seedData();
                // Stay past onboarding so the Undo toast isn't hidden behind it.
                fresh.settings.onboarded = true;
                fresh.settings.tourSeen = true;
                update((d) => { Object.assign(d, fresh); });
                toast('Loaded demo data', () => { update((d) => { Object.assign(d, backup); }); });
              }}>
                <Icon name="Trash" size={15} /> Load demo data
              </Button>
            </div>
          </Card>
        </StaggerItem>

        <StaggerItem>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 0 4px' }}>
            <Chip tone="neutral">v{APP_VERSION}</Chip>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', padding: '1px 0' }}>
              LifeReimagined · calm tools for a fuller life
            </p>
          </div>
        </StaggerItem>
      </Stagger>
    </div>
  );
}

type ElectronUpdateShell = {
  openExternal?: (url: string) => void;
  checkUpdate?: () => Promise<{ ok?: boolean; unpackaged?: boolean; error?: string }>;
  downloadUpdate?: () => Promise<{ ok?: boolean; unpackaged?: boolean; error?: string }>;
  installUpdate?: () => Promise<{ ok?: boolean; unpackaged?: boolean }>;
  onUpdateStatus?: (cb: (payload: { state: string; version?: string; percent?: number; notes?: string; message?: string }) => void) => () => void;
};

type UpdateStatus = 'idle' | 'checking' | 'available' | 'up-to-date' | 'downloading' | 'installing' | 'error';

function UpdatesCard() {
  const android = isAndroidNative();
  const shell = (window as unknown as { lrShell?: ElectronUpdateShell }).lrShell;
  const hasElectronUpdater = Boolean(shell?.checkUpdate);

  const [status, setStatus] = useState<UpdateStatus>('idle');
  const [progress, setProgress] = useState(0);
  const [latest, setLatest] = useState<UpdateCheckResult | null>(null);
  const [electronVersion, setElectronVersion] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [usingElectronLive, setUsingElectronLive] = useState(false);
  const [installNote, setInstallNote] = useState('');
  const autoInstallRef = useRef(false);

  const openExternal = (url: string) => {
    if (shell?.openExternal) shell.openExternal(url);
    else window.open(url, '_blank', 'noopener,noreferrer');
  };

  // Windows: electron-updater reports progress; once the download finishes we install
  // and restart straight away, so one tap on "Update now" is all it takes.
  useEffect(() => {
    if (!shell?.onUpdateStatus) return;
    return shell.onUpdateStatus((p) => {
      if (p.state === 'checking') {
        setStatus('checking');
      } else if (p.state === 'available') {
        setUsingElectronLive(true);
        setElectronVersion(p.version ?? '');
        setStatus('available');
      } else if (p.state === 'up-to-date') {
        setUsingElectronLive(true);
        setStatus('up-to-date');
      } else if (p.state === 'downloading') {
        setUsingElectronLive(true);
        setProgress(Math.max(0, Math.min(100, Math.round(p.percent ?? 0))));
        setStatus('downloading');
      } else if (p.state === 'downloaded') {
        setUsingElectronLive(true);
        setProgress(100);
        setElectronVersion(p.version ?? '');
        setInstallNote('Installing and restarting LifeReimagined…');
        setStatus('installing');
        if (autoInstallRef.current && shell.installUpdate) {
          autoInstallRef.current = false;
          window.setTimeout(() => { void shell.installUpdate?.(); }, 600);
        }
      } else if (p.state === 'error') {
        autoInstallRef.current = false;
        setErrorMsg(p.message || 'Could not update');
        setStatus('error');
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const checkGitHub = async () => {
    setUsingElectronLive(false);
    setStatus('checking');
    setErrorMsg('');
    try {
      const res = await checkForGitHubUpdate();
      setLatest(res);
      setStatus(res.hasUpdate ? 'available' : 'up-to-date');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not check GitHub Releases');
      setStatus('error');
    }
  };

  const handleCheck = async () => {
    setErrorMsg('');
    setStatus('checking');
    if (hasElectronUpdater && shell?.checkUpdate) {
      const res = await shell.checkUpdate();
      if (res?.unpackaged) {
        await checkGitHub();
        return;
      }
      if (res && res.ok === false) {
        setErrorMsg(res.error || 'Update check failed');
        setStatus('error');
      }
      return;
    }
    await checkGitHub();
  };

  const androidMode: 'ota' | 'apk' | 'browser' | null = !android || !latest
    ? null
    : latest.otaZipUrl && latest.otaChecksum && !latest.requiresFullApk
      ? 'ota'
      : latest.apkUrl && hasInAppApkInstaller()
        ? 'apk'
        : 'browser';

  const handleUpdateNow = async () => {
    setErrorMsg('');
    setInstallNote('');

    if (usingElectronLive && shell?.downloadUpdate) {
      autoInstallRef.current = true;
      setProgress(0);
      setStatus('downloading');
      const res = await shell.downloadUpdate();
      if (res && res.ok === false) {
        autoInstallRef.current = false;
        setErrorMsg(res.error || 'Download failed');
        setStatus('error');
      }
      return;
    }

    if (androidMode === 'ota' && latest?.otaZipUrl && latest.otaChecksum) {
      setProgress(0);
      setStatus('downloading');
      try {
        await applyAndroidOtaUpdate(latest.otaZipUrl, latest.latestVersion, latest.otaChecksum, setProgress);
        // CapacitorUpdater reloads the app into the new version right after this.
        setInstallNote('Restarting into the new version…');
        setStatus('installing');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Instant update failed');
        setStatus('error');
      }
      return;
    }

    if (androidMode === 'apk' && latest?.apkUrl) {
      setProgress(0);
      setStatus('downloading');
      try {
        await downloadAndInstallApk(latest.apkUrl, latest.apkChecksum, setProgress);
        setInstallNote('Tap Update on Android’s prompt to finish. If Android asks, allow LifeReimagined to install updates, then come back.');
        setStatus('installing');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Update download failed');
        setStatus('error');
      }
      return;
    }

    openExternal(android ? (latest?.apkUrl || latest?.releaseUrl || GITHUB_RELEASES_URL) : (latest?.exeUrl || latest?.releaseUrl || GITHUB_RELEASES_URL));
  };

  const platformLabel = android ? 'Android' : hasElectronUpdater ? 'Windows' : 'Web';
  const availableVersion = usingElectronLive ? electronVersion : latest?.latestVersion ?? '';
  const inAppUpdate = usingElectronLive || androidMode === 'ota' || androidMode === 'apk';
  const busy = status === 'checking' || status === 'downloading' || status === 'installing';

  return (
    <StaggerItem>
      <Card style={{ padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Icon name="Refresh" size={16} style={{ color: 'var(--accent)' }} />
            <p style={{ fontSize: 14, fontWeight: 500 }}>Updates</p>
          </div>
          <Chip tone={status === 'available' || status === 'installing' ? 'accent' : 'neutral'}>
            v{APP_VERSION} · {platformLabel}
          </Chip>
        </div>

        <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 14, lineHeight: 1.5 }}>
          {android
            ? 'Checks GitHub Releases and updates inside the app. Small updates apply in seconds; bigger ones download here and Android asks you to confirm the install.'
            : hasElectronUpdater
              ? 'Checks GitHub Releases. One tap downloads the update, installs it and restarts the app.'
              : 'Checks GitHub Releases directly. Your personal data stays local on this device and never uploads to GitHub.'}
        </p>

        {status === 'up-to-date' && (
          <p style={{ fontSize: 12.5, color: 'var(--good)', marginBottom: 12 }}>
            You’re on the latest version (v{APP_VERSION}).
          </p>
        )}

        {status === 'error' && errorMsg && (
          <p style={{ fontSize: 12.5, color: 'var(--bad)', marginBottom: 12, overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
            {errorMsg}
          </p>
        )}

        {(status === 'available' || status === 'downloading') && availableVersion && (
          <div style={{ background: 'var(--accent-soft)', borderRadius: 'var(--r-md)', padding: 12, marginBottom: 12 }}>
            <p style={{ fontSize: 13.5, fontWeight: 500 }}>Version v{availableVersion} is available</p>
            {latest?.notes && !usingElectronLive && (
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.45, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'break-word' }}>
                {latest.notes.replace(/<!--[\s\S]*?-->/g, '').trim().slice(0, 240)}
              </p>
            )}
          </div>
        )}

        {status === 'downloading' && (
          <div style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 6 }}>
              <span>Downloading update…</span>
              <span className="num">{progress}%</span>
            </div>
            <div style={{ height: 6, borderRadius: 99, background: 'var(--surface-tint-strong)', overflow: 'hidden' }}>
              <div style={{ width: `${progress}%`, height: '100%', borderRadius: 99, background: 'linear-gradient(90deg, var(--accent), var(--sand))', transition: 'width 180ms ease' }} />
            </div>
          </div>
        )}

        {status === 'installing' && installNote && (
          <p style={{ fontSize: 12.5, color: 'var(--good)', marginBottom: 12, lineHeight: 1.45 }}>
            {installNote}
          </p>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button variant={status === 'available' ? 'ghost' : 'primary'} disabled={busy} onClick={() => { void handleCheck(); }}>
            <Icon name="Refresh" size={14} /> {status === 'checking' ? 'Checking…' : 'Check for updates'}
          </Button>

          {status === 'available' && (
            inAppUpdate ? (
              <Button onClick={() => { void handleUpdateNow(); }}>
                <Icon name="Download" size={14} /> Update now
              </Button>
            ) : android ? (
              <Button onClick={() => { void handleUpdateNow(); }}>
                <Icon name="Download" size={14} /> Download signed APK
              </Button>
            ) : hasElectronUpdater ? (
              <Button onClick={() => { void handleUpdateNow(); }}>
                <Icon name="Download" size={14} /> Download installer (.exe)
              </Button>
            ) : (
              <Button onClick={() => openExternal(latest?.releaseUrl || GITHUB_RELEASES_URL)}>
                <Icon name="Download" size={14} /> Open GitHub Release
              </Button>
            )
          )}

          {status === 'installing' && androidMode === 'apk' && latest?.apkUrl && (
            <Button variant="ghost" onClick={() => { void handleUpdateNow(); }}>
              <Icon name="Refresh" size={14} /> Open installer again
            </Button>
          )}
        </div>
      </Card>
    </StaggerItem>
  );
}

/**
 * Automatic copies taken right before a sync or import replaced this
 * device's data. Lets the person go back even after the Undo toast is gone.
 */
function SafetyCopies() {
  const { data, update } = useStore();
  const toast = useToast();
  const [copies, setCopies] = useState<SnapshotInfo[]>([]);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => {
      void listPreSyncSnapshots().then((list) => {
        if (!alive) return;
        setCopies(list);
        setSelected((cur) => (list.some((c) => c.id === cur) ? cur : list[0]?.id ?? ''));
      });
    };
    load();
    window.addEventListener('lr:snapshots-changed', load);
    return () => {
      alive = false;
      window.removeEventListener('lr:snapshots-changed', load);
    };
  }, []);

  if (!copies.length) return null;

  const when = (iso: string) => new Date(iso).toLocaleString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });

  const restore = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const snap = await loadPreSyncSnapshot(selected);
      if (!snap) {
        toast("Couldn't open that safety copy");
        return;
      }
      const backup = structuredClone(data);
      update((d) => { Object.assign(d, snap); });
      toast('Safety copy restored', () => { update((d) => { Object.assign(d, backup); }); });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
      <p style={{ fontSize: 13, fontWeight: 500, marginBottom: 2 }}>Safety copies</p>
      <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 10, lineHeight: 1.5 }}>
        Saved automatically before each sync or import replaces your data. The newest 5 are kept on this device.
      </p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <Select value={selected} onChange={(e) => setSelected(e.target.value)}>
            {copies.map((c) => (
              <option key={c.id} value={c.id}>{SNAPSHOT_REASON_LABEL[c.reason]} · {when(c.takenAt)}</option>
            ))}
          </Select>
        </div>
        <Button variant="ghost" disabled={busy || !selected} onClick={() => { void restore(); }}>
          <Icon name="Refresh" size={15} /> Restore this copy
        </Button>
      </div>
    </div>
  );
}
