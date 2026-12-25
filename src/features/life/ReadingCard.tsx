import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { useStore } from '../../lib/store';
import { useToast } from '../../ui/Toast';
import { todayISO } from '../../lib/date';
import { uid } from '../../lib/format';
import { Button, Card, Chip, EmptyState, Icon } from '../../ui/bits';
import { springSnappy } from '../../ui/motion';
import { Field, NumberInput, Sheet, TextInput } from '../../ui/Sheet';
import type { Book } from '../../types';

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

  const activeBooks = data.books.filter((b) => !b.finishedAt);
  const finishedCount = data.books.filter((b) => !!b.finishedAt).length;

  const reset = () => {
    setEditingId(null);
    setTitle('');
    setAuthor('');
    setTotalPages('250');
    setCurrentPage('0');
  };

  const openNew = () => { reset(); setOpen(true); };
  const openEdit = (b: Book) => {
    setEditingId(b.id);
    setTitle(b.title);
    setAuthor(b.author ?? '');
    setTotalPages(String(b.totalPages));
    setCurrentPage(String(b.currentPage));
    setOpen(true);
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
          b.totalPages = total;
          b.currentPage = curr;
          if (curr >= total) b.finishedAt = b.finishedAt ?? todayISO();
          else delete b.finishedAt;
        }
      });
      toast('Book updated');
    } else {
      const book: Book = {
        id: uid(),
        title: cleanTitle,
        author: author.trim() || undefined,
        totalPages: total,
        currentPage: curr,
        finishedAt: curr >= total ? todayISO() : undefined,
      };
      update((d) => { d.books.push(book); });
      toast('Book added');
    }
    setOpen(false);
    reset();
  };

  const bump = (id: string, pages: number) => {
    const b = data.books.find((x) => x.id === id);
    if (!b) return;
    const next = Math.min(b.totalPages, b.currentPage + pages);
    const done = next >= b.totalPages;
    update((d) => {
      const target = d.books.find((x) => x.id === id);
      if (target) {
        target.currentPage = next;
        if (done) target.finishedAt = todayISO();
      }
    });
    toast(done ? `Finished "${b.title}" — nicely done` : `+${pages} pages · ${next}/${b.totalPages}`);
  };

  const markFinished = (id: string) => {
    const b = data.books.find((x) => x.id === id);
    if (!b) return;
    update((d) => {
      const target = d.books.find((x) => x.id === id);
      if (target) {
        target.currentPage = target.totalPages;
        target.finishedAt = todayISO();
      }
    });
    toast(`Finished "${b.title}"`);
  };

  const remove = (id: string) => {
    const removed = data.books.find((x) => x.id === id);
    if (!removed) return;
    update((d) => { d.books = d.books.filter((x) => x.id !== id); });
    toast(`Removed "${removed.title}"`, () => {
      update((d) => { d.books.push(removed); });
    });
  };

  return (
    <Card style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <p style={{ fontSize: 15, fontWeight: 500 }}>Currently reading</p>
          {finishedCount > 0 && <Chip tone="good">{finishedCount} finished</Chip>}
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
                    width: 34, height: 34, borderRadius: 11, flexShrink: 0,
                    background: 'var(--sand-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Icon name="Book" size={16} style={{ color: 'var(--sand)' }} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 14, fontWeight: 500 }}>{b.title}</p>
                    <p style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {b.author ? `${b.author} · ` : ''}p. {b.currentPage} / {b.totalPages} ({Math.round(frac * 100)}%)
                    </p>
                  </div>
                  <button type="button" className="icon-btn" aria-label={`Edit ${b.title}`} onClick={() => openEdit(b)}>
                    <Icon name="Pencil" size={13} />
                  </button>
                  <button type="button" className="icon-btn" aria-label={`Remove ${b.title}`} onClick={() => remove(b.id)}>
                    <Icon name="Trash" size={13} />
                  </button>
                </div>
                <div style={{ height: 6, borderRadius: 99, background: 'var(--surface-tint-strong)', overflow: 'hidden', margin: '10px 0' }}>
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${frac * 100}%` }}
                    transition={springSnappy}
                    style={{ height: '100%', borderRadius: 99, background: 'var(--sand)' }}
                  />
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <Button variant="ghost" style={{ padding: '5px 12px', fontSize: 12 }} onClick={() => bump(b.id, 10)}>+10p</Button>
                  <Button variant="ghost" style={{ padding: '5px 12px', fontSize: 12 }} onClick={() => bump(b.id, 20)}>+20p</Button>
                  <Button variant="ghost" style={{ padding: '5px 12px', fontSize: 12 }} onClick={() => markFinished(b.id)}>
                    <Icon name="Check" size={13} /> Mark finished
                  </Button>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      )}

      <Sheet open={open} onClose={() => { setOpen(false); reset(); }} title={editingId ? 'Edit book' : 'Add a book'}>
        <Field label="Title"><TextInput placeholder="e.g. Digital Minimalism" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus /></Field>
        <Field label="Author (optional)"><TextInput placeholder="e.g. Cal Newport" value={author} onChange={(e) => setAuthor(e.target.value)} /></Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Current page"><NumberInput value={currentPage} onChange={(e) => setCurrentPage(e.target.value)} /></Field>
          <Field label="Total pages"><NumberInput value={totalPages} onChange={(e) => setTotalPages(e.target.value)} /></Field>
        </div>
        <Button onClick={save} style={{ width: '100%', justifyContent: 'center', marginTop: 6 }}>
          {editingId ? 'Save changes' : 'Add book'}
        </Button>
      </Sheet>
    </Card>
  );
}
