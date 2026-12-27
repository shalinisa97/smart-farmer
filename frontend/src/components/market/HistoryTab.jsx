import { useMemo, useState } from 'react';
import { CalendarRange, History, RefreshCw, Rows3 } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { qs } from '../../services/api';
import { dateShort, inr, isoDaysAgo, num, pct, todayISO } from '../../utils/format';
import { PriceHistoryChart, ChartLegend } from '../charts';
import { Badge, Button, Card, DataBadge, Disclaimer, EmptyState, ErrorState, Field, InfoNote, Input, LoadingState, Segmented } from '../ui';
import { ChangeValue, MiniStat, PanelHeading, TrendBadge } from './shared';

const RANGE_SHORT = { '7d': '7D', '15d': '15D', '30d': '30D', '3m': '3M', '6m': '6M', '1y': '1Y', all: 'All', custom: 'Custom' };

export default function HistoryTab({ filters, commodity, variety, market }) {
  const ranges = useMemo(() => (filters?.ranges || [
    { key: '7d', label: '7 days' }, { key: '15d', label: '15 days' }, { key: '30d', label: '30 days' },
    { key: '3m', label: '3 months' }, { key: '6m', label: '6 months' }, { key: '1y', label: '1 year' },
    { key: 'custom', label: 'Custom range' },
  ]), [filters]);

  const [range, setRange] = useState('30d');
  const [customStart, setCustomStart] = useState(isoDaysAgo(30));
  const [customEnd, setCustomEnd] = useState(todayISO());
  const [applied, setApplied] = useState({ range: '30d', start: '', end: '' });
  const [rangeError, setRangeError] = useState('');

  const query = qs({
    commodity: commodity.name,
    variety,
    market: market || undefined,
    range: applied.range,
    start: applied.range === 'custom' ? applied.start : undefined,
    end: applied.range === 'custom' ? applied.end : undefined,
  });
  const { data, loading, error, reload } = useApi(`/market/history${query}`, {}, [commodity.name, variety, market, applied.range, applied.start, applied.end]);

  function pickRange(value) {
    setRangeError('');
    setRange(value);
    if (value !== 'custom') {
      setApplied({ range: value, start: '', end: '' });
      return;
    }
    // Custom needs a valid window before we query.
    if (!customStart || !customEnd) {
      setRangeError('Choose both a start date and an end date for the custom range.');
      return;
    }
    if (customStart > customEnd) {
      setRangeError('The start date must be on or before the end date.');
      return;
    }
    setApplied({ range: 'custom', start: customStart, end: customEnd });
  }

  function applyCustom() {
    if (!customStart || !customEnd) {
      setRangeError('Choose both a start date and an end date for the custom range.');
      return;
    }
    if (customStart > customEnd) {
      setRangeError('The start date must be on or before the end date.');
      return;
    }
    if (customStart > todayISO()) {
      setRangeError('The start date cannot be in the future.');
      return;
    }
    setRangeError('');
    setApplied({ range: 'custom', start: customStart, end: customEnd });
  }

  const summary = data?.summary || {};
  const points = data?.points || [];
  const chartPoints = useMemo(() => [...points].sort((a, b) => String(a.date).localeCompare(String(b.date))), [points]);
  const rows = useMemo(() => [...points].reverse(), [points]);
  const customApplied = applied.range === 'custom' && applied.start && applied.end;
  const controlsDisabled = loading;

  return (
    <div className="space-y-5">
      {/* Controls */}
      <Card tone="beige" className="space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 flex-1">
            <p className="eyebrow">Time range</p>
            <div className="mt-2 overflow-x-auto pb-1 no-scrollbar">
              <Segmented
                options={ranges.map((r) => ({ value: r.key, label: RANGE_SHORT[r.key] || r.label }))}
                value={range}
                onChange={pickRange}
                size="sm"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral" size="sm" icon={History}>{market || 'All markets'}</Badge>
            <Badge tone="neutral" size="sm">{variety}</Badge>
            <Button variant="outline" size="sm" icon={RefreshCw} onClick={reload} loading={loading}>Refresh</Button>
          </div>
        </div>

        {range === 'custom' && (
          <div className="rounded-2xl border border-coffee-200/70 bg-white/70 p-4">
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <Field label="Start date" htmlFor="hist-start">
                <Input id="hist-start" type="date" value={customStart} max={todayISO()} onChange={(e) => { setCustomStart(e.target.value); setRangeError(''); }} />
              </Field>
              <Field label="End date" htmlFor="hist-end">
                <Input id="hist-end" type="date" value={customEnd} max={todayISO()} onChange={(e) => { setCustomEnd(e.target.value); setRangeError(''); }} />
              </Field>
              <Button type="button" icon={CalendarRange} onClick={applyCustom} loading={loading && range === 'custom'}>Apply range</Button>
            </div>
            {rangeError && <p className="mt-2.5 text-xs font-medium text-clay-700" role="alert">{rangeError}</p>}
            <p className="mt-2 text-xs leading-relaxed text-ink-soft">
              Choose any start and end date within the stored price history. The range is applied when you press <span className="font-medium text-coffee">Apply range</span>.
            </p>
          </div>
        )}
      </Card>

      {loading && !data && <LoadingState label="Loading price history…" rows={5} />}

      {error && !data && (
        <ErrorState
          title="Could not load price history"
          message={error.message || 'The server did not respond. Try a different range or reload.'}
          onRetry={reload}
        />
      )}

      {error && data && (
        <InfoNote tone="danger" title="The last range could not be loaded">
          {error.message || 'Try a different range.'} {customApplied ? 'Adjust the custom dates and apply again.' : ''}
        </InfoNote>
      )}

      {data && points.length === 0 && (
        <Card tone="white">
          <EmptyState
            icon={History}
            title="No price history points in this window"
            message={data.message || `There are no stored prices for ${commodity.name} (${variety})${market ? ` at ${market}` : ''} between ${dateShort(data.from)} and ${dateShort(data.to)}. Try a longer range or another market.`}
          />
        </Card>
      )}

      {data && points.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <DataBadge isDemo={Boolean(data.is_demo)} source={data.sources?.join(', ')} />
            <Badge tone="neutral" size="sm" icon={CalendarRange}>{dateShort(data.from)} – {dateShort(data.to)}</Badge>
            <Badge tone="white" size="sm">{num(summary.points ?? points.length, 0)} data points</Badge>
            {summary.period_trend && <TrendBadge trend={summary.period_trend.label} tone={summary.period_trend.tone} trendKey={summary.period_trend.key} />}
          </div>

          {error && (
            <InfoNote tone="warning" title="Showing the last range that loaded">
              The new range could not be loaded: {error.message}
            </InfoNote>
          )}

          {/* Summary metrics */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <MiniStat label="Latest price" value={inr(summary.last_price)} hint={<><ChangeValue value={summary.period_change_pct} digits={2} /> over the period</>} tone="sand" />
            <MiniStat label="Period change" value={pct(summary.period_change_pct, 2)} hint={summary.period_change_abs != null ? `${summary.period_change_abs > 0 ? '+' : summary.period_change_abs < 0 ? '−' : ''}${inr(Math.abs(summary.period_change_abs))}/q vs ${inr(summary.first_price)} at start` : '—'} tone="white" />
            <MiniStat label="Period high" value={inr(summary.high?.price)} hint={summary.high?.date ? `Reached on ${dateShort(summary.high.date)}` : '—'} tone="beige" />
            <MiniStat label="Period low" value={inr(summary.low?.price)} hint={summary.low?.date ? `Reached on ${dateShort(summary.low.date)}` : '—'} tone="beige" />
            <MiniStat label="Period average" value={inr(summary.average)} hint={summary.daily_change_pct != null ? `Latest day: ${pct(summary.daily_change_pct, 2)} vs previous day` : 'Simple average of daily modal prices'} tone="white" />
            <MiniStat label="Volatility" value={`${num(summary.volatility_pct, 2)}%`} hint="Standard deviation of daily modal prices as % of the average" tone="beige" />
          </div>

          {/* Chart */}
          <Card tone="white" padded={false} className="overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-coffee-200/70 bg-cream-50/70 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
              <PanelHeading
                eyebrow="Modal price trend"
                title={`${commodity.name} (${variety}) · ${market || 'All markets'}`}
                description={data.aggregation_note || (market ? null : 'With “All markets” selected, each point averages the modal prices available across markets on that date.')}
              />
              <ChartLegend items={[
                { label: 'Modal price', color: '#5A3825' },
                { label: 'Min–max range', color: '#E3CDB5', box: true },
              ]} />
            </div>
            <div className="p-3 sm:p-5">
              <PriceHistoryChart points={chartPoints} height={320} />
            </div>
            {(data.coverage_note || data.message) && (
              <p className="border-t border-coffee-100 px-5 py-3.5 text-xs leading-relaxed text-ink-soft sm:px-6">
                {data.coverage_note || data.message}
              </p>
            )}
          </Card>

          {/* Data table */}
          <Card tone="white" padded={false} className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-coffee-200/70 bg-cream-50/70 px-5 py-4 sm:px-6">
              <div>
                <p className="eyebrow">Underlying data</p>
                <h3 className="mt-0.5 font-display text-lg font-semibold text-coffee">Daily price table</h3>
              </div>
              <Badge tone="neutral" size="sm" icon={Rows3}>{rows.length} row{rows.length === 1 ? '' : 's'} · newest first</Badge>
            </div>
            <div className="max-h-[440px] overflow-auto">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="sticky top-0 z-10 bg-cream-50/95 backdrop-blur">
                  <tr className="border-b border-coffee-200/70 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                    <th scope="col" className="px-5 py-3 sm:px-6">Date</th>
                    <th scope="col" className="px-4 py-3 text-right">Modal price</th>
                    <th scope="col" className="px-4 py-3 text-right">Min price</th>
                    <th scope="col" className="px-4 py-3 text-right">Max price</th>
                    {!market && <th scope="col" className="px-5 py-3 text-right sm:px-6">Markets averaged</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-coffee-100">
                  {rows.map((p) => (
                    <tr key={p.date} className="transition hover:bg-cream-50/70">
                      <td className="whitespace-nowrap px-5 py-2.5 font-medium text-coffee sm:px-6">{dateShort(p.date)}</td>
                      <td className="px-4 py-2.5 text-right font-medium tabular-nums text-coffee">{inr(p.modal_price)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-ink-soft">{inr(p.min_price)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-ink-soft">{inr(p.max_price)}</td>
                      {!market && <td className="px-5 py-2.5 text-right tabular-nums text-ink-soft sm:px-6">{p.markets ?? '—'}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-coffee-100 px-5 py-3.5 text-[11.5px] leading-relaxed text-ink-soft sm:px-6">
              {data.sources?.length ? `Source: ${data.sources.join('; ')}. ` : ''}
              Trend labels: {data.thresholds?.description || 'Stable within ±0.5%; Slightly rising/falling ±0.5–2%; Rising/falling 2% or more.'}
            </p>
          </Card>
        </>
      )}

      <Disclaimer title="History note">
        Historical prices describe what was recorded for this commodity and variety in the selected market(s). They do not guarantee future prices. Averages across markets are simple averages of the markets that reported on each date and are not weighted by arrivals.
      </Disclaimer>
    </div>
  );
}
