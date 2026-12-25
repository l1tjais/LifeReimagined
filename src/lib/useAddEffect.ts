import { useEffect, useRef } from 'react';
import type { AddTarget } from '../ui/AddMenu';

/** Listens for the global "add" quick action and calls handler when the tab mounts. */
export function useAddEffect(handler: (t: AddTarget) => void) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const h = (e: Event) => ref.current((e as CustomEvent).detail as AddTarget);
    window.addEventListener('lr:add', h as EventListener);
    return () => window.removeEventListener('lr:add', h as EventListener);
  }, []);
}
