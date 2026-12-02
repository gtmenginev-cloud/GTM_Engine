'use client';

import { useSyncExternalStore } from 'react';
import { INITIAL, parseState, reduce, type WsAction, type WsState } from '@/lib/outbound/workspace/state';

/**
 * MOCK: the Outbound workspace's write side. State lives in this browser's localStorage and goes nowhere else. Connecting a
 * backend means replacing `dispatch` and `useWs` here. With live data, revealed emails must not be kept in localStorage.
 */
const KEY = 'gtm.outbound.mock.v1';
let state: WsState | null = null;
const listeners = new Set<() => void>();

function read(): WsState {
  if (!state) {
    try {
      state = parseState(localStorage.getItem(KEY));
    } catch {
      state = INITIAL; // storage blocked: keep the session in memory
    }
  }
  return state;
}

export function dispatch(a: WsAction) {
  state = reduce(read(), a);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch { /* storage full or blocked: memory only */ }
  listeners.forEach((f) => f());
}

function subscribe(f: () => void) {
  listeners.add(f);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) { state = null; f(); }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(f);
    window.removeEventListener('storage', onStorage);
  };
}

/** The server and the first browser render see the empty state; stored changes appear right after. */
export const useWs = () => useSyncExternalStore(subscribe, read, () => INITIAL);

// --------------------------------------------------------------------------------------------------------------- Toasts
export type Toast = { id: number; text: string; tone: 'ok' | 'error'; undo?: () => void };
const NONE: Toast[] = [];
let toasts: Toast[] = NONE;
let next = 1;
const toastListeners = new Set<() => void>();
const setToasts = (t: Toast[]) => { toasts = t; toastListeners.forEach((f) => f()); };

export const dismissToast = (id: number) => setToasts(toasts.filter((t) => t.id !== id));
export function toast(text: string, opts: { tone?: Toast['tone']; undo?: () => void } = {}) {
  const id = next++;
  setToasts([...toasts.slice(-2), { id, text, tone: opts.tone ?? 'ok', undo: opts.undo }]);
  // Errors stay until dismissed.
  if (opts.tone !== 'error') setTimeout(() => dismissToast(id), 8000);
}
const subscribeToasts = (f: () => void) => { toastListeners.add(f); return () => { toastListeners.delete(f); }; };
export const useToasts = () => useSyncExternalStore(subscribeToasts, () => toasts, () => NONE);
