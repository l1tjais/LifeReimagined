// The pause: when you open a game or an app you picked, this asks what you
// need right now and offers one real thing first. Every screen is one tap from
// leaving, nothing is locked, and nothing here is ever counted against you.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { Icon } from '../../ui/bits';
import type { IconName } from '../../ui/bits';
import { springSoft } from '../../ui/motion';
import { addDays, todayISO } from '../../lib/date';
import { buildDay, fmtMinute, nowHHMM } from '../../lib/dayplan';
import { uid } from '../../lib/format';
import { hapticSuccess, hapticTap, useAndroidBackButton } from '../../lib/native';
import { letMeIn } from '../../lib/pauseGuard';
import { linkHost, openLinkAnyway } from '../interceptor/AntiBrowser';
import type { PauseTrigger } from '../../lib/pauseGuard';
import type { AppData, AppPauseEntry, PauseNeed } from '../../types';
import { OTHER_STEP, isLateAgain, peopleToReach, placeIcon, placesToGo, realThingNow, stepTopics } from './logic';
import { isFeedLike } from './appKinds';
import './pause.css';

type Step = 'breath' | 'ask' | 'rest' | 'avoid' | 'out' | 'play' | 'timeup' | 'mind';

const BREATH_SECONDS = 3;

const REST_NOTIFICATION_ID = 7302;
const DEFAULT_ASK_AGAIN = 30;

export function askAgainMinutes(data: AppData): number {
  return data.settings.appPause?.askAgainMin ?? DEFAULT_ASK_AGAIN;
}

function moreUsedKey(pkg: string) {
  return `lr-pause-more-${pkg}-${todayISO()}`;
}

