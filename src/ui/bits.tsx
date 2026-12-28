import { AnimatePresence, motion, useReducedMotionConfig } from 'framer-motion';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { springControl, springPress } from './motion';
import { hapticTap, hapticTick, hapticToggle } from '../lib/native';
import { CUES } from '../lib/sound';
import { cheer, forgetCelebrated, markCelebrated, notCelebrated, whenInView } from '../lib/celebrate';
import { RingBurst } from './RingBurst';
import {
  IconWalk, IconGlassFilled, IconMoonStars, IconStretching, IconBook, IconActivity,
  IconHeart, IconWallet, IconChefHat, IconCalendarCheck, IconScale, IconSettings,
  IconHome, IconPlus, IconCheck, IconX, IconTrash, IconChevronRight, IconFlame,
  IconTrendingDown, IconTrendingUp, IconSearch, IconDownload, IconUpload, IconSun,
  IconMoon, IconDeviceDesktop, IconShoppingCart, IconClock, IconDotsVertical,
  IconSparkles, IconBattery, IconBattery3, IconBattery4, IconShield, IconRefresh,
  IconWand, IconBolt, IconPencil, IconArrowUp, IconArrowDown, IconWifi, IconCompass, IconAdjustmentsHorizontal,
  IconChevronDown, IconChevronUp, IconTrees, IconMessageCircle, IconDeviceGamepad2, IconShoe, IconNotes, IconBed, IconMapPin, IconLeaf, IconUser,
  IconGripVertical, IconMinus, IconLayoutGrid,
  IconCamera, IconPhone, IconMoodSmile, IconSchool, IconStairsUp, IconSeedling,
  IconUmbrella, IconTrophy,
  IconBarcode, IconDice5, IconBike, IconFocus2, IconBrain, IconCoins, IconApple,
} from '@tabler/icons-react';

export const iconMap = {
  Apple: IconApple,
  Walk: IconWalk,
  GlassFilled: IconGlassFilled,
  MoonStars: IconMoonStars,
  Stretching: IconStretching,
  Book: IconBook,
  Activity: IconActivity,
  Heart: IconHeart,
  Wallet: IconWallet,
  ChefHat: IconChefHat,
  CalendarCheck: IconCalendarCheck,
  Scale: IconScale,
  Settings: IconSettings,
  Home: IconHome,
  Plus: IconPlus,
  Check: IconCheck,
  X: IconX,
  Trash: IconTrash,
  ChevronRight: IconChevronRight,
  ChevronDown: IconChevronDown,
  ChevronUp: IconChevronUp,
  Flame: IconFlame,
  TrendingDown: IconTrendingDown,
  TrendingUp: IconTrendingUp,
  Search: IconSearch,
  Download: IconDownload,
  Upload: IconUpload,
  Sun: IconSun,
  Moon: IconMoon,
  DeviceDesktop: IconDeviceDesktop,
  ShoppingCart: IconShoppingCart,
  Clock: IconClock,
  DotsVertical: IconDotsVertical,
  Sparkles: IconSparkles,
  Battery: IconBattery,
  Battery3: IconBattery3,
  Battery4: IconBattery4,
  Shield: IconShield,
  Refresh: IconRefresh,
  Wand: IconWand,
  Bolt: IconBolt,
  Pencil: IconPencil,
  ArrowUp: IconArrowUp,
  ArrowDown: IconArrowDown,
  Wifi: IconWifi,
  Compass: IconCompass,
  Sliders: IconAdjustmentsHorizontal,
  Trees: IconTrees,
  Message: IconMessageCircle,
  Gamepad: IconDeviceGamepad2,
  Shoe: IconShoe,
  Notes: IconNotes,
  Bed: IconBed,
  MapPin: IconMapPin,
  Leaf: IconLeaf,
  User: IconUser,
  Grip: IconGripVertical,
  Minus: IconMinus,
  Layout: IconLayoutGrid,
  Camera: IconCamera,
  Phone: IconPhone,
  Smile: IconMoodSmile,
  School: IconSchool,
  Stairs: IconStairsUp,
  Seedling: IconSeedling,
  Umbrella: IconUmbrella,
  Trophy: IconTrophy,
  Barcode: IconBarcode,
  Dice: IconDice5,
  Bike: IconBike,
  Target: IconFocus2,
  Brain: IconBrain,
  Coins: IconCoins,
} as const;

export type IconName = keyof typeof iconMap;

