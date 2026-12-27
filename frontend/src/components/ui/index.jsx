import { forwardRef, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle, AlertTriangle, CheckCircle2, ChevronDown, Info, Inbox, Loader2, RefreshCw, Sprout, X,
} from 'lucide-react';

export function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}

/* --------------------------------------------------------------------------------------------- */
/* Button                                                                                        */
/* --------------------------------------------------------------------------------------------- */
const BTN_VARIANTS = {
  primary: 'bg-coffee text-cream-50 hover:bg-coffee-700 shadow-soft border border-coffee-700/40',
  clay: 'bg-clay text-white hover:bg-clay-700 shadow-soft border border-clay-700/40',
  moss: 'bg-moss text-white hover:bg-moss-700 shadow-soft border border-moss-700/40',
  secondary: 'bg-cream-200 text-coffee-800 hover:bg-cream-300 border border-coffee-200',
  outline: 'bg-white text-coffee border border-coffee-300 hover:bg-cream-50 hover:border-coffee-400',
  ghost: 'bg-transparent text-coffee hover:bg-cream-100 border border-transparent',
  danger: 'bg-white text-clay-700 border border-clay/30 hover:bg-clay-50',
  dark: 'bg-coffee-800 text-cream-50 hover:bg-coffee-900 border border-coffee-700',
};
const BTN_SIZES = {
  xs: 'px-2.5 py-1.5 text-[11px] gap-1',
  sm: 'px-3.5 py-2 text-xs gap-1.5',
  md: 'px-4 py-2.5 text-sm gap-2',
  lg: 'px-6 py-3.5 text-[15px] gap-2.5',
};