export function PauseFlow({ trigger, onClose, onGoToday }: {
  trigger: PauseTrigger;
  onClose: () => void;
  onGoToday: () => void;
}) {
  const { data, update } = useStore();
  const toast = useToast();
  const [step, setStep] = useState<Step>(trigger.mode === 'timeup' ? 'timeup' : 'breath');
  const [hideThing, setHideThing] = useState(false);
  const entryId = useRef<string | null>(null);
  const now = useMemo(() => new Date(), []);
  const late = useMemo(() => trigger.mode === 'open' && isLateAgain(data, now), [data, now, trigger.mode]);
  const appName = trigger.url && trigger.url !== 'demo' ? linkHost(trigger.url) : trigger.label || 'the app';
  const link = trigger.url && trigger.url !== 'demo' ? trigger.url : undefined;
  const isDemo = !trigger.pkg && !link;
  // Social media, video, browsers and websites get "The feed can wait." Games keep their own words.
  const feed = Boolean(trigger.url) || isFeedLike(data.settings.appPause?.apps.find((a) => a.pkg === trigger.pkg));

  useAndroidBackButton(() => {
    if (step !== 'ask' && step !== 'timeup' && step !== 'breath') { setStep('ask'); return true; }
    onClose();
    return true;
  });

  /** Remember what you picked, once per pause. Later picks in the same pause update it. */
  const record = (need: PauseNeed, extra: Partial<AppPauseEntry> = {}) => {
    if (isDemo) return;
    update((d) => {
      const existing = entryId.current ? d.appPauses.find((p) => p.id === entryId.current) : undefined;
      if (existing) {
        existing.need = need;
        Object.assign(existing, extra);
        return;
      }
      const id = uid();
      entryId.current = id;
      d.appPauses.push({ id, date: todayISO(), at: nowHHMM(), app: appName, need, ...extra });
      // Keep a year of history at most; the look back only reads the last week.
      if (d.appPauses.length > 1500) d.appPauses.splice(0, d.appPauses.length - 1500);
    });
  };

  const markHelped = (helped: NonNullable<AppPauseEntry['helped']>) => {
    if (isDemo || !entryId.current) return;
    const id = entryId.current;
    update((d) => {
      const e = d.appPauses.find((p) => p.id === id);
      if (e) e.helped = helped;
    });
  };

  const openAnyway = async (minutes: number, timer: boolean) => {
    hapticTap();
    onClose();
    if (link) { openLinkAnyway(link); return; }
    if (!isDemo) await letMeIn(trigger.pkg, minutes, timer);
  };

  const turnBack = () => {
    hapticSuccess();
    record('back', { helped: 'back' });
    // Also counts as a win on the older "pauses over the feed" tally.
    update((d) => { d.pauses.push({ id: uid(), date: todayISO(), kind: 'intercept' }); });
    onGoToday();
    onClose();
  };

  const startOuting = (title: string, placeId?: string) => {
    hapticSuccess();
    update((d) => {
      const s = d.settings.appPause ?? { enabled: false, apps: [], askAgainMin: DEFAULT_ASK_AGAIN };
      s.outingSince = Date.now();
      s.outingTitle = title;
      d.settings.appPause = s;
      if (placeId) {
        const p = d.places.find((x) => x.id === placeId);
        if (p) { p.visits += 1; p.lastVisit = todayISO(); }
      }
    });
    toast('Enjoy it. Tap "I\'m back" on Today when you return.');
    onGoToday();
    onClose();
  };

  const reachedOut = (personId: string, name: string) => {
    hapticSuccess();
    update((d) => {
      const p = d.people.find((x) => x.id === personId);
      if (p) p.lastContact = todayISO();
    });
    markHelped('reached');
    toast(`Nice. ${name} will be glad you did.`);
    onGoToday();
    onClose();
  };

  const body = (() => {
    switch (step) {
      case 'breath':
        return null;
      case 'ask':
        return late
          ? <LateAsk appName={appName} feed={feed}
              onTired={() => { record('tired', { helped: 'rested' }); hapticTap(); toast('Good call. Sleep well.'); onGoToday(); onClose(); }}
              onMind={() => { record('mind'); setStep('mind'); }}
              onOneMore={() => { record('play'); void openAnyway(20, true); }}
              onSkip={() => { record('skip'); void openAnyway(askAgainMinutes(data), false); }} />
          : <Ask data={data} appName={appName} feed={feed} hideThing={hideThing} onHideThing={() => setHideThing(true)}
              onReal={(thing) => {
                if (thing.kind === 'place' || thing.kind === 'walk') {
                  record('outside');
                  startOuting(thing.kind === 'place' ? thing.title.replace(/^Go to |\?$/g, '') : 'A walk outside', thing.placeId);
                } else if (thing.kind === 'person' && thing.personId) {
                  record('lonely');
                  reachedOut(thing.personId, thing.title.replace(/^Send | a message\?$/g, ''));
                } else if (thing.kind === 'task') {
                  record('avoid', { avoiding: thing.taskTitle });
                  setStep('avoid');
                } else {
                  record('rest', { helped: 'rested' });
                  toast('Enjoy your tea.');
                  onGoToday();
                  onClose();
                }
              }}
              onPick={(need) => {
                record(need);
                setStep(need === 'rest' ? 'rest' : need === 'avoid' ? 'avoid' : need === 'play' ? 'play' : 'out');
              }}
              onSkip={() => { record('skip'); void openAnyway(askAgainMinutes(data), false); }} />;
      case 'rest':
        return <Rest onBack={() => setStep('ask')} onStart={(min) => {
          hapticSuccess();
          markHelped('rested');
          update((d) => {
            const s = d.settings.appPause ?? { enabled: false, apps: [], askAgainMin: DEFAULT_ASK_AGAIN };
            s.restUntil = Date.now() + min * 60_000;
            d.settings.appPause = s;
          });
          void scheduleRestEnd(min, data.settings.notificationsEnabled);
          toast(`Rest well. ${min} minutes, no screens.`);
          onGoToday();
          onClose();
        }} />;
      case 'avoid':
        return <Avoid data={data} preset={data.appPauses.find((p) => p.id === entryId.current)?.avoiding}
          onBack={() => setStep('ask')}
          onNamed={(what) => record('avoid', { avoiding: what })}
          onDone={() => { hapticSuccess(); markHelped('step'); toast('Done. That counts, really.'); onGoToday(); onClose(); }} />;
      case 'out':
        return <Out data={data} onBack={() => setStep('ask')}
          onPlace={(id, name) => { markHelped('went'); startOuting(name, id); }}
          onWalk={() => { markHelped('went'); startOuting('A walk outside'); }}
          onPerson={(id, name) => reachedOut(id, name)}
          onLonely={() => record('lonely')} />;
      case 'play':
        return <Play data={data} feed={feed} link={Boolean(link)} onBack={() => setStep('ask')} onPlay={(min) => void openAnyway(min, true)} />;
      case 'mind':
        return <Mind onBack={() => setStep('ask')} onSave={(text) => {
          hapticSuccess();
          update((d) => {
            d.tasks.push({ id: uid(), title: text, date: addDays(todayISO(), 1), done: false, area: 'personal' });
          });
          markHelped('noted');
          toast("It's on tomorrow's list. You can let it go for tonight.");
          onGoToday();
          onClose();
        }} />;
      case 'timeup':
        return <TimeUp data={data} pkg={trigger.pkg} feed={feed}
          onStop={() => { record('play', { helped: 'stopped' }); hapticSuccess(); onGoToday(); onClose(); }}
          onMore={() => {
            try { sessionStorage.setItem(moreUsedKey(trigger.pkg), '1'); } catch { /* ignore */ }
            record('play');
            void openAnyway(10, true);
          }}
          onKeepGoing={() => { record('play'); void openAnyway(askAgainMinutes(data), false); }} />;
    }
  })();

  if (step === 'breath') {
    return (
      <motion.div className="lrp-backdrop lrp-breath-bg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
        <Breath feed={feed} appName={appName} isLink={Boolean(link)} isApp={!isDemo && !link}
          onBack={turnBack} onContinue={() => { hapticTap(); setStep('ask'); }} />
      </motion.div>
    );
  }

  return (
    <motion.div className="lrp-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
      <motion.div className="lrp-sheet" initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={springSoft} role="dialog" aria-modal="true" aria-label="What do you need right now?">
        <div className="lrp-grab" />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={step} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.18 }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {body}
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}

