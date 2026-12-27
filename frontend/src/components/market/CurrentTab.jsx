import { ArrowDownRight, ArrowRight, ArrowUpRight, BellRing, CalendarDays, History, MapPin, Minus, RefreshCw, Scale } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { qs } from '../../services/api';
import { dateShort, inr, isNum, num, pct } from '../../utils/format';
import { Badge, Button, Card, DataBadge, Disclaimer, EmptyState, ErrorState, InfoNote, LoadingState } from '../ui';
import { ChangeValue, MiniStat, PanelHeading, TrendBadge } from './shared';

function ChangeIcon({ value, className = 'h-4 w-4' }) {
  if (!isNum(value) || value === 0) return <Minus className={className} aria-hidden="true" />;
  return value > 0 ? <ArrowUpRight className={className} aria-hidden="true" /> : <ArrowDownRight className={className} aria-hidden="true" />;
}

export default function CurrentTab({ filters, commodity, variety, market, onViewHistory, onOpenAlerts, onShowAllMarkets }) {
  const query = qs({ commodity: commodity.name, variety, market: market || undefined });
  const { data, loading, error, reload } = useApi(`/market/current${query}`, {}, [commodity.name, variety, market]);

  if (loading && !data) return <LoadingState label="Fetching the latest mandi prices…" rows={5} />;
  if (error && !data) {
    return (
      <ErrorState
        title="Could not load current prices"
        message={error.message || 'The server did not respond. Check that the backend is running and try again.'}
        onRetry={reload}
      />
    );
  }
  if (!data) return null;

  const rows = data.rows || [];
  const summary = data.summary || {};
  const thresholds = data.filters?.thresholds || filters?.thresholds;
  const single = rows.length === 1;
  const row = rows[0];

  const refresh = (
    <Button variant="outline" size="sm" icon={RefreshCw} onClick={reload} loading={loading}>Refresh</Button>
  );

  if (rows.length === 0) {
    return (
      <Card tone="white">
        <EmptyState
          icon={Scale}
          title="No price data for this selection"
          message={data.message || `There are no stored prices for ${commodity.name}${variety ? ` (${variety})` : ''}${market ? ` at ${market}` : ''} on the latest price date. Try another variety or market.`}
          action={market ? <Button size="sm" variant="outline" onClick={onShowAllMarkets}>Show all markets</Button> : null}
        />
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {/* Status line */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <DataBadge isDemo={Boolean(data.is_demo)} source={data.source || summary.sources?.join(', ')} />
          <Badge tone="neutral" size="sm" icon={CalendarDays}>Price date {dateShort(data.price_date)}</Badge>
          {data.previous_date && <Badge tone="neutral" size="sm">Previous date {dateShort(data.previous_date)}</Badge>}
          <Badge tone="white" size="sm">{single ? 'Single market' : `${rows.length} markets`}</Badge>
        </div>
        {refresh}
      </div>

      {data.freshness_note && (
        <InfoNote tone={data.is_demo ? 'note' : 'info'} title="About these prices">
          {data.freshness_note}
        </InfoNote>
      )}

      {single ? (
        <>
          {/* Single market hero */}
          <Card tone="sand" className="relative overflow-hidden">
            <div className="paper-grain pointer-events-none absolute inset-0 opacity-50" aria-hidden="true" />
            <div className="relative grid gap-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="coffee" size="sm" icon={MapPin}>{row.market}, {row.state}</Badge>
                  <TrendBadge trend={row.trend} tone={row.tone} trendKey={row.trend_key} />
                </div>
                <p className="mt-4 text-xs font-semibold uppercase tracking-[0.16em] text-ink-soft">
                  {row.commodity} · {row.variety} · modal price
                </p>
                <div className="mt-1 flex flex-wrap items-end gap-3">
                  <p className="stat-number text-[52px] leading-none sm:text-[62px]">{inr(row.modal_price)}</p>
                  <span className="pb-1.5 text-sm font-medium text-ink-soft">per quintal</span>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  {isNum(row.change_pct) ? (
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-semibold ${row.change_pct > 0 ? 'border-moss/25 bg-moss-50 text-moss-700' : row.change_pct < 0 ? 'border-clay/25 bg-clay-50 text-clay-700' : 'border-coffee-200 bg-white text-coffee-700'}`}>
                      <ChangeIcon value={row.change_pct} />
                      {isNum(row.change_abs) ? `${row.change_abs > 0 ? '+' : row.change_abs < 0 ? '−' : ''}${inr(Math.abs(row.change_abs))}/q` : ''} ({pct(row.change_pct, 2)})
                    </span>
                  ) : (
                    <Badge tone="neutral" size="sm">No prior-day price to compare</Badge>
                  )}
                  <span className="text-xs text-ink-soft">vs previous price</span>
                </div>

                <div className="mt-5 flex flex-wrap gap-2">
                  <Button size="sm" icon={History} onClick={onViewHistory}>View price history</Button>
                  <Button size="sm" variant="outline" icon={BellRing} onClick={onOpenAlerts}>Set a price alert</Button>
                  <Button size="sm" variant="ghost" to={`/compare?commodity=${encodeURIComponent(commodity.name)}&variety=${encodeURIComponent(variety)}`} iconRight={ArrowRight}>Compare markets</Button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-coffee-300/50 bg-white/80 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Today's range</p>
                  <p className="stat-number mt-1.5 text-xl">{inr(row.min_price)} – {inr(row.max_price)}</p>
                  <p className="mt-1 text-xs text-ink-soft">Minimum to maximum traded price per quintal</p>
                  {isNum(row.min_price) && isNum(row.max_price) && row.max_price > row.min_price && (
                    <div className="mt-3">
                      <div className="relative h-2 rounded-full bg-cream-200" aria-hidden="true">
                        <span
                          className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-coffee shadow-soft"
                          style={{ left: `${Math.max(0, Math.min(100, ((row.modal_price - row.min_price) / (row.max_price - row.min_price)) * 100))}%` }}
                        />
                      </div>
                      <div className="mt-1.5 flex justify-between text-[10.5px] text-ink-soft">
                        <span>{inr(row.min_price)}</span>
                        <span>Modal position</span>
                        <span>{inr(row.max_price)}</span>
                      </div>
                    </div>
                  )}
                </div>
                <div className="rounded-2xl border border-coffee-300/50 bg-white/80 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Previous price</p>
                  <p className="stat-number mt-1.5 text-xl">{isNum(row.prev_modal_price) ? inr(row.prev_modal_price) : '—'}</p>
                  <p className="mt-1 text-xs text-ink-soft">
                    {row.prev_price_date ? `On ${dateShort(row.prev_price_date)} (${row.market})` : 'No earlier price available for this market.'}
                  </p>
                </div>
                <div className="rounded-2xl border border-coffee-300/50 bg-white/80 p-4 sm:col-span-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Price date</p>
                  <p className="mt-1.5 text-sm font-medium text-coffee">{dateShort(row.price_date)}</p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-soft">{row.source || data.freshness_note}</p>
                </div>
              </div>
            </div>
          </Card>

          <Card tone="white" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="font-display text-[15px] font-semibold text-coffee">Trend label rules</p>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{thresholds?.description || 'Stable: within ±0.5%; Slightly rising/falling: ±0.5–2%; Rising/falling: 2% or more.'}</p>
            </div>
            <Badge tone="neutral" size="sm" className="w-fit shrink-0">Day = gap between latest two price dates</Badge>
          </Card>
        </>
      ) : (
        <>
          {/* Summary across markets */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MiniStat label="Markets with prices" value={summary.total ?? rows.length} hint={`Price date ${dateShort(data.price_date)}`} tone="beige" />
            <MiniStat label="Rising / falling / stable" value={`${summary.rising ?? 0} / ${summary.falling ?? 0} / ${summary.stable ?? 0}`} hint={summary.no_prior_data ? `${summary.no_prior_data} market(s) without a prior price` : 'Based on day-on-day modal price change'} tone="white" />
            <MiniStat label="Average day change" value={pct(summary.average_change_pct, 2)} hint="Simple average across markets in this view" tone="beige" />
            <MiniStat label="Best day change" value={summary.max_gainer ? `${summary.max_gainer.market} ${pct(summary.max_gainer.change_pct, 2)}` : '—'} hint={summary.max_gainer ? `Modal ${inr(summary.max_gainer.modal_price)}/q` : 'No comparison available'} tone="white" />
          </div>

          {summary.max_loser && summary.max_gainer && summary.max_loser.market !== summary.max_gainer.market && (
            <Card tone="beige" className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px]">
                <span className="inline-flex items-center gap-1.5 text-moss-700"><ArrowUpRight className="h-4 w-4" aria-hidden="true" /><span className="font-medium">{summary.max_gainer.market}</span> <span className="text-ink-soft">{inr(summary.max_gainer.modal_price)}/q</span> <span className="font-semibold">{pct(summary.max_gainer.change_pct, 2)}</span></span>
                <span className="inline-flex items-center gap-1.5 text-clay-700"><ArrowDownRight className="h-4 w-4" aria-hidden="true" /><span className="font-medium">{summary.max_loser.market}</span> <span className="text-ink-soft">{inr(summary.max_loser.modal_price)}/q</span> <span className="font-semibold">{pct(summary.max_loser.change_pct, 2)}</span></span>
              </div>
              <Button to={`/compare?commodity=${encodeURIComponent(commodity.name)}&variety=${encodeURIComponent(variety)}`} size="sm" variant="outline" iconRight={ArrowRight}>Compare net realisation</Button>
            </Card>
          )}

          {/* Table */}
          <Card tone="white" padded={false} className="overflow-hidden">
            <div className="border-b border-coffee-200/70 bg-cream-50/70 px-5 py-4 sm:px-6">
              <PanelHeading
                eyebrow="All markets in this view"
                title={`${commodity.name} (${variety}) prices by market`}
                description="Prices are rupees per quintal. Open a market's history or compare what you would actually realise after transport and mandi charges."
                right={<Badge tone="neutral" size="sm" icon={CalendarDays}>{dateShort(data.price_date)}</Badge>}
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead>
                  <tr className="border-b border-coffee-200/70 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                    <th scope="col" className="px-5 py-3.5 sm:px-6">Market</th>
                    <th scope="col" className="px-4 py-3.5 text-right">Modal price</th>
                    <th scope="col" className="px-4 py-3.5 text-right">Min – max</th>
                    <th scope="col" className="px-4 py-3.5 text-right">Previous</th>
                    <th scope="col" className="px-4 py-3.5 text-right">Day change</th>
                    <th scope="col" className="px-4 py-3.5">Trend</th>
                    <th scope="col" className="px-5 py-3.5 text-right sm:px-6">Explore</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-coffee-100">
                  {rows.map((r) => (
                    <tr key={`${r.market}-${r.price_date}-${r.id ?? ''}`} className="transition hover:bg-cream-50/70">
                      <td className="px-5 py-3.5 sm:px-6">
                        <p className="font-display text-[14.5px] font-semibold text-coffee">{r.market}</p>
                        <p className="mt-0.5 text-xs text-ink-soft">{r.district}, {r.state}</p>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <p className="stat-number text-[17px]">{inr(r.modal_price)}</p>
                        <p className="text-[10.5px] text-ink-soft">per quintal</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right text-[13px] tabular-nums text-ink-soft">{inr(r.min_price)} – {inr(r.max_price)}</td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right text-[13px] tabular-nums text-ink-soft">{isNum(r.prev_modal_price) ? inr(r.prev_modal_price) : '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        {isNum(r.change_pct) ? (
                          <>
                            <ChangeValue value={r.change_pct} digits={2} className="text-[13px]" />
                            <p className="text-[11px] tabular-nums text-ink-soft">{isNum(r.change_abs) ? `${r.change_abs > 0 ? '+' : r.change_abs < 0 ? '−' : ''}${inr(Math.abs(r.change_abs))}/q` : ''}</p>
                          </>
                        ) : <span className="text-xs text-ink-muted">No prior data</span>}
                      </td>
                      <td className="px-4 py-3.5"><TrendBadge trend={r.trend} tone={r.tone} trendKey={r.trend_key} /></td>
                      <td className="px-5 py-3.5 text-right sm:px-6">
                        <div className="inline-flex gap-1.5">
                          <Button size="xs" variant="outline" icon={History} onClick={() => onViewHistory(r.market)}>History</Button>
                          <Button size="xs" variant="ghost" onClick={() => onOpenAlerts(r.market)} aria-label={`Set a price alert for ${r.market}`}>Alert</Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-coffee-100 bg-cream-50/60 px-5 py-3.5 text-[11.5px] leading-relaxed text-ink-soft sm:px-6">
              {summary.sources?.length ? `Source: ${summary.sources.join('; ')}. ` : ''}
              Trend labels: {thresholds?.description}
            </div>
          </Card>
        </>
      )}

      <Disclaimer title="Price note">
        Mandi prices vary by quality, moisture, lot size and buyer on the same day. These prices are collected for the selected commodity and variety and are for information and planning — confirm the final rate with the mandi or a trusted buyer before transporting produce.
      </Disclaimer>
    </div>
  );
}
