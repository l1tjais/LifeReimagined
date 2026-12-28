// Adventure dice: three dice for a random outing. Where (a place you saved, or
// a way to find somewhere new), what to do there, and how. Everything comes
// from the phone: your saved places, your book, your people. Nothing goes online.
import type { AppData } from '../../types';
import type { IconName } from '../../ui/bits';
import { isPastSunset, todayISO } from '../../lib/date';
import { featureOn } from '../../lib/features';
import { kindMeta } from '../../lib/places';
import { lightLeft } from '../pause/logic';
import { daysSinceISO } from './lifeIdeas';

export type DieId = 'where' | 'what' | 'how';

export interface Face {
  key: string;
  icon: IconName;
  text: string;
  /** A saved place this face sends you to. */
  placeId?: string;
}

export const DICE: { id: DieId; label: string }[] = [
  { id: 'where', label: 'Where' },
  { id: 'what', label: 'Do' },
  { id: 'how', label: 'How' },
];

const DIRECTIONS = ['north', 'south', 'east', 'west'];

/** Ways to end up somewhere new, without a map. */
const SOMEWHERE_NEW: Face[] = [
  { key: 'new-dir', icon: 'Compass', text: 'Walk 15 minutes {dir}, then stop and look around' },
  { key: 'new-turns', icon: 'Walk', text: 'First left, second right, repeat until something catches your eye' },
  { key: 'new-street', icon: 'Walk', text: 'A street near you that you’ve never walked down' },
  { key: 'new-park', icon: 'Trees', text: 'The nearest green space, however small' },
  { key: 'new-high', icon: 'Stairs', text: 'The highest spot you can walk to' },
  { key: 'new-water', icon: 'Leaf', text: 'The nearest water: a river, a pond, a fountain' },
  { key: 'new-shop', icon: 'ShoppingCart', text: 'A shop you’ve walked past but never gone into' },
  { key: 'new-stop', icon: 'MapPin', text: 'One bus or train stop further than usual, then walk back' },
];

/** After dark: lit, busy places only. */
const SOMEWHERE_LIT: Face[] = [
  { key: 'lit-street', icon: 'Walk', text: 'The busiest lit street near you, a slow loop' },
  { key: 'lit-cafe', icon: 'Heart', text: 'A café or a place that’s open late' },
  { key: 'lit-shop', icon: 'ShoppingCart', text: 'A shop you’ve never been into' },
  { key: 'lit-block', icon: 'Walk', text: 'Around your block, the long way' },
];

const WHAT: Face[] = [
  { key: 'photo', icon: 'Camera', text: 'Take one photo you’d actually frame' },
  { key: 'sit', icon: 'Leaf', text: 'Sit for ten minutes and just watch' },
  { key: 'notice', icon: 'Sparkles', text: 'Find three things you never noticed before' },
  { key: 'buy', icon: 'ShoppingCart', text: 'Buy one small thing you’ve never tried' },
  { key: 'hello', icon: 'Message', text: 'Say hello to someone, or ask them something' },
  { key: 'sketch', icon: 'Pencil', text: 'Sketch what you see, badly is fine' },
  { key: 'keep', icon: 'Heart', text: 'Bring back one small thing: a leaf, a ticket, a stone' },
  { key: 'color', icon: 'Sun', text: 'Spot five things of the same color' },
  { key: 'write', icon: 'Notes', text: 'Write three lines on paper about the place' },
];

const HOW: Face[] = [
  { key: 'foot', icon: 'Walk', text: 'On foot, there and back' },
  { key: 'pocket', icon: 'Phone', text: 'Phone stays in your pocket the whole way' },
  { key: 'slow', icon: 'Leaf', text: 'Half your usual speed' },
  { key: 'free', icon: 'Wallet', text: 'Spend nothing at all' },
  { key: 'long', icon: 'Clock', text: 'At least 30 minutes out' },
  { key: 'other-way', icon: 'Refresh', text: 'Take a different way back' },
];

export interface DiceContext { dark: boolean }

export function diceContext(data: AppData, now = new Date()): DiceContext {
  const { daylight } = lightLeft(data, now);
  return { dark: !daylight || isPastSunset(data.settings.sunsetTime, now) };
}

const shuffle = <T,>(xs: T[]): T[] => {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

const LIT_KINDS = new Set(['cafe', 'food', 'library', 'gym', 'market']);

/** Every face each die can land on right now. */
export function diceFaces(data: AppData, ctx: DiceContext, today = todayISO()): Record<DieId, Face[]> {
  // Where: places you want to try first, then ones you haven't been to in two weeks.
  const places = data.places
    .filter((p) => !ctx.dark || LIT_KINDS.has(p.kind))
    .filter((p) => p.status === 'want' || (daysSinceISO(p.lastVisit, today) ?? 999) >= 14);
  const placeFaces: Face[] = shuffle(places).slice(0, 3).map((p) => ({
    key: `place-${p.id}`,
    icon: kindMeta(p.kind).icon,
    text: p.status === 'want' ? `${p.name}, on your want-to-try list` : `${p.name}, not been for a while`,
    placeId: p.id,
  }));
  const dir = DIRECTIONS[Math.floor(Math.random() * DIRECTIONS.length)];
  const fresh = (ctx.dark ? SOMEWHERE_LIT : SOMEWHERE_NEW).map((f) => ({ ...f, text: f.text.replace('{dir}', dir) }));
  // Up to three saved places share the die with ways to find somewhere new.
  const where = [...placeFaces, ...fresh];

  const what = [...WHAT];
  const book = data.books.find((b) => !b.finishedAt);
  if (book && featureOn(data, 'health.reading')) what.push({ key: 'read', icon: 'Book', text: `Read ten pages of ${book.title} on a bench` });

  const how = [...HOW];
  if (ctx.dark) how.splice(how.findIndex((f) => f.key === 'slow'), 1, { key: 'back-by', icon: 'Clock', text: 'Back within the hour' });
  const friend = featureOn(data, 'life.people') ? data.people.slice().sort((a, b) => (daysSinceISO(b.lastContact, today) ?? 999) - (daysSinceISO(a.lastContact, today) ?? 999))[0] : undefined;
  if (friend) how.push({ key: `with-${friend.id}`, icon: 'User', text: `Ask ${friend.name} to come along` });
  else how.push({ key: 'with', icon: 'User', text: 'Ask someone to come along' });

  return { where, what, how };
}

/** A random face, not the one it's showing now. */
export function rollFace(faces: Face[], current?: Face): Face {
  const pool = faces.length > 1 && current ? faces.filter((f) => f.key !== current.key) : faces;
  return pool[Math.floor(Math.random() * pool.length)];
}

export type Roll = Record<DieId, Face>;

export const rollAll = (faces: Record<DieId, Face[]>, prev?: Roll): Roll => ({
  where: rollFace(faces.where, prev?.where),
  what: rollFace(faces.what, prev?.what),
  how: rollFace(faces.how, prev?.how),
});

/** A short title for the walk timer and the toast. */
export function rollTitle(r: Roll, data: AppData): string {
  const place = r.where.placeId ? data.places.find((p) => p.id === r.where.placeId) : undefined;
  return place ? `Dice outing to ${place.name}` : 'A dice adventure';
}
