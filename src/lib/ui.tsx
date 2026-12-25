import { createContext, useContext } from 'react';
import type { AddTarget } from '../ui/AddMenu';

export interface UI {
  openAdd: (t?: AddTarget) => void;
  navigate: (tab: import('../app/Shell').TabId) => void;
}

export const UIContext = createContext<UI>({ openAdd: () => {}, navigate: () => {} });
export const useUI = () => useContext(UIContext);