async function scheduleRestEnd(minutes: number, allowed: boolean) {
  if (!allowed || !Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: REST_NOTIFICATION_ID }] }).catch(() => {});
    await LocalNotifications.schedule({
      notifications: [{
        id: REST_NOTIFICATION_ID,
        title: 'Rest is over',
        body: 'Feel a bit better? No rush.',
        schedule: { at: new Date(Date.now() + minutes * 60_000), allowWhileIdle: true },
      }],
    });
  } catch { /* ignore */ }
}

// ---------- Pieces ----------
function Choice({ icon, tone, title, desc, onClick }: { icon: IconName; tone: string; title: string; desc?: string; onClick: () => void }) {
  return (
    <motion.button type="button" whileTap={{ scale: 0.97 }} className="lrp-choice" onClick={() => { hapticTap(); onClick(); }}>
      <span className={`lrp-ic ${tone}`}><Icon name={icon} size={desc ? 21 : 18} /></span>
      <span style={{ minWidth: 0, flex: 1 }}>
        <span className="lrp-choice-t" style={{ display: 'block', fontSize: desc ? undefined : 14 }}>{title}</span>
        {desc && <span className="lrp-choice-d" style={{ display: 'block' }}>{desc}</span>}
      </span>
      {desc && <Icon name="ChevronRight" size={17} style={{ color: 'var(--text-muted)' }} />}
    </motion.button>
  );
}

function Btn({ kind, children, onClick, wide, small }: { kind: 'amber' | 'dark' | 'ghost' | 'ghostn'; children: ReactNode; onClick: () => void; wide?: boolean; small?: boolean }) {
  return (
    <motion.button type="button" whileTap={{ scale: 0.96 }} className={`lrp-btn lrp-${kind}${wide ? ' lrp-wide' : ''}${small ? ' lrp-mini' : ''}`} onClick={() => { hapticTap(); onClick(); }}>
      {children}
    </motion.button>
  );
}

