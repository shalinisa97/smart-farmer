import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { dateShort, inr, num } from '../../utils/format';

export const CHART = {
  coffee: '#5A3825',
  coffeeSoft: '#8A6448',
  clay: '#A1553A',
  claySoft: '#C98F77',
  moss: '#5F6C3F',
  ochre: '#A97B2B',
  sand: '#D2B493',
  sandLight: '#E3CDB5',
  cream: '#F5EBDD',
  grid: '#EADFD0',
  axis: '#8B7867',
  line: '#E6D8C7',
};

const axisTick = { fontSize: 11, fill: CHART.axis, fontFamily: 'Inter, sans-serif' };
const gridProps = { stroke: CHART.grid, strokeDasharray: '3 5', vertical: false };
const axisLine = { stroke: CHART.line };

function TipShell({ title, children }) {
  return (
    <div className="rounded-2xl border border-coffee-200 bg-white/95 px-3.5 py-2.5 text-xs shadow-lift backdrop-blur">
      {title && <p className="mb-1.5 font-display text-[12px] font-semibold text-coffee">{title}</p>}
      <div className="space-y-1">{children}</div>
    </div>
  );
}

function TipRow({ color, label, value }) {
  return (
    <div className="flex items-center justify-between gap-5">
      <span className="flex items-center gap-1.5 text-ink-soft">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />
        {label}
      </span>
      <span className="font-medium tabular-nums text-coffee">{value}</span>
    </div>
  );
}

