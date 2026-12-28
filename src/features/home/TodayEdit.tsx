import { useEffect, useRef, useState } from 'react';
import type { ReactNode, PointerEvent as ReactPointerEvent } from 'react';
import { AnimatePresence, Reorder, motion, useDragControls, useReducedMotion } from 'framer-motion';
import type { TodayWidgetId } from '../../types';
import { Icon } from '../../ui/bits';
import { springControl, springSoft } from '../../ui/motion';
import { hapticSuccess, hapticTap, hapticTick } from '../../lib/native';
import { PRESETS, TODAY_WIDGETS, sameList, widgetInfo } from './todayWidgets';
import type { Preset } from './todayWidgets';

// Edit mode for Today: each card gets a small bar to drag it, move it up or
// down, or take it off. Taking a card off only hides it; whatever it tracks
// stays, and it can be put back from the list underneath.
export function TodayEditor({ list, mine, onChange, onSaveMine, onReset, onDone, render, available = () => true }: {
  list: TodayWidgetId[];
  mine: TodayWidgetId[] | null;
  onSaveMine: (list: TodayWidgetId[]) => void;
  onChange: (next: TodayWidgetId[]) => void;
  onReset: () => void;
  onDone: () => void;
  render: (id: TodayWidgetId) => ReactNode;
  /** Cards for parts of the app you switched off aren't offered (Settings > What you use). */
  available?: (id: TodayWidgetId) => boolean;
}) {
  const reduced = !!useReducedMotion();
  const [draft, setDraft] = useState(list);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [dragging, setDragging] = useState(false);

  // Keep up if the list changes from elsewhere (reset, a sync) while not dragging.
  useEffect(() => { if (!dragging) setDraft(list); }, [list, dragging]);

  const commit = (next: TodayWidgetId[]) => { setDraft(next); onChange(next); };
  const move = (id: TodayWidgetId, by: number) => {
    const i = draft.indexOf(id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= draft.length) return;
    hapticTick();
    const next = draft.slice();
    [next[i], next[j]] = [next[j], next[i]];
    commit(next);
  };
  const remove = (id: TodayWidgetId) => { hapticTap(); commit(draft.filter((x) => x !== id)); };
  const add = (id: TodayWidgetId) => { hapticSuccess(); commit([...draft, id]); };

  const off = TODAY_WIDGETS.filter((w) => !draft.includes(w.id) && available(w.id));
  const layouts: Preset[] = [...PRESETS, ...(mine && mine.length ? [{ id: 'mine', name: 'Mine', desc: 'The one you saved', icon: 'User' as const, list: mine }] : [])]
    .map((p) => ({ ...p, list: p.list.filter(available) }));
  const onMine = !!mine && sameList(draft, mine);

  // Bring the edit bar into view when editing starts from a card further down.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => { rootRef.current?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' }); }, [reduced]);

  return (
    <div className="lr-edit" ref={rootRef}>
      <div className="lr-edit-head">
        <div style={{ minWidth: 0 }}>
          <p className="eyebrow">Edit Today</p>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 3, lineHeight: 1.45 }}>
            Drag <Icon name="Grip" size={13} style={{ verticalAlign: '-2px' }} /> to move a card. Taking one off only hides it.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          <button type="button" className="press lr-edit-ghost" onClick={() => { hapticTap(); onReset(); }}>Reset</button>
          <motion.button type="button" whileTap={{ scale: 0.95 }} transition={springControl} className="lr-edit-done" onClick={() => { hapticSuccess(); onDone(); }}>
            Done
          </motion.button>
        </div>
      </div>

      <div className="lr-edit-presets">
        <p className="lr-edit-presets-label">Layouts</p>
        <div className="lr-edit-presets-row no-scrollbar">
          {layouts.map((p) => {
            const on = sameList(draft, p.list);
            return (
              <motion.button
                key={p.id}
                type="button"
                whileTap={{ scale: 0.95 }}
                transition={springControl}
                className={`lr-edit-preset${on ? ' on' : ''}`}
                aria-pressed={on}
                onClick={() => { hapticTick(); commit(p.list.slice()); }}
              >
                <Icon name={p.icon} size={16} />
                <span>
                  <span className="lr-edit-preset-name">{p.name}</span>
                  <span className="lr-edit-preset-desc">{p.desc}</span>
                </span>
              </motion.button>
            );
          })}
          <button
            type="button"
            className="press lr-edit-preset lr-edit-preset-save"
            disabled={onMine || draft.length === 0}
            onClick={() => { hapticSuccess(); onSaveMine(draft.slice()); }}
          >
            <Icon name={onMine ? 'Check' : 'Plus'} size={16} />
            <span>
              <span className="lr-edit-preset-name">{onMine ? 'Saved as mine' : mine ? 'Save over mine' : 'Save as mine'}</span>
              <span className="lr-edit-preset-desc">{onMine ? 'Tap Mine to come back' : 'Keep this layout'}</span>
            </span>
          </button>
        </div>
      </div>

      {draft.length === 0 ? (
        <p className="lr-edit-empty">Today is empty. Add a card from the list below.</p>
      ) : (
        <Reorder.Group axis="y" values={draft} onReorder={setDraft} className="lr-edit-list" as="div">
          {draft.map((id, i) => (
            <EditItem
              key={id}
              id={id}
              first={i === 0}
              last={i === draft.length - 1}
              reduced={reduced}
              onUp={() => move(id, -1)}
              onDown={() => move(id, 1)}
              onRemove={() => remove(id)}
              onDragStart={() => { setDragging(true); hapticTick(); }}
              onDragEnd={() => { setDragging(false); onChange(draftRef.current); }}
            >
              {render(id)}
            </EditItem>
          ))}
        </Reorder.Group>
      )}

      <div className="lr-edit-add">
        <p style={{ fontSize: 14, fontWeight: 600 }}>Add a card</p>
        {off.length === 0 ? (
          <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 6 }}>Every card is already on Today.</p>
        ) : (
          <div className="lr-edit-addlist">
            <AnimatePresence initial={false}>
              {off.map((w) => (
                <motion.button
                  key={w.id}
                  type="button"
                  layout={!reduced}
                  initial={reduced ? false : { opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduced ? undefined : { opacity: 0, scale: 0.96 }}
                  transition={springSoft}
                  whileTap={{ scale: 0.97 }}
                  className="card press lr-edit-addrow"
                  onClick={() => add(w.id)}
                  aria-label={`Add ${w.name}`}
                >
                  <span className="lr-edit-icon"><Icon name={w.icon} size={17} /></span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600 }}>{w.name}</span>
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginTop: 1, lineHeight: 1.4 }}>{w.desc}</span>
                  </span>
                  <span className="lr-edit-plus"><Icon name="Plus" size={16} /></span>
                </motion.button>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
}

