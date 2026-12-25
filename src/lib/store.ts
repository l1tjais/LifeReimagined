import { createContext, useContext } from 'react';
import type { AppData } from '../types';

export interface Store {
  data: AppData;
  update: (fn: (draft: AppData) => void) => void;
}

export const StoreContext = createContext<Store | null>(null);

export const useStore = (): Store => {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('StoreContext missing');
  return ctx;
};
