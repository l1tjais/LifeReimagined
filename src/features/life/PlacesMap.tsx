// Your places: a private map of where you've been and where you want to go.
// The map is drawn by the app itself (pins, distance rings, no streets), so it
// never asks a map service for anything: nobody else learns where you go.
// Your location is only read when you tap "I'm here" or "Where I am now".
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { prettyDate, todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { distanceM } from '../../lib/place';
import {
  PLACE_KINDS, fromMeters, hasSpot, isWant, kindMeta, looksLikeShortLink, markVisited,
  parseSpot, placeHere, prettyDistance, toMeters,
} from '../../lib/places';
import { hapticSuccess, hapticTap, useIsCompact } from '../../lib/native';
import { Button, Card, Chip, Icon, Segmented } from '../../ui/bits';
import { Celebration } from '../../ui/Animate';
import { springSnappy } from '../../ui/motion';
import { Field, Sheet, TextInput } from '../../ui/Sheet';
import { SwipeToDelete } from '../../ui/SwipeToDelete';
import type { Place, SavedPlace } from '../../types';
import './places.css';

type Filter = 'all' | 'been' | 'want';

/** A fresh, fairly exact fix, only when you ask for it. */
function locateNow(): Promise<SavedPlace | null> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) { resolve(null); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60 * 1000 },
    );
  });
}

const daysAgo = (iso?: string) =>
  iso ? Math.round((new Date(todayISO() + 'T12:00:00').getTime() - new Date(iso + 'T12:00:00').getTime()) / 86400000) : null;

const agoText = (iso?: string) => {
  const d = daysAgo(iso);
  if (d === null) return '';
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 60 ? `${d} days ago` : prettyDate(iso!);
};

interface Draft {
  name: string;
  kind: Place['kind'];
  status: 'been' | 'want';
  spot: SavedPlace | null;
  spotFrom?: 'here' | 'map' | 'paste';
  paste: string;
  note: string;
}
const emptyDraft = (status: Draft['status'] = 'been'): Draft => ({ name: '', kind: 'park', status, spot: null, paste: '', note: '' });

