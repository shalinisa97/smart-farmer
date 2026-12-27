import { useEffect, useMemo, useState } from 'react';
import {
  Activity, ArrowRight, BarChart3, BrainCircuit, CalendarDays, Clock3, Cpu, Gauge, RefreshCw,
  ShieldCheck, SlidersHorizontal, Sparkles, TrendingUp,
} from 'lucide-react';
import { useApi, useDebounced } from '../../hooks/useApi';
import { qs } from '../../services/api';
import { dateShort, dateTime, inr, isNum, num, pct } from '../../utils/format';
import { ChartLegend, ForecastChart } from '../charts';
import {
  Badge, Button, Card, DataBadge, Disclaimer, EmptyState, ErrorState, InfoNote, LoadingState,
  ProgressBar, Segmented, StatCard,
} from '../ui';
import { ChangeValue, MiniStat, PanelHeading, TrendBadge } from './shared';

const QUICK_HORIZONS = [7, 14, 30];

function reliabilityTone(level) {
  const l = String(level || '').toLowerCase();
  if (l.includes('high')) return 'moss';
  if (l.includes('moderate')) return 'ochre';
  if (l.includes('low')) return 'clay';
  return 'neutral';
}

export default function ForecastTab({ filters, commodity, variety, market }) {
  const maxHorizon = filters?.forecast?.max_horizon_days || 30;
  const defaultHorizon = filters?.forecast?.default_horizon_days || 14;
  const [horizon, setHorizon] = useState(defaultHorizon);
  const debouncedHorizon = useDebounced(horizon, 350);

  useEffect(() => {
    setHorizon((h) => Math.min(maxHorizon, Math.max(1, Number(h) || defaultHorizon)));
  }, [maxHorizon, defaultHorizon]);

  const appliedHorizon = Math.min(maxHorizon, Math.max(1, Number(debouncedHorizon) || defaultHorizon));
  const effectiveMarket = market || (commodity.markets && commodity.markets[0]) || '';
  const marketFallback = !market && Boolean(effectiveMarket);

  const forecastPath = `/market/forecast${qs({
    commodity: commodity.name,
    variety,
    market: effectiveMarket,
    horizon: appliedHorizon,
  })}`;
  const { data, loading, error, reload } = useApi(
    forecastPath,
    {},
    [commodity.name, variety, effectiveMarket, appliedHorizon],
  );

  const historyPath = `/market/history${qs({
    commodity: commodity.name,
    variety,
    market: effectiveMarket,
    range: '30d',
  })}`;
  const { data: historyData } = useApi(historyPath, { enabled: Boolean(effectiveMarket) }, [commodity.name, variety, effectiveMarket]);

  const historyPoints = useMemo(
    () => [...(historyData?.points || [])].sort((a, b) => String(a.date).localeCompare(String(b.date))),
    [historyData],
  );

  const setQuick = (h) => setHorizon(Math.min(maxHorizon, Math.max(1, h)));

  const controls = (
    <Card tone="beige" className="space-y-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Forecast horizon</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <input
              id="forecast-horizon"
              type="range"
              min={1}
              max={maxHorizon}
              step={1}
              value={Math.min(maxHorizon, Math.max(1, Number(horizon) || defaultHorizon))}
              onChange={(e) => setHorizon(Number(e.target.value))}
              className="h-2 w-full max-w-xs cursor-pointer accent-coffee"
              aria-label="Forecast horizon in days"
              aria-valuetext={`${horizon} days ahead`}
            />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-coffee-200 bg-white px-3 py-1.5 text-[13px] font-semibold tabular-nums text-coffee">
              <CalendarDays className="h-3.5 w-3.5 text-coffee-500" aria-hidden="true" />
              {appliedHorizon} day{appliedHorizon === 1 ? '' : 's'} ahead
            </span>
            <Segmented
              size="sm"
              value={QUICK_HORIZONS.includes(appliedHorizon) ? appliedHorizon : -1}
              onChange={setQuick}
              options={QUICK_HORIZONS.map((h) => ({ value: h, label: `${h}D` }))}
            />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-ink-soft">
            Choose how far ahead to project, from 1 to {maxHorizon} days. The range grows wider for longer horizons because uncertainty increases with time.
            {horizon !== appliedHorizon ? ' Updating…' : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral" size="sm" icon={SlidersHorizontal}>{commodity.name} · {variety}</Badge>
          <Button variant="outline" size="sm" icon={RefreshCw} onClick={reload} loading={loading}>Refresh</Button>
        </div>
      </div>
    </Card>
  );

  return (
    <div className="space-y-5">
      {controls}

      {marketFallback && (
        <InfoNote tone="note" title={`Forecast shown for ${effectiveMarket}`}>
          A statistical forecast is always computed for one market. With “All markets” selected above, Smart Farmer uses{' '}
          <span className="font-medium text-coffee">{effectiveMarket}</span> — the first market tracked for {commodity.name}. Choose a specific market in the filter above to forecast another mandi.
        </InfoNote>
      )}

      {!effectiveMarket && (
        <Card tone="white">
          <EmptyState
            icon={TrendingUp}
            title="Choose a market to forecast"
            message={`No market is configured for ${commodity.name}. Pick another commodity or market in the filters above.`}
          />
        </Card>
      )}

      {effectiveMarket && loading && !data && <LoadingState label={`Fitting the price model for ${effectiveMarket}…`} rows={6} />}

      {effectiveMarket && error && !data && (
        <ErrorState
          title="Could not load the price forecast"
          message={error.message || 'The server did not respond. Check that the backend is running and try again.'}
          onRetry={reload}
        />
      )}

      {effectiveMarket && error && data && (
        <InfoNote tone="warning" title="The latest forecast request failed">
          {error.message || 'Try refreshing.'} The last loaded forecast is shown below.
        </InfoNote>
      )}

      {effectiveMarket && data && !data.available && (
        <>
          <InfoNote tone="warning" title="Forecast not available for this selection">
            {data.reason || 'There is not enough stored price history to train the forecasting model for this commodity, variety and market.'}
          </InfoNote>

          <Card tone="white">
            <EmptyState
              icon={BrainCircuit}
              title="Not enough price history to forecast yet"
              message={`${commodity.name}${variety ? ` (${variety})` : ''} at ${effectiveMarket} has ${num(data.points_available ?? 0, 0)} stored price point${(data.points_available ?? 0) === 1 ? '' : 's'}. The model needs at least ${num(data.min_points_required ?? filters?.forecast?.min_rows ?? 50, 0)} points before it will produce an estimate.`}
              action={(
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => setQuick(defaultHorizon)}>Use default horizon</Button>
                </div>
              )}
            />
            <div className="mx-auto mt-5 max-w-md">
              <ProgressBar
                value={data.points_available ?? 0}
                max={data.min_points_required ?? 50}
                tone="ochre"
                label="Price points available vs required"
                showValue
              />
            </div>
          </Card>
        </>
      )}

      {effectiveMarket && data && data.available && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <DataBadge
              isDemo={Boolean(data.is_demo)}
              source={data.source}
              labels={{ demo: 'Forecast from demonstration data', live: 'Forecast from live price data' }}
            />
            <Badge tone="neutral" size="sm" icon={CalendarDays}>Last actual {dateShort(data.last_actual_date)} · {inr(data.last_actual_price)}/q</Badge>
            <Badge tone="white" size="sm" icon={Clock3}>{data.horizon_days}-day horizon</Badge>
            {data.cached && <Badge tone="outline" size="sm">Cached result</Badge>}
          </div>

          {data.is_demo && (
            <InfoNote tone="warning" title="Statistical estimate on demonstration prices">
              This forecast is fitted to the clearly-labelled demonstration dataset, not live mandi rates. Use it to understand how the model behaves and how uncertainty widens — not as a price you can rely on for real selling decisions.
            </InfoNote>
          )}

          {/* Headline expectations */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label={`Expected price in ${data.horizon_days} day${data.horizon_days === 1 ? '' : 's'}`}
              value={`${inr(data.summary?.expected_price_end)}/q`}
              hint={`From ${inr(data.last_actual_price)}/q on ${dateShort(data.last_actual_date)} · change ${inr(data.summary?.expected_change_abs)}/q`}
              icon={TrendingUp}
              tone="sand"
            />
            <StatCard
              label="Expected change"
              value={pct(data.summary?.expected_change_pct, 2)}
              hint={<span className="inline-flex flex-wrap items-center gap-2"><TrendBadge trend={data.summary?.direction} tone={data.summary?.expected_change_pct > 0 ? 'up' : data.summary?.expected_change_pct < 0 ? 'down' : 'neutral'} /> Direction label follows the same ±0.5% / ±2% rules.</span>}
              icon={Activity}
              tone="white"
            />
            <StatCard
              label="80% prediction interval (end)"
              value={`${inr(data.summary?.interval_low_end)} – ${inr(data.summary?.interval_high_end)}`}
              hint="The model expects the actual price on the final day to fall inside this band about 80% of the time."
              icon={Gauge}
              tone="beige"
            />
            <StatCard
              label="Forecast reliability"
              value={(
                <span className="inline-flex items-center gap-2">
                  {data.summary?.reliability || '—'}
                  <Badge tone={reliabilityTone(data.summary?.reliability)} size="sm" dot>Holdout test</Badge>
                </span>
              )}
              hint={data.summary?.reliability_note}
              icon={ShieldCheck}
              tone="white"
            />
          </div>

          {/* Chart */}
          <Card tone="white" padded={false} className="overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-coffee-200/70 bg-cream-50/70 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
              <PanelHeading
                eyebrow="History and projection"
                title={`${data.commodity}${data.variety ? ` (${data.variety})` : ''} · ${data.market}`}
                description={`Solid line: daily modal price from ${dateShort(historyData?.from || data.last_actual_date)} to ${dateShort(data.last_actual_date)}. Dashed line: model estimate for the next ${data.horizon_days} days. Shaded band: 80% prediction interval.`}
              />
              <ChartLegend
                items={[
                  { label: 'Actual modal price', color: '#5A3825' },
                  { label: 'Forecast (estimate)', color: '#A1553A', dashed: true },
                  { label: '80% prediction band', color: '#C98F77', box: true },
                ]}
              />
            </div>
            <div className="p-3 sm:p-5">
              {data.forecast?.length ? (
                <ForecastChart history={historyPoints} forecast={data.forecast} height={340} />
              ) : (
                <EmptyState compact icon={TrendingUp} title="No forecast points returned" message="The model did not return any daily estimates for this horizon." />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-coffee-100 px-5 py-3.5 text-[11.5px] leading-relaxed text-ink-soft sm:px-6">
              <span>History window used: {dateShort(data.history_window?.from)} – {dateShort(data.history_window?.to)} ({num(data.history_window?.points, 0)} points)</span>
              <span>Generated {dateTime(data.generated_at)}</span>
              {data.basis && <span className="capitalize">Basis: {data.basis}</span>}
            </div>
          </Card>

          {/* Model card */}
          <Card tone="beige">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white text-coffee-500 shadow-soft">
                  <Cpu className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="eyebrow">Model behind this estimate</p>
                  <h3 className="mt-0.5 font-display text-lg font-semibold text-coffee">{data.model?.name || data.model?.label || 'Gradient boosting model'}</h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{data.model?.label}</p>
                </div>
              </div>
              <Badge tone="coffee" size="sm" icon={BrainCircuit} className="w-fit shrink-0">{data.model?.interval || '80% prediction band'}</Badge>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <MiniStat label="Holdout MAE" value={`${inr(data.model?.mae, { decimals: 1 })}/q`} hint="Mean absolute error on the withheld recent days" tone="white" />
              <MiniStat label="Holdout RMSE" value={`${inr(data.model?.rmse, { decimals: 1 })}/q`} hint="Root mean squared error; penalises larger misses more" tone="white" />
              <MiniStat label="Holdout MAPE" value={`${num(data.model?.mape_pct, 2)}%`} hint="Mean absolute percentage error on the holdout" tone="white" />
              <MiniStat label="Residual std. dev." value={`${inr(data.model?.residual_std, { decimals: 1 })}/q`} hint="Spread of errors; drives the prediction band" tone="white" />
            </div>

            <div className="mt-4 grid gap-x-8 gap-y-1 rounded-2xl border border-coffee-200/70 bg-white/70 p-4 text-[12.5px] sm:grid-cols-2">
              <div className="flex items-baseline justify-between gap-3 py-1.5"><span className="text-ink-soft">Model version</span><span className="font-medium text-coffee">{data.model?.version || '—'}</span></div>
              <div className="flex items-baseline justify-between gap-3 py-1.5"><span className="text-ink-soft">Training rows</span><span className="font-medium tabular-nums text-coffee">{num(data.model?.train_rows, 0)}</span></div>
              <div className="flex items-baseline justify-between gap-3 py-1.5"><span className="text-ink-soft">Holdout test rows</span><span className="font-medium tabular-nums text-coffee">{num(data.model?.test_rows, 0)}</span></div>
              <div className="flex items-baseline justify-between gap-3 py-1.5"><span className="text-ink-soft">Trained at</span><span className="font-medium text-coffee">{data.model?.trained_at ? dateTime(data.model.trained_at) : '—'}</span></div>
              <div className="flex items-baseline justify-between gap-3 py-1.5"><span className="text-ink-soft">Lag features</span><span className="font-medium text-coffee">{Array.isArray(data.model?.lags_days) ? `${data.model.lags_days.length} lags (${data.model.lags_days[0]}–${data.model.lags_days[data.model.lags_days.length - 1]} days)` : '—'}</span></div>
              <div className="flex items-baseline justify-between gap-3 py-1.5"><span className="text-ink-soft">Total features</span><span className="font-medium tabular-nums text-coffee">{data.model?.feature_names?.length ?? '—'}</span></div>
              <div className="py-1.5 text-ink-soft sm:col-span-2">
                <span className="font-medium text-coffee">Split: </span>{data.model?.split || 'Chronological train/test split'}
              </div>
              {Array.isArray(data.model?.feature_names) && data.model.feature_names.length > 0 && (
                <div className="py-1.5 text-ink-soft sm:col-span-2">
                  <span className="font-medium text-coffee">Features: </span>
                  <span className="break-words">{data.model.feature_names.join(', ')}</span>
                </div>
              )}
            </div>
          </Card>

          {/* Day-by-day table */}
          <Card tone="white" padded={false} className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-coffee-200/70 bg-cream-50/70 px-5 py-4 sm:px-6">
              <div>
                <p className="eyebrow">Day by day</p>
                <h3 className="mt-0.5 font-display text-lg font-semibold text-coffee">Estimated modal price for each day</h3>
              </div>
              <Badge tone="neutral" size="sm" icon={BarChart3}>{data.forecast?.length || 0} day{data.forecast?.length === 1 ? '' : 's'} · per quintal</Badge>
            </div>
            <div className="max-h-[420px] overflow-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="sticky top-0 z-10 bg-cream-50/95 backdrop-blur">
                  <tr className="border-b border-coffee-200/70 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                    <th scope="col" className="px-5 py-3 sm:px-6">Date</th>
                    <th scope="col" className="px-4 py-3 text-right">Day</th>
                    <th scope="col" className="px-4 py-3 text-right">Estimated modal price</th>
                    <th scope="col" className="px-4 py-3 text-right">Lower bound (80%)</th>
                    <th scope="col" className="px-4 py-3 text-right">Upper bound (80%)</th>
                    <th scope="col" className="px-4 py-3 text-right">Change vs last actual</th>
                    <th scope="col" className="px-5 py-3 sm:px-6">Direction</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-coffee-100">
                  {(data.forecast || []).map((f) => (
                    <tr key={f.target_date + f.horizon_day} className="transition hover:bg-cream-50/70">
                      <td className="whitespace-nowrap px-5 py-2.5 font-medium text-coffee sm:px-6">{dateShort(f.target_date)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-ink-soft">+{f.horizon_day}d</td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-coffee">{inr(f.predicted_modal_price)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-ink-soft">{inr(f.lower_bound)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-ink-soft">{inr(f.upper_bound)}</td>
                      <td className="px-4 py-2.5 text-right"><ChangeValue value={f.expected_change_pct} digits={2} /></td>
                      <td className="px-5 py-2.5 sm:px-6">
                        <TrendBadge
                          trend={f.direction}
                          tone={isNum(f.expected_change_pct) ? (f.expected_change_pct > 0 ? 'up' : f.expected_change_pct < 0 ? 'down' : 'neutral') : 'neutral'}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-coffee-100 px-5 py-3.5 text-[11.5px] leading-relaxed text-ink-soft sm:px-6">
              Bounds are the 80% prediction interval around each day&apos;s estimate. On the final day the interval spans {inr(data.summary?.interval_low_end)} – {inr(data.summary?.interval_high_end)} per quintal. “Change vs last actual” compares the estimate with the last stored price of {inr(data.last_actual_price)}/q on {dateShort(data.last_actual_date)}.
            </p>
          </Card>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" icon={Sparkles} to={`/compare?commodity=${encodeURIComponent(commodity.name)}&variety=${encodeURIComponent(variety)}&tab=selling`} iconRight={ArrowRight}>
              Check the selling decision
            </Button>
            <Button size="sm" variant="ghost" to={`/profit-calculator?commodity=${encodeURIComponent(commodity.name)}&variety=${encodeURIComponent(variety)}&market=${encodeURIComponent(effectiveMarket)}`} iconRight={ArrowRight}>
              Estimate profit at this price
            </Button>
          </div>
        </>
      )}

      <Disclaimer title="Forecast disclaimer">
        {data?.disclaimer || filters?.forecast?.disclaimer || 'A price forecast is a statistical estimate computed from stored historical prices. It is not a guarantee. Actual mandi prices depend on arrivals, quality, demand, policy and weather and may move outside the interval shown. Use the forecast as one input for planning, alongside local mandi rates and your own judgement.'}
      </Disclaimer>
    </div>
  );
}