export function Icon({ name, size = 20, style }: { name: IconName; size?: number; style?: CSSProperties }) {
  const C = iconMap[name] ?? IconActivity;
  return <C size={size} stroke={1.8} style={style} aria-hidden />;
}

export const colorVar = (key: string): string =>
  ({ accent: 'var(--accent)', sand: 'var(--sand)', good: 'var(--good)', warn: 'var(--warn)', bad: 'var(--bad)' }[key] ?? 'var(--accent)');

export const colorSoftVar = (key: string): string =>
  ({ accent: 'var(--accent-soft)', sand: 'var(--sand-soft)', good: 'var(--good-soft)', warn: 'var(--warn-soft)', bad: 'var(--bad-soft)' }[key] ?? 'var(--accent-soft)');

// ---------- Progress ring ----------
// Pass `celebrate` (the ring's name, like 'habits' or 'outside') to have it burst and chime when it closes.
// The same name is shared with Today's rings, so each one celebrates once a day, wherever you see it close.
export function Ring({
  value, size = 64, stroke = 7, color = 'var(--accent)', trackColor = 'var(--surface-tint-strong)', children, celebrate,
}: {
  value: number; size?: number; stroke?: number; color?: string; trackColor?: string; children?: ReactNode; celebrate?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  const closed = v >= 1;
  const reduced = Boolean(useReducedMotionConfig());
  const [burst, setBurst] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!celebrate) return;
    if (!closed) { forgetCelebrated(celebrate); return; }
    if (!notCelebrated(celebrate)) return;
    return whenInView(() => boxRef.current, reduced ? 150 : RING_FILL_MS, () => {
      if (!markCelebrated(celebrate)) return;
      if (!reduced) setBurst((n) => n + 1);
      cheer(false);
    });
  }, [celebrate, closed, reduced]);
  const [, b2, b3] = CUES.ring;
  const gid = `rg${useId().replace(/:/g, '')}`;
  return (
    <div ref={boxRef} style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ display: 'block', transform: 'rotate(-90deg)', overflow: 'visible' }}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" style={{ stopColor: `color-mix(in srgb, ${color} 62%, #ffffff)` }} />
            <stop offset="100%" style={{ stopColor: color }} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={trackColor} strokeWidth={stroke} />
        <motion.circle
          className="lr-ring-arc"
          cx={size / 2} cy={size / 2} r={r} fill="none"
          stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c}
          style={{ transformOrigin: `${size / 2}px ${size / 2}px`, ['--ring-grad' as string]: `url(#${gid})` }}
          initial={{ strokeDashoffset: c }}
          animate={burst ? { strokeDashoffset: c * (1 - v), scale: [1, 1.07, 1, 1.045, 1] } : { strokeDashoffset: c * (1 - v) }}
          transition={celebrate
            ? { strokeDashoffset: { duration: RING_FILL_MS / 1000, ease: [0.3, 0.9, 0.35, 1] }, scale: { duration: 0.5, ease: 'easeOut', times: [0, 0.1, b2 / 0.5, b3 / 0.5, 1] } }
            : { type: 'spring', stiffness: 70, damping: 20 }}
        />
        {burst > 0 && <RingBurst key={burst} cx={size / 2} radius={r} stroke={stroke} colors={[color, '#ffffff', color]} />}
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {children}
      </div>
    </div>
  );
}
const RING_FILL_MS = 700;

// ---------- Sparkline ----------
export function Sparkline({
  points, width = 220, height = 64, color = 'var(--accent)', fill = true,
}: {
  points: number[]; width?: number; height?: number; color?: string; fill?: boolean;
}) {
  if (points.length < 2) {
    return <div style={{ height, display: 'flex', alignItems: 'center', color: 'var(--text-muted)', fontSize: 13 }}>Not enough data yet</div>;
  }
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const pad = 6;
  const step = (width - pad * 2) / (points.length - 1);
  const xy = points.map((p, i) => [pad + i * step, pad + (1 - (p - min) / span) * (height - pad * 2)] as const);

  let d = `M ${xy[0][0]} ${xy[0][1]}`;
  for (let i = 1; i < xy.length; i++) {
    const [x0, y0] = xy[i - 1];
    const [x1, y1] = xy[i];
    const mx = (x0 + x1) / 2;
    d += ` C ${mx} ${y0}, ${mx} ${y1}, ${x1} ${y1}`;
  }
  const area = `${d} L ${xy[xy.length - 1][0]} ${height - 2} L ${xy[0][0]} ${height - 2} Z`;

  return (
    <svg width="100%" viewBox={`0 0 ${width} ${height}`} style={{ display: 'block' }} preserveAspectRatio="none">
      {fill && <path d={area} fill={color} opacity={0.10} />}
      <motion.path
        d={d} fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.9, ease: [0.3, 0.9, 0.3, 1] }}
      />
      <circle cx={xy[xy.length - 1][0]} cy={xy[xy.length - 1][1]} r={3.2} fill={color} />
    </svg>
  );
}