function Back({ onClick, label = 'Back' }: { onClick: () => void; label?: string }) {
  return <button type="button" className="lrp-link" onClick={onClick}>{label}</button>;
}

// ---------- The question (version B: something real first) ----------
function Ask({ data, appName, feed, hideThing, onHideThing, onReal, onPick, onSkip }: {
  data: AppData;
  appName: string;
  feed: boolean;
  hideThing: boolean;
  onHideThing: () => void;
  onReal: (t: ReturnType<typeof realThingNow>) => void;
  onPick: (need: PauseNeed) => void;
  onSkip: () => void;
}) {
  // Worked out once per pause, so it doesn't change under your finger.
  const [thing] = useState(() => realThingNow(data, new Date(), feed));
  return (
    <>
      <p className="lrp-eyebrow"><Icon name={feed ? 'Leaf' : 'Gamepad'} size={13} /> Before {appName}</p>
      {!hideThing ? (
        <div className="lrp-tile">
          <p className="lrp-eyebrow"><Icon name={thing.icon} size={13} /> {thing.eyebrow}</p>
          <p className="lrp-tile-title">{thing.title}</p>
          <p className="lrp-tile-body">{thing.body}</p>
          <div className="lrp-row">
            <Btn kind="amber" onClick={() => onReal(thing)}>{thing.cta}</Btn>
            <Btn kind="ghostn" onClick={onHideThing}>Not this time</Btn>
          </div>
        </div>
      ) : (
        <p className="lrp-title">What do you need right now?</p>
      )}
      {!hideThing && <p className="lrp-label">Or, what do you need?</p>}
      {hideThing && <p className="lrp-sub">Any answer is fine.</p>}
      <div className={hideThing ? '' : 'lrp-grid'} style={hideThing ? { display: 'flex', flexDirection: 'column', gap: 10 } : undefined}>
        <Choice icon="Moon" tone="lrp-rest" title="Rest" desc={hideThing ? 'A real break, no guilt' : undefined} onClick={() => onPick('rest')} />
        <Choice icon="Shoe" tone="lrp-step" title={hideThing ? "I'm avoiding something" : 'Avoiding something'} desc={hideThing ? 'Find one tiny first step' : undefined} onClick={() => onPick('avoid')} />
        <Choice icon="Sun" tone="lrp-out" title={hideThing ? "I'm bored or lonely" : 'Bored or lonely'} desc={hideThing ? 'Something real, close by' : undefined} onClick={() => onPick('outside')} />
        <Choice icon={feed ? 'Clock' : 'Gamepad'} tone="lrp-play" title={feed ? 'Just scroll' : 'Just play'} desc={hideThing ? "Pick how long, I'll tell you" : undefined} onClick={() => onPick('play')} />
      </div>
      <Back onClick={onSkip} label="Open it without choosing" />
    </>
  );
}

function LateAsk({ appName, feed, onTired, onMind, onOneMore, onSkip }: { appName: string; feed: boolean; onTired: () => void; onMind: () => void; onOneMore: () => void; onSkip: () => void }) {
  return (
    <>
      <p className="lrp-eyebrow"><Icon name="MoonStars" size={13} /> Later tonight · {appName}</p>
      <p className="lrp-title">Back again. That's okay.</p>
      <p className="lrp-sub">Late evenings can be the hard part. Tired, or is something on your mind?</p>
      <Choice icon="Bed" tone="lrp-rest" title="I'm tired" desc="Wind down now and put the phone away" onClick={onTired} />
      <Choice icon="Notes" tone="lrp-step" title="Something's on my mind" desc="Write it down, leave it for tomorrow" onClick={onMind} />
      <Choice icon={feed ? 'Clock' : 'Gamepad'} tone="lrp-play" title={feed ? 'A little longer' : 'One more round'} desc="20 minutes, then I'll tell you" onClick={onOneMore} />
      <Back onClick={onSkip} label="Open it without choosing" />
    </>
  );
}

