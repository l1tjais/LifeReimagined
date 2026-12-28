import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { todayISO, weekdayShort } from '../../lib/date';
import { uid } from '../../lib/format';
import { hapticSuccess, hapticTap } from '../../lib/native';
import { Button, Card, Chip, EmptyState, Icon, Toggle } from '../../ui/bits';
import { springSnappy } from '../../ui/motion';
import { Field, NumberInput, Sheet, TextInput } from '../../ui/Sheet';
import type { Book } from '../../types';
import { finishLine, lookupIsbn, pagesToday, prettyIsbn, readThisYear, readingWeek, setPage } from './bookLogic';
import { ScanBookSheet } from './ScanBook';
import './books.css';

// ==================== Calm Reading Tracker (Feature 12) ====================
export function ReadingCard() {
  const { data, update } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [totalPages, setTotalPages] = useState('250');
  const [currentPage, setCurrentPage] = useState('0');
  const [isbn, setIsbn] = useState<string | undefined>();
  const [scanning, setScanning] = useState(false);
  const [looking, setLooking] = useState(false);
  const [lookNote, setLookNote] = useState<string | null>(null);
  const [pageFor, setPageFor] = useState<Book | null>(null);
  const [pageText, setPageText] = useState('');

  const lookupOn = data.settings.bookLookup !== false;
  const activeBooks = data.books.filter((b) => !b.finishedAt);
  const year = readThisYear(data.books);
  const week = readingWeek(data.books);
  const maxDay = Math.max(1, ...week.days.map((d) => d.pages));
  const today = todayISO();
  const recentFinished = data.books.filter((b) => b.finishedAt).sort((a, b) => (b.finishedAt ?? '').localeCompare(a.finishedAt ?? '')).slice(0, 3);

  const reset = () => {
    setEditingId(null);
    setTitle('');
    setAuthor('');
    setTotalPages('250');
    setCurrentPage('0');
    setIsbn(undefined);
    setLooking(false);
    setLookNote(null);
  };

  const openNew = () => { reset(); setOpen(true); };
  const openEdit = (b: Book) => {
    reset();
    setEditingId(b.id);
    setTitle(b.title);
    setAuthor(b.author ?? '');
    setTotalPages(String(b.totalPages));
    setCurrentPage(String(b.currentPage));
    setIsbn(b.isbn);
    setOpen(true);
  };

  /** A barcode was read (or typed): fill in what we can. */
  const scanned = async (code: string) => {
    setScanning(false);
    setIsbn(code);
    const known = data.books.find((b) => b.isbn === code);
    if (known && !editingId) {
      setLookNote(known.finishedAt ? `You read this one already, finished ${known.finishedAt}.` : 'This book is already on your list.');
    }
    if (!lookupOn) { setLookNote((n) => n ?? 'Barcode saved. Type the title and pages below.'); return; }
    setLooking(true);
    setLookNote(null);
    const found = await lookupIsbn(code);
    setLooking(false);
    if (found) {
      setTitle(found.title);
      setAuthor(found.author ?? '');
      if (found.pages) setTotalPages(String(found.pages));
      setLookNote(found.pages ? 'Filled in from Open Library. Check the page count matches your copy.' : 'Found the title. Type the number of pages from the last page.');
    } else {
      setLookNote('Couldn’t find it (or no connection). Type the title and pages below.');
    }
  };

  const save = () => {
    const cleanTitle = title.trim();
    const total = Math.max(1, parseInt(totalPages, 10) || 1);
    const curr = Math.max(0, Math.min(total, parseInt(currentPage, 10) || 0));
    if (!cleanTitle) return;
    if (editingId) {
      update((d) => {
        const b = d.books.find((x) => x.id === editingId);
        if (b) {
          b.title = cleanTitle;
          b.author = author.trim() || undefined;
          b.isbn = isbn;
          b.totalPages = total;
          setPage(b, curr);
        }
      });
      toast('Book updated');
    } else {
      const book: Book = {
        id: uid(),
        title: cleanTitle,
        author: author.trim() || undefined,
        isbn,
        totalPages: total,
        currentPage: curr,
        startedAt: today,
        finishedAt: curr >= total ? today : undefined,
      };
      update((d) => { d.books.push(book); });
      toast('Book added');
    }
    setOpen(false);
    reset();
  };

  const moveTo = (id: string, page: number) => {
    const b = data.books.find((x) => x.id === id);
    if (!b) return;
    const before = { currentPage: b.currentPage, reads: structuredClone(b.reads), finishedAt: b.finishedAt, startedAt: b.startedAt };
    let delta = 0 as number;
    let done = false as boolean;
    update((d) => {
      const target = d.books.find((x) => x.id === id);
      if (target) { delta = setPage(target, page); done = !!target.finishedAt; }
    });
    if (delta === 0) return;
    if (done) hapticSuccess(); else hapticTap();
    const undo = () => update((d) => {
      const t = d.books.find((x) => x.id === id);
      if (t) Object.assign(t, before);
    });
    const now = Math.min(b.totalPages, Math.max(0, page));
    toast(done ? `Finished "${b.title}". Nicely done.` : delta > 0 ? `+${delta} pages · p. ${now} of ${b.totalPages}` : `Back to p. ${now}`, undo);
  };

  const remove = (id: string) => {
    const removed = data.books.find((x) => x.id === id);
    if (!removed) return;
    update((d) => { d.books = d.books.filter((x) => x.id !== id); });
    toast(`Removed "${removed.title}"`, () => {
      update((d) => { d.books.push(removed); });
    });
  };

  const savePage = () => {
    if (!pageFor) return;
    const n = parseInt(pageText, 10);
    if (!Number.isFinite(n)) return;
    moveTo(pageFor.id, n);
    setPageFor(null);
  };

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <p style={{ fontSize: 15, fontWeight: 500 }}>Currently reading</p>
          {year.books > 0 && <Chip tone="good">{year.books} read this year</Chip>}
        </div>
        <Button variant="ghost" onClick={openNew}><Icon name="Plus" size={14} /> Add book</Button>
      </div>

      {activeBooks.length === 0 ? (
        <EmptyState
          icon="Book"
          title="No book in progress"
          body="Keep one physical book on your nightstand — a better replacement for evening scrolling."
          action={<Button onClick={openNew}>Start a book</Button>}
        />
      ) : (
        <AnimatePresence initial={false}>
          {activeBooks.map((b) => {
            const frac = Math.min(1, b.totalPages ? b.currentPage / b.totalPages : 0);
            const todayPages = pagesToday(b, today);
            const pace = finishLine(b, today);
            return (
              <motion.div
                key={b.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: 20, transition: { duration: 0.16 } }}
                transition={springSnappy}
                style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                  <span style={{
                    width: 34, height: 34, borderRadius: 'var(--r-sm)', flexShrink: 0,
                    background: 'var(--sand-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Icon name="Book" size={16} style={{ color: 'var(--sand)' }} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 14, fontWeight: 500 }}>{b.title}</p>
                    <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {b.author ? `${b.author} · ` : ''}p. {b.currentPage} / {b.totalPages} ({Math.round(frac * 100)}%)
                    </p>
                  </div>
                  {todayPages > 0 && <Chip tone="good">+{todayPages} today</Chip>}
                  <button type="button" className="icon-btn" aria-label={`Edit ${b.title}`} onClick={() => openEdit(b)}>
                    <Icon name="Pencil" size={13} />
                  </button>
                  <button type="button" className="icon-btn" aria-label={`Remove ${b.title}`} onClick={() => remove(b.id)}>
                    <Icon name="Trash" size={13} />
                  </button>
                </div>
                <div style={{ height: 6, borderRadius: 'var(--r-pill)', background: 'var(--surface-tint-strong)', overflow: 'hidden', margin: '10px 0' }}>
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${frac * 100}%` }}
                    transition={springSnappy}
                    style={{ height: '100%', borderRadius: 'var(--r-pill)', background: 'var(--sand)' }}
                  />
                </div>
                {pace && <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8 }}>{pace}</p>}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <Button style={{ padding: '5px 12px', fontSize: 12 }} onClick={() => { setPageFor(b); setPageText(''); }}>
                    <Icon name="Book" size={13} /> I’m on page…
                  </Button>
                  <Button variant="ghost" style={{ padding: '5px 12px', fontSize: 12 }} onClick={() => moveTo(b.id, b.currentPage + 10)}>+10p</Button>
                  <Button variant="ghost" style={{ padding: '5px 12px', fontSize: 12 }} onClick={() => moveTo(b.id, b.currentPage + 20)}>+20p</Button>
                  <Button variant="ghost" style={{ padding: '5px 12px', fontSize: 12 }} onClick={() => moveTo(b.id, b.totalPages)}>
                    <Icon name="Check" size={13} /> Finished
                  </Button>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      )}

      {/* The last seven days of pages, across all books */}
      {data.books.some((b) => (b.reads ?? []).length > 0) && (
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14, marginTop: 14 }}>
          <div style={{ flexShrink: 0 }}>
            <p className="num" style={{ fontSize: 20, fontWeight: 600, lineHeight: 1 }}>{week.total}</p>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>pages this week{week.daysRead ? ` · ${week.daysRead} ${week.daysRead === 1 ? 'day' : 'days'}` : ''}</p>
          </div>
          <div style={{ flex: 1 }}>
            <div className="lr-read-week" aria-label={`Pages per day: ${week.days.map((d) => d.pages).join(', ')}`}>
              {week.days.map((d) => (
                <span key={d.date} data-on={d.pages > 0 ? '1' : undefined} data-today={d.date === today ? '1' : undefined}
                  title={`${weekdayShort(d.date)}: ${d.pages} pages`} style={{ height: `${Math.max(9, (d.pages / maxDay) * 100)}%` }} />
              ))}
            </div>
            <div style={{ display: 'flex', gap: 5, marginTop: 3 }}>
              {week.days.map((d) => <span key={d.date} style={{ flex: 1, textAlign: 'center', fontSize: 10, color: 'var(--text-muted)' }}>{weekdayShort(d.date).slice(0, 1)}</span>)}
            </div>
          </div>
        </div>
      )}

      {recentFinished.length > 0 && (
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 12, lineHeight: 1.5 }}>
          Finished lately: {recentFinished.map((b) => b.title).join(' · ')}
          {year.pages > 0 && ` · ${year.pages.toLocaleString()} pages this year`}
        </p>
      )}

      <Sheet open={open} onClose={() => { setOpen(false); reset(); }} title={editingId ? 'Edit book' : 'Add a book'}>
        {!editingId && (
          <button type="button" className="press lr-scan-btn" onClick={() => { hapticTap(); setScanning(true); }}>
            <span className="lr-scan-ico"><Icon name="Barcode" size={20} /></span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{isbn ? 'Scan again' : 'Scan the barcode'}</span>
              <span style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginTop: 1 }}>
                {lookupOn ? 'Fills in the title and pages for you' : 'Saves the book’s number'}
              </span>
            </span>
            <Icon name="ChevronRight" size={16} style={{ color: 'var(--text-muted)' }} />
          </button>
        )}
        {(looking || lookNote || isbn) && (
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 12, lineHeight: 1.5 }}>
            {isbn && <span style={{ color: 'var(--text-muted)' }}>ISBN {prettyIsbn(isbn)}. </span>}
            {looking ? 'Looking it up…' : lookNote}
          </p>
        )}
        <Field label="Title"><TextInput placeholder="e.g. Digital Minimalism" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Author (optional)"><TextInput placeholder="e.g. Cal Newport" value={author} onChange={(e) => setAuthor(e.target.value)} /></Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Current page"><NumberInput value={currentPage} onChange={(e) => setCurrentPage(e.target.value)} /></Field>
          <Field label="Total pages"><NumberInput value={totalPages} onChange={(e) => setTotalPages(e.target.value)} /></Field>
        </div>
        <Button onClick={save} disabled={!title.trim() || looking} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>
          {editingId ? 'Save changes' : 'Add book'}
        </Button>
        {!editingId && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 0 0', marginTop: 14, borderTop: '1px solid var(--line)' }}>
            <div>
              <p style={{ fontSize: 13, fontWeight: 500 }}>Look up scanned books online</p>
              <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.45 }}>
                Sends only the book’s number to Open Library, a free book catalogue. Nothing else leaves your phone. Off means you type the title yourself.
              </p>
            </div>
            <Toggle checked={lookupOn} label="Look up scanned books online" onChange={(v) => update((d) => { d.settings.bookLookup = v; })} />
          </div>
        )}
      </Sheet>

      <ScanBookSheet open={scanning} onClose={() => setScanning(false)} onFound={(code) => { void scanned(code); }} />

      <Sheet open={!!pageFor} onClose={() => setPageFor(null)} title="Which page are you on?">
        {pageFor && (
          <>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12 }}>
              {pageFor.title} · you were on page {pageFor.currentPage} of {pageFor.totalPages}
            </p>
            <Field label="Page">
              <NumberInput value={pageText} placeholder={String(pageFor.currentPage)} autoFocus
                onChange={(e) => setPageText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') savePage(); }} />
            </Field>
            <Button onClick={savePage} disabled={!pageText.trim()} style={{ width: '100%', justifyContent: 'center' }}>Save</Button>
          </>
        )}
      </Sheet>
    </Card>
  );
}