// ==================== The card ====================
export function YourPlaces() {
  const { data, update } = useStore();
  const toast = useToast();
  const compact = useIsCompact();
  const [filter, setFilter] = useState<Filter>('all');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [addHint, setAddHint] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [picking, setPicking] = useState<{ for: 'draft' } | { for: 'place'; id: string } | null>(null);
  const [here, setHere] = useState<SavedPlace | null>(null);
  const [busy, setBusy] = useState(false);
  const [party, setParty] = useState(0);

  const home = data.settings.placeAuto?.home ?? null;
  const places = data.places;
  const shown = places.filter((p) => filter === 'all' || (filter === 'want' ? isWant(p) : !isWant(p)));
  const sorted = [...shown].sort((a, b) => {
    // Want-to-try first by when you added them; places you've been by last visit.
    if (isWant(a) !== isWant(b)) return isWant(a) ? 1 : -1;
    if (isWant(a)) return (b.addedOn ?? '').localeCompare(a.addedOn ?? '');
    return (b.lastVisit ?? '').localeCompare(a.lastVisit ?? '');
  });
  const beenCount = places.filter((p) => !isWant(p)).length;
  const wantCount = places.length - beenCount;
  const year = todayISO().slice(0, 4);
  const newThisYear = places.filter((p) => p.firstVisit?.startsWith(year)).length;
  const onMap = shown.filter(hasSpot);
  const open = openId ? places.find((p) => p.id === openId) ?? null : null;

  // ---- actions ----
  const startAdd = (status: Draft['status'] = 'been', spot: SavedPlace | null = null, hint: string | null = null) => {
    hapticTap();
    setDraft({ ...emptyDraft(status), spot, spotFrom: spot ? 'here' : undefined });
    setAddHint(hint);
  };

  const saveDraft = () => {
    if (!draft || !draft.name.trim()) return;
    const t = todayISO();
    const spot = draft.spot ?? parseSpot(draft.paste);
    const p: Place = {
      id: uid(), name: draft.name.trim(), kind: draft.kind, visits: 0, addedOn: t,
      status: draft.status,
      ...(spot ? { lat: spot.lat, lon: spot.lon } : {}),
      ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
    };
    if (draft.status === 'been') { p.visits = 1; p.lastVisit = t; p.firstVisit = t; }
    hapticSuccess();
    update((d) => { d.places.push(p); });
    toast(draft.status === 'want' ? `${p.name} is on your want-to-try list` : `${p.name} saved`);
    setDraft(null);
    setAddHint(null);
  };

  const checkIn = (id: string) => {
    const before = places.find((x) => x.id === id);
    if (!before) return;
    const wasWant = isWant(before);
    if (before.lastVisit === todayISO() && !wasWant) { toast(`Already counted ${before.name} today`); return; }
    hapticSuccess();
    update((d) => { const p = d.places.find((x) => x.id === id); if (p) markVisited(p); });
    if (wasWant) { setParty((n) => n + 1); toast(`First time at ${before.name}. Ticked off your list.`); }
    else toast(`${before.name}, visit ${before.visits + 1}`);
  };

  const remove = (id: string) => {
    const removed = places.find((x) => x.id === id);
    if (!removed) return;
    update((d) => { d.places = d.places.filter((x) => x.id !== id); });
    setOpenId(null);
    toast(`Removed ${removed.name}`, () => update((d) => { d.places.push(removed); }));
  };

  const setSpot = (id: string, spot: SavedPlace | null) => {
    update((d) => {
      const p = d.places.find((x) => x.id === id);
      if (!p) return;
      if (spot) { p.lat = spot.lat; p.lon = spot.lon; } else { delete p.lat; delete p.lon; }
    });
  };

  /** "I'm here": check in where you stand, or offer to save the spot. */
  const imHere = async () => {
    hapticTap();
    setBusy(true);
    const pos = await locateNow();
    setBusy(false);
    if (!pos) { toast('Couldn’t find where you are. Check that location is on, or add the place by hand.'); return; }
    setHere(pos);
    const p = placeHere(places, pos);
    if (p) { checkIn(p.id); return; }
    startAdd('been', pos, 'No saved place right here. Save this spot?');
  };

  const onPick = (spot: SavedPlace) => {
    if (!picking) return;
    hapticTap();
    if (picking.for === 'draft') {
      setDraft((d) => (d ? { ...d, spot, spotFrom: 'map', paste: '' } : d));
    } else {
      setSpot(picking.id, spot);
      setOpenId(picking.id);
      toast('Spot saved');
    }
    setPicking(null);
  };

  const pickOnMap = (target: { for: 'draft' } | { for: 'place'; id: string }) => {
    setPicking(target);
    if (target.for === 'place') setOpenId(null);
  };

  const pickingName = picking?.for === 'draft' ? (draft?.name.trim() || 'the place') : picking ? places.find((p) => p.id === picking.id)?.name ?? 'the place' : '';
  const canMap = onMap.length > 0 || !!home || !!here || !!picking;

  return (
    <Card style={{ padding: 20 }}>
      <Celebration trigger={party} />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div>
          <p style={{ fontSize: 15, fontWeight: 500 }}>Your places</p>
          <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
            {places.length === 0
              ? 'Where you’ve been, and where you want to go next.'
              : [`${beenCount} been`, wantCount ? `${wantCount} to try` : null, newThisYear ? `${newThisYear} new in ${year}` : null].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="ghost" onClick={imHere} disabled={busy}>
            <Icon name="MapPin" size={15} /> {busy ? 'Finding you…' : 'I’m here'}
          </Button>
          <Button variant="ghost" onClick={() => startAdd(filter === 'want' ? 'want' : 'been')}><Icon name="Plus" size={15} /> Add</Button>
        </div>
      </div>

      {places.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <Segmented<Filter>
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'been', label: `Been${beenCount ? ` ${beenCount}` : ''}` },
              { value: 'want', label: `Want to try${wantCount ? ` ${wantCount}` : ''}` },
            ]}
          />
        </div>
      )}

      {canMap ? (
        <div style={{ position: 'relative' }}>
          <PrivateMap
            places={onMap}
            home={home}
            here={here}
            height={compact ? 300 : 380}
            picking={!!picking}
            onPick={onPick}
            onOpen={(id) => { hapticTap(); setOpenId(id); }}
          />
          <AnimatePresence>
            {picking && (
              <motion.div
                className="lr-map-banner"
                initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
                transition={springSnappy}
              >
                <span>Tap the map where {pickingName} is</span>
                <button type="button" className="press" onClick={() => {
                  const back = picking;
                  setPicking(null);
                  if (back.for === 'place') setOpenId(back.id);
                }}>Cancel</button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ) : (
        <div className="lr-map-empty">
          <Icon name="Compass" size={22} style={{ color: 'var(--accent)' }} />
          <p>Your map fills in as places get a spot. Tap <b>I’m here</b> when you’re somewhere you like, or add a place you want to try.</p>
        </div>
      )}

      {places.length === 0 ? (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
          <Button onClick={() => startAdd('been')}>A place I like</Button>
          <Button variant="ghost" onClick={() => startAdd('want')}>A place I want to try</Button>
        </div>
      ) : sorted.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 14 }}>
          {filter === 'want' ? 'Nothing on your want-to-try list yet. Heard about a café or a walk? Add it.' : 'No places you’ve been yet.'}
        </p>
      ) : (
        <div style={{ marginTop: 10 }}>
          <AnimatePresence initial={false}>
            {sorted.map((p) => {
              const meta = kindMeta(p.kind);
              const want = isWant(p);
              const fromHome = home && hasSpot(p) ? prettyDistance(distanceM(home, { lat: p.lat, lon: p.lon })) : null;
              const line = want
                ? ['To try', p.addedOn ? `added ${agoText(p.addedOn)}` : null, fromHome ? `${fromHome} from home` : null]
                : [meta.label, `${p.visits} visit${p.visits === 1 ? '' : 's'}`, p.lastVisit ? `last ${agoText(p.lastVisit)}` : null];
              return (
                <motion.div key={p.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 24, transition: { duration: 0.16 } }} transition={springSnappy}>
                  <SwipeToDelete label={`Remove ${p.name}`} onDelete={() => remove(p.id)}>
                    <button type="button" className="lr-place-row press" onClick={() => { hapticTap(); setOpenId(p.id); }}>
                      <span className={`lr-place-badge${want ? ' want' : ''}`}><Icon name={meta.icon} size={17} /></span>
                      <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                        <span className="lr-place-name">{p.name}</span>
                        <span className="lr-place-line">{line.filter(Boolean).join(' · ')}{!hasSpot(p) && ' · not on the map'}</span>
                      </span>
                      {!want && p.visits >= 10 && <Chip tone="good">regular</Chip>}
                      <Icon name="ChevronRight" size={15} style={{ color: 'var(--text-muted)' }} />
                    </button>
                  </SwipeToDelete>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      <p className="lr-map-private">
        <Icon name="Shield" size={13} />
        <span>Private. Your places and the map stay on this phone. The app draws the map itself, so no map service sees where you go, and your location is only read when you tap a location button.</span>
      </p>

      {/* ---- Add ---- */}
      <Sheet open={!!draft && !picking} onClose={() => { setDraft(null); setAddHint(null); }} title={draft?.status === 'want' ? 'A place to try' : 'Add a place'}>
        {draft && (
          <DraftForm
            draft={draft}
            hint={addHint}
            canPickOnMap
            onChange={setDraft}
            onPickOnMap={() => pickOnMap({ for: 'draft' })}
            onSave={saveDraft}
          />
        )}
      </Sheet>

      {/* ---- One place ---- */}
      <Sheet open={!!open} onClose={() => setOpenId(null)} title={open?.name ?? ''}>
        {open && (
          <PlaceDetail
            key={open.id}
            place={open}
            home={home}
            onCheckIn={() => checkIn(open.id)}
            onRemove={() => remove(open.id)}
            onSpot={(s) => { setSpot(open.id, s); toast(s ? 'Spot saved' : 'Taken off the map'); }}
            onPickOnMap={() => pickOnMap({ for: 'place', id: open.id })}
            onSave={(patch) => {
              update((d) => { const p = d.places.find((x) => x.id === open.id); if (p) Object.assign(p, patch); });
              toast('Saved');
            }}
          />
        )}
      </Sheet>
    </Card>
  );
}

// ==================== Spot picker (shared by add and edit) ====================
function SpotChooser({ spot, from, paste, onHere, onPaste, onPickOnMap, onClear }: {
  spot: SavedPlace | null;
  from?: Draft['spotFrom'];
  paste: string;
  onHere: (s: SavedPlace) => void;
  onPaste: (text: string) => void;
  onPickOnMap: () => void;
  onClear: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const pasted = paste.trim() ? parseSpot(paste) : null;
  const here = async () => {
    hapticTap();
    setBusy(true);
    const pos = await locateNow();
    setBusy(false);
    if (pos) onHere(pos); else toast('Couldn’t find where you are. Check that location is on.');
  };
  if (spot) {
    return (
      <div className="lr-spot-set">
        <Icon name="Check" size={15} style={{ color: 'var(--good)' }} />
        <span>{from === 'here' ? 'Where you are now' : from === 'map' ? 'The spot you tapped' : 'The spot from your link'}</span>
        <button type="button" className="press" onClick={onClear}>Change</button>
      </div>
    );
  }
  return (
    <>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Button variant="ghost" onClick={here} disabled={busy}><Icon name="MapPin" size={15} /> {busy ? 'Finding you…' : 'Where I am now'}</Button>
        <Button variant="ghost" onClick={onPickOnMap}><Icon name="Compass" size={15} /> Tap it on the map</Button>
      </div>
      <div style={{ marginTop: 10 }}>
        <TextInput
          placeholder="Or paste its numbers, like 51.5072, -0.1276"
          value={paste}
          onChange={(e) => onPaste(e.target.value)}
          inputMode="text"
        />
        {paste.trim() && (
          <p className="lr-spot-help" style={{ color: pasted ? 'var(--good)' : 'var(--text-muted)' }}>
            {pasted
              ? 'Got it.'
              : looksLikeShortLink(paste)
                ? 'Short share links hide the spot, and the app doesn’t look them up online. In your maps app, hold your finger on the place and copy the two numbers it shows.'
                : 'That doesn’t look like a spot yet. Two numbers with a comma work, or a long map link.'}
          </p>
        )}
      </div>
    </>
  );
}

/** Like Field, but not a <label>: a label would pass any tap on it to its first button. */
function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} style={{ marginBottom: 14 }}>
      <span className="eyebrow" style={{ display: 'block', marginBottom: 6 }}>{label}</span>
      {children}
    </div>
  );
}

