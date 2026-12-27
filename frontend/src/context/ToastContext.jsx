import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

const TONE_STYLES = {
  success: { box: 'border-moss/30 bg-white text-coffee', icon: CheckCircle2, iconCls: 'text-moss-700', bar: 'bg-moss' },
  danger: { box: 'border-clay/30 bg-white text-coffee', icon: AlertCircle, iconCls: 'text-clay-700', bar: 'bg-clay' },
  warning: { box: 'border-ochre/35 bg-white text-coffee', icon: AlertTriangle, iconCls: 'text-ochre-700', bar: 'bg-ochre' },
  info: { box: 'border-coffee-200 bg-white text-coffee', icon: Info, iconCls: 'text-coffee-500', bar: 'bg-coffee-400' },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const counter = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (message, opts = {}) => {
      const id = ++counter.current;
      const tone = opts.tone || 'success';
      setToasts((prev) => [...prev.slice(-3), { id, message, title: opts.title, tone }]);
      window.setTimeout(() => dismiss(id), opts.duration || (tone === 'danger' ? 7000 : 4500));
      return id;
    },
    [dismiss],
  );

  const toast = useMemo(
    () => ({
      success: (message, opts) => push(message, { ...opts, tone: 'success' }),
      error: (message, opts) => push(message, { ...opts, tone: 'danger' }),
      warning: (message, opts) => push(message, { ...opts, tone: 'warning' }),
      info: (message, opts) => push(message, { ...opts, tone: 'info' }),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[120] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:items-end sm:px-0" aria-live="polite" role="status">
        {toasts.map((t) => {
          const cfg = TONE_STYLES[t.tone] || TONE_STYLES.info;
          const Icon = cfg.icon;
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex w-full max-w-sm animate-rise items-start gap-3 overflow-hidden rounded-2xl border ${cfg.box} py-3 pl-3 pr-2 shadow-lift`}
            >
              <span className={`mt-0.5 h-full w-1 self-stretch rounded-full ${cfg.bar}`} aria-hidden="true" />
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${cfg.iconCls}`} aria-hidden="true" />
              <div className="min-w-0 flex-1 text-[13px] leading-snug">
                {t.title && <p className="font-display font-semibold text-coffee">{t.title}</p>}
                <p className="text-ink-soft">{t.message}</p>
              </div>
              <button type="button" onClick={() => dismiss(t.id)} className="rounded-full p-1 text-ink-muted transition hover:bg-cream-100 hover:text-coffee" aria-label="Dismiss notification">
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
