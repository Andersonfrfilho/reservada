// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import { readMotionMs } from '@/lib/motion';

type ToastTone = 'success' | 'error';
type ToastEntry = { id: number; tone: ToastTone; text: string; isLeaving: boolean };
type ToastApi = { success: (text: string) => void; error: (text: string) => void };

const ToastContext = createContext<ToastApi | undefined>(undefined);
const TOAST_DURATION_MS = 4500;
let nextToastId = 1;

export function ToastProvider({ children }: { children: ReactNode }): ReactNode {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);

  const push = useCallback((tone: ToastTone, text: string) => {
    const id = nextToastId++;
    setToasts((current) => [...current, { id, tone, text, isLeaving: false }]);
    window.setTimeout(() => {
      setToasts((current) => current.map((toast) => (toast.id === id ? { ...toast, isLeaving: true } : toast)));
      window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), readMotionMs('--motion-fast'));
    }, TOAST_DURATION_MS);
  }, []);

  const api = useMemo<ToastApi>(() => ({ success: (text) => push('success', text), error: (text) => push('error', text) }), [push]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.tone}${toast.isLeaving ? ' is-leaving' : ''}`}>{toast.text}</div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside ToastProvider');
  return api;
}
