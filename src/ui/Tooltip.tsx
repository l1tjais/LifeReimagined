import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import type { ReactNode } from 'react';

export const TooltipProvider = TooltipPrimitive.Provider;

export function Tip({
  label, children, side = 'top',
}: {
  label: ReactNode;
  children: ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
}) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={6}
          className="card-solid"
          style={{
            zIndex: 120,
            padding: '5px 10px',
            borderRadius: 'var(--r-sm)',
            fontSize: 11.5,
            fontWeight: 500,
            color: 'var(--text)',
            boxShadow: 'var(--shadow-lift)',
            maxWidth: 240,
            pointerEvents: 'none',
          }}
        >
          {label}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
