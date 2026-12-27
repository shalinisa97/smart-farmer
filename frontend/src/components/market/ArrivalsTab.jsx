import { useMemo, useState } from 'react';
import {
  Activity, BarChart3, CalendarDays, CalendarRange, Gauge,
  Layers, MapPin, PackageOpen, RefreshCw, Scale, TrendingUp, Truck,
} from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { qs } from '../../services/api';
import { dateShort, inr, isNum, num, pct } from '../../utils/format';
import { ArrivalsChart, ChartLegend, SeasonalChart } from '../charts';
import {
  Badge, Button, Card, DataBadge, Disclaimer, EmptyState, ErrorState, InfoNote, LoadingState,
  Segmented, StatCard,
} from '../ui';
import { ChangeValue, MiniStat, PanelHeading, TrendBadge } from './shared';

const RANGE_OPTIONS = [
  { value: '30d', label: '30 days' },
  { value: '90d', label: '90 days' },
  { value: '6m', label: '6 months' },
  { value: '1y', label: '1 year' },
  { value: 'all', label: 'All history' },
];

const RANGE_LABEL = Object.fromEntries(RANGE_OPTIONS.map((o) => [o.value, o.label]));

function ArrivalsStatStrip({ summary }) {
  if (!summary) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <MiniStat
        label="Previous day"
        value={isNum(summary.previous_day_quantity) ? `${num(summary.previous_day_quantity, 1)} q` : '—'}
        hint={isNum(summary.day_change_pct) ? `Latest day changed ${pct(summary.day_change_pct, 2)} against it` : 'No previous-day record in this period'}
        tone="white"
      />
      <MiniStat
        label="Period average · per day"
        value={`${num(summary.period_average, 1)} q`}
        hint={`Latest day is ${isNum(summary.latest_vs_average_pct) ? pct(summary.latest_vs_average_pct, 1) : '—'} versus this average`}
        tone="beige"
      />
      <MiniStat
        label="Lowest day in period"
        value={summary.low ? `${num(summary.low.quantity_quintals, 1)} q` : '—'}
        hint={summary.low?.date ? `On ${dateShort(summary.low.date)}` : '—'}
        tone="white"
      />
    </div>
  );
}