export const Button = forwardRef(function Button(
  { children, variant = 'primary', size = 'md', to, href, type = 'button', onClick, disabled, loading, icon: Icon, iconRight: IconRight, className, full, ...rest },
  ref,
) {
  const cls = cx(
    'inline-flex items-center justify-center rounded-full font-medium transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coffee-400 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50',
    BTN_VARIANTS[variant] || BTN_VARIANTS.primary,
    BTN_SIZES[size] || BTN_SIZES.md,
    full && 'w-full',
    className,
  );
  const inner = (
    <>
      {loading ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" /> : Icon ? <Icon className={cx('shrink-0', size === 'lg' ? 'h-[18px] w-[18px]' : 'h-4 w-4')} aria-hidden="true" /> : null}
      {children != null && <span>{children}</span>}
      {IconRight && !loading ? <IconRight className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}
    </>
  );
  if (to) {
    return (
      <Link ref={ref} to={to} className={cls} onClick={onClick} {...rest}>
        {inner}
      </Link>
    );
  }
  if (href) {
    return (
      <a ref={ref} href={href} className={cls} onClick={onClick} {...rest}>
        {inner}
      </a>
    );
  }
  return (
    <button ref={ref} type={type} onClick={onClick} disabled={disabled || loading} className={cls} {...rest}>
      {inner}
    </button>
  );
});

/* --------------------------------------------------------------------------------------------- */
/* Card                                                                                          */
/* --------------------------------------------------------------------------------------------- */
const CARD_TONES = {
  beige: 'bg-cream border border-coffee-200/70 shadow-soft',
  white: 'bg-white border border-ink-line shadow-soft',
  sand: 'bg-cream-sand border border-coffee-300/60 shadow-soft',
  outline: 'bg-transparent border border-coffee-200',
  coffee: 'bg-coffee text-cream-50 border border-coffee-700 shadow-lift',
  flat: 'bg-cream-50 border border-coffee-200/50',
};

export function Card({ as: Tag = 'div', tone = 'beige', padded = true, hover = false, className, children, ...rest }) {
  return (
    <Tag
      className={cx(
        'rounded-3xl',
        CARD_TONES[tone] || CARD_TONES.beige,
        padded && 'p-5 sm:p-6',
        hover && 'transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift',
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Badge / Source badge                                                                          */
/* --------------------------------------------------------------------------------------------- */
const BADGE_TONES = {
  neutral: 'bg-cream-100 text-coffee-700 border-coffee-200',
  coffee: 'bg-coffee text-cream-50 border-coffee-700',
  clay: 'bg-clay-50 text-clay-700 border-clay/25',
  moss: 'bg-moss-50 text-moss-700 border-moss/25',
  ochre: 'bg-ochre-50 text-ochre-700 border-ochre/30',
  sand: 'bg-cream-sand text-coffee-800 border-coffee-300',
  white: 'bg-white text-coffee-700 border-coffee-200',
  outline: 'bg-transparent text-coffee-600 border-coffee-300',
};
const BADGE_DOTS = {
  neutral: 'bg-coffee-400',
  coffee: 'bg-cream-200',
  clay: 'bg-clay',
  moss: 'bg-moss',
  ochre: 'bg-ochre',
  sand: 'bg-coffee-500',
  white: 'bg-moss',
  outline: 'bg-coffee-400',
};

export function Badge({ tone = 'neutral', children, icon: Icon, dot, className, size = 'md', title }) {
  return (
    <span
      title={title}
      className={cx(
        'inline-flex max-w-full items-center gap-1.5 rounded-full border font-medium leading-none',
        size === 'sm' ? 'px-2 py-1 text-[10.5px]' : 'px-2.5 py-1 text-[11.5px]',
        BADGE_TONES[tone] || BADGE_TONES.neutral,
        className,
      )}
    >
      {dot && <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', BADGE_DOTS[tone] || BADGE_DOTS.neutral)} aria-hidden="true" />}
      {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      <span className="truncate">{children}</span>
    </span>
  );
}

export function DataBadge({ isDemo, source, className, size = 'md', labels }) {
  if (isDemo === undefined || isDemo === null) {
    return source ? (
      <Badge tone="outline" size={size} className={className} title={source}>Source: {source}</Badge>
    ) : null;
  }
  const demoLabel = labels?.demo || 'Demonstration data';
  return (
    <Badge
      tone={isDemo ? 'ochre' : 'moss'}
      dot
      size={size}
      className={className}
      title={source ? `Source: ${source}` : undefined}
    >
      {isDemo ? demoLabel : labels?.live || 'Live data'}
    </Badge>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Form controls                                                                                 */
/* --------------------------------------------------------------------------------------------- */
export function Field({ label, hint, error, required, children, className, htmlFor }) {
  return (
    <div className={cx('min-w-0', className)}>
      {label && (
        <label htmlFor={htmlFor} className="label-base">
          {label}
          {required && <span className="ml-0.5 text-clay" aria-hidden="true">*</span>}
        </label>
      )}
      {children}
      {hint && !error && <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">{hint}</p>}
      {error && (
        <p className="mt-1.5 flex items-start gap-1 text-xs font-medium text-clay-700" role="alert">
          <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

export const Input = forwardRef(function Input({ className, invalid, icon: Icon, ...rest }, ref) {
  return (
    <div className="relative">
      {Icon && <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />}
      <input ref={ref} className={cx('input-base', Icon && 'pl-9', invalid && 'border-clay focus:border-clay focus:ring-clay/15', className)} {...rest} />
    </div>
  );
});

export const Textarea = forwardRef(function Textarea({ className, invalid, rows = 3, ...rest }, ref) {
  return <textarea ref={ref} rows={rows} className={cx('input-base resize-y', invalid && 'border-clay focus:border-clay focus:ring-clay/15', className)} {...rest} />;
});

export const Select = forwardRef(function Select({ className, invalid, children, placeholder, ...rest }, ref) {
  return (
    <div className="relative">
      <select ref={ref} className={cx('input-base appearance-none pr-9', invalid && 'border-clay focus:border-clay focus:ring-clay/15', className)} {...rest}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" aria-hidden="true" />
    </div>
  );
});

export function Switch({ checked, onChange, label, description, disabled, id, className }) {
  const autoId = useId();
  const switchId = id || `sw-${autoId}`;
  return (
    <div className={cx('flex items-start justify-between gap-4', className)}>
      {(label || description) && (
        <label htmlFor={switchId} className="min-w-0 cursor-pointer select-none">
          {label && <span className="block text-sm font-medium text-coffee">{label}</span>}
          {description && <span className="mt-0.5 block text-xs leading-relaxed text-ink-soft">{description}</span>}
        </label>
      )}
      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange?.(!checked)}
        className={cx(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-70',
          checked ? 'border-coffee-700 bg-coffee' : 'border-coffee-200 bg-cream-200',
        )}
      >
        <span
          className={cx(
            'inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform duration-200',
            checked ? 'translate-x-[22px]' : 'translate-x-[3px]',
          )}
          style={{ height: 18, width: 18 }}
        />
      </button>
    </div>
  );
}

export function Segmented({ options = [], value, onChange, className, size = 'md', full }) {
  return (
    <div className={cx('inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-coffee-200 bg-cream-100 p-1 no-scrollbar', full && 'flex w-full', className)} role="tablist">
      {options.map((o) => {
        const Icon = o.icon;
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange?.(o.value)}
            className={cx(
              'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-all',
              size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-[13px]',
              full && 'flex-1',
              active ? 'bg-coffee text-cream-50 shadow-soft' : 'text-coffee-700 hover:bg-white/70',
            )}
          >
            {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Tabs({ tabs = [], value, onChange, className, variant = 'pill' }) {
  if (variant === 'underline') {
    return (
      <div className={cx('flex gap-1 overflow-x-auto border-b border-coffee-200 no-scrollbar', className)} role="tablist">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = t.key === value;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange?.(t.key)}
              className={cx(
                'inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition-colors',
                active ? 'border-coffee text-coffee' : 'border-transparent text-ink-soft hover:border-coffee-200 hover:text-coffee',
              )}
            >
              {Icon && <Icon className="h-4 w-4" aria-hidden="true" />}
              {t.label}
              {t.count != null && (
                <span className={cx('rounded-full px-1.5 py-0.5 text-[10px] font-semibold', active ? 'bg-coffee text-cream-50' : 'bg-cream-200 text-coffee-700')}>{t.count}</span>
              )}
            </button>
          );
        })}
      </div>
    );
  }
  return (
    <div className={cx('inline-flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-coffee-200 bg-cream-100 p-1.5 no-scrollbar', className)} role="tablist">
      {tabs.map((t) => {
        const Icon = t.icon;
        const active = t.key === value;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange?.(t.key)}
            className={cx(
              'inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-[13px] font-medium transition-all',
              active ? 'bg-white text-coffee shadow-soft' : 'text-ink-soft hover:bg-white/60 hover:text-coffee',
            )}
          >
            {Icon && <Icon className="h-4 w-4" aria-hidden="true" />}
            {t.label}
            {t.count != null && (
              <span className={cx('rounded-full px-1.5 py-0.5 text-[10px] font-semibold', active ? 'bg-coffee text-cream-50' : 'bg-cream-200 text-coffee-700')}>{t.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Notices, empty / error / loading states                                                       */
/* --------------------------------------------------------------------------------------------- */
const NOTE_TONES = {
  info: { box: 'border-coffee-200 bg-cream-50 text-coffee-800', icon: Info, iconCls: 'text-coffee-500' },
  note: { box: 'border-coffee-200 bg-white text-ink', icon: Info, iconCls: 'text-coffee-500' },
  warning: { box: 'border-ochre/30 bg-ochre-50 text-coffee-800', icon: AlertTriangle, iconCls: 'text-ochre-700' },
  danger: { box: 'border-clay/25 bg-clay-50 text-coffee-800', icon: AlertCircle, iconCls: 'text-clay-700' },
  success: { box: 'border-moss/25 bg-moss-50 text-coffee-800', icon: CheckCircle2, iconCls: 'text-moss-700' },
};

export function InfoNote({ tone = 'info', title, children, icon, className, action }) {
  const cfg = NOTE_TONES[tone] || NOTE_TONES.info;
  const Icon = icon || cfg.icon;
  return (
    <div className={cx('flex items-start gap-3 rounded-2xl border p-4 text-[13px] leading-relaxed', cfg.box, className)}>
      <Icon className={cx('mt-0.5 h-4 w-4 shrink-0', cfg.iconCls)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="mb-0.5 font-display text-[13.5px] font-semibold text-coffee">{title}</p>}
        {children && <div className="text-ink-soft [&_strong]:font-semibold [&_strong]:text-coffee [&_a]:underline">{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/** Alias kept for forms that show a form-level error banner. */
export function Alert({ tone = 'danger', title, children, className }) {
  return (
    <InfoNote tone={tone} title={title} className={className}>
      {children}
    </InfoNote>
  );
}

export function Disclaimer({ children, className, title = 'Important note' }) {
  return (
    <div className={cx('rounded-2xl border border-dashed border-coffee-300/70 bg-cream-50/70 p-4 text-xs leading-relaxed text-ink-soft', className)}>
      <span className="font-display font-semibold text-coffee">{title}: </span>
      {children}
    </div>
  );
}

export function Spinner({ className, label }) {
  return (
    <span className={cx('inline-flex items-center gap-2 text-sm text-ink-soft', className)} role="status">
      <Loader2 className="h-4 w-4 animate-spin text-coffee-500" aria-hidden="true" />
      {label && <span>{label}</span>}
    </span>
  );
}

export function Skeleton({ className }) {
  return <div className={cx('animate-pulse rounded-xl bg-coffee-100/80', className)} aria-hidden="true" />;
}

export function LoadingState({ label = 'Loading…', rows = 3, className }) {
  return (
    <div className={cx('rounded-3xl border border-coffee-200/70 bg-cream-50 p-6', className)} role="status" aria-live="polite">
      <div className="flex items-center gap-2 text-sm font-medium text-coffee">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        {label}
      </div>
      <div className="mt-4 space-y-2.5">
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton key={i} className={cx('h-4', i === rows - 1 ? 'w-2/3' : i % 2 ? 'w-11/12' : 'w-full')} />
        ))}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon = Sprout, title, message, action, className, compact }) {
  return (
    <div className={cx('flex flex-col items-center justify-center rounded-3xl border border-dashed border-coffee-300/70 bg-cream-50/60 text-center', compact ? 'px-5 py-8' : 'px-6 py-12', className)}>
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-coffee-200 bg-white text-coffee-500 shadow-soft">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="font-display text-lg font-semibold text-coffee">{title}</h3>
      {message && <p className="mt-1.5 max-w-md text-sm leading-relaxed text-ink-soft">{message}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = 'We could not load this', message, onRetry, retryLabel = 'Try again', className, compact }) {
  return (
    <div className={cx('flex flex-col items-center justify-center rounded-3xl border border-clay/25 bg-clay-50/60 px-6 text-center', compact ? 'py-8' : 'py-12', className)} role="alert">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-clay/25 bg-white text-clay-700 shadow-soft">
        <AlertCircle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="font-display text-lg font-semibold text-coffee">{title}</h3>
      {message && <p className="mt-1.5 max-w-md text-sm leading-relaxed text-ink-soft">{message}</p>}
      {onRetry && (
        <Button variant="outline" size="sm" icon={RefreshCw} onClick={onRetry} className="mt-5">
          {retryLabel}
        </Button>
      )}
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Modal                                                                                         */
/* --------------------------------------------------------------------------------------------- */
const MODAL_SIZES = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' };

export function Modal({ open, onClose, title, subtitle, children, footer, size = 'md', icon: Icon }) {
  const panelRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : 'Dialog'}>
          <motion.div
            className="absolute inset-0 bg-coffee-900/45 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            ref={panelRef}
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className={cx('relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border border-coffee-200 bg-white shadow-lift sm:rounded-3xl', MODAL_SIZES[size] || MODAL_SIZES.md)}
          >
            <div className="flex items-start justify-between gap-4 border-b border-coffee-100 bg-cream-50 px-5 py-4 sm:px-6">
              <div className="flex min-w-0 items-start gap-3">
                {Icon && (
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-coffee text-cream-50">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                )}
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-semibold leading-snug text-coffee">{title}</h2>
                  {subtitle && <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">{subtitle}</p>}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full p-2 text-ink-soft transition hover:bg-cream-200 hover:text-coffee"
                aria-label="Close dialog"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
            {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-coffee-100 bg-cream-50 px-5 py-4 sm:px-6">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/**
 * Small confirmation dialog for destructive or irreversible actions (delete task, clear chat, etc.).
 */
export function ConfirmDialog({
  open, onClose, onConfirm, title = 'Please confirm', message, confirmLabel = 'Confirm',
  cancelLabel = 'Cancel', tone = 'danger', loading = false, icon: Icon = AlertTriangle,
}) {
  return (
    <Modal
      open={open}
      onClose={loading ? () => {} : onClose}
      title={title}
      size="sm"
      icon={Icon}
      footer={(
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={loading}>{cancelLabel}</Button>
          <Button variant={tone === 'moss' ? 'moss' : 'clay'} size="sm" onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
        </>
      )}
    >
      <p className="text-sm leading-relaxed text-ink-soft">{message}</p>
    </Modal>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Data display                                                                                  */
/* --------------------------------------------------------------------------------------------- */
export function StatCard({ label, value, hint, icon: Icon, badge, tone = 'beige', className, to, onClick }) {
  const tones = {
    beige: 'bg-cream border-coffee-200/70',
    white: 'bg-white border-ink-line',
    sand: 'bg-cream-sand border-coffee-300/60',
    coffee: 'bg-coffee text-cream-50 border-coffee-700',
    clay: 'bg-clay-50 border-clay/20',
    moss: 'bg-moss-50 border-moss/20',
    ochre: 'bg-ochre-50 border-ochre/25',
  };
  const dark = tone === 'coffee';
  const inner = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className={cx('text-[11px] font-semibold uppercase tracking-[0.16em]', dark ? 'text-cream-200/80' : 'text-ink-soft')}>{label}</p>
        {Icon && (
          <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-xl', dark ? 'bg-coffee-700 text-cream-100' : 'bg-white/80 text-coffee-500')}>
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
        )}
      </div>
      <p className={cx('stat-number mt-2 text-[26px] leading-none sm:text-3xl', dark && 'text-cream-50')}>{value}</p>
      {hint && <p className={cx('mt-2 text-xs leading-relaxed', dark ? 'text-cream-200/80' : 'text-ink-soft')}>{hint}</p>}
      {badge && <div className="mt-3">{badge}</div>}
    </>
  );
  const cls = cx('block rounded-2xl border p-4 sm:p-5 transition-all duration-300', tones[tone] || tones.beige, (to || onClick) && 'hover:-translate-y-0.5 hover:shadow-lift cursor-pointer', className);
  if (to) return <Link to={to} className={cls}>{inner}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cx(cls, 'w-full text-left')}>{inner}</button>;
  return <div className={cls}>{inner}</div>;
}

const PROGRESS_TONES = { moss: 'bg-moss', clay: 'bg-clay', ochre: 'bg-ochre', coffee: 'bg-coffee', sand: 'bg-coffee-400' };

export function ProgressBar({ value = 0, max = 100, tone = 'moss', className, trackClass, label, showValue }) {
  const pctVal = max > 0 ? Math.max(0, Math.min(100, (Number(value) / Number(max)) * 100)) : 0;
  return (
    <div className={className}>
      {(label || showValue) && (
        <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-ink-soft">
          <span>{label}</span>
          {showValue && <span className="tabular-nums">{Math.round(pctVal)}%</span>}
        </div>
      )}
      <div className={cx('h-2 w-full overflow-hidden rounded-full bg-coffee-100', trackClass)} role="progressbar" aria-valuenow={Math.round(pctVal)} aria-valuemin={0} aria-valuemax={100} aria-label={typeof label === 'string' ? label : 'Progress'}>
        <div className={cx('h-full rounded-full transition-[width] duration-700 ease-out', PROGRESS_TONES[tone] || PROGRESS_TONES.moss)} style={{ width: `${pctVal}%` }} />
      </div>
    </div>
  );
}

export function ScoreRing({ value = 0, max = 100, size = 76, stroke = 7, tone = '#5F6C3F', track = '#E3CDB5', label, sublabel, className, textClass }) {
  const pctVal = max > 0 ? Math.max(0, Math.min(1, Number(value) / Number(max))) : 0;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className={cx('relative inline-flex shrink-0 items-center justify-center', className)} style={{ width: size, height: size }} role="img" aria-label={`${label ?? 'Score'}: ${Math.round(value)} out of ${max}`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={tone}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pctVal)}
          style={{ transition: 'stroke-dashoffset 0.8s ease-out' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className={cx('font-display font-semibold tracking-tight text-coffee', textClass || (size >= 96 ? 'text-2xl' : size >= 70 ? 'text-lg' : 'text-sm'))}>{label ?? Math.round(value)}</span>
        {sublabel && <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-ink-muted">{sublabel}</span>}
      </div>
    </div>
  );
}

export function Detail({ label, value, className, mono }) {
  return (
    <div className={cx('flex items-baseline justify-between gap-3 py-1.5', className)}>
      <dt className="shrink-0 text-xs text-ink-soft">{label}</dt>
      <dd className={cx('min-w-0 text-right text-[13px] font-medium text-coffee', mono && 'tabular-nums')}>{value}</dd>
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Page header                                                                                   */
/* --------------------------------------------------------------------------------------------- */
export function PageHeader({ eyebrow, title, description, icon: Icon, actions, backTo, backLabel, children, className }) {
  return (
    <div className={cx('relative overflow-hidden rounded-[2rem] border border-coffee-200/80 bg-gradient-to-br from-cream-sand via-cream to-cream-50 p-6 shadow-soft sm:p-8', className)}>
      <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full border border-coffee-300/40" aria-hidden="true" />
      <div className="pointer-events-none absolute -right-6 -top-10 h-44 w-44 rounded-full border border-coffee-300/30" aria-hidden="true" />
      <Sprout className="pointer-events-none absolute -bottom-6 right-6 h-36 w-36 rotate-12 text-coffee-300/25" aria-hidden="true" />
      <div className="relative">
        {backTo && (
          <Link to={backTo} className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-coffee-600 transition hover:text-coffee">
            <span aria-hidden="true">←</span> {backLabel || 'Back'}
          </Link>
        )}
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            {eyebrow && (
              <p className="eyebrow flex items-center gap-2">
                {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
                {eyebrow}
              </p>
            )}
            <h1 className="mt-2 text-balance font-display text-[28px] font-semibold leading-[1.12] tracking-tight text-coffee sm:text-4xl">{title}</h1>
            {description && <p className="mt-3 max-w-2xl text-pretty text-sm leading-relaxed text-ink-soft sm:text-[15px]">{description}</p>}
            {children}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2 lg:justify-end">{actions}</div>}
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Accordion                                                                                     */
/* --------------------------------------------------------------------------------------------- */
export function Accordion({ items = [], defaultOpen, className, tone = 'beige' }) {
  const [openSet, setOpenSet] = useState(() => new Set(defaultOpen ? (Array.isArray(defaultOpen) ? defaultOpen : [defaultOpen]) : []));
  const toggle = (key) => {
    setOpenSet((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  return (
    <div className={cx('divide-y divide-coffee-200/60 overflow-hidden rounded-3xl border border-coffee-200/70', tone === 'white' ? 'bg-white' : 'bg-cream-50', className)}>
      {items.map((item) => {
        const open = openSet.has(item.key);
        const Icon = item.icon;
        return (
          <div key={item.key}>
            <button
              type="button"
              onClick={() => toggle(item.key)}
              aria-expanded={open}
              className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-white/60"
            >
              <span className="flex min-w-0 items-center gap-3">
                {Icon && <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-coffee-500 shadow-soft"><Icon className="h-4 w-4" aria-hidden="true" /></span>}
                <span className="min-w-0">
                  <span className="block font-display text-[14.5px] font-medium text-coffee">{item.title}</span>
                  {item.subtitle && <span className="mt-0.5 block text-xs text-ink-soft">{item.subtitle}</span>}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {item.badge}
                <ChevronDown className={cx('h-4 w-4 text-ink-soft transition-transform duration-200', open && 'rotate-180')} aria-hidden="true" />
              </span>
            </button>
            {open && <div className="animate-rise px-5 pb-5 text-sm leading-relaxed text-ink-soft sm:px-6 sm:pl-16">{item.content}</div>}
          </div>
        );
      })}
    </div>
  );
}

/** Small inline list with check / dot markers used for guidance bullets. */
export function BulletList({ items = [], tone = 'moss', numbered = false, className, empty }) {
  if (!items?.length) return empty ? <p className="text-sm text-ink-muted">{empty}</p> : null;
  return (
    <ul className={cx('space-y-2 text-sm leading-relaxed text-ink', className)}>
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2.5">
          {numbered ? (
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-coffee text-[10px] font-semibold text-cream-50">{i + 1}</span>
          ) : (
            <span className={cx('mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full', tone === 'clay' ? 'bg-clay' : tone === 'ochre' ? 'bg-ochre' : 'bg-moss')} aria-hidden="true" />
          )}
          <span className="min-w-0">{item}</span>
        </li>
      ))}
    </ul>
  );
}

export { Inbox };
