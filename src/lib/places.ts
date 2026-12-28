// Your places: the ones you've been and the ones you want to try.
// Everything here works on the device. Nothing is looked up online: the map is
// drawn by the app from the spots you saved, so no map service ever sees them.
import type { AppData, Place, SavedPlace } from '../types';
import type { IconName } from '../ui/bits';
import { todayISO } from './date';
import { distanceM } from './place';

export const PLACE_KINDS: { kind: Place['kind']; icon: IconName; label: string }[] = [
  { kind: 'park', icon: 'Trees', label: 'Park' },
  { kind: 'cafe', icon: 'Heart', label: 'Café' },
  { kind: 'food', icon: 'ChefHat', label: 'Food' },
  { kind: 'library', icon: 'Book', label: 'Library' },
  { kind: 'gym', icon: 'Activity', label: 'Sport' },
  { kind: 'market', icon: 'ShoppingCart', label: 'Shop' },
  { kind: 'sight', icon: 'Compass', label: 'To see' },
  { kind: 'other', icon: 'MapPin', label: 'Other' },
];

export const kindMeta = (kind: string) => PLACE_KINDS.find((k) => k.kind === kind) ?? PLACE_KINDS[PLACE_KINDS.length - 1];

export const isWant = (p: Place) => p.status === 'want';
export const hasSpot = (p: Place): p is Place & { lat: number; lon: number } =>
  typeof p.lat === 'number' && typeof p.lon === 'number' && Number.isFinite(p.lat) && Number.isFinite(p.lon);

/**
 * You went there (today unless a date is given). Counts the visit once a day,
 * and a want-to-try place becomes a place you've been. Use inside update().
 * Returns true when this was the first time.
 */
export function markVisited(p: Place, day = todayISO()): boolean {
  const first = isWant(p) || p.visits === 0;
  if (p.lastVisit !== day) { p.visits += 1; p.lastVisit = day; }
  if (!p.firstVisit) p.firstVisit = day;
  p.status = 'been';
  return first;
}

/** Same as markVisited, by id, for screens that only have the id. */
export function markVisitedById(d: AppData, placeId: string | undefined, day = todayISO()): Place | undefined {
  if (!placeId) return undefined;
  const p = d.places.find((x) => x.id === placeId);
  if (p) markVisited(p, day);
  return p;
}

/**
 * Reads a spot from what you paste: plain numbers ("51.5072, -0.1276"),
 * a geo: link, or a long map link that has the numbers in it
 * (…/@51.50,-0.12,15z, ?q=51.50,-0.12, ?mlat=…&mlon=…). Nothing is fetched,
 * so short share links (maps.app.goo.gl/…) can't be read and return null.
 */
export function parseSpot(text: string): SavedPlace | null {
  const t = text.trim();
  if (!t) return null;
  const ok = (lat: number, lon: number): SavedPlace | null =>
    Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0)
      ? { lat, lon } : null;
  const num = '(-?\\d{1,3}(?:\\.\\d+)?)';
  const tries: RegExp[] = [
    new RegExp(`!3d${num}!4d${num}`), // Google's exact pin
    new RegExp(`@${num},${num}`),
    new RegExp(`[?&](?:q|query|ll|destination|center)=(?:loc:)?${num}(?:,|%2C)\\s*${num}`, 'i'),
    new RegExp(`geo:${num},${num}`, 'i'),
    new RegExp(`^${num}\\s*[,;\\s]\\s*${num}$`),
  ];
  for (const re of tries) {
    const m = t.match(re);
    if (m) { const s = ok(parseFloat(m[1]), parseFloat(m[2])); if (s) return s; }
  }
  const mlat = t.match(new RegExp(`mlat=${num}`)); const mlon = t.match(new RegExp(`mlon=${num}`));
  if (mlat && mlon) return ok(parseFloat(mlat[1]), parseFloat(mlon[1]));
  return null;
}

export const looksLikeShortLink = (text: string) => /goo\.gl|maps\.app|apple\.co|bit\.ly/i.test(text);

/** The saved place you're standing at (within `within` metres), nearest first. */
export function placeHere(places: Place[], pos: SavedPlace, within = 200): Place | undefined {
  let best: Place | undefined; let bestD = within;
  for (const p of places) {
    if (!hasSpot(p)) continue;
    const dm = distanceM(pos, { lat: p.lat, lon: p.lon });
    if (dm <= bestD) { best = p; bestD = dm; }
  }
  return best;
}

export function prettyDistance(m: number): string {
  if (m < 950) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  const km = m / 1000;
  return `${km < 10 ? km.toFixed(1).replace(/\.0$/, '') : Math.round(km)} km`;
}

/** Flat metres east/north of an origin. Fine for a city-sized private map. */
export function toMeters(origin: SavedPlace, s: SavedPlace): { x: number; y: number } {
  const k = Math.cos((origin.lat * Math.PI) / 180);
  return { x: (s.lon - origin.lon) * 111320 * k, y: (s.lat - origin.lat) * 110540 };
}

export function fromMeters(origin: SavedPlace, x: number, y: number): SavedPlace {
  const k = Math.cos((origin.lat * Math.PI) / 180) || 1;
  return { lat: origin.lat + y / 110540, lon: origin.lon + x / (111320 * k) };
}

/** A short count for the fold: "5 been · 3 to try". */
export function placesSummary(places: Place[]): string {
  const want = places.filter(isWant).length;
  const been = places.length - want;
  if (!places.length) return 'Places you’ve been and want to try';
  return [been ? `${been} been` : null, want ? `${want} to try` : null].filter(Boolean).join(' · ');
}
