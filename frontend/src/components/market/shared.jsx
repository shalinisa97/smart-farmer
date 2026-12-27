import { Badge } from '../ui';
import { pct, trendBadgeTone, isNum } from '../../utils/format';

/** Trend pill from the backend's {trend, trend_key, tone} shape. */
export function TrendBadge({ trend, tone, trendKey, size = 'sm', dot = true }) {
  const t = trendBadgeTone(tone);
  return (
    <Badge tone={t} size={size} dot={dot} title={trendKey ? `Trend: ${trendKey}` : undefined}>
      {trend || 'No comparison'}
    </Badge>
  );
}

/** Signed percentage with earthy directional colour. */
export function ChangeValue({ value, digits = 2, className = '', showZeroTone = true }) {
  if (!isNum(value)) return <span className={`text-ink-muted ${className}`}>—</span>;
  const cls = value > 0 ? 'text-moss-700' : value < 0 ? 'text-clay-700' : showZeroTone ? 'text-ink-soft' : 'text-ink-muted';
  return <span className={`font-medium tabular-nums ${cls} ${className}`}>{pct(value, digits)}</span>;
}

/** Small KPI tile used inside market tab panels. */
export function MiniStat({ label, value, hint, tone = 'beige' }) {
  const tones = {
    beige: 'border-coffee-200/70 bg-cream-50',
    white: 'border-coffee-200/70 bg-white',
    sand: 'border-coffee-300/60 bg-cream-sand',
    clay: 'border-clay/20 bg-clay-50',
    moss: 'border-moss/20 bg-moss-50',
    ochre: 'border-ochre/25 bg-ochre-50',
  };
  return (
    <div className={`rounded-2xl border p-4 ${tones[tone] || tones.beige}`}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">{label}</p>
      <p className="stat-number mt-1.5 text-[22px] leading-none">{value}</p>
      {hint && <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">{hint}</p>}
    </div>
  );
}

/** Section heading used inside market tab panels. */
export function PanelHeading({ eyebrow, title, description, right }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h2 className="mt-1 font-display text-xl font-semibold tracking-tight text-coffee sm:text-2xl">{title}</h2>
        {description && <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-ink-soft">{description}</p>}
      </div>
      {right && <div className="flex shrink-0 flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}
