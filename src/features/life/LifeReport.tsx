import { useMemo, useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { daysInMonth } from '../../lib/date';
import { Button, Card, Icon } from '../../ui/bits';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// ==================== Monthly Life Report PNG (Feature 13) ====================
export function LifeReport() {
  const { data } = useStore();
  const toast = useToast();
  const [offset, setOffset] = useState(0); // 0 = current month, -1 = previous, ...

  const view = new Date(new Date().getFullYear(), new Date().getMonth() + offset, 1);
  const year = view.getFullYear();
  const monthIdx = view.getMonth();
  const monthKey = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
  const monthTitle = `${MONTH_NAMES[monthIdx]} ${year}`;
  const dim = daysInMonth(`${monthKey}-01`);

  const stats = useMemo(() => {
    const outMin = data.outdoor.filter((o) => o.date.startsWith(monthKey)).reduce((s, o) => s + o.minutes, 0);
    const focusMin = data.focusSessions.filter((f) => f.date.startsWith(monthKey)).reduce((s, f) => s + f.minutes, 0);
    const habitsDone = data.checks.filter((c) => c.date.startsWith(monthKey)).length;
    const weights = data.weighIns.filter((w) => w.date.startsWith(monthKey)).sort((a, b) => a.date.localeCompare(b.date));
    const weightDelta = weights.length >= 2 ? weights[weights.length - 1].kg - weights[0].kg : null;

    const energies = data.energy.filter((e) => e.date.startsWith(monthKey));
    const avgEnergy = energies.length ? energies.reduce((s, e) => s + e.level, 0) / energies.length : null;

    const spendDates = new Set(
      data.transactions.filter((t) => t.amountCents < 0 && t.date.startsWith(monthKey)).map((t) => t.date),
    );
    const now = new Date();
    const isCurrentMonth = year === now.getFullYear() && monthIdx === now.getMonth();
    const elapsedDays = isCurrentMonth ? now.getDate() : dim;
    const noSpendDays = Math.max(0, elapsedDays - spendDates.size);

    const ratingsByDate = new Map(
      data.ratings.filter((r) => r.date.startsWith(monthKey)).map((r) => [r.date, r.rating]),
    );
    const memory = [...data.memories]
      .filter((m) => m.date.startsWith(monthKey))
      .sort((a, b) => b.date.localeCompare(a.date))[0];

    const booksFinished = data.books.filter((b) => b.finishedAt?.startsWith(monthKey)).length;

    return { outMin, focusMin, habitsDone, weightDelta, avgEnergy, noSpendDays, elapsedDays, ratingsByDate, memory, booksFinished };
  }, [data, monthKey, year, monthIdx, dim]);

  const downloadPng = () => {
    const W = 1080; const H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Background gradient
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#2a354d');
    bg.addColorStop(1, '#161a22');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle warm glow
    const glow = ctx.createRadialGradient(W * 0.85, H * 0.12, 40, W * 0.85, H * 0.12, 420);
    glow.addColorStop(0, 'rgba(231, 201, 165, 0.22)');
    glow.addColorStop(1, 'rgba(231, 201, 165, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Header
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '500 22px system-ui, -apple-system, sans-serif';
    ctx.fillText('LIFEREIMAGINED · MONTHLY REPORT', 80, 110);

    ctx.fillStyle = '#ffffff';
    ctx.font = '400 72px Georgia, serif';
    ctx.fillText(monthTitle, 80, 198);

    ctx.fillStyle = 'rgba(231,201,165,0.9)';
    ctx.font = '400 26px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${data.profile.name}'s real-world progress`, 80, 248);

    // Metric cards (2 × 3)
    const cards = [
      { label: 'OUTSIDE', value: `${(stats.outMin / 60).toFixed(1)} h`, sub: `${stats.outMin} minutes` },
      { label: 'DEEP FOCUS', value: `${(stats.focusMin / 60).toFixed(1)} h`, sub: `${stats.focusMin} minutes` },
      { label: 'HABITS DONE', value: String(stats.habitsDone), sub: 'check-ins logged' },
      { label: 'WEIGHT CHANGE', value: stats.weightDelta !== null ? `${stats.weightDelta > 0 ? '+' : ''}${stats.weightDelta.toFixed(1)} kg` : '—', sub: 'this month' },
      { label: 'AVG ENERGY', value: stats.avgEnergy !== null ? stats.avgEnergy.toFixed(1) : '—', sub: 'out of 5' },
      { label: 'NO-SPEND DAYS', value: String(stats.noSpendDays), sub: `of ${stats.elapsedDays} days` },
    ];

    const cw = 440; const ch = 175; const gapX = 40; const gapY = 32;
    const startX = 80; const startY = 310;
    cards.forEach((c, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = startX + col * (cw + gapX);
      const y = startY + row * (ch + gapY);
      roundRect(ctx, x, y, cw, ch, 26);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '600 18px system-ui, -apple-system, sans-serif';
      ctx.fillText(c.label, x + 32, y + 48);

      ctx.fillStyle = '#ffffff';
      ctx.font = '500 54px Georgia, serif';
      ctx.fillText(c.value, x + 32, y + 114);

      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = '400 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(c.sub, x + 32, y + 148);
    });

    // Mood strip
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.fillText('DAY RATINGS', 80, 960);

    const cols = 16;
    const size = 46; const g = 12;
    for (let d = 1; d <= dim; d++) {
      const iso = `${monthKey}-${String(d).padStart(2, '0')}`;
      const r = stats.ratingsByDate.get(iso) ?? 0;
      const cx = 80 + ((d - 1) % cols) * (size + g);
      const cy = 990 + Math.floor((d - 1) / cols) * (size + g);
      roundRect(ctx, cx, cy, size, size, 12);
      ctx.fillStyle = r === 0
        ? 'rgba(255,255,255,0.08)'
        : r <= 2
          ? 'rgba(212,121,109,0.55)'
          : r === 3
            ? 'rgba(211,162,89,0.55)'
            : 'rgba(108,184,146,0.65)';
      ctx.fill();
    }

    // Memory quote
    if (stats.memory) {
      ctx.fillStyle = 'rgba(231,201,165,0.92)';
      ctx.font = 'italic 30px Georgia, serif';
      const quote = `“${stats.memory.text.slice(0, 90)}${stats.memory.text.length > 90 ? '…' : ''}”`;
      ctx.fillText(quote, 80, 1185);
    }

    // Footer
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = '400 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      stats.booksFinished > 0
        ? `Books finished: ${stats.booksFinished}  ·  Less screen, more life.`
        : 'Less screen, more life.',
      80,
      1275,
    );

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `lifereimagined-report-${monthKey}.png`;
    a.click();
    toast('Life report saved as PNG');
  };

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div>
          <p style={{ fontSize: 15, fontWeight: 500 }}>Monthly life report</p>
          <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
            A shareable snapshot of your real-world progress.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button type="button" onClick={() => setOffset((o) => o - 1)} className="icon-btn" aria-label="Previous month">←</button>
          <span style={{ fontSize: 13, fontWeight: 500, minWidth: 118, textAlign: 'center' }}>{monthTitle}</span>
          <button
            type="button"
            onClick={() => setOffset((o) => Math.min(0, o + 1))}
            disabled={offset >= 0}
            className="icon-btn"
            style={{ opacity: offset >= 0 ? 0.3 : 1 }}
            aria-label="Next month"
          >
            →
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10, marginBottom: 14 }}>
        {[
          { label: 'Outside', value: `${(stats.outMin / 60).toFixed(1)} h` },
          { label: 'Focus', value: `${(stats.focusMin / 60).toFixed(1)} h` },
          { label: 'Habits', value: String(stats.habitsDone) },
          { label: 'No-spend', value: `${stats.noSpendDays}d` },
          { label: 'Energy', value: stats.avgEnergy !== null ? stats.avgEnergy.toFixed(1) : '—' },
          { label: 'Weight', value: stats.weightDelta !== null ? `${stats.weightDelta > 0 ? '+' : ''}${stats.weightDelta.toFixed(1)} kg` : '—' },
        ].map((m) => (
          <div key={m.label} style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-sm)', padding: 11 }}>
            <p className="num" style={{ fontSize: 17, fontWeight: 500 }}>{m.value}</p>
            <p style={{ fontSize: 11, color: 'var(--text-muted)' }}>{m.label}</p>
          </div>
        ))}
      </div>

      {stats.memory && (
        <p style={{ fontSize: 13, color: 'var(--sand)', fontStyle: 'italic', marginBottom: 14 }}>
          “{stats.memory.text}”
        </p>
      )}

      <Button onClick={downloadPng}>
        <Icon name="Download" size={15} /> Save as PNG
      </Button>
    </Card>
  );
}
