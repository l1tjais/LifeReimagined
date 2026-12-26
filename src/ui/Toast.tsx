import { createContext, useCallback, useContext } from 'react';
import type { ReactNode } from 'react';
import { Toaster, toast as sonnerToast } from 'sonner';

const ToastCtx = createContext<(msg: string, undo?: () => void, actionLabel?: string) => void>(() => {});

export const useToast = () => useContext(ToastCtx);

export function ToastHost({ children }: { children: ReactNode }) {
  const show = useCallback((msg: string, undo?: () => void, actionLabel = 'Undo') => {
    if (undo) {
      sonnerToast(msg, {
        id: msg,
        duration: 4200,
        action: {
          label: actionLabel,
          onClick: () => undo(),
        },
      });
    } else {
      // The same message again replaces the old one instead of piling up.
      sonnerToast(msg, { id: msg, duration: 3600 });
    }
  }, []);

  return (
    <ToastCtx.Provider value={show}>
      {children}
      <Toaster
        position="bottom-center"
        offset={96}
        mobileOffset={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 116px)', left: 16, right: 16 }}
        gap={8}
        visibleToasts={3}
        toastOptions={{
          style: {
            background: 'var(--surface-solid)',
            color: 'var(--text)',
            border: '1px solid var(--line)',
            borderRadius: 'var(--r-pill)',
            boxShadow: 'var(--shadow-lift)',
            fontFamily: 'var(--font-sans)',
            fontSize: '13.5px',
            padding: '10px 16px',
            width: 'fit-content',
            maxWidth: 'calc(100vw - 32px)',
            margin: '0 auto',
          },
          classNames: {
            toast: 'lr-toast',
            actionButton: 'lr-toast-action',
          },
        }}
      />
    </ToastCtx.Provider>
  );
}