export function ChartLegend({ items = [], className = '' }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-ink-soft ${className}`}>
      {items.map((it) => (
        <span key={it.label} className="inline-flex items-center gap-1.5">
          {it.dashed ? (
            <span className="inline-block h-0 w-4 border-t-2 border-dashed" style={{ borderColor: it.color }} aria-hidden="true" />
          ) : it.box ? (
            <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: it.color }} aria-hidden="true" />
          ) : (
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: it.color }} aria-hidden="true" />
          )}
          {it.label}
        </span>
      ))}
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Price history: modal line with min–max range                                                  */
/* --------------------------------------------------------------------------------------------- */
function HistoryTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <TipShell title={dateShort(label)}>
      <TipRow color={CHART.coffee} label="Modal price" value={`${inr(row.modal_price)}/q`} />
      {row.max_price != null && <TipRow color={CHART.sand} label="Max price" value={`${inr(row.max_price)}/q`} />}
      {row.min_price != null && <TipRow color={CHART.sand} label="Min price" value={`${inr(row.min_price)}/q`} />}
      {row.markets != null && row.markets > 1 && <TipRow color={CHART.axis} label="Markets averaged" value={row.markets} />}
    </TipShell>
  );
}

export function PriceHistoryChart({ points = [], height = 300 }) {
  const data = points.map((p) => {
    const low = p.min_price ?? p.modal_price ?? 0;
    const high = p.max_price ?? p.modal_price ?? 0;
    return { ...p, low, band: Math.max(0, high - low) };
  });
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="date" tickFormatter={(d) => dateShort(d, { year: false })} tick={axisTick} minTickGap={28} tickLine={false} axisLine={axisLine} />
          <YAxis tick={axisTick} tickFormatter={(v) => `₹${num(v, 0)}`} width={58} domain={['auto', 'auto']} tickLine={false} axisLine={false} />
          <Tooltip content={<HistoryTip />} cursor={{ stroke: CHART.sand, strokeDasharray: '4 4' }} />
          <Area type="monotone" dataKey="low" stackId="range" stroke="none" fill="transparent" isAnimationActive={false} activeDot={false} />
          <Area type="monotone" dataKey="band" stackId="range" stroke="none" fill={CHART.sand} fillOpacity={0.35} isAnimationActive={false} activeDot={false} />
          <Line type="monotone" dataKey="modal_price" stroke={CHART.coffee} strokeWidth={2.4} dot={false} activeDot={{ r: 4, fill: CHART.coffee, stroke: CHART.cream, strokeWidth: 2 }} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Forecast: history + predicted line with uncertainty band                                      */
/* --------------------------------------------------------------------------------------------- */
function ForecastTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  const upper = row.base != null && row.band != null ? row.base + row.band : null;
  return (
    <TipShell title={dateShort(label)}>
      {row.actual != null && <TipRow color={CHART.coffee} label="Actual modal price" value={`${inr(row.actual)}/q`} />}
      {row.predicted != null && <TipRow color={CHART.clay} label="Forecast price" value={`${inr(row.predicted)}/q`} />}
      {row.band > 0 && upper != null && (
        <TipRow color={CHART.claySoft} label="80% band" value={`${inr(row.base)} – ${inr(upper)}`} />
      )}
    </TipShell>
  );
}

export function ForecastChart({ history = [], forecast = [], height = 320 }) {
  const rows = history.map((p) => ({ date: p.date, actual: p.modal_price ?? p.price }));
  const last = rows[rows.length - 1];
  if (last) rows.push({ date: last.date, actual: last.actual, predicted: last.actual, base: last.actual, band: 0 });
  forecast.forEach((f) => {
    rows.push({
      date: f.target_date,
      predicted: f.predicted_modal_price,
      base: f.lower_bound,
      band: Math.max(0, (f.upper_bound ?? f.predicted_modal_price) - (f.lower_bound ?? f.predicted_modal_price)),
    });
  });
  const lastDate = last?.date;
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <ComposedChart data={rows} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="date" tickFormatter={(d) => dateShort(d, { year: false })} tick={axisTick} minTickGap={34} tickLine={false} axisLine={axisLine} />
          <YAxis tick={axisTick} tickFormatter={(v) => `₹${num(v, 0)}`} width={58} domain={['auto', 'auto']} tickLine={false} axisLine={false} />
          <Tooltip content={<ForecastTip />} cursor={{ stroke: CHART.sand, strokeDasharray: '4 4' }} />
          <Area type="monotone" dataKey="base" stackId="band" stroke="none" fill="transparent" isAnimationActive={false} activeDot={false} />
          <Area type="monotone" dataKey="band" stackId="band" stroke="none" fill={CHART.claySoft} fillOpacity={0.28} isAnimationActive={false} activeDot={false} />
          {lastDate && <ReferenceLine x={lastDate} stroke={CHART.sand} strokeDasharray="3 4" />}
          <Line type="monotone" dataKey="actual" stroke={CHART.coffee} strokeWidth={2.2} dot={false} activeDot={{ r: 4, fill: CHART.coffee, stroke: CHART.cream, strokeWidth: 2 }} isAnimationActive={false} connectNulls={false} />
          <Line type="monotone" dataKey="predicted" stroke={CHART.clay} strokeWidth={2.2} strokeDasharray="6 4" dot={false} activeDot={{ r: 4, fill: CHART.clay, stroke: CHART.cream, strokeWidth: 2 }} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Arrivals                                                                                      */
/* --------------------------------------------------------------------------------------------- */
function ArrivalTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <TipShell title={dateShort(label)}>
      <TipRow color={CHART.coffeeSoft} label="Market arrivals" value={`${num(row.quantity_quintals, 1)} quintals`} />
    </TipShell>
  );
}

export function ArrivalsChart({ series = [], height = 260 }) {
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <BarChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="date" tickFormatter={(d) => dateShort(d, { year: false })} tick={axisTick} minTickGap={26} tickLine={false} axisLine={axisLine} />
          <YAxis tick={axisTick} tickFormatter={(v) => num(v, 0)} width={50} tickLine={false} axisLine={false} />
          <Tooltip content={<ArrivalTip />} cursor={{ fill: 'rgba(227,205,181,0.25)' }} />
          <Bar dataKey="quantity_quintals" fill={CHART.sand} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Seasonal monthly prices                                                                       */
/* --------------------------------------------------------------------------------------------- */
function SeasonalTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <TipShell title={row.month_name}>
      <TipRow color={CHART.coffeeSoft} label="Average modal price" value={`${inr(row.avg_modal_price)}/q`} />
      <TipRow color={CHART.axis} label="Seasonal index" value={row.index != null ? num(row.index, 3) : '—'} />
      <TipRow color={CHART.axis} label="Days of data" value={row.days ?? '—'} />
    </TipShell>
  );
}

export function SeasonalChart({ monthly = [], bestMonth, leanMonth, height = 250 }) {
  const data = monthly.map((m) => ({
    ...m,
    short: m.month_name ? m.month_name.slice(0, 3) : String(m.month),
    fill: m.month === bestMonth ? CHART.ochre : m.month === leanMonth ? CHART.sand : CHART.coffeeSoft,
  }));
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="short" tick={axisTick} tickLine={false} axisLine={axisLine} interval={0} />
          <YAxis tick={axisTick} tickFormatter={(v) => `₹${num(v, 0)}`} width={56} domain={['auto', 'auto']} tickLine={false} axisLine={false} />
          <Tooltip content={<SeasonalTip />} cursor={{ fill: 'rgba(227,205,181,0.25)' }} />
          <Bar dataKey="avg_modal_price" radius={[6, 6, 0, 0]} maxBarSize={34} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.month} fill={d.fill} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Plant growth                                                                                  */
/* --------------------------------------------------------------------------------------------- */
function GrowthTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <TipShell title={dateShort(label)}>
      <TipRow color={CHART.moss} label="Plant height" value={`${num(row.plant_height_cm, 1)} cm`} />
      {row.stage && <TipRow color={CHART.axis} label="Stage" value={row.stage} />}
    </TipShell>
  );
}

export function GrowthChart({ series = [], height = 220 }) {
  const data = series.filter((p) => p.plant_height_cm != null);
  if (!data.length) return null;
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="date" tickFormatter={(d) => dateShort(d, { year: false })} tick={axisTick} minTickGap={24} tickLine={false} axisLine={axisLine} />
          <YAxis tick={axisTick} tickFormatter={(v) => `${num(v, 0)} cm`} width={54} domain={[0, 'auto']} tickLine={false} axisLine={false} />
          <Tooltip content={<GrowthTip />} cursor={{ stroke: CHART.sand, strokeDasharray: '4 4' }} />
          <Line type="monotone" dataKey="plant_height_cm" stroke={CHART.moss} strokeWidth={2.4} dot={{ r: 3.5, fill: CHART.moss, stroke: CHART.cream, strokeWidth: 1.5 }} activeDot={{ r: 5 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Market comparison — net realisation per quintal                                               */
/* --------------------------------------------------------------------------------------------- */
function CompareTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <TipShell title={`${row.market}, ${row.state || ''}`}>
      <TipRow color={CHART.coffee} label="Modal price" value={`${inr(row.modal_price)}/q`} />
      <TipRow color={CHART.axis} label="Distance" value={`${num(row.distance_km, 0)} km`} />
      <TipRow color={CHART.moss} label="Net per quintal" value={`${inr(row.net_per_quintal)}/q`} />
      <TipRow color={CHART.axis} label="Net realisation" value={inr(row.net_realization)} />
    </TipShell>
  );
}

export function CompareChart({ markets = [], height = 300 }) {
  const data = [...markets].filter((m) => m.net_per_quintal != null).sort((a, b) => a.net_per_quintal - b.net_per_quintal);
  const max = Math.max(...data.map((d) => d.net_per_quintal), 1);
  return (
    <div style={{ width: '100%', height: Math.max(height, data.length * 30 + 40) }}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 18, left: 4, bottom: 0 }}>
          <CartesianGrid stroke={CHART.grid} strokeDasharray="3 5" horizontal={false} />
          <XAxis type="number" domain={[Math.max(0, Math.floor((max * 0.9) / 50) * 50), Math.ceil((max * 1.01) / 50) * 50]} tick={axisTick} tickFormatter={(v) => `₹${num(v, 0)}`} tickLine={false} axisLine={axisLine} />
          <YAxis type="category" dataKey="market" width={92} tick={{ ...axisTick, fontSize: 11 }} tickLine={false} axisLine={false} />
          <Tooltip content={<CompareTip />} cursor={{ fill: 'rgba(227,205,181,0.25)' }} />
          <Bar dataKey="net_per_quintal" radius={[0, 6, 6, 0]} barSize={16} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.market} fill={d.rank === 1 ? CHART.moss : CHART.coffeeSoft} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Weather — temperature lines + rain probability                                                */
/* --------------------------------------------------------------------------------------------- */
function WeatherTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <TipShell title={dateShort(label)}>
      <TipRow color={CHART.clay} label="Max temperature" value={`${num(row.tmax, 1)} °C`} />
      <TipRow color={CHART.coffee} label="Min temperature" value={`${num(row.tmin, 1)} °C`} />
      <TipRow color={CHART.ochre} label="Rain chance" value={`${num(row.rain_prob, 0)}%`} />
      <TipRow color={CHART.axis} label="Rain expected" value={`${num(row.rain_mm, 1)} mm`} />
    </TipShell>
  );
}

export function WeatherChart({ daily = [], height = 230 }) {
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <ComposedChart data={daily} margin={{ top: 10, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="date" tickFormatter={(d) => dateShort(d, { year: false })} tick={axisTick} tickLine={false} axisLine={axisLine} />
          <YAxis yAxisId="temp" tick={axisTick} tickFormatter={(v) => `${num(v, 0)}°`} width={38} domain={['auto', 'auto']} tickLine={false} axisLine={false} />
          <YAxis yAxisId="rain" orientation="right" tick={axisTick} tickFormatter={(v) => `${num(v, 0)}%`} width={40} domain={[0, 100]} tickLine={false} axisLine={false} />
          <Tooltip content={<WeatherTip />} cursor={{ fill: 'rgba(227,205,181,0.25)' }} />
          <Bar yAxisId="rain" dataKey="rain_prob" fill={CHART.sandLight} radius={[5, 5, 0, 0]} maxBarSize={26} isAnimationActive={false} />
          <Line yAxisId="temp" type="monotone" dataKey="tmax" stroke={CHART.clay} strokeWidth={2.2} dot={{ r: 3, fill: CHART.clay, stroke: CHART.cream, strokeWidth: 1.5 }} isAnimationActive={false} />
          <Line yAxisId="temp" type="monotone" dataKey="tmin" stroke={CHART.coffee} strokeWidth={2.2} dot={{ r: 3, fill: CHART.coffee, stroke: CHART.cream, strokeWidth: 1.5 }} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Profit sensitivity — profit at different selling prices                                       */
/* --------------------------------------------------------------------------------------------- */
function SensitivityTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <TipShell title={`Selling price ${inr(label)}/q`}>
      <TipRow color={row.profit >= 0 ? CHART.moss : CHART.clay} label="Profit" value={inr(row.profit)} />
      <TipRow color={CHART.axis} label="Margin on revenue" value={row.margin_pct != null ? `${num(row.margin_pct, 1)}%` : '—'} />
    </TipShell>
  );
}

export function ProfitSensitivityChart({ sensitivity = [], height = 230 }) {
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer>
        <BarChart data={sensitivity} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="price" tickFormatter={(v) => `₹${num(v, 0)}`} tick={axisTick} tickLine={false} axisLine={axisLine} />
          <YAxis tick={axisTick} tickFormatter={(v) => inr(v, { compact: true })} width={58} tickLine={false} axisLine={false} />
          <Tooltip content={<SensitivityTip />} cursor={{ fill: 'rgba(227,205,181,0.25)' }} />
          <ReferenceLine y={0} stroke={CHART.axis} />
          <Bar dataKey="profit" radius={[5, 5, 5, 5]} maxBarSize={30} isAnimationActive={false}>
            {sensitivity.map((s, i) => (
              <Cell key={i} fill={s.profit >= 0 ? CHART.moss : CHART.clay} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
