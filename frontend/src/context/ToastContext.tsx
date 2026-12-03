import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { createContext, ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { toApiError } from '../services/api';

type Kind = 'success' | 'error' | 'info';
interface Toast { id: number; kind: Kind; title: string; message?: string }
interface Ctx {
  success: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
  /** Shows the server's error message for a failed request. */
  fail: (e: unknown, fallbackTitle?: string) => void;
}
const ToastCtx = createContext<Ctx | null>(null);

const ICON = { success: CheckCircle2, error: AlertCircle, info: Info };
const TONE = { success: 'text-ok', error: 'text-bad', info: 'text-brand' };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback((kind: Kind, title: string, message?: string) => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-3), { id, kind, title, message }]);
    setTimeout(() => dismiss(id), kind === 'error' ? 7000 : 4500);
  }, [dismiss]);

  const value = useMemo<Ctx>(() => ({
    success: (t, m) => push('success', t, m),
    error: (t, m) => push('error', t, m),
    info: (t, m) => push('info', t, m),
    fail: (e, title = 'Something went wrong') => push('error', title, toApiError(e).message),
  }), [push]);

  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 p-4 sm:items-end" aria-live="polite">
        {toasts.map((t) => {
          const Icon = ICON[t.kind];
          return (
            <div key={t.id} role={t.kind === 'error' ? 'alert' : 'status'} className="pointer-events-auto flex w-full max-w-sm animate-fade-in items-start gap-3 rounded-xl border border-line bg-surface p-3.5 shadow-pop">
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${TONE[t.kind]}`} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold">{t.title}</p>
                {t.message && <p className="mt-0.5 break-words text-xs text-muted">{t.message}</p>}
              </div>
              <button className="text-faint hover:text-ink" onClick={() => dismiss(t.id)} aria-label="Dismiss"><X className="h-4 w-4" /></button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const c = useContext(ToastCtx);
  if (!c) throw new Error('useToast must be used inside ToastProvider');
  return c;
}