function EditItem({ id, first, last, reduced, onUp, onDown, onRemove, onDragStart, onDragEnd, children }: {
  id: TodayWidgetId;
  first: boolean;
  last: boolean;
  reduced: boolean;
  onUp: () => void;
  onDown: () => void;
  onRemove: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  children: ReactNode;
}) {
  const controls = useDragControls();
  const w = widgetInfo(id);
  const startDrag = (e: ReactPointerEvent) => { e.preventDefault(); controls.start(e); };
  const empty = children === null || children === false || children === undefined;
  return (
    <Reorder.Item
      as="div"
      value={id}
      dragListener={false}
      dragControls={controls}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className="lr-edit-item"
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduced ? undefined : { opacity: 0, scale: 0.96 }}
      whileDrag={{ scale: 1.02, boxShadow: '0 18px 40px rgba(20, 30, 60, 0.18)', zIndex: 5 }}
      transition={springSoft}
    >
      <div className="lr-edit-bar">
        <button type="button" className="lr-edit-grip" onPointerDown={startDrag} aria-label={`Drag ${w.name}`}>
          <Icon name="Grip" size={18} />
        </button>
        <span className="lr-edit-name">
          <Icon name={w.icon} size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.name}</span>
        </span>
        <button type="button" className="press lr-edit-btn" disabled={first} onClick={onUp} aria-label={`Move ${w.name} up`}>
          <Icon name="ChevronUp" size={17} />
        </button>
        <button type="button" className="press lr-edit-btn" disabled={last} onClick={onDown} aria-label={`Move ${w.name} down`}>
          <Icon name="ChevronDown" size={17} />
        </button>
        <button type="button" className="press lr-edit-btn lr-edit-remove" onClick={onRemove} aria-label={`Take ${w.name} off Today`}>
          <Icon name="Minus" size={17} />
        </button>
      </div>
      <div className="lr-edit-preview" aria-hidden inert>
        {empty ? <p className="lr-edit-placeholder">{w.whenHidden ?? w.desc}</p> : children}
      </div>
    </Reorder.Item>
  );
}

// Hold any card on Today for a moment to start editing, like a phone's home screen.
// A tap still works as a tap; moving your finger (scrolling) cancels the hold.
export function HoldToEdit({ onHold, children, className }: { onHold: () => void; children: ReactNode; className?: string }) {
  const timer = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const clear = () => { if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null; } start.current = null; };
  useEffect(() => clear, []);
  return (
    <div
      className={`lr-hold${className ? ` ${className}` : ''}`}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if ((e.target as HTMLElement).closest('input, textarea, select')) return;
        fired.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        timer.current = window.setTimeout(() => {
          timer.current = null;
          fired.current = true;
          hapticSuccess();
          onHold();
        }, 520);
      }}
      onPointerMove={(e) => {
        const s0 = start.current;
        if (s0 && Math.hypot(e.clientX - s0.x, e.clientY - s0.y) > 10) clear();
      }}
      onPointerUp={clear}
      onPointerCancel={clear}
      onPointerLeave={clear}
      onClickCapture={(e) => { if (fired.current) { e.preventDefault(); e.stopPropagation(); fired.current = false; } }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </div>
  );
}