// ---------- After you choose ----------
function Rest({ onBack, onStart }: { onBack: () => void; onStart: (min: number) => void }) {
  const [min, setMin] = useState(15);
  return (
    <>
      <p className="lrp-eyebrow" style={{ color: '#7b61e8' }}><Icon name="Moon" size={13} /> Rest</p>
      <p className="lrp-title">Rest is allowed.</p>
      <p className="lrp-sub">A real break, away from screens. Nothing counts against you.</p>
      <div className="lrp-mins">
        {[10, 15, 20, 30].map((m) => (
          <button key={m} type="button" className={`lrp-min${m === min ? ' on' : ''}`} onClick={() => { hapticTap(); setMin(m); }}>
            <b>{m}</b><span className="lrp-small">minutes</span>
          </button>
        ))}
      </div>
      <p className="lrp-label">If you'd like an idea</p>
      <div className="lrp-chips">
        {['Lie down, eyes closed', 'Tea by the window', 'Music, no screen', 'Stretch slowly'].map((t) => <span key={t} className="lrp-chip">{t}</span>)}
      </div>
      <Btn kind="dark" wide onClick={() => onStart(min)}>Start resting</Btn>
      <Back onClick={onBack} />
    </>
  );
}

function Avoid({ data, preset, onBack, onNamed, onDone }: { data: AppData; preset?: string; onBack: () => void; onNamed: (what: string) => void; onDone: () => void }) {
  const topics = useMemo(() => stepTopics(data), [data]);
  const [key, setKey] = useState<string | null>(preset ? 'preset' : null);
  const [other, setOther] = useState('');
  const [smaller, setSmaller] = useState(false);
  const [running, setRunning] = useState<number | null>(null);
  const [left, setLeft] = useState(300);

  useEffect(() => {
    if (running === null) return;
    const t = window.setInterval(() => setLeft(Math.max(0, 300 - Math.round((Date.now() - running) / 1000))), 500);
    return () => window.clearInterval(t);
  }, [running]);

  const topic = topics.find((t) => t.key === key);
  const step = key === 'preset' || key === 'other' ? (smaller ? OTHER_STEP.smaller : OTHER_STEP.step) : topic ? (smaller ? topic.smaller : topic.step) : null;
  const pick = (k: string, label: string) => { setKey(k); setSmaller(false); if (k !== 'other') onNamed(label); };

  if (running !== null) {
    const mm = Math.floor(left / 60);
    const ss = String(left % 60).padStart(2, '0');
    return (
      <>
        <p className="lrp-eyebrow" style={{ color: '#2f7de8' }}><Icon name="Shoe" size={13} /> Your 5 minutes</p>
        <p className="lrp-title" style={{ fontSize: 46, textAlign: 'center', marginTop: 8 }}>{mm}:{ss}</p>
        <p className="lrp-sub" style={{ textAlign: 'center' }}>{step}</p>
        <div className="lrp-card lrp-small" style={{ color: 'var(--text-secondary)' }}>{left === 0 ? 'Five minutes done. Keep going if you like, or stop here.' : 'You can stop when the time is up, and it still counts as done.'}</div>
        <Btn kind="dark" wide onClick={onDone}>{left === 0 ? 'Done' : "I've done it"}</Btn>
        <Back onClick={() => setRunning(null)} label="Not now" />
      </>
    );
  }

  return (
    <>
      <p className="lrp-eyebrow" style={{ color: '#2f7de8' }}><Icon name="Shoe" size={13} /> One small step</p>
      <p className="lrp-title">What's waiting for you?</p>
      <p className="lrp-sub">Naming it already makes it smaller.</p>
      <div className="lrp-chips">
        {preset && <button type="button" className={`lrp-chip${key === 'preset' ? ' on' : ''}`} onClick={() => pick('preset', preset)}>{preset}</button>}
        {topics.map((t) => (
          <button key={t.key} type="button" className={`lrp-chip${key === t.key ? ' on' : ''}`} onClick={() => pick(t.key, t.label)}>{t.label}</button>
        ))}
        <button type="button" className={`lrp-chip${key === 'other' ? ' on' : ''}`} onClick={() => pick('other', '')}><Icon name="Pencil" size={12} /> Something else</button>
      </div>
      {key === 'other' && (
        <input className="lrp-input" placeholder="What is it? Only you will see this." value={other} maxLength={80}
          onChange={(e) => setOther(e.target.value)} onBlur={() => { if (other.trim()) onNamed(other.trim()); }} />
      )}
      {step && (
        <div className="lrp-tile">
          <p className="lrp-eyebrow">Your first 5 minutes</p>
          <p className="lrp-tile-title" style={{ fontSize: 20 }}>{step}</p>
          <p className="lrp-tile-body">{smaller ? 'Even this much counts.' : "Just this. You don't have to finish anything."}</p>
          <div className="lrp-row">
            <Btn kind="amber" onClick={() => { if (key === 'other' && other.trim()) onNamed(other.trim()); setLeft(300); setRunning(Date.now()); }}>Start 5 min</Btn>
            {!smaller && <Btn kind="ghostn" onClick={() => setSmaller(true)}>Even smaller</Btn>}
          </div>
        </div>
      )}
      <Back onClick={onBack} />
    </>
  );
}

