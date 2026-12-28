// A small seasonal touch on Today: a few snowflakes in winter, leaves in autumn, petals in spring,
// and some gold sparkles at New Year. It drifts across the top of the screen for a few seconds
// when you open the app (or come back after a while), then fades away. Never on top of a tap:
// it ignores your fingers, and it stays off under Reduced motion or when switched off in Settings.
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { useStore } from '../../lib/store';

export type Season = 'snow' | 'leaves' | 'petals' | 'sparkles' | null;

/** What falls today. Seasons flip south of the equator (from the saved location, if any). */
export function seasonFor(d: Date, lat?: number): Season {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  if ((m === 12 && day === 31) || (m === 1 && day === 1)) return 'sparkles';
  // Northern months; a southern location shifts them by six.
  const mm = lat !== undefined && lat < 0 ? ((m + 5) % 12) + 1 : m;
  if (mm === 12 || mm === 1 || mm === 2) return 'snow';
  if (mm === 9 && day >= 22) return 'leaves';
  if (mm === 10 || mm === 11) return 'leaves';
  if (mm === 3 && day >= 20) return 'petals';
  if (mm === 4 || mm === 5) return 'petals';
  return null; // summer stays clear
}

const RUN_MS = 10000; // how long it drifts before fading
const AWAY_MS = 30 * 60 * 1000; // back after this long gets another little drift

interface Bit { x: number; y: number; vy: number; vx: number; sway: number; phase: number; size: number; rot: number; spin: number; color: string }

export function SeasonalTouch() {
  const { data } = useStore();
  const reduced = useReducedMotion() || data.settings.reducedMotion;
  const on = data.settings.seasonal !== false && !reduced;
  const season = seasonFor(new Date(), data.settings.locationLat);
  const [run, setRun] = useState(0);
  const hiddenAt = useRef<number | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  // Play when the app opens, and again when you come back after a while.
  useEffect(() => {
    if (!on || !season) return;
    setRun((n) => n + 1);
    const onVis = () => {
      if (document.hidden) { hiddenAt.current = Date.now(); return; }
      if (hiddenAt.current && Date.now() - hiddenAt.current > AWAY_MS) setRun((n) => n + 1);
      hiddenAt.current = null;
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [on, season]);

  // Wait until Today is really showing (not behind the opening animation, a sheet or another tab).
  const [ready, setReady] = useState(0);
  useEffect(() => {
    if (!run || !on || !season) return;
    let t = 0;
    const check = () => {
      const host = canvas.current?.parentElement;
      const r = host?.getBoundingClientRect();
      const y = Math.min(window.innerHeight / 3, 160);
      const hit = r && r.width > 0 ? document.elementFromPoint(window.innerWidth / 2, y) : null;
      if (host && hit && !document.hidden && (host.contains(hit) || hit.contains(host))) setReady(run);
      else t = window.setTimeout(check, 300);
    };
    t = window.setTimeout(check, 300);
    return () => window.clearTimeout(t);
  }, [run, on, season]);

  useEffect(() => {
    const cv = canvas.current;
    if (!ready || !on || !season || !cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = Math.round(window.innerHeight * 0.55);
    cv.width = w * dpr;
    cv.height = h * dpr;
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
    ctx.scale(dpr, dpr);

    const dark = document.documentElement.classList.contains('dark') || document.documentElement.dataset.theme === 'dark';
    const palette: Record<Exclude<Season, null>, string[]> = {
      snow: dark ? ['#ffffff', '#dfe8f5'] : ['#a9bbd3', '#c3d1e3', '#9fb3cf'],
      leaves: ['#d9893b', '#c4622d', '#e0a948', '#b5532a'],
      petals: ['#f4b8c8', '#f7cdd8', '#eea6bb'],
      sparkles: ['#e8c25a', '#f2d98b', '#d9a93a'],
    };
    const colors = palette[season];
    // Few on purpose: it should feel like a hint of the season, not weather.
    const count = Math.max(8, Math.min(16, Math.round(w / 40)));
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const bits: Bit[] = Array.from({ length: count }, () => ({
      x: rnd(0, w),
      y: rnd(-h * 0.25, h * 0.45),
      vy: season === 'snow' ? rnd(22, 38) : season === 'sparkles' ? rnd(12, 22) : rnd(26, 42),
      vx: season === 'leaves' ? rnd(4, 14) : rnd(-4, 4),
      sway: season === 'leaves' ? rnd(14, 26) : rnd(6, 12),
      phase: rnd(0, Math.PI * 2),
      size: season === 'snow' ? rnd(2, 3.8) : season === 'sparkles' ? rnd(1.4, 2.6) : rnd(4, 7),
      rot: rnd(0, Math.PI * 2),
      spin: rnd(-1.4, 1.4),
      color: colors[Math.floor(Math.random() * colors.length)],
    }));

    const drawBit = (b: Bit, t: number) => {
      ctx.fillStyle = b.color;
      if (season === 'snow') {
        ctx.beginPath();
        ctx.arc(0, 0, b.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (season === 'sparkles') {
        const s = b.size * (0.7 + 0.3 * Math.sin(t * 6 + b.phase));
        ctx.beginPath();
        ctx.moveTo(0, -s * 2.2); ctx.lineTo(s * 0.5, -s * 0.5); ctx.lineTo(s * 2.2, 0); ctx.lineTo(s * 0.5, s * 0.5);
        ctx.lineTo(0, s * 2.2); ctx.lineTo(-s * 0.5, s * 0.5); ctx.lineTo(-s * 2.2, 0); ctx.lineTo(-s * 0.5, -s * 0.5);
        ctx.closePath();
        ctx.fill();
      } else if (season === 'leaves') {
        ctx.beginPath();
        ctx.moveTo(0, -b.size);
        ctx.quadraticCurveTo(b.size * 0.9, 0, 0, b.size);
        ctx.quadraticCurveTo(-b.size * 0.9, 0, 0, -b.size);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.ellipse(0, 0, b.size * 0.75, b.size * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    let raf = 0;
    let last = performance.now();
    const start = last;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const age = now - start;
      const t = age / 1000;
      // Fade in over half a second, out over the last two.
      const fade = Math.min(1, age / 500) * Math.max(0, Math.min(1, (RUN_MS - age) / 2000));
      ctx.clearRect(0, 0, w, h);
      for (const b of bits) {
        b.y += b.vy * dt;
        b.x += b.vx * dt;
        b.rot += b.spin * dt;
        const x = b.x + Math.sin(t * 1.3 + b.phase) * b.sway;
        // Each bit thins out as it falls, so nothing piles up over the cards below.
        const depth = Math.max(0, 1 - b.y / h);
        ctx.save();
        ctx.globalAlpha = fade * depth * (season === 'snow' ? 0.85 : 0.7);
        ctx.translate(x, b.y);
        ctx.rotate(season === 'snow' ? 0 : b.rot + Math.sin(t * 2 + b.phase) * 0.6);
        drawBit(b, t);
        ctx.restore();
      }
      if (age < RUN_MS) raf = requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ctx.clearRect(0, 0, w, h); };
  }, [ready, on, season]);

  if (!on || !season) return null;
  return <canvas ref={canvas} aria-hidden className="lr-seasonal" />;
}