// ---------- Segmented control ----------
export function Segmented<T extends string>({
  value, options, onChange,
}: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [pill, setPill] = useState<{ left: number; width: number }>({ left: 0, width: 0 });

  useLayoutEffect(() => {
    const measure = () => {
      const btn = btnRefs.current[value];
      if (btn) {
        setPill({ left: btn.offsetLeft, width: btn.offsetWidth });
      }
    };
    measure();
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(track);
    return () => ro.disconnect();
  }, [value, options.length]);

  return (
    <div
      ref={trackRef}
      style={{
        position: 'relative',
        display: 'inline-flex',
        background: 'var(--surface-tint)',
        borderRadius: 'var(--r-pill)',
        padding: 3,
        gap: 2,
      }}
    >
      <motion.span
        aria-hidden
        initial={false}
        animate={{ x: pill.left, width: pill.width, opacity: pill.width > 0 ? 1 : 0 }}
        transition={springControl}
        style={{
          position: 'absolute',
          top: 3,
          bottom: 3,
          left: 0,
          borderRadius: 'var(--r-pill)',
          background: 'var(--surface-solid)',
          boxShadow: '0 1px 3px rgba(0,0,0,0.12)',
          pointerEvents: 'none',
        }}
      />
      {options.map((o) => {
        const active = o.value === value;
        return (
          <motion.button
            key={o.value}
            ref={(el) => { btnRefs.current[o.value] = el; }}
            type="button"
            whileTap={{ scale: 0.94 }}
            transition={springPress}
            onClick={() => { if (!active) { hapticTick(); onChange(o.value); } }}
            style={{
              position: 'relative',
              zIndex: 1,
              padding: '6px 14px',
              borderRadius: 'var(--r-pill)',
              fontSize: 13,
              fontWeight: active ? 600 : 500,
              color: active ? 'var(--text)' : 'var(--text-secondary)',
              transition: 'color 150ms ease',
            }}
          >
            <span style={{ position: 'relative' }}>{o.label}</span>
          </motion.button>
        );
      })}
    </div>
  );
}

// ---------- Card ----------
export function Card({ children, className, style, onClick }: { children: ReactNode; className?: string; style?: CSSProperties; onClick?: () => void }) {
  return (
    <div className={`card ${className ?? ''}`} style={style} onClick={onClick}>
      {children}
    </div>
  );
}

// ---------- Empty state ----------
export function EmptyState({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: ReactNode }) {
  return (
    <div style={{ textAlign: 'center', padding: '36px 20px' }}>
      <div style={{
        width: 52, height: 52, borderRadius: 'var(--r-md)', background: 'var(--accent-soft)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px',
      }}>
        <Icon name={icon} size={24} style={{ color: 'var(--accent)' }} />
      </div>
      <h3 style={{ fontSize: 15, fontWeight: 500, marginBottom: 4 }}>{title}</h3>
      <p style={{ fontSize: 13, color: 'var(--text-secondary)', maxWidth: 260, margin: '0 auto 14px', lineHeight: 1.5 }}>{body}</p>
      {action}
    </div>
  );
}

// ---------- Primary button ----------
// Presses in quickly, springs back with a tiny bounce, and a soft glow spreads from where you touched.
type Ripple = { id: number; x: number; y: number; size: number };
let rippleId = 0;