function Out({ data, onBack, onPlace, onWalk, onPerson, onLonely }: {
  data: AppData;
  onBack: () => void;
  onPlace: (id: string, name: string) => void;
  onWalk: () => void;
  onPerson: (id: string, name: string) => void;
  onLonely: () => void;
}) {
  const places = useMemo(() => placesToGo(data).slice(0, 3), [data]);
  const people = useMemo(() => peopleToReach(data).slice(0, 3), [data]);
  return (
    <>
      <p className="lrp-eyebrow" style={{ color: '#23a650' }}><Icon name="Sun" size={13} /> Something real</p>
      <p className="lrp-title">Out there, or someone you like</p>
      <div className="lrp-card">
        {places.map((p) => (
          <div key={p.id} className="lrp-item">
            <span className="lrp-ic lrp-out" style={{ width: 36, height: 36 }}><Icon name={placeIcon(p.kind)} size={18} /></span>
            <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontWeight: 600, fontSize: 15 }}>{p.name}</span><span className="lrp-small">{p.line}</span></span>
            <Btn kind="amber" small onClick={() => onPlace(p.id, p.name)}>Go</Btn>
          </div>
        ))}
        <div className="lrp-item">
          <span className="lrp-ic lrp-out" style={{ width: 36, height: 36 }}><Icon name="Walk" size={18} /></span>
          <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontWeight: 600, fontSize: 15 }}>Around the block</span><span className="lrp-small">10 to 15 minutes, any weather</span></span>
          <Btn kind={places.length ? 'ghost' : 'amber'} small onClick={onWalk}>Go</Btn>
        </div>
      </div>
      {places.length === 0 && <p className="lrp-small">Save places you like in Life, and they'll show up here.</p>}
      <p className="lrp-label">Or reach out</p>
      {people.length > 0 ? (
        <div className="lrp-card">
          {people.map((p) => (
            <div key={p.id} className="lrp-item">
              <span className="lrp-ic lrp-step" style={{ width: 36, height: 36, borderRadius: 18, fontWeight: 700 }}>{p.name.slice(0, 1).toUpperCase()}</span>
              <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontWeight: 600, fontSize: 15 }}>{p.name}</span><span className="lrp-small">{p.line}</span></span>
              <Btn kind="ghost" small onClick={() => { onLonely(); onPerson(p.id, p.name); }}>I said hi</Btn>
            </div>
          ))}
        </div>
      ) : (
        <p className="lrp-small">Add the people you like in Life, and they'll show up here.</p>
      )}
      <Back onClick={onBack} />
    </>
  );
}