export default function ArrivalsTab({ filters, commodity, variety, market }) {
  const [range, setRange] = useState('30d');

  const arrivalsQuery = qs({ commodity: commodity.name, variety, market: market || undefined, range });
  const { data, loading, error, reload } = useApi(
    `/market/arrivals${arrivalsQuery}`,
    {},
    [commodity.name, variety, market, range],
  );

  const seasonalQuery = qs({ commodity: commodity.name, variety, market: market || undefined });
  const {
    data: seasonal, loading: seasonalLoading, error: seasonalError, reload: reloadSeasonal,
  } = useApi(`/market/seasonal${seasonalQuery}`, {}, [commodity.name, variety, market]);

  const refreshBoth = () => {
    reload();
    reloadSeasonal();
  };

  const series = data?.series || [];
  const summary = data?.summary || null;
  const monthlySeasonal = data?.monthly_seasonal || [];
  const peakMonth = data?.peak_month || null;
  const leanMonth = data?.lean_month || null;
  const priceArrival = data?.price_arrival || null;

  const seasonalSummary = seasonal?.summary || null;
  const seasonalMonthly = seasonal?.monthly || [];
  const seasonalNotes = seasonal?.notes || [];
  const marketLabel = market || 'All tracked markets';
  const showSeasonal = Boolean(seasonal && (seasonalMonthly.length > 0 || seasonal.message));

  const monthlyRows = useMemo(() => {
    const maxAvg = Math.max(0, ...monthlySeasonal.map((m) => m.avg_arrivals || 0));
    return monthlySeasonal.map((m) => ({
      ...m,
      pctWidth: maxAvg > 0 && m.avg_arrivals != null ? Math.max(4, Math.round((m.avg_arrivals / maxAvg) * 100)) : 0,
      isPeak: peakMonth?.month === m.month,
      isLean: leanMonth?.month === m.month,
    }));
  }, [monthlySeasonal, peakMonth, leanMonth]);

  return (
    <div className="space-y-5">
      {/* Controls */}
      <Card tone="beige" className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">Arrivals window</p>
            <div className="mt-2 overflow-x-auto pb-1 no-scrollbar">
              <Segmented options={RANGE_OPTIONS} value={range} onChange={setRange} size="sm" />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-soft">
              Daily quantities brought into the mandi for {commodity.name} ({variety}) at {marketLabel}. The monthly pattern uses all stored history for this selection; seasonality uses stored modal prices across markets for the variety.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="neutral" size="sm" icon={MapPin}>{marketLabel}</Badge>
            <Badge tone="white" size="sm" icon={Layers}>{variety}</Badge>
            <Button variant="outline" size="sm" icon={RefreshCw} onClick={refreshBoth} loading={loading || seasonalLoading}>Refresh</Button>
          </div>
        </div>
      </Card>

      {/* Arrivals */}
      {loading && !data && <LoadingState label="Loading mandi arrivals…" rows={5} />}

      {error && !data && (
        <ErrorState
          title="Could not load arrivals data"
          message={error.message || 'The server did not respond. Check that the backend is running and try again.'}
          onRetry={reload}
        />
      )}

      {data && series.length === 0 && (
        <Card tone="white">
          <EmptyState
            icon={Truck}
            title="No arrival records for this selection"
            message={data.message || `No arrival records are stored for ${commodity.name} at ${marketLabel} in this window. Try a longer window or choose another market.`}
            action={<Button size="sm" variant="outline" onClick={() => setRange('all')}>Show all history</Button>}
          />
        </Card>
      )}

      {data && series.length > 0 && summary && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <DataBadge
              isDemo={Boolean(data.is_demo)}
              source={data.source}
              labels={{ demo: 'Demonstration arrivals (simulated)', live: 'Live arrivals data' }}
            />
            <Badge tone="neutral" size="sm" icon={MapPin}>{data.scope || `${marketLabel}`}</Badge>
            <Badge tone="white" size="sm" icon={CalendarRange}>{dateShort(data.from)} – {dateShort(data.to)}</Badge>
            <Badge tone="white" size="sm">{RANGE_LABEL[data.range] || data.range}</Badge>
            <TrendBadge trend={summary.trend?.label} tone={summary.trend?.tone} trendKey={summary.trend?.key} />
          </div>

          {error && (
            <InfoNote tone="warning" title="The last arrivals request failed">
              {error.message} Showing the last window that loaded.
            </InfoNote>
          )}

          {data.is_demo && (
            <InfoNote tone="warning" title="Arrivals are demonstration data">
              These daily arrival quantities are simulated for the demo dataset, not real mandi records. The patterns show how arrivals and prices can be read together; do not use them as actual trade volumes.
            </InfoNote>
          )}

          {/* Summary KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Latest day arrivals"
              value={`${num(summary.latest_quantity, 1)} q`}
              hint={<span className="inline-flex flex-wrap items-center gap-x-1.5">Day change <ChangeValue value={summary.day_change_pct} digits={2} /> versus {isNum(summary.previous_day_quantity) ? `${num(summary.previous_day_quantity, 1)} q` : '—'}</span>}
              icon={PackageOpen}
              tone="sand"
            />
            <StatCard
              label="7-day average arrivals"
              value={`${num(summary.avg_last_7_days, 1)} q`}
              hint={isNum(summary.week_over_week_pct)
                ? `Week over week ${pct(summary.week_over_week_pct, 1)} against ${num(summary.avg_previous_7_days, 1)} q in the prior 7 days`
                : 'Not enough history for a week-over-week comparison yet'}
              icon={Activity}
              tone="white"
            />
            <StatCard
              label="Total arrivals in period"
              value={`${num(summary.period_total, 0)} q`}
              hint={`Simple daily average ${num(summary.period_average, 1)} q across ${series.length} day${series.length === 1 ? '' : 's'}`}
              icon={Scale}
              tone="beige"
            />
            <StatCard
              label="Peak arrival day"
              value={`${num(summary.peak?.quantity_quintals, 1)} q`}
              hint={summary.peak?.date ? `On ${dateShort(summary.peak.date)} — the busiest day in this window` : '—'}
              icon={TrendingUp}
              tone="white"
            />
          </div>

          <ArrivalsStatStrip summary={summary} />

          {/* Arrivals chart */}
          <Card tone="white" padded={false} className="overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-coffee-200/70 bg-cream-50/70 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
              <PanelHeading
                eyebrow="Daily arrivals"
                title={`${data.commodity} arrivals · ${data.scope || marketLabel}`}
                description={`Quantities in quintals (1 quintal = 100 kg) for each day from ${dateShort(data.from)} to ${dateShort(data.to)}. Taller bars mean more produce reached the market that day.`}
              />
              <ChartLegend items={[{ label: 'Daily arrivals (quintals)', color: '#D2B493', box: true }]} />
            </div>
            <div className="p-3 sm:p-5">
              <ArrivalsChart series={series} height={280} />
            </div>
            <p className="border-t border-coffee-100 px-5 py-3.5 text-[11.5px] leading-relaxed text-ink-soft sm:px-6">
              {data.source ? `Source: ${data.source}. ` : ''}
              A single day&apos;s arrivals can swing on weather, festivals and transport. Read the 7-day average and the monthly pattern rather than one bar.
            </p>
          </Card>

          {/* Price-arrival relationship */}
          <Card tone="beige">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white text-coffee-500 shadow-soft">
                  <Gauge className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="eyebrow">Arrivals and prices together</p>
                  <h3 className="mt-0.5 font-display text-lg font-semibold text-coffee">Price–arrival relationship</h3>
                  <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-ink-soft">
                    {priceArrival?.interpretation || 'Not enough overlapping daily observations to measure a relationship.'}
                  </p>
                </div>
              </div>
              {priceArrival && (
                <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-coffee-200/70 bg-white/80 px-4 py-3 text-center">
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Correlation (r)</p>
                    <p className="stat-number mt-1 text-2xl">{isNum(priceArrival.correlation) ? num(priceArrival.correlation, 2) : '—'}</p>
                    <p className="mt-0.5 text-[10.5px] text-ink-soft">
                      {isNum(priceArrival.correlation)
                        ? priceArrival.correlation <= -0.2 ? 'Opposite moves' : priceArrival.correlation >= 0.2 ? 'Same direction' : 'Weak / none'
                        : 'Not enough data'}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-coffee-200/70 bg-white/80 px-4 py-3 text-center">
                    <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Days compared</p>
                    <p className="stat-number mt-1 text-2xl">{num(priceArrival.common_days, 0)}</p>
                    <p className="mt-0.5 text-[10.5px] text-ink-soft">of last {priceArrival.window_days || 90} days</p>
                  </div>
                </div>
              )}
            </div>
            {priceArrival?.note && (
              <p className="mt-4 border-t border-dashed border-coffee-300/60 pt-3 text-xs leading-relaxed text-ink-soft">
                <span className="font-medium text-coffee">How to read r: </span>
                {priceArrival.note} A value near −1 suggests heavier arrivals line up with lower prices; near +1 suggests they move together; near 0 suggests little linear relationship.
              </p>
            )}
          </Card>

          {/* Monthly arrivals pattern */}
          {monthlyRows.some((m) => m.avg_arrivals != null) && (
            <Card tone="white">
              <PanelHeading
                eyebrow="Typical arrival calendar"
                title="Average arrivals by month"
                description="Average daily arrivals in each calendar month across all stored history for this selection. Use it to see which months usually bring heavy supply (often softer prices) and which are lean."
                right={peakMonth && leanMonth ? (
                  <>
                    <Badge tone="clay" size="sm">Peak: {peakMonth.month_name}</Badge>
                    <Badge tone="moss" size="sm">Lean: {leanMonth.month_name}</Badge>
                  </>
                ) : null}
              />
              <div className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {monthlyRows.map((m) => (
                  <div
                    key={m.month}
                    className={`rounded-2xl border p-3.5 ${
                      m.isPeak ? 'border-clay/30 bg-clay-50/70' : m.isLean ? 'border-moss/25 bg-moss-50/60' : 'border-coffee-200/70 bg-cream-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-display text-[13.5px] font-semibold text-coffee">{m.month_name}</p>
                      {m.isPeak && <Badge tone="clay" size="sm">Peak</Badge>}
                      {m.isLean && <Badge tone="moss" size="sm">Lean</Badge>}
                    </div>
                    <p className="stat-number mt-1.5 text-lg">{m.avg_arrivals != null ? `${num(m.avg_arrivals, 0)} q` : '—'}</p>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-coffee-100" aria-hidden="true">
                      <div
                        className={`h-full rounded-full ${m.isPeak ? 'bg-clay' : m.isLean ? 'bg-moss' : 'bg-coffee-400'}`}
                        style={{ width: `${m.pctWidth}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-ink-soft">
                      {m.index != null ? `${num(m.index, 2)}× overall daily average` : 'No records'}
                      {m.observations ? ` · ${m.observations} day${m.observations === 1 ? '' : 's'}` : ''}
                    </p>
                  </div>
                ))}
              </div>
              {data.notes?.length > 0 && (
                <ul className="mt-4 space-y-1.5 border-t border-coffee-100 pt-4 text-xs leading-relaxed text-ink-soft">
                  {data.notes.map((n, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-moss" aria-hidden="true" />
                      <span>{n}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </>
      )}

      {/* Seasonal prices */}
      <section aria-labelledby="seasonal-price-heading" className="space-y-4 pt-1">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Prices through the year</p>
            <h2 id="seasonal-price-heading" className="mt-1 font-display text-2xl font-semibold tracking-tight text-coffee">Seasonal price pattern</h2>
            <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-ink-soft">
              Historical average modal price for {commodity.name} ({variety}) in each calendar month at {marketLabel}. The seasonal index compares each month with the annual average (1.00 = average, above 1.00 = usually stronger).
            </p>
          </div>
          {seasonal && (
            <div className="flex flex-wrap items-center gap-2">
              <DataBadge isDemo={Boolean(seasonal.is_demo)} source={seasonal.source} labels={{ demo: 'Demonstration price history', live: 'Live price history' }} />
              {seasonal.years_covered ? <Badge tone="neutral" size="sm" icon={CalendarDays}>{seasonal.years_covered} year{seasonal.years_covered === 1 ? '' : 's'} of data</Badge> : null}
            </div>
          )}
        </div>

        {seasonalLoading && !seasonal && <LoadingState label="Calculating the seasonal price pattern…" rows={4} />}

        {seasonalError && !seasonal && (
          <ErrorState
            title="Could not load the seasonal price pattern"
            message={seasonalError.message || 'The server did not respond. Try again.'}
            onRetry={reloadSeasonal}
          />
        )}

        {seasonalError && seasonal && (
          <InfoNote tone="warning" title="The latest seasonal request failed">
            {seasonalError.message} Showing the previously loaded pattern.
          </InfoNote>
        )}

        {showSeasonal && !seasonalSummary && (
          <Card tone="white">
            <EmptyState
              icon={BarChart3}
              title="No seasonal price data for this selection"
              message={seasonal.message || `No stored price history was found for ${commodity.name} (${variety}) at ${marketLabel}. Try another market or variety.`}
            />
          </Card>
        )}

        {seasonal && seasonalSummary && (
          <>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <MiniStat
                label="Annual average modal price"
                value={`${inr(seasonalSummary.annual_avg_price)}/q`}
                hint={seasonal.date_from && seasonal.date_to ? `Across ${dateShort(seasonal.date_from)} – ${dateShort(seasonal.date_to)}` : 'Across all stored history'}
                tone="sand"
              />
              <MiniStat
                label="Strongest month"
                value={`${seasonalSummary.best_month?.month_name || '—'} · ${inr(seasonalSummary.best_month?.avg_modal_price)}`}
                hint={`Index ${num(seasonalSummary.best_month?.index, 2)} vs annual average — historically the highest average price`}
                tone="white"
              />
              <MiniStat
                label="Weakest month"
                value={`${seasonalSummary.lean_month?.month_name || '—'} · ${inr(seasonalSummary.lean_month?.avg_modal_price)}`}
                hint={`Index ${num(seasonalSummary.lean_month?.index, 2)} vs annual average — historically the lowest average price`}
                tone="white"
              />
              <MiniStat
                label="Seasonal amplitude"
                value={seasonalSummary.amplitude_pct != null ? `${num(seasonalSummary.amplitude_pct, 1)}%` : '—'}
                hint="Gap between the strongest and weakest month's average price, as % of the weakest"
                tone="beige"
              />
              <MiniStat
                label="Configured harvest month"
                value={seasonalSummary.harvest_month_name || '—'}
                hint={`The harvest month stored for ${commodity.name}; prices and arrivals often face pressure then`}
                tone="white"
              />
              <MiniStat
                label={`Current month · ${seasonalSummary.current_month?.month_name || '—'}`}
                value={seasonalSummary.current_month?.index != null ? `${num(seasonalSummary.current_month.index, 2)} index` : '—'}
                hint={seasonalSummary.current_month?.avg_modal_price != null
                  ? `Historical average ${inr(seasonalSummary.current_month.avg_modal_price)}/q over ${seasonalSummary.current_month.days} day${seasonalSummary.current_month.days === 1 ? '' : 's'}`
                  : 'No historical observations for this month yet'}
                tone="sand"
              />
            </div>

            <InfoNote tone="note" title="What this means right now">
              {seasonalSummary.interpretation}
              {seasonalSummary.harvest_month_name ? ` Keep in mind that ${seasonalSummary.harvest_month_name} is the typical harvest month for ${commodity.name}.` : ''}
            </InfoNote>

            <Card tone="white" padded={false} className="overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-coffee-200/70 bg-cream-50/70 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
                <PanelHeading
                  eyebrow="Monthly averages"
                  title={`${commodity.name} modal price by month · ${marketLabel}`}
                  description="Each bar is the average of daily modal prices in that calendar month. Highlighted bars mark the historically strongest and weakest months."
                />
                <ChartLegend
                  items={[
                    { label: 'Strongest month', color: '#A97B2B', box: true },
                    { label: 'Weakest month', color: '#D2B493', box: true },
                    { label: 'Other months', color: '#8A6448', box: true },
                  ]}
                />
              </div>
              <div className="p-3 sm:p-5">
                <SeasonalChart
                  monthly={seasonalMonthly}
                  bestMonth={seasonalSummary.best_month?.month}
                  leanMonth={seasonalSummary.lean_month?.month}
                  height={260}
                />
              </div>
              <div className="overflow-x-auto border-t border-coffee-100">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="bg-cream-50/70">
                    <tr className="border-b border-coffee-200/70 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                      <th scope="col" className="px-5 py-3 sm:px-6">Month</th>
                      <th scope="col" className="px-4 py-3 text-right">Avg modal price</th>
                      <th scope="col" className="px-4 py-3 text-right">Lowest – highest daily avg</th>
                      <th scope="col" className="px-4 py-3 text-right">Seasonal index</th>
                      <th scope="col" className="px-5 py-3 text-right sm:px-6">Days of data</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-coffee-100">
                    {seasonalMonthly.map((m) => {
                      const isBest = seasonalSummary.best_month?.month === m.month;
                      const isLean = seasonalSummary.lean_month?.month === m.month;
                      const isHarvest = seasonalSummary.harvest_month === m.month;
                      const isCurrent = seasonalSummary.current_month?.month === m.month;
                      return (
                        <tr key={m.month} className={`transition hover:bg-cream-50/70 ${isBest || isLean ? 'bg-cream-50/60' : ''}`}>
                          <td className="whitespace-nowrap px-5 py-2.5 font-medium text-coffee sm:px-6">
                            <span className="inline-flex flex-wrap items-center gap-1.5">
                              {m.month_name}
                              {isBest && <Badge tone="ochre" size="sm">Strongest</Badge>}
                              {isLean && <Badge tone="sand" size="sm">Weakest</Badge>}
                              {isHarvest && <Badge tone="neutral" size="sm">Harvest month</Badge>}
                              {isCurrent && <Badge tone="coffee" size="sm">This month</Badge>}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-right font-medium tabular-nums text-coffee">{inr(m.avg_modal_price)}</td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-ink-soft">
                            {m.min_price != null && m.max_price != null ? `${inr(m.min_price)} – ${inr(m.max_price)}` : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-ink-soft">{m.index != null ? num(m.index, 2) : '—'}</td>
                          <td className="px-5 py-2.5 text-right tabular-nums text-ink-soft sm:px-6">{m.days ?? '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="border-t border-coffee-100 px-5 py-3.5 text-[11.5px] leading-relaxed text-ink-soft sm:px-6">
                {seasonal.source ? `Source: ${seasonal.source}. ` : ''}
                Prices are simple averages of daily modal prices in each month and are not adjusted for inflation, quality or quantity traded.
              </p>
            </Card>

            {seasonalNotes.length > 0 && (
              <ul className="space-y-1.5 text-xs leading-relaxed text-ink-soft">
                {seasonalNotes.map((n, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-moss" aria-hidden="true" />
                    <span>{n}</span>
                  </li>
                ))}
              </ul>
            )}

            <Disclaimer title="Seasonal disclaimer">
              {seasonal.disclaimer || 'Seasonal analysis summarises historical price data for this selection. It describes past averages, not a forecast or a guarantee of future prices. This season can differ because of weather, demand, policy and arrivals.'}
            </Disclaimer>
          </>
        )}
      </section>

      <Disclaimer title="Arrivals disclaimer">
        Arrivals describe how much produce reached the tracked mandi(s) on each day. Strong arrivals can soften prices, but demand, quality, festivals and transport also matter. The price–arrival correlation is a statistical summary of the recent past, not a causal relationship or a trading rule.
      </Disclaimer>
    </div>
  );
}
