import { useEffect, useMemo } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight, BellRing, Calculator, History, LineChart, Scale, Sparkles, TrendingUp,
  TriangleAlert, Truck,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { dateShort, num } from '../utils/format';
import CurrentTab from '../components/market/CurrentTab';
import HistoryTab from '../components/market/HistoryTab';
import ForecastTab from '../components/market/ForecastTab';
import ArrivalsTab from '../components/market/ArrivalsTab';
import AlertsTab from '../components/market/AlertsTab';
import {
  Badge, Button, Card, DataBadge, ErrorState, Field, InfoNote, LoadingState, PageHeader, Select, Tabs,
} from '../components/ui';

const TABS = [
  { key: 'current', label: 'Current prices', icon: Scale },
  { key: 'history', label: 'History & charts', icon: History },
  { key: 'forecast', label: 'Price forecast', icon: LineChart },
  { key: 'arrivals', label: 'Arrivals & seasonality', icon: Truck },
  { key: 'alerts', label: 'Price alerts', icon: BellRing },
];

const TAB_KEYS = TABS.map((t) => t.key);
const TAB_ALIASES = { seasonal: 'arrivals', seasonality: 'arrivals', prices: 'current', price: 'current', chart: 'history', charts: 'history', prediction: 'forecast' };

function normalizeTab(raw) {
  const key = String(raw || '').toLowerCase();
  if (TAB_KEYS.includes(key)) return key;
  return TAB_ALIASES[key] || 'current';
}

