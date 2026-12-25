import * as Popover from '@radix-ui/react-popover';
import { DayPicker } from 'react-day-picker';
import 'react-day-picker/style.css';
import { useState } from 'react';
import { isoOf, prettyDate, todayISO } from '../lib/date';
import { Icon } from './bits';
import { inputStyle } from './Sheet';

export function DatePicker({
  value, onChange, placeholder = 'Someday', allowClear = true,
}: {
  value: string;
  onChange: (iso: string) => void;
  placeholder?: string;
  allowClear?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = value ? new Date(`${value}T12:00:00`) : undefined;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          style={{
            ...inputStyle,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            textAlign: 'left',
            color: value ? 'var(--text)' : 'var(--text-muted)',
          }}
        >
          <span>{value ? prettyDate(value) : placeholder}</span>
          <Icon name="CalendarCheck" size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="card-solid lr-daypicker"
          style={{
            zIndex: 120,
            padding: 12,
            borderRadius: 'var(--r-md)',
            boxShadow: 'var(--shadow-pop)',
          }}
        >
          <DayPicker
            mode="single"
            selected={selected}
            defaultMonth={selected ?? new Date()}
            onSelect={(day) => {
              if (day) {
                onChange(isoOf(day));
                setOpen(false);
              }
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 8, marginTop: 4, borderTop: '1px solid var(--line)' }}>
            <button
              type="button"
              onClick={() => { onChange(todayISO()); setOpen(false); }}
              style={{ fontSize: 12, fontWeight: 500, color: 'var(--accent)', padding: '3px 6px' }}
            >
              Today
            </button>
            {allowClear && (
              <button
                type="button"
                onClick={() => { onChange(''); setOpen(false); }}
                style={{ fontSize: 12, color: 'var(--text-muted)', padding: '3px 6px' }}
              >
                Clear ({placeholder})
              </button>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
