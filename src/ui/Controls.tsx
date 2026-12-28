import * as Slider from '@radix-ui/react-slider';
import * as Select from '@radix-ui/react-select';
import type { CSSProperties } from 'react';
import { Icon } from './bits';
import { hapticTick } from '../lib/native';

// ==================== GlassSlider — smooth Radix slider ====================
export function GlassSlider({
  value,
  min,
  max,
  step = 0.5,
  onChange,
  ariaLabel,
  disabled,
  style,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  ariaLabel?: string;
  disabled?: boolean;
  style?: CSSProperties;
}) {
  return (
    <Slider.Root
      value={[value]}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      onValueChange={(vals) => {
        if (typeof vals[0] === 'number') {
          if (vals[0] !== value) hapticTick();
          onChange(vals[0]);
        }
      }}
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        userSelect: 'none',
        touchAction: 'none',
        width: '100%',
        height: 24,
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        ...style,
      }}
    >
      <Slider.Track
        style={{
          position: 'relative',
          flexGrow: 1,
          height: 6,
          borderRadius: 'var(--r-pill)',
          background: 'var(--surface-tint-strong)',
          overflow: 'hidden',
        }}
      >
        <Slider.Range
          style={{
            position: 'absolute',
            height: '100%',
            borderRadius: 'var(--r-pill)',
            background: 'linear-gradient(90deg, var(--accent), var(--sand))',
          }}
        />
      </Slider.Track>
      <Slider.Thumb className="lr-slider-thumb" aria-label={ariaLabel} />
    </Slider.Root>
  );
}

// ==================== GlassSelect — frosted Radix select popover ====================
export function GlassSelect({
  value,
  onChange,
  options,
  placeholder = 'Select…',
  ariaLabel,
  disabled,
  style,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  style?: CSSProperties;
}) {
  return (
    <Select.Root value={value} onValueChange={(v) => { hapticTick(); onChange(v); }} disabled={disabled}>
      <Select.Trigger
        aria-label={ariaLabel}
        className="lr-select-trigger"
        style={style}
      >
        <Select.Value placeholder={placeholder} />
        <Select.Icon style={{ display: 'flex', color: 'var(--text-muted)', marginLeft: 8 }}>
          <Icon name="ChevronRight" size={14} style={{ transform: 'rotate(90deg)' }} />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          position="popper"
          sideOffset={6}
          align="start"
          className="lr-select-content card-solid"
          style={{ zIndex: 130 }}
        >
          <Select.Viewport style={{ padding: 5 }}>
            {options.map((opt) => (
              <Select.Item key={opt.value} value={opt.value} className="lr-select-item">
                <Select.ItemText>{opt.label}</Select.ItemText>
                <Select.ItemIndicator style={{ display: 'flex', color: 'var(--accent)', marginLeft: 'auto', paddingLeft: 12 }}>
                  <Icon name="Check" size={14} />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
