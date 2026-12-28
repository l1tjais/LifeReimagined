// Ideas for the Life tab: the one small outing of the day, three real things
// to do when you're bored, and who you've been missing. Like the pause, it
// only suggests what the app actually knows (your places, people, plans,
// books and recipes) or things that are true anywhere. It never makes up a place.
import type { AppData, OutingDay, Person } from '../../types';
import type { IconName } from '../../ui/bits';
import { addDays, isPastSunset, todayISO } from '../../lib/date';
import { buildDay } from '../../lib/dayplan';
import { moreLikeThis } from '../about/learnMore';
import { lightLeft, outsideMinutesToday, peopleToReach, placeIcon, placesToGo } from '../pause/logic';
import { featureOn } from '../../lib/features';
import { skillForBored } from '../skills/skillLogic';

// ---------- One small outing a day ----------

/** Small outings that work wherever you live. */
export const ANYWHERE_OUTINGS: string[] = [
  'Walk to the nearest shop and buy one small thing',
  'Take a different street around your block',
  'Find a bench and sit outside for ten minutes',
  'Walk until you spot something you never noticed before',
  'Do one errand on foot: post, return or pick something up',
  'Get a coffee or tea out instead of making it at home',
  'Walk to the end of your street and back, slowly',
];

export interface OutingPick { title: string; placeId?: string; icon: IconName; line: string }

/** Everything the outing can be, places you saved first (longest away first). */
function outingPool(data: AppData): OutingPick[] {
  const places = placesToGo(data).map((p) => ({ title: `Go to ${p.name}`, placeId: p.id, icon: placeIcon(p.kind), line: p.line }));
  const anywhere = ANYWHERE_OUTINGS.map((title) => ({ title, icon: 'Walk' as IconName, line: 'Works anywhere' }));
  return [...places, ...anywhere];
}

const dayNumber = (iso: string) => Math.floor(new Date(iso + 'T12:00:00').getTime() / 86400000);

/** Today's outing: the one you already have, or a fresh pick for the day. */
export function outingToday(data: AppData, today = todayISO()): { rec: OutingDay | undefined; pick: OutingPick } {
  const rec = data.outings.find((o) => o.date === today);
  const pool = outingPool(data);
  if (rec) {
    const known = pool.find((p) => p.title === rec.title);
    return { rec, pick: known ?? { title: rec.title, placeId: rec.placeId, icon: 'Walk', line: '' } };
  }
  // A saved place you haven't been to lately wins; otherwise one idea a day, in turn.
  const firstPlace = pool.find((p) => p.placeId);
  const lastPlaceVisit = firstPlace ? data.places.find((p) => p.id === firstPlace.placeId)?.lastVisit : undefined;
  if (firstPlace && (!lastPlaceVisit || lastPlaceVisit <= addDays(today, -3))) return { rec, pick: firstPlace };
  const anywhere = pool.filter((p) => !p.placeId);
  return { rec, pick: anywhere[dayNumber(today) % anywhere.length] };
}

/** "Another idea": the next one after the current pick. */
export function nextOuting(data: AppData, currentTitle: string): OutingPick {
  const pool = outingPool(data);
  const i = pool.findIndex((p) => p.title === currentTitle);
  return pool[(i + 1) % pool.length];
}

// ---------- I'm bored: three real things ----------

export interface BoredThing {
  key: string;
  kind: 'place' | 'walk' | 'outing' | 'person' | 'task' | 'skill' | 'book' | 'cook' | 'anywhere';
  icon: IconName;
  title: string;
  body: string;
  cta: string;
  placeId?: string;
  personId?: string;
  skillId?: string;
}

const ANYWHERE_THINGS: { title: string; body: string; icon: IconName }[] = [
  { title: 'Make a cup of tea', body: 'Drink it away from the screen, by a window if you can.', icon: 'Leaf' },
  { title: 'Clear one surface', body: 'A desk, a shelf, the kitchen counter. Only one.', icon: 'Sparkles' },
  { title: 'Stretch on the floor for five minutes', body: 'Slow, nothing fancy. Your back will thank you.', icon: 'Stretching' },
  { title: 'Write three lines on paper', body: 'How today has been, or one thing on your mind.', icon: 'Notes' },
  { title: 'Put on one album and do nothing else', body: 'No phone in your hand. Just listen.', icon: 'Moon' },
  { title: 'Cook something simple', body: 'Eggs, toast, a sandwich. Making it is the point.', icon: 'ChefHat' },
];