export default function Market() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: filters, loading: filtersLoading, error: filtersError, reload: reloadFilters } = useApi('/market/filters');
  const { data: dashboard, loading: cropsLoading } = useApi('/tracking/dashboard');

  const rawTab = String(searchParams.get('tab') || '').toLowerCase();
  const isCompareRedirect = rawTab === 'compare';

  const commodities = filters?.commodities || [];

  // ----- Resolve the active selection from the URL (validated against filters) -----
  const resolved = useMemo(() => {
    if (!commodities.length) return null;

    const findCommodity = (raw) => {
      if (!raw) return null;
      const q = String(raw).trim().toLowerCase();
      return commodities.find((c) => c.name.toLowerCase() === q || (c.slug && c.slug.toLowerCase() === q)) || null;
    };

    // My crops, active first — used only when the URL does not name a valid commodity.
    const crops = [...(dashboard?.crops || [])].sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active'));
    const myCommodity = crops
      .map((c) => commodities.find((cm) => cm.slug === c.slug))
      .find(Boolean) || null;

    const commodity = findCommodity(searchParams.get('commodity')) || myCommodity || commodities[0];

    const rawVariety = searchParams.get('variety') || '';
    const variety = commodity.varieties.find((v) => v.toLowerCase() === rawVariety.trim().toLowerCase()) || commodity.default_variety;

    const rawMarket = searchParams.get('market') || '';
    const market = commodity.markets.includes(rawMarket) ? rawMarket : '';

    const tab = normalizeTab(rawTab);
    const explicitCommodity = findCommodity(searchParams.get('commodity'));

    return { commodity, variety, market, tab, explicitCommodity, myCommodity };
  }, [commodities, dashboard, searchParams, rawTab]);

  // ----- Keep the URL canonical once everything needed for defaults has settled -----
  useEffect(() => {
    if (!filters || cropsLoading || !resolved || isCompareRedirect) return;
    const { commodity, variety, market, tab } = resolved;
    const canonical = new URLSearchParams();
    canonical.set('commodity', commodity.name);
    canonical.set('variety', variety);
    if (market) canonical.set('market', market);
    if (tab !== 'current') canonical.set('tab', tab);
    if (searchParams.toString() !== canonical.toString()) {
      setSearchParams(canonical, { replace: true });
    }
  }, [filters, cropsLoading, resolved, isCompareRedirect, searchParams, setSearchParams]);

  // ----- Update selection while keeping URL as the single source of truth -----
  function applySelection(patch, opts = {}) {
    if (!resolved) return;
    const { commodity: curCommodity, variety: curVariety, market: curMarket, tab: curTab } = resolved;
    const nextCommodityName = patch.commodity ?? curCommodity.name;
    const nextCfg = commodities.find((c) => c.name === nextCommodityName) || curCommodity;
    const commodityChanged = nextCommodityName !== curCommodity.name;

    let nextVariety = patch.variety ?? (commodityChanged ? nextCfg.default_variety : curVariety);
    if (!nextCfg.varieties.includes(nextVariety)) nextVariety = nextCfg.default_variety;

    let nextMarket = patch.market !== undefined ? patch.market : (commodityChanged ? '' : curMarket);
    if (!nextCfg.markets.includes(nextMarket)) nextMarket = '';

    const nextTab = patch.tab ?? curTab;
    const next = new URLSearchParams();
    next.set('commodity', nextCfg.name);
    next.set('variety', nextVariety);
    if (nextMarket) next.set('market', nextMarket);
    if (nextTab !== 'current') next.set('tab', nextTab);
    setSearchParams(next, { replace: Boolean(opts.replace) });
  }

  // ----- Early returns (all hooks are above) -----
  if (isCompareRedirect) {
    const compareParams = new URLSearchParams(searchParams);
    compareParams.delete('tab');
    const qsStr = compareParams.toString();
    return <Navigate to={`/compare${qsStr ? `?${qsStr}` : ''}`} replace />;
  }

  const headerActions = resolved ? (
    <>
      <Button
        variant="outline"
        size="sm"
        icon={ArrowLeftRight}
        to={`/compare?commodity=${encodeURIComponent(resolved.commodity.name)}&variety=${encodeURIComponent(resolved.variety)}${resolved.market ? `&market=${encodeURIComponent(resolved.market)}` : ''}`}
      >
        Compare markets
      </Button>
      <Button
        variant="outline"
        size="sm"
        icon={Sparkles}
        to={`/compare?tab=selling&commodity=${encodeURIComponent(resolved.commodity.name)}&variety=${encodeURIComponent(resolved.variety)}${resolved.market ? `&market=${encodeURIComponent(resolved.market)}` : ''}`}
      >
        Selling check
      </Button>
      <Button
        variant="ghost"
        size="sm"
        icon={Calculator}
        to={`/profit-calculator?commodity=${encodeURIComponent(resolved.commodity.name)}&variety=${encodeURIComponent(resolved.variety)}${resolved.market ? `&market=${encodeURIComponent(resolved.market)}` : ''}`}
      >
        Profit calculator
      </Button>
    </>
  ) : null;

  return (
    <div className="container-page space-y-6 py-7 sm:py-9">
      <PageHeader
        eyebrow="Market price intelligence"
        icon={TrendingUp}
        title="Know the price before you harvest"
        description="Track current mandi prices, study history and arrivals, read a statistically honest price forecast and set in-app price alerts for the commodities that matter to your farm. Every estimate, assumption and data source is labelled."
        actions={headerActions}
      />

      {filtersLoading && !filters && <LoadingState label="Loading commodities, varieties and markets…" rows={5} />}

      {filtersError && !filters && (
        <ErrorState
          title="Could not load market filters"
          message={filtersError.message || 'The server did not respond. Check that the backend is running and try again.'}
          onRetry={reloadFilters}
        />
      )}

      {filters && (cropsLoading || !resolved) && (
        <LoadingState label="Selecting the right market view for your crops…" rows={4} />
      )}

      {filters && !cropsLoading && resolved && (() => {
        const { commodity, variety, market, tab, explicitCommodity, myCommodity } = resolved;
        const ds = filters.data_status || {};
        const demo = ds.demo || {};
        const live = ds.live || {};
        const liveAvailable = Boolean(live.available);
        const usingDemo = !liveAvailable;
        const marketLabel = market || 'All markets';
        const compareQs = `commodity=${encodeURIComponent(commodity.name)}&variety=${encodeURIComponent(variety)}${market ? `&market=${encodeURIComponent(market)}` : ''}`;

        return (
          <>
            {/* Context filter bar */}
            <Card tone="beige" className="space-y-4">
              <div className="grid gap-4 md:grid-cols-3">
                <Field label="Commodity" htmlFor="market-filter-commodity">
                  <Select
                    id="market-filter-commodity"
                    value={commodity.name}
                    onChange={(e) => applySelection({ commodity: e.target.value })}
                  >
                    {commodities.map((c) => (
                      <option key={c.name} value={c.name}>{c.name}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Variety" htmlFor="market-filter-variety">
                  <Select
                    id="market-filter-variety"
                    value={variety}
                    onChange={(e) => applySelection({ variety: e.target.value })}
                  >
                    {commodity.varieties.map((v) => (
                      <option key={v} value={v}>{v}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Market" htmlFor="market-filter-market" hint="Keep “All markets” for an overview, or pick one mandi for history, forecast and arrivals.">
                  <Select
                    id="market-filter-market"
                    value={market}
                    onChange={(e) => applySelection({ market: e.target.value })}
                    placeholder="All markets"
                  >
                    {commodity.markets.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="flex flex-col gap-2 border-t border-coffee-200/60 pt-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Viewing</span>
                  <Badge tone="coffee" size="sm">{commodity.name}</Badge>
                  <Badge tone="sand" size="sm">{variety}</Badge>
                  <Badge tone="white" size="sm">{marketLabel}</Badge>
                  {!explicitCommodity && myCommodity && myCommodity.name === commodity.name && (
                    <Badge tone="moss" size="sm" dot>Matched to your saved crop</Badge>
                  )}
                </div>
                {myCommodity && myCommodity.name !== commodity.name && (
                  <Button
                    size="xs"
                    variant="outline"
                    onClick={() => applySelection({ commodity: myCommodity.name, market: '' }, { replace: true })}
                  >
                    Jump to my crop&apos;s commodity: {myCommodity.name}
                  </Button>
                )}
              </div>
            </Card>

            {/* Data honesty strip */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <DataBadge
                  isDemo={usingDemo}
                  source={usingDemo ? demo.source : live.source}
                  labels={{ demo: 'Demonstration market dataset (simulated)', live: 'Live market data' }}
                />
                {usingDemo ? (
                  <Badge tone="ochre" size="sm" icon={TriangleAlert}>Not live mandi rates</Badge>
                ) : (
                  <Badge tone="moss" size="sm" dot>Live ingestion active</Badge>
                )}
                {usingDemo && demo.rows != null && (
                  <Badge tone="neutral" size="sm">
                    {num(demo.rows, 0)} simulated price rows · {dateShort(demo.from)} – {dateShort(demo.to)}
                  </Badge>
                )}
                {!usingDemo && live.rows != null && (
                  <Badge tone="neutral" size="sm">
                    {num(live.rows, 0)} live price rows{live.from && live.to ? ` · ${dateShort(live.from)} – ${dateShort(live.to)}` : ''}
                  </Badge>
                )}
              </div>
              {usingDemo && (
                <InfoNote tone="warning" title="Prices on this page are demonstration data, not today's mandi rates">
                  {live.note || 'Live data.gov.in (AGMARKNET) ingestion is not configured on this server, so the clearly-labelled demonstration dataset is used instead.'}{' '}
                  The numbers are simulated for exploring the tools — current prices, charts, arrivals, seasonality, model output and selling signals all use this demo basis. Always confirm real rates with your mandi or a trusted buyer before selling.
                </InfoNote>
              )}
            </div>

            {/* Tabs */}
            <div className="space-y-4">
              <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <Tabs
                  tabs={TABS}
                  value={tab}
                  onChange={(next) => applySelection({ tab: next })}
                  className="max-w-full"
                />
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                  <span className="hidden xl:inline">More tools:</span>
                  <Button size="xs" variant="outline" icon={ArrowLeftRight} to={`/compare?${compareQs}`}>Compare net realisation</Button>
                  <Button size="xs" variant="outline" icon={Sparkles} to={`/compare?tab=selling&${compareQs}`}>Selling decision</Button>
                  <Button size="xs" variant="outline" icon={Calculator} to={`/profit-calculator?${compareQs}`}>Profit calculator</Button>
                </div>
              </div>

              {tab === 'current' && (
                <CurrentTab
                  filters={filters}
                  commodity={commodity}
                  variety={variety}
                  market={market}
                  onViewHistory={(pickedMarket) => applySelection({ market: pickedMarket || market, tab: 'history' })}
                  onOpenAlerts={(pickedMarket) => applySelection({ market: pickedMarket !== undefined ? pickedMarket : market, tab: 'alerts' })}
                  onShowAllMarkets={() => applySelection({ market: '', tab: 'current' })}
                />
              )}
              {tab === 'history' && (
                <HistoryTab filters={filters} commodity={commodity} variety={variety} market={market} />
              )}
              {tab === 'forecast' && (
                <ForecastTab filters={filters} commodity={commodity} variety={variety} market={market} />
              )}
              {tab === 'arrivals' && (
                <ArrivalsTab filters={filters} commodity={commodity} variety={variety} market={market} />
              )}
              {tab === 'alerts' && (
                <AlertsTab filters={filters} commodity={commodity} market={market} />
              )}
            </div>
          </>
        );
      })()}
    </div>
  );
}