function KindChips({ value, onChange }: { value: Place['kind']; onChange: (k: Place['kind']) => void }) {
  return (
    <div className="lr-kind-chips">
      {PLACE_KINDS.map((k) => (
        <button key={k.kind} type="button" className={`press${value === k.kind ? ' on' : ''}`} aria-pressed={value === k.kind} onClick={() => { hapticTap(); onChange(k.kind); }}>
          <Icon name={k.icon} size={14} /> {k.label}
        </button>
      ))}
    </div>
  );
}

function DraftForm({ draft, hint, onChange, onPickOnMap, onSave }: {
  draft: Draft; hint: string | null; canPickOnMap?: boolean;
  onChange: (d: Draft) => void; onPickOnMap: () => void; onSave: () => void;
}) {
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch });
  return (
    <>
      {hint && <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>{hint}</p>}
      <div style={{ marginBottom: 12 }}>
        <Segmented<Draft['status']>
          value={draft.status}
          onChange={(v) => set({ status: v })}
          options={[{ value: 'been', label: 'I’ve been' }, { value: 'want', label: 'Want to try' }]}
        />
      </div>
      <Field label="Name">
        <TextInput placeholder={draft.status === 'want' ? 'e.g. The new ramen place' : 'e.g. The river path'} value={draft.name} onChange={(e) => set({ name: e.target.value })} autoFocus />
      </Field>
      <Group label="What it is"><KindChips value={draft.kind} onChange={(k) => set({ kind: k })} /></Group>
      <Group label="Where it is (optional)">
        <SpotChooser
          spot={draft.spot}
          from={draft.spotFrom}
          paste={draft.paste}
          onHere={(s) => set({ spot: s, spotFrom: 'here', paste: '' })}
          onPaste={(text) => set({ paste: text })}
          onPickOnMap={onPickOnMap}
          onClear={() => set({ spot: null, spotFrom: undefined })}
        />
      </Group>
      <Field label={draft.status === 'want' ? 'Why you want to go (optional)' : 'A note (optional)'}>
        <TextInput placeholder={draft.status === 'want' ? 'e.g. Sam said the view is great' : 'e.g. Best bench by the water'} value={draft.note} onChange={(e) => set({ note: e.target.value })} />
      </Field>
      <Button onClick={onSave} disabled={!draft.name.trim()} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>
        {draft.status === 'want' ? 'Add to my list' : 'Save place'}
      </Button>
    </>
  );
}