/** Every real thing that fits right now, best first. Three are shown at a time, of different kinds. */
export function boredThings(data: AppData, now = new Date()): BoredThing[] {
  const out: BoredThing[] = [];
  const { daylight, sunsetMin } = lightLeft(data, now);
  // Things you said lift you come first; they're yours, so they beat any general idea.
  for (const lift of (data.about?.lifts ?? []).slice(0, 3)) {
    out.push({ key: `lift-${lift}`, kind: 'anywhere', icon: 'Heart', title: lift, body: 'You said this lifts you when you feel flat.', cta: "I'll do it" });
  }
  const dark = !daylight || isPastSunset(data.settings.sunsetTime, now);
  const outMin = outsideMinutesToday(data);
  const outLine = outMin === 0 ? "You haven't been outside yet today." : `${outMin} min outside so far today.`;
  const light = sunsetMin !== null && !dark ? ` Light until ${String(Math.floor(sunsetMin / 60)).padStart(2, '0')}:${String(sunsetMin % 60).padStart(2, '0')}.` : '';

  if (!dark) {
    if (data.settings.dailyOutingGoal) {
      const { rec, pick } = outingToday(data);
      if (!rec?.done) out.push({ key: 'outing', kind: 'outing', icon: pick.icon, title: pick.title, body: `Today's small outing. ${outLine}${light}`, cta: "I'll go", placeId: pick.placeId });
    }
    for (const p of placesToGo(data).slice(0, 2)) {
      out.push({ key: `place-${p.id}`, kind: 'place', icon: placeIcon(p.kind), title: `Go to ${p.name}`, body: `${p.line}.${light}`, cta: "I'll go", placeId: p.id });
    }
    for (const like of (data.about?.outside ?? []).slice(0, 2)) {
      out.push({ key: `out-${like}`, kind: 'walk', icon: 'Sun', title: like, body: `Something you said you like doing outside. ${outLine}${light}`, cta: "I'll go" });
    }
    // Something new, like what you enjoyed before.
    for (const n of moreLikeThis(data).slice(0, 2)) {
      out.push({ key: `try-${n.title}`, kind: 'walk', icon: 'Compass', title: n.title, body: `${n.because} ${outLine}`, cta: "I'll go" });
    }
    out.push({ key: 'walk', kind: 'walk', icon: 'Walk', title: 'Step outside for ten minutes', body: `Around the block and back. ${outLine}`, cta: "I'll go" });
  }

  // The next tiny step of a skill you're building (Life → Skills).
  const sk = skillForBored(data, todayISO());
  if (sk) {
    const n = sk.skill.steps.indexOf(sk.step) + 1;
    out.push({ key: `skill-${sk.skill.id}`, kind: 'skill', icon: 'Stairs', title: sk.step.title, body: `${sk.skill.name}, about ${sk.skill.minutes} minutes. Step ${n} of ${sk.skill.steps.length}.`, cta: "I'll practice", skillId: sk.skill.id });
  }

  for (const p of peopleToReach(data).filter((x) => x.line !== 'Talked today').slice(0, 2)) {
    out.push({ key: `person-${p.id}`, kind: 'person', icon: 'Message', title: `Message ${p.name}`, body: `${p.line}. Just a "hey, how are you?"`, cta: 'I sent it', personId: p.id });
  }

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const task = buildDay(data, now).find((i) => i.kind === 'task' && !i.done && (i.minute === null || i.minute >= nowMin - 60));
  if (task) out.push({ key: 'task', kind: 'task', icon: 'Check', title: task.title, body: 'Still on today. Do just the first five minutes.', cta: 'Start 5 minutes' });

  const book = data.books.find((b) => !b.finishedAt);
  if (book) {
    const left = Math.max(0, book.totalPages - book.currentPage);
    out.push({ key: 'book', kind: 'book', icon: 'Book', title: `Read ten pages of ${book.title}`, body: left > 0 ? `You're on page ${book.currentPage}, ${left} to go.` : 'Pick up where you left off.', cta: "I'll read" });
  }

  const recipe = data.recipes.filter((r) => r.favorite && r.minutes <= 30)[0] ?? data.recipes.filter((r) => r.minutes <= 20)[0];
  if (recipe && now.getHours() >= 11 && now.getHours() < 21) {
    out.push({ key: `cook-${recipe.id}`, kind: 'cook', icon: 'ChefHat', title: `Cook ${recipe.name}`, body: `About ${recipe.minutes} minutes, from your recipes.`, cta: "I'll cook" });
  }

  for (const a of ANYWHERE_THINGS) out.push({ key: `any-${a.title}`, kind: 'anywhere', icon: a.icon, title: a.title, body: a.body, cta: "I'll do it" });
  return out;
}

/** Three things of different kinds, skipping the ones already shown. */
export function pickThree(all: BoredThing[], skip: Set<string>): BoredThing[] {
  const fresh = all.filter((t) => !skip.has(t.key));
  const pool = fresh.length >= 3 ? fresh : all;
  const picked: BoredThing[] = [];
  const outsideKinds = new Set(['place', 'walk', 'outing']);
  const kindOf = (t: BoredThing) => (outsideKinds.has(t.kind) ? 'outside' : t.kind);
  for (const t of pool) {
    if (picked.length === 3) break;
    if (!picked.some((p) => kindOf(p) === kindOf(t))) picked.push(t);
  }
  for (const t of pool) {
    if (picked.length === 3) break;
    if (!picked.includes(t)) picked.push(t);
  }
  return picked;
}

// ---------- People you miss ----------

export const daysSinceISO = (iso: string | undefined, today = todayISO()): number | null =>
  iso ? Math.round((new Date(today + 'T12:00:00').getTime() - new Date(iso + 'T12:00:00').getTime()) / 86400000) : null;

/** The person most overdue for a call, message or meetup, if anyone is. */
export function personToMiss(data: AppData, skipIds: string[] = [], today = todayISO()): { person: Person; days: number } | null {
  if (!featureOn(data, 'life.people')) return null; // switched off in Settings > What you use
  const due = data.people
    .filter((p) => !skipIds.includes(p.id))
    .map((p) => {
      const since = daysSinceISO(p.lastContact, today);
      const target = p.cadence === 'weekly' ? 7 : 30;
      return { person: p, days: since ?? 0, over: since === null ? -1 : since - target };
    })
    .filter((x) => x.over >= 0)
    .sort((a, b) => b.over - a.over);
  return due[0] ? { person: due[0].person, days: due[0].days } : null;
}

/** The next Saturday (today if it is one), for planning a meetup. */
export function nextSaturday(today = todayISO()): string {
  const dow = new Date(today + 'T12:00:00').getDay();
  return addDays(today, (6 - dow + 7) % 7);
}
