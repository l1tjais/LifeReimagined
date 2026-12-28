import { createContext, useContext } from 'react';
import type { AddTarget } from '../ui/AddMenu';

export interface UI {
  openAdd: (t?: AddTarget) => void;
  navigate: (tab: import('../app/Shell').TabId) => void;
}

export const UIContext = createContext<UI>({ openAdd: () => {}, navigate: () => {} });
export const useUI = () => useContext(UIContext);

// Lets another screen ask Plans to open on a given view, even before the
// Plans tab has been opened for the first time.
export type PlansView = 'list' | 'myday' | 'school' | 'week';
export const plansViewRequest: { pending: PlansView | null } = { pending: null };
export function requestPlansView(v: PlansView) {
  plansViewRequest.pending = v;
  window.dispatchEvent(new CustomEvent('lr:plans-view', { detail: v }));
}