function PlaceDetail({ place, home, onCheckIn, onRemove, onSpot, onPickOnMap, onSave }: {
  place: Place; home: SavedPlace | null;
  onCheckIn: () => void; onRemove: () => void;
  onSpot: (s: SavedPlace | null) => void; onPickOnMap: () => void;
  onSave: (patch: Partial<Place>) => void;
}) {
  const want = isWant(place);
  const meta = kindMeta(place.kind);
  const [name, setName] = useState(place.name);
  const [note, setNote] = useState(place.note ?? '');
  const [kind, setKind] = useState(place.kind);
  const [paste, setPaste] = useState('');
  const [editSpot, setEditSpot] = useState(false);
  const dirty = name.trim() !== place.name || note.trim() !== (place.note ?? '') || kind !== place.kind;
  const fromHome = home && hasSpot(place) ? prettyDistance(distanceM(home, { lat: place.lat, lon: place.lon })) : null;
  const today = place.lastVisit === todayISO();

  useEffect(() => {
    const s = parseSpot(paste);
    if (s) { onSpot(s); setPaste(''); setEditSpot(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paste]);

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <span className={`lr-place-badge big${want ? ' want' : ''}`}><Icon name={meta.icon} size={22} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            {want ? 'On your want-to-try list' : `${place.visits} visit${place.visits === 1 ? '' : 's'}`}
            {fromHome && ` · ${fromHome} from home`}
          </p>
          <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
            {want
              ? place.addedOn ? `Added ${agoText(place.addedOn)}` : ''
              : [place.firstVisit ? `First ${prettyDate(place.firstVisit)}` : null, place.lastVisit ? `last ${agoText(place.lastVisit)}` : null].filter(Boolean).join(', ')}
          </p>
        </div>
      </div>

      {place.note && <p className="lr-place-note">“{place.note}”</p>}

      <Button onClick={onCheckIn} disabled={today && !want} style={{ width: '100%', justifyContent: 'center' }}>
        <Icon name="Check" size={15} /> {want ? 'I went!' : today ? 'Counted today' : 'I’m here now'}
      </Button>

      <div style={{ marginTop: 18 }}>
        <Group label="On the map">
          {hasSpot(place) && !editSpot ? (
            <div className="lr-spot-set">
              <Icon name="MapPin" size={15} style={{ color: 'var(--accent)' }} />
              <span>Has a spot</span>
              <button type="button" className="press" onClick={() => setEditSpot(true)}>Move</button>
              <button type="button" className="press" onClick={() => onSpot(null)}>Remove</button>
            </div>
          ) : (
            <SpotChooser
              spot={null}
              paste={paste}
              onHere={(s) => { onSpot(s); setEditSpot(false); }}
              onPaste={setPaste}
              onPickOnMap={onPickOnMap}
              onClear={() => {}}
            />
          )}
        </Group>
        <Field label="Name"><TextInput value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Group label="What it is"><KindChips value={kind} onChange={setKind} /></Group>
        <Field label={want ? 'Why you want to go' : 'A note'}>
          <TextInput value={note} placeholder="Optional" onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="ghost" disabled={!dirty || !name.trim()} onClick={() => onSave({ name: name.trim(), note: note.trim() || undefined, kind })} style={{ flex: 1, justifyContent: 'center' }}>Save changes</Button>
          <Button variant="danger" onClick={onRemove}>Remove</Button>
        </div>
      </div>
    </>
  );
}

// ==================== The private map ====================
const RING_STEPS = [100, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 250000, 500000, 1000000, 2500000];
const MIN_SCALE = 0.00005; // px per metre: a whole country
const MAX_SCALE = 1.2; // a street corner

interface View { cx: number; cy: number; scale: number }

function PrivateMap({ places, home, here, height, picking, onPick, onOpen }: {
  places: (Place & { lat: number; lon: number })[];
  home: SavedPlace | null;
  here: SavedPlace | null;
  height: number;
  picking: boolean;
  onPick: (s: SavedPlace) => void;
  onOpen: (id: string) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const origin = useMemo<SavedPlace | null>(
    () => home ?? (places[0] ? { lat: places[0].lat, lon: places[0].lon } : here),
    // only re-centre the maths when the anchor itself changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [home?.lat, home?.lon, places[0]?.id, here ? 1 : 0],
  );
  const pts = useMemo(
    () => (origin ? places.map((p) => ({ p, ...toMeters(origin, { lat: p.lat, lon: p.lon }) })) : []),
    [places, origin],
  );
  const homePt = origin && home ? toMeters(origin, home) : null;
  const herePt = origin && here ? toMeters(origin, here) : null;
  const [view, setView] = useState<View | null>(null);
  const moved = useRef(false);

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => setW(el.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = (): View => {
    const all = [...pts.map(({ x, y }) => ({ x, y })), ...(homePt ? [homePt] : []), ...(herePt ? [herePt] : [])];
    if (!all.length || !w) return { cx: 0, cy: 0, scale: 0.15 };
    const xs = all.map((a) => a.x); const ys = all.map((a) => a.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const spanX = Math.max(maxX - minX, 800), spanY = Math.max(maxY - minY, 800);
    // Room for the buttons on the right, pin heads above and names below.
    // (30 px free on the left, 60 on the right, 50 on top, 56 at the bottom for the legend)
    const scale = Math.max(MIN_SCALE, Math.min((w - 90) / spanX, (height - 106) / spanY, MAX_SCALE));
    return { cx: (minX + maxX) / 2 + 15 / scale, cy: (minY + maxY) / 2 - 3 / scale, scale };
  };

  // Fit everything in view until you move the map yourself.
  useEffect(() => {
    if (!w) return;
    if (!moved.current || !view) setView(fit());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, height, pts.length, homePt?.x, herePt?.x]);

  const v = view ?? { cx: 0, cy: 0, scale: 0.15 };
  const toScreen = (x: number, y: number) => ({ sx: w / 2 + (x - v.cx) * v.scale, sy: height / 2 - (y - v.cy) * v.scale });

  // ---- pan, pinch, wheel and tap ----
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ start: View; dist: number; mid: { x: number; y: number }; downAt: { x: number; y: number }; travel: number } | null>(null);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = boxRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const zoomAt = (start: View, factor: number, at: { x: number; y: number }, panBy = { x: 0, y: 0 }): View => {
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, start.scale * factor));
    // keep the metre under `at` fixed while zooming
    const mx = start.cx + (at.x - w / 2) / start.scale;
    const my = start.cy - (at.y - height / 2) / start.scale;
    return {
      scale,
      cx: mx - (at.x - w / 2) / scale - panBy.x / scale,
      cy: my + (at.y - height / 2) / scale + panBy.y / scale,
    };
  };

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.set(e.pointerId, local(e));
    e.currentTarget.setPointerCapture(e.pointerId);
    const ps = [...pointers.current.values()];
    const mid = ps.length === 2 ? { x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2 } : ps[0];
    const dist = ps.length === 2 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) : 0;
    gesture.current = { start: v, dist, mid, downAt: gesture.current?.downAt ?? ps[0], travel: gesture.current?.travel ?? 0 };
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, local(e));
    const g = gesture.current;
    const ps = [...pointers.current.values()];
    if (ps.length === 1) {
      const dx = ps[0].x - g.mid.x, dy = ps[0].y - g.mid.y;
      g.travel = Math.max(g.travel, Math.hypot(dx, dy));
      if (g.travel < 6) return;
      moved.current = true;
      setView({ ...g.start, cx: g.start.cx - dx / g.start.scale, cy: g.start.cy + dy / g.start.scale });
    } else if (ps.length === 2 && g.dist > 0) {
      const mid = { x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2 };
      const dist = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y);
      g.travel = 99;
      moved.current = true;
      setView(zoomAt(g.start, dist / g.dist, g.mid, { x: mid.x - g.mid.x, y: mid.y - g.mid.y }));
    }
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    const at = local(e);
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) {
      if (g && g.travel < 6 && picking && origin) {
        const x = v.cx + (at.x - w / 2) / v.scale;
        const y = v.cy - (at.y - height / 2) / v.scale;
        onPick(fromMeters(origin, x, y));
      }
      gesture.current = null;
    } else {
      // one finger left after a pinch: carry on panning from here
      const rest = [...pointers.current.values()][0];
      gesture.current = { start: view ?? v, dist: 0, mid: rest, downAt: rest, travel: 99 };
    }
  };

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      moved.current = true;
      const r = el.getBoundingClientRect();
      setView((cur) => zoomAt(cur ?? v, Math.exp(-e.deltaY * 0.0015), { x: e.clientX - r.left, y: e.clientY - r.top }));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });

  const zoomBtn = (f: number) => { hapticTap(); moved.current = true; setView(zoomAt(v, f, { x: w / 2, y: height / 2 })); };
  const fitBtn = () => { hapticTap(); moved.current = false; setView(fit()); };

  // Distance rings around home (or the middle of your places) give a sense of scale without streets.
  const ringCentre = homePt ?? (origin ? { x: 0, y: 0 } : null);
  const viewR = Math.max(w, height) / v.scale; // metres across the view
  const step = RING_STEPS.find((s) => s >= viewR / 6) ?? RING_STEPS[RING_STEPS.length - 1];
  const rings = ringCentre ? [1, 2, 3, 4, 6, 8].map((n) => n * step) : [];
  const c = ringCentre ? toScreen(ringCentre.x, ringCentre.y) : null;
  const scaleBar = RING_STEPS.slice().reverse().find((s) => s * v.scale <= Math.min(110, w * 0.3)) ?? 100;
  const showLabels = pts.length <= 14 && v.scale > 0.004;

  return (
    <div
      ref={boxRef}
      className={`lr-map${picking ? ' picking' : ''}`}
      style={{ height }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      role="application"
      aria-label="Map of your places"
    >
      {w > 0 && (
        <>
          <svg className="lr-map-svg" width={w} height={height} aria-hidden>
            {c && rings.map((r) => (
              <g key={r}>
                <circle cx={c.sx} cy={c.sy} r={r * v.scale} className="lr-map-ring" />
                <text x={c.sx + 4} y={c.sy - r * v.scale - 4} className="lr-map-ring-label">{prettyDistance(r)}</text>
              </g>
            ))}
          </svg>

          {homePt && (() => { const s = toScreen(homePt.x, homePt.y); return (
            <span className="lr-map-home" style={{ left: s.sx, top: s.sy }} title="Home"><Icon name="Home" size={13} /></span>
          ); })()}

          {pts.map(({ p, x, y }) => {
            const s = toScreen(x, y);
            if (s.sx < -40 || s.sx > w + 40 || s.sy < -40 || s.sy > height + 60) return null;
            const want = isWant(p);
            return (
              <button
                key={p.id}
                type="button"
                className={`lr-map-pin${want ? ' want' : ''}`}
                style={{ left: s.sx, top: s.sy }}
                onPointerDown={(e) => { if (!picking) e.stopPropagation(); }}
                onClick={(e) => { e.stopPropagation(); if (!picking) onOpen(p.id); }}
                aria-label={`${p.name}${want ? ', want to try' : ''}`}
              >
                <span className="lr-map-pin-head"><Icon name={kindMeta(p.kind).icon} size={14} /></span>
                {showLabels && <span className="lr-map-pin-label">{p.name}</span>}
              </button>
            );
          })}

          {herePt && (() => { const s = toScreen(herePt.x, herePt.y); return (
            <span className="lr-map-here" style={{ left: s.sx, top: s.sy }} title="You, a moment ago" />
          ); })()}
        </>
      )}

      <div className="lr-map-tools" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" className="press" aria-label="Zoom in" onClick={() => zoomBtn(1.6)}><Icon name="Plus" size={15} /></button>
        <button type="button" className="press" aria-label="Zoom out" onClick={() => zoomBtn(1 / 1.6)}><Icon name="Minus" size={15} /></button>
        <button type="button" className="press" aria-label="Show all places" onClick={fitBtn}><Icon name="Compass" size={15} /></button>
      </div>
      <div className="lr-map-north" aria-hidden>N</div>
      <div className="lr-map-scale" aria-hidden>
        <span style={{ width: scaleBar * v.scale }} />
        {prettyDistance(scaleBar)}
      </div>
      <div className="lr-map-legend" aria-hidden>
        <span><i className="dot" /> Been</span>
        <span><i className="dot want" /> To try</span>
        {home && <span><Icon name="Home" size={11} /> Home</span>}
      </div>
    </div>
  );
}