export function Button({
  children, onClick, variant = 'primary', style, disabled,
}: {
  children: ReactNode; onClick?: () => void; variant?: 'primary' | 'ghost' | 'danger'; style?: CSSProperties; disabled?: boolean;
}) {
  const reduced = useReducedMotionConfig();
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const base: CSSProperties = {
    position: 'relative', overflow: 'hidden', isolation: 'isolate',
    display: 'inline-flex', alignItems: 'center', gap: 7, borderRadius: 'var(--r-pill)',
    padding: '9px 18px', fontSize: 14, fontWeight: 500,
    opacity: disabled ? 0.5 : 1, cursor: disabled ? 'default' : 'pointer',
    transition: 'box-shadow var(--dur-base) var(--ease), background var(--dur-base), filter 120ms ease-out',
  };
  const variants: Record<string, CSSProperties> = {
    primary: { background: 'var(--accent)', color: 'var(--accent-contrast)', boxShadow: 'var(--shadow-card)' },
    ghost: { background: 'var(--surface-tint)', color: 'var(--text)' },
    danger: { background: 'var(--bad-soft)', color: 'var(--bad)' },
  };
  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (disabled || reduced) return;
    const r = e.currentTarget.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 2.2;
    const id = ++rippleId;
    setRipples((list) => [...list.slice(-2), { id, x: e.clientX - r.left, y: e.clientY - r.top, size }]);
  };
  return (
    <motion.button
      type="button"
      disabled={disabled}
      onClick={onClick}
      onPointerDown={onPointerDown}
      whileHover={disabled ? undefined : { y: -1 }}
      whileTap={disabled ? undefined : { scale: 0.95 }}
      transition={springPress}
      className={variant === 'primary' ? 'lr-btn lr-btn-primary' : 'lr-btn'}
      style={{ ...base, ...variants[variant], ...style }}
    >
      <AnimatePresence>
        {ripples.map((rp) => (
          <motion.span
            key={rp.id}
            aria-hidden
            initial={{ scale: 0, opacity: 0.22 }}
            animate={{ scale: 1, opacity: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            onAnimationComplete={() => setRipples((list) => list.filter((x) => x.id !== rp.id))}
            style={{
              position: 'absolute', left: rp.x - rp.size / 2, top: rp.y - rp.size / 2,
              width: rp.size, height: rp.size, borderRadius: '50%',
              background: 'currentColor', pointerEvents: 'none', zIndex: -1,
            }}
          />
        ))}
      </AnimatePresence>
      {children}
    </motion.button>
  );
}

// ---------- Toggle switch ----------
// The knob stretches a little while you hold it, then slides over with a small pop and a soft two-note sound.
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => { hapticToggle(!checked); onChange(!checked); }}
      className={`press lr-toggle${checked ? ' on' : ''}`}
      style={{
        position: 'relative', width: 44, height: 26, borderRadius: 'var(--r-pill)', flexShrink: 0,
        background: checked ? 'var(--accent)' : 'var(--surface-tint-strong)',
        border: '1px solid var(--line)',
        transition: 'background var(--dur-base) var(--ease)',
      }}
    >
      <motion.span
        className="lr-toggle-knob"
        initial={false}
        // Different keyframes for on and off, so the pop plays only when the switch changes.
        animate={{ x: checked ? 18 : 0, scale: checked ? [1, 1.12, 1] : [1, 1.1, 1] }}
        // The pop peaks on the second note of the switch sound.
        transition={{ x: springPress, scale: { duration: 0.28, ease: 'easeOut', times: [0, CUES.on[1] / 0.28, 1] } }}
        style={{
          position: 'absolute', top: 2, left: 2,
          width: 20, height: 20, borderRadius: 'var(--r-pill)',
          background: checked ? 'var(--accent-contrast)' : 'var(--surface-solid)',
          boxShadow: 'var(--shadow-card)',
        }}
      />
    </button>
  );
}

// ---------- Chip ----------
export function Chip({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'accent' }) {
  const tones: Record<string, CSSProperties> = {
    neutral: { background: 'var(--surface-tint)', color: 'var(--text-secondary)' },
    good: { background: 'var(--good-soft)', color: 'var(--good)' },
    warn: { background: 'var(--warn-soft)', color: 'var(--warn)' },
    bad: { background: 'var(--bad-soft)', color: 'var(--bad)' },
    accent: { background: 'var(--accent-soft)', color: 'var(--accent)' },
  };
  return (
    <span style={{ ...tones[tone], fontSize: 12, fontWeight: 500, padding: '3px 9px', borderRadius: 'var(--r-pill)', whiteSpace: 'nowrap', flexShrink: 0 }}>
      {children}
    </span>
  );
}

// ---------- Header button ----------
// The square icon buttons at the top of a screen (Plans, Rough day, Edit, Settings). One size and look everywhere.
export function HeaderButton({ icon, label, onClick, pressed }: { icon: IconName; label: string; onClick: () => void; pressed?: boolean }) {
  return (
    <motion.button
      type="button"
      onClick={() => { hapticTap(); onClick(); }}
      whileTap={{ scale: 0.92 }}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className="press lr-header-btn"
    >
      <Icon name={icon} size={18} />
    </motion.button>
  );
}