function Play({ data, feed, link, onBack, onPlay }: { data: AppData; feed: boolean; link: boolean; onBack: () => void; onPlay: (min: number) => void }) {
  if (link) {
    // A website opens in your browser, where the app can't keep time, so no timer is promised here.
    return (
      <>
        <p className="lrp-eyebrow" style={{ color: '#c27a07' }}><Icon name="Clock" size={13} /> Go ahead</p>
        <p className="lrp-title">Okay. Eyes open.</p>
        <p className="lrp-sub">It opens in your browser. Decide now when you'll close it.</p>
        <Btn kind="amber" wide onClick={() => onPlay(0)}>Open it</Btn>
        <Back onClick={onBack} />
      </>
    );
  }
  const [min, setMin] = useState(30);
  const ends = new Date(Date.now() + min * 60_000);
  const endMin = ends.getHours() * 60 + ends.getMinutes();
  const next = useMemo(() => buildDay(data).find((i) => !i.done && i.minute !== null && i.minute >= endMin && i.kind !== 'meal'), [data, endMin]);
  const label = (m: number) => (m === 60 ? '1 h' : String(m));
  return (
    <>
      <p className="lrp-eyebrow" style={{ color: '#c27a07' }}><Icon name={feed ? 'Clock' : 'Gamepad'} size={13} /> {feed ? 'Scroll' : 'Play'}</p>
      <p className="lrp-title">{feed ? 'Okay, with a limit.' : 'Enjoy it.'}</p>
      <p className="lrp-sub">Pick how long. I'll tap you on the shoulder when it's time.</p>
      <div className="lrp-mins">
        {[15, 30, 45, 60].map((m) => (
          <button key={m} type="button" className={`lrp-min${m === min ? ' on' : ''}`} onClick={() => { hapticTap(); setMin(m); }}>
            <b>{label(m)}</b><span className="lrp-small">{m === 60 ? 'a proper session' : 'minutes'}</span>
          </button>
        ))}
      </div>
      <div className="lrp-card lrp-item">
        <span className="lrp-ic lrp-play" style={{ width: 34, height: 34 }}><Icon name="Clock" size={17} /></span>
        <span className="lrp-small" style={{ color: 'var(--text-secondary)' }}>
          Done at <b>{fmtMinute(endMin)}</b>.{next ? ` ${next.title} at ${fmtMinute(next.minute!)} still fits after.` : ''}
        </span>
      </div>
      <Btn kind="amber" wide onClick={() => onPlay(min)}>{feed ? 'Open it' : 'Play'} for {min === 60 ? '1 hour' : `${min} min`}</Btn>
      <Back onClick={onBack} />
    </>
  );
}

function Mind({ onBack, onSave }: { onBack: () => void; onSave: (text: string) => void }) {
  const [text, setText] = useState('');
  return (
    <>
      <p className="lrp-eyebrow" style={{ color: '#2f7de8' }}><Icon name="Notes" size={13} /> Leave it for tomorrow</p>
      <p className="lrp-title">What's on your mind?</p>
      <p className="lrp-sub">Write it down and it goes on tomorrow's list. Only you will see it.</p>
      <input className="lrp-input" autoFocus placeholder="One line is enough" value={text} maxLength={120} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && text.trim()) onSave(text.trim()); }} />
      <Btn kind="dark" wide onClick={() => { if (text.trim()) onSave(text.trim()); }}>Save for tomorrow</Btn>
      <Back onClick={onBack} />
    </>
  );
}

function TimeUp({ data, pkg, feed, onStop, onMore, onKeepGoing }: { data: AppData; pkg: string; feed: boolean; onStop: () => void; onMore: () => void; onKeepGoing: () => void }) {
  const moreUsed = (() => { try { return sessionStorage.getItem(moreUsedKey(pkg)) === '1'; } catch { return false; } })();
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const next = useMemo(() => buildDay(data).find((i) => !i.done && i.minute !== null && i.minute >= nowMin - 15), [data, nowMin]);
  return (
    <>
      <p className="lrp-eyebrow">Time's up</p>
      <p className="lrp-title">{feed ? 'The feed can wait.' : 'Good game?'}</p>
      <p className="lrp-sub">{next ? "Here's what's next, if you want it." : 'Nice time to stop and stretch.'}</p>
      {next && (
        <div className="lrp-tile lrp-item" style={{ padding: 16 }}>
          <span className="lrp-ic" style={{ background: 'rgba(246,177,61,.18)', color: '#f6b13d' }}><Icon name={(next.icon as IconName) in ICON_FALLBACK ? (next.icon as IconName) : 'Sun'} size={20} /></span>
          <span><span style={{ display: 'block', fontWeight: 600, fontSize: 15.5 }}>{next.title} · {fmtMinute(next.minute!)}</span>{next.sub && <span className="lrp-small" style={{ color: 'var(--text-on-dark-secondary)' }}>{next.sub}</span>}</span>
        </div>
      )}
      <Btn kind="dark" wide onClick={onStop}>Stop here</Btn>
      {!moreUsed ? <Btn kind="ghost" wide onClick={onMore}>10 more minutes</Btn> : <Back onClick={onKeepGoing} label={feed ? 'Keep going' : 'Keep playing'} />}
      <p className="lrp-small" style={{ textAlign: 'center' }}>No counting, no score. Either is okay.</p>
    </>
  );
}

// Day items name their icon by string; only use it when the app knows that icon.
const ICON_FALLBACK: Record<string, true> = { Walk: true, Sun: true, ChefHat: true, Check: true, Stretching: true, Book: true, MoonStars: true, GlassFilled: true, Heart: true, CalendarCheck: true };

// ---------- The first screen: one slow breath ----------
function Breath({ feed, appName, isLink, isApp, onBack, onContinue }: {
  feed: boolean; appName: string; isLink: boolean; isApp: boolean; onBack: () => void; onContinue: () => void;
}) {
  const [left, setLeft] = useState(BREATH_SECONDS);
  useEffect(() => {
    if (left <= 0) return;
    const t = window.setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(t);
  }, [left]);

  const heading = feed ? 'The feed can wait.' : 'The game will still be there.';
  const lead = isLink ? `You were heading to ${appName}` : isApp ? `You opened ${appName}` : null;
  return (
    <div className="lrp-breath">
      <motion.div aria-hidden className="lrp-breath-halo" animate={{ scale: [1, 1.14, 1], opacity: [0.25, 0.45, 0.25] }} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }} />
      <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={springSoft} style={{ position: 'relative', textAlign: 'center', maxWidth: 420 }}>
        <motion.div initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 250, damping: 20, delay: 0.1 }} className="lrp-breath-icon">
          <Icon name={feed ? 'Shield' : 'Gamepad'} size={32} style={{ color: '#e7c9a5' }} />
        </motion.div>
        <p className="lrp-breath-eyebrow">{left > 0 ? 'one slow breath' : 'ready when you are'}</p>
        {lead && <p className="lrp-breath-lead">{lead}</p>}
        <h2 className="lrp-breath-title">{heading}</h2>
        <p className="lrp-breath-body">{feed ? 'It will still be there after one slow breath. It always is.' : 'Take one slow breath first. Then decide.'}</p>
        <div className="lrp-breath-row">
          <motion.button type="button" whileTap={{ scale: 0.96 }} className="lrp-breath-back" onClick={onBack}>Back to my life</motion.button>
          {left <= 0 ? (
            <motion.button type="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }} className="lrp-breath-go" onClick={onContinue}>Continue, eyes open</motion.button>
          ) : (
            <motion.span key={left} initial={{ scale: 1.35, opacity: 0.9 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.8, ease: 'easeOut' }} className="lrp-breath-count num">{left}</motion.span>
          )}
        </div>
      </motion.div>
    </div>
  );
}
