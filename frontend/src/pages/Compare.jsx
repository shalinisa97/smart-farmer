import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeftRight, ArrowRight, Calculator, CalendarDays, CheckCircle2, Clock3, Crosshair, Gauge,
  Info, MapPin, Navigation, Package, RefreshCw, Scale, ShieldCheck, SlidersHorizontal, Sparkles,
  Target, TrendingDown, TrendingUp, Truck, Wallet,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useToast } from '../context/ToastContext';
import { apiPost, qs } from '../services/api';
import { dateShort, inr, isNum, num, pct, signed } from '../utils/format';
import { ChartLegend, CompareChart } from '../components/charts';
import LeafletMap from '../components/app/LeafletMap';
import {
  Badge, BulletList, Button, Card, DataBadge, Detail, Disclaimer, EmptyState, ErrorState, Field,
  InfoNote, Input, LoadingState, PageHeader, Segmented, Select, StatCard, Tabs,
} from '../components/ui';
import { ChangeValue, MiniStat, PanelHeading, TrendBadge } from '../components/market/shared';

const TABS = [
  { key: 'compare', label: 'Compare markets', icon: ArrowLeftRight },
  { key: 'selling', label: 'Selling decision', icon: Sparkles },
];

const URGENCY_OPTIONS = [
  { value: 'flexible', label: 'Flexible on timing' },
  { value: 'need_cash_now', label: 'Need cash now' },
];

const SIGNAL_TONES = {
  sell: { label: 'Sell signal', tone: 'moss' },
  hold: { label: 'Hold signal', tone: 'ochre' },
  neutral: { label: 'Neutral', tone: 'neutral' },
};

const ACTION_TONES = {
  sell_now: 'clay',
  lean_sell: 'moss',
  staggered: 'sand',
  lean_hold: 'ochre',
};

function toNumber(text) {
  const t = String(text ?? '').trim();
  if (t === '') return NaN;
  return Number(t);
}

function buildCanonical({ commodity, variety, market, state, district, tab }) {
  const p = new URLSearchParams();
  p.set('commodity', commodity.name);
  p.set('variety', variety);
  if (market) p.set('market', market);
  if (state) p.set('state', state);
  if (district) p.set('district', district);
  if (tab === 'selling') p.set('tab', 'selling');
  return p;
}

function SignalRow({ signal, index }) {
  const cfg = SIGNAL_TONES[signal.signal] || SIGNAL_TONES.neutral;
  return (
    <li className="rounded-2xl border border-coffee-200/70 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-cream-200 text-[11px] font-semibold text-coffee-700">{index + 1}</span>
          <p className="font-display text-sm font-semibold text-coffee">{signal.factor}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={cfg.tone} size="sm" dot>{cfg.label}</Badge>
          <Badge tone="white" size="sm">Weight {num(signal.weight, 2)}</Badge>
        </div>
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{signal.detail}</p>
    </li>
  );
}

export default function Compare() {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const { data: filters, loading: filtersLoading, error: filtersError, reload: reloadFilters } = useApi('/market/filters');
  const { data: dashboard, loading: cropsLoading } = useApi('/tracking/dashboard');

  const commodities = filters?.commodities || [];
  const allStates = filters?.states || [];

  const resolved = useMemo(() => {
    if (!commodities.length) return null;
    const findCommodity = (raw) => {
      if (!raw) return null;
      const q = String(raw).trim().toLowerCase();
      return commodities.find((c) => c.name.toLowerCase() === q || (c.slug && c.slug.toLowerCase() === q)) || null;
    };
    const crops = [...(dashboard?.crops || [])].sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active'));
    const myCommodity = crops.map((c) => commodities.find((cm) => cm.slug === c.slug)).find(Boolean) || null;
    const commodity = findCommodity(searchParams.get('commodity')) || myCommodity || commodities[0];

    const rawVariety = searchParams.get('variety') || '';
    const variety = commodity.varieties.find((v) => v.toLowerCase() === rawVariety.trim().toLowerCase()) || commodity.default_variety;

    const rawMarket = searchParams.get('market') || '';
    const market = commodity.markets.includes(rawMarket) ? rawMarket : '';

    const rawState = searchParams.get('state') || '';
    const stateObj = allStates.find((s) => s.name.toLowerCase() === rawState.trim().toLowerCase()) || null;
    const state = stateObj ? stateObj.name : '';
    const rawDistrict = searchParams.get('district') || '';
    const district = stateObj && (stateObj.districts || []).some((d) => d.toLowerCase() === rawDistrict.trim().toLowerCase())
      ? stateObj.districts.find((d) => d.toLowerCase() === rawDistrict.trim().toLowerCase())
      : '';

    const tab = String(searchParams.get('tab') || '').toLowerCase() === 'selling' ? 'selling' : 'compare';
    return { commodity, variety, market, state, district, tab, myCommodity };
  }, [commodities, allStates, dashboard, searchParams]);

  // Canonical URL once defaults have settled.
  useEffect(() => {
    if (!filters || cropsLoading || !resolved) return;
    const canonical = buildCanonical(resolved);
    if (searchParams.toString() !== canonical.toString()) {
      setSearchParams(canonical, { replace: true });
    }
  }, [filters, cropsLoading, resolved, searchParams, setSearchParams]);

  function apply(patch) {
    if (!resolved) return;
    const nextCommodityName = patch.commodity ?? resolved.commodity.name;
    const cfg = commodities.find((c) => c.name === nextCommodityName) || resolved.commodity;
    const commodityChanged = nextCommodityName !== resolved.commodity.name;
    const rawVariety = patch.variety ?? (commodityChanged ? cfg.default_variety : resolved.variety);
    const variety = cfg.varieties.includes(rawVariety) ? rawVariety : cfg.default_variety;
    let market = patch.market !== undefined ? patch.market : (commodityChanged ? '' : resolved.market);
    if (market && !cfg.markets.includes(market)) market = '';
    let state = patch.state !== undefined ? patch.state : resolved.state;
    if (state && !allStates.some((s) => s.name === state)) state = '';
    let district = patch.district !== undefined
      ? patch.district
      : (patch.state !== undefined && patch.state !== resolved.state ? '' : resolved.district);
    if (district) {
      const stObj = allStates.find((s) => s.name === state);
      if (!stObj || !(stObj.districts || []).includes(district)) district = '';
    }
    const tab = patch.tab ?? resolved.tab;
    setSearchParams(buildCanonical({ commodity: cfg, variety, market, state, district, tab }), { replace: true });
  }

  const defaults = filters?.assumptions || {};
  const defaultAssumptions = {
    quantity: '10',
    rate: String(defaults.transport_rate_per_quintal_per_km ?? 1.6),
    loading: String(defaults.loading_cost_per_quintal ?? 30),
    charge: String(defaults.market_charge_pct ?? 2),
  };

  const [form, setForm] = useState(defaultAssumptions);
  const [formErrors, setFormErrors] = useState({});
  const [applied, setApplied] = useState(null);
  const [focusedMarket, setFocusedMarket] = useState('');

  const selectionKey = resolved
    ? `${resolved.commodity.name}|${resolved.variety}|${resolved.state}|${resolved.district}`
    : '';

  // Auto-run comparison with configuration assumptions whenever the selection or fiscal filters change.
  useEffect(() => {
    if (!filters || !resolved) return;
    const a = filters.assumptions || {};
    const next = {
      quantity: '10',
      rate: String(a.transport_rate_per_quintal_per_km ?? 1.6),
      loading: String(a.loading_cost_per_quintal ?? 30),
      charge: String(a.market_charge_pct ?? 2),
    };
    setForm(next);
    setFormErrors({});
    setFocusedMarket('');
    setApplied({
      ...next,
      commodity: resolved.commodity.name,
      variety: resolved.variety,
      state: resolved.state,
      district: resolved.district,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, selectionKey]);

  const comparePath = applied
    ? `/market/compare${qs({
      commodity: applied.commodity,
      variety: applied.variety,
      state: applied.state,
      district: applied.district,
      quantity_quintals: toNumber(applied.quantity),
      transport_rate: toNumber(applied.rate),
      loading_cost: toNumber(applied.loading),
      market_charge_pct: toNumber(applied.charge),
    })}`
    : '';
  const { data: compare, loading: compareLoading, error: compareError, reload: reloadCompare } = useApi(
    comparePath,
    { enabled: Boolean(applied) && resolved?.tab === 'compare' && !filtersLoading },
    [comparePath, resolved?.tab],
  );

  function validateAssumptions(source) {
    const e = {};
    const q = toNumber(source.quantity);
    if (!Number.isFinite(q) || q <= 0) e.quantity = 'Enter the quantity you plan to sell — it must be greater than zero.';
    else if (q > 1_000_000) e.quantity = 'Quantity looks too large. Enter a realistic amount in quintals.';
    const rate = toNumber(source.rate);
    if (!Number.isFinite(rate) || rate < 0) e.rate = 'Enter a transport rate of 0 or more (₹ per quintal per km).';
    else if (rate > 1000) e.rate = 'That transport rate looks too high — check it is per quintal per km.';
    const loading = toNumber(source.loading);
    if (!Number.isFinite(loading) || loading < 0) e.loading = 'Enter a loading cost of 0 or more (₹ per quintal).';
    const charge = toNumber(source.charge);
    if (!Number.isFinite(charge) || charge < 0 || charge > 100) e.charge = 'Market charge must be between 0 and 100 (%).';
    return e;
  }

  function submitAssumptions(e) {
    e.preventDefault();
    const errs = validateAssumptions(form);
    setFormErrors(errs);
    if (Object.keys(errs).length > 0 || !resolved) return;
    setApplied({
      quantity: String(toNumber(form.quantity)),
      rate: String(toNumber(form.rate)),
      loading: String(toNumber(form.loading)),
      charge: String(toNumber(form.charge)),
      commodity: resolved.commodity.name,
      variety: resolved.variety,
      state: resolved.state,
      district: resolved.district,
    });
  }

  function resetAssumptions() {
    const next = { ...defaultAssumptions, quantity: form.quantity || '10' };
    setForm(next);
    setFormErrors({});
  }

  const selectedStateObj = allStates.find((s) => s.name === resolved?.state) || null;

  // ------------------------------- Selling decision state -------------------------------
  const sellMarket = resolved?.market || resolved?.commodity?.markets?.[0] || '';
  const sellMarketFallback = Boolean(resolved && !resolved.market && sellMarket);
  const [sellForm, setSellForm] = useState({ quantity: '10', urgency: 'flexible', breakeven: '', horizon: '' });
  const [sellErrors, setSellErrors] = useState({});
  const [sellError, setSellError] = useState('');
  const [sellSubmitting, setSellSubmitting] = useState(false);
  const [sellResult, setSellResult] = useState(null);

  useEffect(() => {
    setSellErrors({});
    setSellError('');
    setSellResult(null);
  }, [sellMarket, resolved?.commodity?.name, resolved?.variety]);

  function updateSell(field, value) {
    setSellForm((f) => ({ ...f, [field]: value }));
    setSellErrors((e) => ({ ...e, [field]: undefined }));
    setSellError('');
  }

  async function runSelling(e) {
    e.preventDefault();
    if (sellSubmitting || !resolved) return;
    const errs = {};
    const q = toNumber(sellForm.quantity);
    if (!Number.isFinite(q) || q <= 0) errs.quantity = 'Enter the quantity you plan to sell (in quintals) — greater than zero.';
    const beRaw = String(sellForm.breakeven).trim();
    const be = beRaw === '' ? null : toNumber(beRaw);
    if (beRaw !== '' && (!Number.isFinite(be) || be < 0)) errs.breakeven = 'Enter a breakeven price of 0 or more, or leave it blank.';
    const hRaw = String(sellForm.horizon).trim();
    const h = hRaw === '' ? null : toNumber(hRaw);
    if (hRaw !== '' && (!Number.isFinite(h) || h < 1 || h > 30 || !Number.isInteger(h))) errs.horizon = 'Horizon must be a whole number of days from 1 to 30.';
    setSellErrors(errs);
    if (Object.keys(errs).length > 0) return;
    const body = {
      commodity: resolved.commodity.name,
      variety: resolved.variety,
      market: sellMarket,
      quantity_quintals: q,
      urgency: sellForm.urgency,
    };
    if (be !== null) body.breakeven_price_per_quintal = be;
    if (h !== null) body.forecast_horizon_days = h;
    setSellSubmitting(true);
    setSellError('');
    try {
      const res = await apiPost('/market/selling-decision', body);
      setSellResult(res);
      toast.success(`Selling check ready for ${res.commodity} at ${res.market}.`, { title: 'Decision support' });
    } catch (err) {
      setSellError(err?.message || 'Could not prepare the selling check. Please try again.');
    } finally {
      setSellSubmitting(false);
    }
  }

  const headerActions = resolved ? (
    <>
      <Button variant="outline" size="sm" icon={TrendingUp} to={`/market?commodity=${encodeURIComponent(resolved.commodity.name)}&variety=${encodeURIComponent(resolved.variety)}${resolved.market ? `&market=${encodeURIComponent(resolved.market)}` : ''}`}>
        Market prices
      </Button>
      <Button variant="primary" size="sm" icon={Calculator} to={`/profit-calculator?commodity=${encodeURIComponent(resolved.commodity.name)}&variety=${encodeURIComponent(resolved.variety)}${sellMarket ? `&market=${encodeURIComponent(sellMarket)}` : ''}`}>
        Profit calculator
      </Button>
    </>
  ) : null;

  const origin = compare?.origin || null;
  const best = compare?.best_market || null;
  const markets = compare?.markets || [];
  const focused = markets.find((m) => m.market === focusedMarket) || null;

  const mapMarkers = useMemo(() => {
    const list = [];
    if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lon)) {
      list.push({ id: 'origin', position: [origin.lat, origin.lon], variant: 'origin' });
    }
    markets.forEach((m) => {
      if (Number.isFinite(m.latitude) && Number.isFinite(m.longitude)) {
        list.push({
          id: m.market,
          position: [m.latitude, m.longitude],
          variant: m.rank === 1 ? 'best' : '',
          onClick: () => setFocusedMarket(m.market),
        });
      }
    });
    return list;
  }, [origin, markets]);

  const mapCenter = origin && Number.isFinite(origin.lat)
    ? [origin.lat, origin.lon]
    : (best && markets[0] ? [markets[0].latitude, markets[0].longitude] : [22.9734, 78.6569]);

  return (
    <div className="container-page space-y-6 py-7 sm:py-9">
      <PageHeader
        eyebrow="Market comparison & selling check"
        icon={ArrowLeftRight}
        title="Where should you sell — and is now the time?"
        description="Compare net realisation across mandis after distance, transport, loading and market charges using your saved farm location. Then weigh price momentum, forecast, arrivals and seasonality to see whether to sell now, hold, or sell in parts."
        actions={headerActions}
      />

      {filtersLoading && !filters && <LoadingState label="Loading commodities and market options…" rows={5} />}

      {filtersError && !filters && (
        <ErrorState
          title="Could not load market filters"
          message={filtersError.message || 'The server did not respond. Check that the backend is running and try again.'}
          onRetry={reloadFilters}
        />
      )}

      {filters && (cropsLoading || !resolved) && <LoadingState label="Preparing your market comparison…" rows={4} />}

      {filters && !cropsLoading && resolved && (() => {
        const { commodity, variety, market, state, district, tab, myCommodity } = resolved;
        const compareQs = `commodity=${encodeURIComponent(commodity.name)}&variety=${encodeURIComponent(variety)}${market ? `&market=${encodeURIComponent(market)}` : ''}`;
        return (
          <>
            {/* Selection bar */}
            <Card tone="beige" className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Commodity" htmlFor="compare-commodity">
                  <Select id="compare-commodity" value={commodity.name} onChange={(e) => apply({ commodity: e.target.value })}>
                    {commodities.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                  </Select>
                </Field>
                <Field label="Variety" htmlFor="compare-variety">
                  <Select id="compare-variety" value={variety} onChange={(e) => apply({ variety: e.target.value })}>
                    {commodity.varieties.map((v) => <option key={v} value={v}>{v}</option>)}
                  </Select>
                </Field>
                <Field label="State filter (comparison)" htmlFor="compare-state" hint="Optional — limit the market list to one state.">
                  <Select id="compare-state" value={state} onChange={(e) => apply({ state: e.target.value })} placeholder="All states">
                    {allStates.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
                  </Select>
                </Field>
                <Field label="District filter (comparison)" htmlFor="compare-district" hint={state ? 'Optional — limit to one district.' : 'Choose a state first.'}>
                  <Select
                    id="compare-district"
                    value={district}
                    onChange={(e) => apply({ district: e.target.value })}
                    placeholder="All districts"
                    disabled={!state}
                  >
                    {(selectedStateObj?.districts || []).map((d) => <option key={d} value={d}>{d}</option>)}
                  </Select>
                </Field>
              </div>
              <div className="flex flex-col gap-2 border-t border-coffee-200/60 pt-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Viewing</span>
                  <Badge tone="coffee" size="sm">{commodity.name}</Badge>
                  <Badge tone="sand" size="sm">{variety}</Badge>
                  {!resolved.myCommodity || myCommodity?.name === commodity.name ? null : (
                    <span className="text-xs text-ink-soft">Your crop maps to {myCommodity.name}.</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                  <span className="hidden sm:inline">More tools:</span>
                  <Button size="xs" variant="outline" icon={TrendingUp} to={`/market?${compareQs}`}>Market prices</Button>
                  <Button size="xs" variant="outline" icon={Calculator} to={`/profit-calculator?${compareQs}`}>Profit calculator</Button>
                </div>
              </div>
            </Card>

            <Tabs tabs={TABS} value={tab} onChange={(next) => apply({ tab: next })} />

            {/* ============================== COMPARE TAB ============================== */}
            {tab === 'compare' && (
              <div className="space-y-5">
                {/* Assumptions / inputs */}
                <Card tone="white" className="space-y-4">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="eyebrow">Your selling assumptions</p>
                      <h2 className="mt-0.5 font-display text-lg font-semibold text-coffee">Compare net realisation for your quantity</h2>
                      <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-ink-soft">
                        Defaults come from the server&apos;s standard assumptions. Change them to match your own transport and mandi charges — the comparison updates only when you press the button.
                      </p>
                    </div>
                    <Badge tone="neutral" size="sm" icon={SlidersHorizontal}>{state || district ? 'Filtered markets' : 'All tracked markets'}</Badge>
                  </div>
                  <form onSubmit={submitAssumptions} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" noValidate>
                    <Field label="Quantity to sell (quintals)" htmlFor="cmp-qty" error={formErrors.quantity} hint="1 quintal = 100 kg." required>
                      <Input
                        id="cmp-qty"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={form.quantity}
                        onChange={(e) => { setForm((f) => ({ ...f, quantity: e.target.value })); setFormErrors((er) => ({ ...er, quantity: undefined })); }}
                        invalid={Boolean(formErrors.quantity)}
                      />
                    </Field>
                    <Field label="Transport rate (₹ / quintal / km)" htmlFor="cmp-rate" error={formErrors.rate} hint="Applied over straight-line distance.">
                      <Input
                        id="cmp-rate"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={form.rate}
                        onChange={(e) => { setForm((f) => ({ ...f, rate: e.target.value })); setFormErrors((er) => ({ ...er, rate: undefined })); }}
                        invalid={Boolean(formErrors.rate)}
                      />
                    </Field>
                    <Field label="Loading / unloading (₹ / quintal)" htmlFor="cmp-loading" error={formErrors.loading} hint="Labour and loading at both ends.">
                      <Input
                        id="cmp-loading"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={form.loading}
                        onChange={(e) => { setForm((f) => ({ ...f, loading: e.target.value })); setFormErrors((er) => ({ ...er, loading: undefined })); }}
                        invalid={Boolean(formErrors.loading)}
                      />
                    </Field>
                    <Field label="Market charge (% of gross)" htmlFor="cmp-charge" error={formErrors.charge} hint="Mandi commission / cess as % of gross value.">
                      <Input
                        id="cmp-charge"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max="100"
                        step="any"
                        value={form.charge}
                        onChange={(e) => { setForm((f) => ({ ...f, charge: e.target.value })); setFormErrors((er) => ({ ...er, charge: undefined })); }}
                        invalid={Boolean(formErrors.charge)}
                      />
                    </Field>
                    <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4">
                      <Button type="submit" icon={RefreshCw} loading={compareLoading}>Update comparison</Button>
                      <Button type="button" variant="ghost" onClick={resetAssumptions} disabled={compareLoading}>Reset to standard assumptions</Button>
                      <span className="text-xs leading-relaxed text-ink-soft">
                        Distance is measured from {origin?.label ? <span className="font-medium text-coffee">{origin.label}</span> : 'your saved farm location'}.
                      </span>
                    </div>
                  </form>
                </Card>

                {compareLoading && !compare && <LoadingState label="Scoring markets by net realisation…" rows={6} />}

                {compareError && !compare && (
                  <ErrorState
                    title="Could not compare markets"
                    message={compareError.message || 'The server did not respond. Check that the backend is running and try again.'}
                    onRetry={reloadCompare}
                  />
                )}

                {compare && (
                  <>
                    {compareError && (
                      <InfoNote tone="warning" title="The latest comparison request failed">
                        {compareError.message || 'Try refreshing.'} Showing the last comparison that loaded.
                      </InfoNote>
                    )}

                    {markets.length === 0 ? (
                      <Card tone="white">
                        <EmptyState
                          icon={Scale}
                          title="No market prices match these filters"
                          message={compare.message || `No stored observations were found for ${commodity.name}${variety ? ` (${variety})` : ''}${state ? ` in ${state}` : ''}${district ? `, ${district}` : ''}. Try a wider state filter or another variety.`}
                          action={(state || district) ? (
                            <Button size="sm" variant="outline" onClick={() => apply({ state: '', district: '' })}>Clear location filters</Button>
                          ) : undefined}
                        />
                      </Card>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <DataBadge
                            isDemo={Boolean(compare.is_demo)}
                            source={compare.source}
                            labels={{ demo: 'Demonstration market dataset (simulated)', live: 'Live market data' }}
                          />
                          <Badge tone="neutral" size="sm" icon={CalendarDays}>Prices as of {dateShort(compare.price_date)}</Badge>
                          <Badge tone="white" size="sm" icon={Package}>{num(compare.assumptions?.quantity_quintals, 1)} q compared</Badge>
                          <Badge tone="white" size="sm">{markets.length} market{markets.length === 1 ? '' : 's'}</Badge>
                        </div>

                        {compare.is_demo && (
                          <InfoNote tone="warning" title="Comparison based on demonstration prices">
                            These modal prices are simulated for the demo dataset, not live mandi rates. Treat the ranking as a worked example of how net realisation changes with distance and charges — confirm real rates locally before deciding where to sell.
                          </InfoNote>
                        )}

                        {/* Winner */}
                        {best && (
                          <Card tone="sand" className="relative overflow-hidden">
                            <Target className="pointer-events-none absolute -bottom-8 -right-4 h-40 w-40 text-coffee-300/25" aria-hidden="true" />
                            <div className="relative flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                              <div className="min-w-0">
                                <p className="eyebrow flex items-center gap-2"><Target className="h-3.5 w-3.5" aria-hidden="true" />Highest net realisation</p>
                                <h2 className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-coffee sm:text-3xl">
                                  {best.market}{best.state ? `, ${best.state}` : ''}
                                </h2>
                                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
                                  Modal price <span className="font-medium text-coffee">{inr(best.modal_price)}/q</span>, bringing about{' '}
                                  <span className="font-semibold text-coffee">{inr(best.net_per_quintal)}/q</span> after estimated selling costs. On{' '}
                                  {num(compare.assumptions?.quantity_quintals, 1)} quintals that is about <span className="font-semibold text-coffee">{inr(best.net_realization)}</span> in hand.
                                </p>
                                <div className="mt-4 flex flex-wrap gap-2">
                                  <Button
                                    size="sm"
                                    icon={Sparkles}
                                    onClick={() => {
                                      apply({ market: best.market, tab: 'selling' });
                                    }}
                                  >
                                    Run selling check for {best.market}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    icon={TrendingUp}
                                    to={`/market?commodity=${encodeURIComponent(commodity.name)}&variety=${encodeURIComponent(variety)}&market=${encodeURIComponent(best.market)}&tab=history`}
                                  >
                                    View price history
                                  </Button>
                                </div>
                              </div>
                              <div className="grid shrink-0 grid-cols-2 gap-3 sm:min-w-[300px]">
                                <MiniStat label="Net per quintal" value={`${inr(best.net_per_quintal)}/q`} hint={`vs ${inr(best.modal_price)}/q modal`} tone="white" />
                                <MiniStat
                                  label="Total net realisation"
                                  value={inr(best.net_realization)}
                                  hint={`for ${num(compare.assumptions?.quantity_quintals, 1)} quintals`}
                                  tone="white"
                                />
                              </div>
                            </div>
                          </Card>
                        )}

                        {/* KPI strip */}
                        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                          <StatCard
                            label="Markets compared"
                            value={num(markets.length, 0)}
                            hint={`${state || 'All states'}${district ? ` · ${district}` : ''} · spread of ${inr(compare.spread_best_vs_worst_net)} between top and bottom`}
                            icon={MapPin}
                            tone="white"
                          />
                          <StatCard
                            label="Extra net per quintal at #1"
                            value={`${inr(markets[0].net_per_quintal - markets[markets.length - 1].net_per_quintal)}/q`}
                            hint={markets.length > 1
                              ? `${markets[0].market} vs ${markets[markets.length - 1].market} after deductions`
                              : 'Only one market matched these filters'}
                            icon={Gauge}
                            tone="beige"
                          />
                          <StatCard
                            label="Distance to best market"
                            value={isNum(markets[0].distance_km) ? `${num(markets[0].distance_km, 0)} km` : '—'}
                            hint={markets[0].transport_included ? `Transport about ${inr(markets[0].transport_cost)} for this lot (straight-line estimate)` : 'Origin location unavailable — transport not included'}
                            icon={Truck}
                            tone="white"
                          />
                          <StatCard
                            label="Total deductions at #1"
                            value={inr(markets[0].total_deductions)}
                            hint={`Loading ${inr(markets[0].loading_cost)} + mandi charge ${inr(markets[0].market_charge)}${markets[0].transport_included ? ` + transport ${inr(markets[0].transport_cost)}` : ''}`}
                            icon={Wallet}
                            tone="beige"
                          />
                        </div>

                        {/* Chart */}
                        <Card tone="white" padded={false} className="overflow-hidden">
                          <div className="flex flex-col gap-3 border-b border-coffee-200/70 bg-cream-50/70 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
                            <PanelHeading
                              eyebrow="Net realisation by market"
                              title={`${commodity.name}${variety ? ` (${variety})` : ''} · per quintal after costs`}
                              description="Longer bars mean more money in hand per quintal after transport, loading and market charges. The best market is highlighted in moss; hover a bar for the modal price and distance."
                            />
                            <ChartLegend items={[{ label: 'Best net per quintal', color: '#5F6C3F', box: true }, { label: 'Other markets', color: '#8A6448', box: true }]} />
                          </div>
                          <div className="p-3 sm:p-5">
                            <CompareChart markets={markets} height={300} />
                          </div>
                        </Card>

                        {/* Ranked table */}
                        <Card tone="white" padded={false} className="overflow-hidden">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-coffee-200/70 bg-cream-50/70 px-5 py-4 sm:px-6">
                            <div>
                              <p className="eyebrow">Ranked by net realisation</p>
                              <h3 className="mt-0.5 font-display text-lg font-semibold text-coffee">Market-by-market breakdown</h3>
                            </div>
                            <Badge tone="neutral" size="sm">{num(compare.assumptions?.quantity_quintals, 1)} q · all amounts in ₹</Badge>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-[980px] text-left text-sm">
                              <thead className="bg-cream-50/70">
                                <tr className="border-b border-coffee-200/70 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                                  <th scope="col" className="px-5 py-3 sm:px-6">#</th>
                                  <th scope="col" className="px-4 py-3">Market</th>
                                  <th scope="col" className="px-4 py-3 text-right">Modal price</th>
                                  <th scope="col" className="px-4 py-3 text-right">Distance</th>
                                  <th scope="col" className="px-4 py-3 text-right">Transport</th>
                                  <th scope="col" className="px-4 py-3 text-right">Loading</th>
                                  <th scope="col" className="px-4 py-3 text-right">Mandi charge</th>
                                  <th scope="col" className="px-4 py-3 text-right">Total deductions</th>
                                  <th scope="col" className="px-4 py-3 text-right">Net realisation</th>
                                  <th scope="col" className="px-4 py-3 text-right">Net / q</th>
                                  <th scope="col" className="px-5 py-3 text-right sm:px-6">Net vs modal</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-coffee-100">
                                {markets.map((m) => (
                                  <tr key={m.market} className={`transition hover:bg-cream-50/70 ${m.rank === 1 ? 'bg-moss-50/40' : ''}`}>
                                    <td className="px-5 py-3 sm:px-6">
                                      <span className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${m.rank === 1 ? 'bg-moss text-white' : 'bg-cream-200 text-coffee-700'}`}>{m.rank}</span>
                                    </td>
                                    <td className="px-4 py-3">
                                      <p className="font-medium text-coffee">{m.market}</p>
                                      <p className="mt-0.5 text-[11.5px] text-ink-soft">{m.district}, {m.state}</p>
                                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                        <TrendBadge trend={m.trend} tone={m.tone} trendKey={m.trend_key} />
                                        <ChangeValue value={m.change_pct} digits={2} className="text-[11.5px]" />
                                        {m.rank === 1 && <Badge tone="moss" size="sm">Best net</Badge>}
                                      </div>
                                    </td>
                                    <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-coffee">{inr(m.modal_price)}</td>
                                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-ink-soft">{isNum(m.distance_km) ? `${num(m.distance_km, 0)} km` : '—'}</td>
                                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-ink-soft">{m.transport_included ? inr(m.transport_cost) : 'Not included'}</td>
                                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-ink-soft">{inr(m.loading_cost)}</td>
                                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-ink-soft">{inr(m.market_charge)}</td>
                                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-ink-soft">−{inr(m.total_deductions)}</td>
                                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-coffee">{inr(m.net_realization)}</td>
                                    <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-coffee">{inr(m.net_per_quintal)}</td>
                                    <td className="whitespace-nowrap px-5 py-3 text-right tabular-nums sm:px-6">
                                      <span className={m.net_vs_modal_pct != null && m.net_vs_modal_pct < 0 ? 'font-medium text-clay-700' : 'font-medium text-coffee'}>
                                        {m.net_vs_modal_pct != null ? `${pct(m.net_vs_modal_pct, 2)}` : '—'}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <p className="border-t border-coffee-100 px-5 py-3.5 text-[11.5px] leading-relaxed text-ink-soft sm:px-6">
                            Transport = straight-line distance × rate × quantity. Loading = loading cost × quantity. Mandi charge = modal value × charge %. Net realisation = gross value − transport − loading − mandi charge. Rows with an unknown distance exclude transport.
                          </p>
                        </Card>

                        {/* Origin + map */}
                        <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
                          <Card tone="beige" className="space-y-4">
                            <div className="flex items-start gap-3">
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white text-coffee-500 shadow-soft"><Crosshair className="h-5 w-5" aria-hidden="true" /></span>
                              <div className="min-w-0">
                                <p className="eyebrow">Origin for distance</p>
                                <h3 className="mt-0.5 font-display text-lg font-semibold text-coffee">{origin?.label || 'Origin location not available'}</h3>
                              </div>
                            </div>
                            {origin ? (
                              <>
                                <dl className="rounded-2xl border border-coffee-200/70 bg-white/80 px-4 py-2.5">
                                  <Detail label="Latitude, longitude" value={`${num(origin.lat, 4)}, ${num(origin.lon, 4)}`} mono />
                                  <Detail label="Precision" value={origin.precision === 'farm_coordinates' ? 'Saved farm coordinates' : origin.precision === 'custom' ? 'Custom pin' : 'Approximate (state centroid)'} />
                                </dl>
                                <p className="text-xs leading-relaxed text-ink-soft">{origin.precision_note}</p>
                                {compare.origin?.precision !== 'farm_coordinates' && (
                                  <InfoNote tone="note" title="Improve distance accuracy">
                                    Save your farm&apos;s latitude and longitude in <span className="font-medium text-coffee">Farm Profile</span> so distances and transport costs use your actual field location.
                                  </InfoNote>
                                )}
                              </>
                            ) : (
                              <InfoNote tone="warning" title="Distance and transport are not included">
                                No origin location was available for this comparison, so markets are ranked before transport. Save your farm location to include transport costs.
                              </InfoNote>
                            )}
                            <dl className="rounded-2xl border border-coffee-200/70 bg-white/80 px-4 py-2.5">
                              <Detail label="Distance method" value={compare.assumptions?.distance_method || 'Straight-line (haversine)'} />
                              <Detail label="Transport rate" value={`${inr(compare.assumptions?.transport_rate_per_quintal_per_km, { decimals: 2 })} / q / km`} mono />
                              <Detail label="Loading cost" value={`${inr(compare.assumptions?.loading_cost_per_quintal, { decimals: 2 })} / q`} mono />
                              <Detail label="Market charge" value={`${num(compare.assumptions?.market_charge_pct, 2)}% of gross`} mono />
                              <Detail label="Quantity" value={`${num(compare.assumptions?.quantity_quintals, 2)} quintals`} mono />
                            </dl>
                            <p className="text-xs leading-relaxed text-ink-soft">
                              Straight-line distance understates road distance. Use it as a consistent comparison across mandis, then check actual road distance and freight quotes before sending produce.
                            </p>
                          </Card>

                          <Card tone="white" padded={false} className="overflow-hidden">
                            <div className="flex flex-col gap-2 border-b border-coffee-200/70 bg-cream-50/70 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
                              <PanelHeading
                                eyebrow="Map"
                                title="Your farm and the compared mandis"
                                description="Clay pin: your origin. Moss pin: the market with the highest net realisation. Other pins: the remaining compared markets. Tap a pin to see its numbers below the map."
                              />
                            </div>
                            <div className="p-3 sm:p-4">
                              <LeafletMap center={mapCenter} zoom={6} markers={mapMarkers} height={300} />
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-coffee-100 px-5 py-3 text-[11.5px] text-ink-soft sm:px-6">
                              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-clay" aria-hidden="true" />Your farm</span>
                              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-moss" aria-hidden="true" />Best net market</span>
                              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-coffee" aria-hidden="true" />Other markets</span>
                              <span className="ml-auto">Map tiles © OpenStreetMap contributors</span>
                            </div>
                            {focused && (
                              <div className="animate-rise border-t border-coffee-100 bg-cream-50/70 px-5 py-4 sm:px-6">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div>
                                    <p className="font-display text-sm font-semibold text-coffee">{focused.market}, {focused.state} · rank #{focused.rank}</p>
                                    <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">
                                      Modal {inr(focused.modal_price)}/q · distance {isNum(focused.distance_km) ? `${num(focused.distance_km, 1)} km` : 'unknown'} · net {inr(focused.net_per_quintal)}/q · {inr(focused.net_realization)} total
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <Button size="xs" variant="outline" icon={Sparkles} onClick={() => apply({ market: focused.market, tab: 'selling' })}>Selling check</Button>
                                    <button type="button" onClick={() => setFocusedMarket('')} className="rounded-full px-2.5 py-1 text-[11px] font-medium text-ink-soft transition hover:bg-white hover:text-coffee">Clear</button>
                                  </div>
                                </div>
                              </div>
                            )}
                          </Card>
                        </div>

                        {/* Notes & assumptions */}
                        <Card tone="beige" className="space-y-3">
                          <PanelHeading eyebrow="How to read this comparison" title="Assumptions and limitations" />
                          <BulletList items={[
                            ...(compare.notes || []).map(String),
                            'Rates and charges change by trader, load size, quality and season — these are planning assumptions, not quotes.',
                            'Net realisation does not include your cultivation cost; take the net per quintal into the Profit Calculator to see actual margin.',
                          ]} tone="ochre" />
                          <p className="rounded-2xl border border-coffee-200/70 bg-white/80 px-4 py-3 text-xs leading-relaxed text-ink-soft">
                            <span className="font-medium text-coffee">Formula: </span>
                            net realisation = (modal price × quantity) − (distance × transport rate × quantity) − (loading cost × quantity) − (modal value × market charge %). Ranks are assigned by the highest net realisation.
                          </p>
                        </Card>

                        <Disclaimer title="Market comparison disclaimer">
                          {compare.disclaimer || 'Net realisation is an estimate based on stored modal prices and your cost assumptions. Actual prices, deductions and transport charges at the mandi may differ. Confirm rates and charges locally before transporting produce.'}
                        </Disclaimer>
                      </>
                    )}
                  </>
                )}

                {!applied && <LoadingState label="Preparing the comparison…" rows={3} />}
              </div>
            )}

            {/* ============================== SELLING TAB ============================== */}
            {tab === 'selling' && (() => {
              const r = sellResult;
              const actionTone = r ? (ACTION_TONES[r.action?.code] || 'sand') : 'sand';
              return (
                <div className="space-y-5">
                  <InfoNote tone="note" title="Decision support, not a guarantee">
                    This check combines stored price history, arrivals, seasonality and a statistical forecast into a transparent score. It does not know your storage costs, quality or local buyer demand — use it as one input, then confirm current rates at the mandi.
                  </InfoNote>

                  <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] xl:grid-cols-[400px_minmax(0,1fr)]">
                    {/* Input form */}
                    <div className="space-y-4">
                      <Card tone="beige">
                        <PanelHeading
                          eyebrow="Selling check"
                          title="Your produce and situation"
                          description="Tell us what you plan to sell, where, and whether timing is flexible. The check runs on the latest stored prices."
                        />
                        <form onSubmit={runSelling} className="mt-5 space-y-4" noValidate>
                          <Field label="Market to sell at" htmlFor="sell-market" hint={sellMarketFallback ? `No market was chosen above, so ${sellMarket} (the first tracked market for ${commodity.name}) is used.` : 'Change the market here or in the selection bar.'}>
                            <Select
                              id="sell-market"
                              value={sellMarket}
                              onChange={(e) => apply({ market: e.target.value })}
                              disabled={sellSubmitting}
                            >
                              {commodity.markets.map((m) => <option key={m} value={m}>{m}</option>)}
                            </Select>
                          </Field>

                          <Field label="Quantity to sell (quintals)" htmlFor="sell-qty" error={sellErrors.quantity} hint="1 quintal = 100 kg." required>
                            <Input
                              id="sell-qty"
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="any"
                              value={sellForm.quantity}
                              onChange={(e) => updateSell('quantity', e.target.value)}
                              invalid={Boolean(sellErrors.quantity)}
                              disabled={sellSubmitting}
                            />
                          </Field>

                          <Field label="Timing flexibility" htmlFor="sell-urgency">
                            <div id="sell-urgency">
                              <Segmented
                                full
                                options={URGENCY_OPTIONS}
                                value={sellForm.urgency}
                                onChange={(v) => updateSell('urgency', v)}
                              />
                            </div>
                            <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
                              {sellForm.urgency === 'need_cash_now'
                                ? 'Choosing “Need cash now” makes the recommendation prioritise your cash need over market timing.'
                                : 'Choosing “Flexible” lets the market signals decide whether to sell, hold or stagger.'}
                            </p>
                          </Field>

                          <Field
                            label="Your breakeven price (₹ / quintal)"
                            htmlFor="sell-breakeven"
                            error={sellErrors.breakeven}
                            hint="Optional. Your cost per quintal — the price below which selling would mean a loss. Leave blank if unsure; the Profit Calculator can estimate it."
                          >
                            <Input
                              id="sell-breakeven"
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="any"
                              placeholder="e.g. 5200"
                              value={sellForm.breakeven}
                              onChange={(e) => updateSell('breakeven', e.target.value)}
                              invalid={Boolean(sellErrors.breakeven)}
                              disabled={sellSubmitting}
                            />
                          </Field>

                          <Field
                            label="Forecast horizon to consider (days)"
                            htmlFor="sell-horizon"
                            error={sellErrors.horizon}
                            hint="Optional, 1–30 days. Leave blank to use the default 14-day forecast."
                          >
                            <Input
                              id="sell-horizon"
                              type="number"
                              inputMode="numeric"
                              min="1"
                              max="30"
                              step="1"
                              placeholder="14"
                              value={sellForm.horizon}
                              onChange={(e) => updateSell('horizon', e.target.value)}
                              invalid={Boolean(sellErrors.horizon)}
                              disabled={sellSubmitting}
                            />
                          </Field>

                          {sellError && (
                            <InfoNote tone="danger" title="Could not run the selling check">
                              {sellError}
                            </InfoNote>
                          )}

                          <div className="flex flex-wrap items-center gap-2">
                            <Button type="submit" icon={Sparkles} loading={sellSubmitting} disabled={!sellMarket}>
                              {sellSubmitting ? 'Weighing the signals…' : 'Run selling check'}
                            </Button>
                            {r && !sellSubmitting && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                icon={RefreshCw}
                                onClick={() => {
                                  setSellResult(null);
                                  setSellError('');
                                }}
                              >
                                Clear result
                              </Button>
                            )}
                          </div>
                        </form>
                      </Card>

                      <InfoNote tone="note" title="What the score looks at">
                        Six weighted signals are checked: 7-day and 30-day price momentum, the {sellForm.horizon ? `${sellForm.horizon}-day` : '14-day'} price forecast, week-on-week market arrivals, the seasonal price pattern for this month, and today&apos;s price versus its 30-day average — plus your breakeven if entered. Positive points lean towards selling; negative points lean towards holding.
                      </InfoNote>
                    </div>

                    {/* Result */}
                    <div className="space-y-5">
                      {!r && (
                        <Card tone="white">
                          <EmptyState
                            icon={Sparkles}
                            title={sellSubmitting ? 'Weighing the market signals…' : 'Your selling check will appear here'}
                            message={sellSubmitting
                              ? 'Reading latest prices, arrivals, seasonality and the statistical forecast for this commodity.'
                              : 'Enter your quantity and timing flexibility, then press “Run selling check” to see whether the signals lean towards selling now, holding, or selling in parts — with the reasons spelled out.'}
                          />
                        </Card>
                      )}

                      {r && (
                        <>
                          {/* Recommendation hero */}
                          <Card tone="sand" className="relative overflow-hidden">
                            <Target className="pointer-events-none absolute -bottom-10 -right-4 h-48 w-48 text-coffee-300/20" aria-hidden="true" />
                            <div className="relative flex flex-col gap-6 xl:flex-row xl:items-start xl:justify-between">
                              <div className="min-w-0">
                                <p className="eyebrow flex items-center gap-2"><Sparkles className="h-3.5 w-3.5" aria-hidden="true" />Selling check · {r.commodity}{r.variety ? ` (${r.variety})` : ''} at {r.market}</p>
                                <h2 className="mt-1.5 font-display text-2xl font-semibold leading-tight tracking-tight text-coffee sm:text-[28px]">{r.action?.label}</h2>
                                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">{r.action?.summary}</p>
                                <div className="mt-4 flex flex-wrap items-center gap-2">
                                  <Badge tone={actionTone === 'clay' ? 'clay' : actionTone} size="sm" dot>Recommendation</Badge>
                                  <Badge tone="white" size="sm" icon={ShieldCheck}>Confidence: {r.action?.confidence || '—'}</Badge>
                                  <Badge tone="white" size="sm" icon={Clock3}>{r.urgency === 'need_cash_now' ? 'Need cash now' : 'Flexible on timing'}</Badge>
                                  <Badge tone="neutral" size="sm" icon={Package}>{num(r.quantity_quintals, 2)} q</Badge>
                                  <DataBadge isDemo={Boolean(r.market_context?.is_demo)} source={r.market_context?.source} labels={{ demo: 'Demo prices', live: 'Live prices' }} />
                                </div>
                                {r.action?.confidence_note && (
                                  <p className="mt-3 text-xs leading-relaxed text-ink-soft">{r.action.confidence_note}</p>
                                )}
                              </div>

                              <div className="w-full shrink-0 rounded-2xl border border-coffee-300/60 bg-white/80 p-4 sm:w-auto sm:min-w-[230px]">
                                <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Weighted score</p>
                                <p className={`stat-number mt-1 text-4xl leading-none ${r.score > 0 ? 'text-moss-700' : r.score < 0 ? 'text-ochre-700' : 'text-coffee'}`}>{signed(r.score, 2)}</p>
                                <div className="mt-3 space-y-1.5 text-[11.5px] text-ink-soft">
                                  <div className="flex items-center justify-between gap-3"><span>Sell-side weight</span><span className="font-medium tabular-nums text-coffee">{num(r.score_scale?.sell_weight, 2)}</span></div>
                                  <div className="flex items-center justify-between gap-3"><span>Hold-side weight</span><span className="font-medium tabular-nums text-coffee">{num(r.score_scale?.hold_weight, 2)}</span></div>
                                  <div className="flex items-center justify-between gap-3"><span>Max possible</span><span className="font-medium tabular-nums text-coffee">{num(r.score_scale?.max_possible, 2)}</span></div>
                                </div>
                                <p className="mt-3 border-t border-coffee-200/70 pt-2.5 text-[11px] leading-relaxed text-ink-soft">{r.score_scale?.thresholds}</p>
                              </div>
                            </div>
                          </Card>

                          {/* Warnings */}
                          {(r.warnings || []).length > 0 && (
                            <div className="space-y-2.5">
                              {r.warnings.map((w, i) => (
                                <InfoNote key={i} tone="warning" title="Things to keep in mind">{w}</InfoNote>
                              ))}
                            </div>
                          )}

                          {/* Signals */}
                          <Card tone="white">
                            <PanelHeading
                              eyebrow="Why this recommendation"
                              title="Signals weighed in this check"
                              description="Each factor has a weight. A sell signal adds points, a hold signal subtracts them, and neutral signals leave the score unchanged. Read the reasoning, not just the headline."
                              right={(
                                <>
                                  <Badge tone="moss" size="sm" dot>Hold-side weight {num(r.score_scale?.hold_weight, 2)}</Badge>
                                  <Badge tone="ochre" size="sm" dot>Sell-side weight {num(r.score_scale?.sell_weight, 2)}</Badge>
                                </>
                              )}
                            />
                            <ol className="mt-5 space-y-3">
                              {(r.signals || []).map((s, i) => <SignalRow key={s.key || i} signal={s} index={i} />)}
                            </ol>
                          </Card>

                          {/* Market contexts */}
                          <div className="grid gap-4 md:grid-cols-2">
                            {/* Price context */}
                            <Card tone="beige" className="space-y-4">
                              <PanelHeading eyebrow="Price context" title={`${r.market} · ${dateShort(r.market_context?.price_date)}`} />
                              <div className="flex flex-wrap items-end justify-between gap-3">
                                <div>
                                  <p className="stat-number text-[30px] leading-none">{inr(r.market_context?.modal_price)}<span className="ml-1 font-sans text-sm font-medium text-ink-soft">/q</span></p>
                                  <p className="mt-1 text-xs text-ink-soft">Daily change {inr(r.market_context?.daily_change_abs, { decimals: 1 })}/q</p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <TrendBadge trend={r.market_context?.daily_trend?.label} tone={r.market_context?.daily_trend?.tone} trendKey={r.market_context?.daily_trend?.key} />
                                  <ChangeValue value={r.market_context?.daily_change_pct} digits={2} />
                                </div>
                              </div>
                              <div className="grid grid-cols-2 gap-3">
                                <MiniStat label="7-day change" value={<ChangeValue value={r.market_context?.change_7d_pct} digits={2} />} hint="Compared with 7 days earlier" tone="white" />
                                <MiniStat label="30-day change" value={<ChangeValue value={r.market_context?.change_30d_pct} digits={2} />} hint="Compared with 30 days earlier" tone="white" />
                                <MiniStat label="30-day average" value={`${inr(r.market_context?.avg_30d_price)}/q`} hint={`Today is ${isNum(r.market_context?.vs_30d_avg_pct) ? pct(r.market_context.vs_30d_avg_pct, 2) : '—'} versus this average`} tone="white" />
                                <MiniStat label="History stored" value={`${num(r.market_context?.history_points, 0)} days`} hint={r.market_context?.history_from ? `From ${dateShort(r.market_context.history_from)}` : 'Price history used'} tone="white" />
                              </div>
                            </Card>

                            {/* Forecast context */}
                            <Card tone="beige" className="space-y-4">
                              <PanelHeading
                                eyebrow="Forecast context"
                                title={r.forecast_context?.available ? `Next ${r.forecast_context.horizon_days} days · statistical estimate` : 'Price forecast unavailable'}
                                right={r.forecast_context?.available ? <Badge tone="neutral" size="sm">{r.forecast_context.direction}</Badge> : null}
                              />
                              {r.forecast_context?.available ? (
                                <>
                                  <div className="flex flex-wrap items-end justify-between gap-3">
                                    <div>
                                      <p className="stat-number text-[30px] leading-none">{inr(r.forecast_context.expected_price_end)}<span className="ml-1 font-sans text-sm font-medium text-ink-soft">/q</span></p>
                                      <p className="mt-1 text-xs text-ink-soft">Expected modal price on day {r.forecast_context.horizon_days} · <ChangeValue value={r.forecast_context.expected_change_pct} digits={2} /></p>
                                    </div>
                                    <Badge tone={(String(r.forecast_context.reliability || '').toLowerCase().includes('high') ? 'moss' : String(r.forecast_context.reliability || '').toLowerCase().includes('moderate') ? 'ochre' : 'clay')} size="sm">
                                      {r.forecast_context.reliability || '—'} reliability
                                    </Badge>
                                  </div>
                                  <div className="grid grid-cols-2 gap-3">
                                    <MiniStat label="80% prediction band" value={`${inr(r.forecast_context.interval_low_end)} – ${inr(r.forecast_context.interval_high_end)}`} hint="Likely range on the final day" tone="white" />
                                    <MiniStat label="Typical forecast error" value={`${num(r.forecast_context.mape_pct, 2)}%`} hint="MAPE on a chronological holdout test" tone="white" />
                                  </div>
                                  <p className="text-[11.5px] leading-relaxed text-ink-soft">
                                    Model: {r.forecast_context.model_name || 'Gradient boosting'} · last actual {dateShort(r.forecast_context.last_actual_date)}{r.forecast_context.is_demo ? ' · fitted to demonstration data' : ''}. Forecasts are estimates and can be wrong.
                                  </p>
                                </>
                              ) : (
                                <InfoNote tone="note" title="No forecast was available for this selection">
                                  {r.forecast_context?.reason || 'There is not enough stored price history to fit the forecast model for this commodity, variety and market. The check therefore leans on momentum, arrivals and seasonality only.'}
                                </InfoNote>
                              )}
                            </Card>

                            {/* Arrivals context */}
                            <Card tone="beige" className="space-y-4">
                              <PanelHeading eyebrow="Supply context" title="Market arrivals (week on week)" />
                              {r.arrivals_context?.available ? (
                                <>
                                  <div className="flex flex-wrap items-end justify-between gap-3">
                                    <div>
                                      <p className="stat-number text-[30px] leading-none">{num(r.arrivals_context.avg_last_7_days, 1)}<span className="ml-1 font-sans text-sm font-medium text-ink-soft">q / day</span></p>
                                      <p className="mt-1 text-xs text-ink-soft">Average daily arrivals over the last 7 days · {r.arrivals_context.scope || r.market}</p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <TrendBadge trend={r.arrivals_context.trend?.label} tone={r.arrivals_context.trend?.tone} trendKey={r.arrivals_context.trend?.key} />
                                      <ChangeValue value={r.arrivals_context.week_over_week_pct} digits={1} />
                                    </div>
                                  </div>
                                  <div className="grid grid-cols-2 gap-3">
                                    <MiniStat label="Latest day arrivals" value={`${num(r.arrivals_context.latest_quantity, 1)} q`} hint="Most recent arrival record" tone="white" />
                                    <MiniStat label="Usually heaviest month" value={r.arrivals_context.peak_month?.month_name || '—'} hint={r.arrivals_context.lean_month?.month_name ? `Leanest: ${r.arrivals_context.lean_month.month_name}` : 'Historical monthly pattern'} tone="white" />
                                  </div>
                                  <p className="text-[11.5px] leading-relaxed text-ink-soft">Heavier arrivals often soften prices; lean arrivals can support them. A single week can swing on festivals and transport.</p>
                                </>
                              ) : (
                                <InfoNote tone="note" title="No arrivals data for this selection">
                                  {r.arrivals_context?.reason || r.arrivals_context?.message || `No stored arrival records were found for ${r.commodity} near ${r.market}, so supply was left out of the score.`}
                                </InfoNote>
                              )}
                            </Card>

                            {/* Seasonality context */}
                            <Card tone="beige" className="space-y-4">
                              <PanelHeading eyebrow="Seasonal context" title={r.seasonality_context?.available ? `${r.seasonality_context.month} price pattern` : 'Seasonal pattern unavailable'} />
                              {r.seasonality_context?.available ? (
                                <>
                                  <div className="flex flex-wrap items-end justify-between gap-3">
                                    <div>
                                      <p className="stat-number text-[30px] leading-none">{num(r.seasonality_context.index, 2)}<span className="ml-1 font-sans text-sm font-medium text-ink-soft">× annual avg</span></p>
                                      <p className="mt-1 text-xs text-ink-soft">{r.seasonality_context.month} has averaged {inr(r.seasonality_context.avg_modal_price)}/q historically</p>
                                    </div>
                                    <Badge tone={r.seasonality_context.index > 1.03 ? 'moss' : r.seasonality_context.index < 0.97 ? 'clay' : 'neutral'} size="sm">
                                      {r.seasonality_context.index > 1.03 ? 'Seasonally strong' : r.seasonality_context.index < 0.97 ? 'Seasonally weak' : 'Near annual average'}
                                    </Badge>
                                  </div>
                                  <div className="grid grid-cols-2 gap-3">
                                    <MiniStat label="Historically strongest" value={`${r.seasonality_context.best_month?.month_name || '—'} · ${num(r.seasonality_context.best_month?.index, 2)}×`} hint={isNum(r.seasonality_context.best_month?.avg_modal_price) ? `Avg ${inr(r.seasonality_context.best_month.avg_modal_price)}/q` : 'Historical average'} tone="white" />
                                    <MiniStat label="Historically weakest" value={`${r.seasonality_context.lean_month?.month_name || '—'} · ${num(r.seasonality_context.lean_month?.index, 2)}×`} hint={isNum(r.seasonality_context.lean_month?.avg_modal_price) ? `Avg ${inr(r.seasonality_context.lean_month.avg_modal_price)}/q` : 'Historical average'} tone="white" />
                                  </div>
                                  <p className="text-[11.5px] leading-relaxed text-ink-soft">Index above 1.00 means this month usually pays above the annual average; below 1.00 means it is usually softer. Past seasonality does not guarantee this year.</p>
                                </>
                              ) : (
                                <InfoNote tone="note" title="No seasonal comparison for this selection">
                                  {r.seasonality_context?.reason || r.seasonality_context?.message || 'There is not enough stored price history for this month to compare with the annual pattern.'}
                                </InfoNote>
                              )}
                            </Card>
                          </div>

                          {/* Net realisation + breakeven + storage */}
                          <div className="grid gap-5 lg:grid-cols-2">
                            <Card tone="white">
                              <PanelHeading eyebrow="Money in hand" title="Estimated net realisation at the mandi" description="After transport from your farm, loading and standard market charges." />
                              <dl className="mt-4 divide-y divide-coffee-100">
                                <Detail label="Modal price at mandi" value={`${inr(r.net_realization?.price_per_quintal)}/q`} mono />
                                <Detail label="Distance from your farm" value={isNum(r.net_realization?.distance_km) ? `${num(r.net_realization.distance_km, 1)} km (straight-line)` : 'Not available'} mono />
                                <Detail label="Transport per quintal" value={`− ${inr(r.net_realization?.transport_per_quintal, { decimals: 2 })}/q`} mono />
                                <Detail label="Loading per quintal" value={`− ${inr(r.net_realization?.loading_per_quintal, { decimals: 2 })}/q`} mono />
                                <Detail label="Market charge per quintal" value={`− ${inr(r.net_realization?.market_charge_per_quintal, { decimals: 2 })}/q`} mono />
                                <Detail label="Estimated net per quintal" value={<span className="font-semibold text-coffee">{inr(r.net_realization?.net_per_quintal)}/q</span>} mono />
                                <Detail label={`On ${num(r.net_realization?.quantity_quintals, 2)} quintals`} value={<span className="font-semibold text-coffee">{inr(r.net_realization?.estimated_net_proceeds)}</span>} mono />
                              </dl>
                              <p className="mt-3 text-[11.5px] leading-relaxed text-ink-soft">
                                Uses the server&apos;s standard transport rate, loading cost and market charge ({r.net_realization?.assumptions || 'configured defaults'}). Use the Profit Calculator for custom rates and cultivation costs.
                              </p>
                            </Card>

                            <div className="space-y-5">
                              {r.breakeven ? (
                                <Card tone={r.breakeven.above_breakeven ? 'beige' : 'sand'}>
                                  <PanelHeading
                                    eyebrow="Your breakeven"
                                    title={r.breakeven.above_breakeven ? 'Selling now would be above your breakeven' : 'Selling now would be below your breakeven'}
                                    right={(
                                      <Badge tone={r.breakeven.above_breakeven ? 'moss' : 'clay'} size="sm" dot>
                                        {r.breakeven.above_breakeven ? 'Above breakeven' : 'Below breakeven'}
                                      </Badge>
                                    )}
                                  />
                                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                                    <MiniStat label="Your breakeven" value={`${inr(r.breakeven.breakeven_price_per_quintal)}/q`} tone="white" />
                                    <MiniStat label="Estimated net" value={`${inr(r.breakeven.estimated_net_realization_per_quintal)}/q`} tone="white" />
                                    <MiniStat
                                      label={r.breakeven.above_breakeven ? 'Margin per quintal' : 'Shortfall per quintal'}
                                      value={`${r.breakeven.above_breakeven ? '+' : '−'}${inr(Math.abs(r.breakeven.difference_per_quintal))}/q`}
                                      hint={`${r.breakeven.estimated_profit_on_quantity < 0 ? '≈ −' : '≈ +'}${inr(Math.abs(r.breakeven.estimated_profit_on_quantity))} on ${num(r.quantity_quintals, 2)} q`}
                                      tone="white"
                                    />
                                  </div>
                                  <p className="mt-3 text-xs leading-relaxed text-ink-soft">
                                    Breakeven is compared with today&apos;s net realisation at {r.market}. If you hold, storage cost, weight loss and spoilage reduce the price you eventually need.
                                  </p>
                                </Card>
                              ) : (
                                <Card tone="beige">
                                  <PanelHeading eyebrow="Your breakeven" title="Want to know if selling now covers your cost?" />
                                  <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                                    Enter your breakeven price in the form (or estimate it in the Profit Calculator) and run the check again. The score will then show whether today&apos;s net realisation is above or below what you need to recover.
                                  </p>
                                  <div className="mt-4">
                                    <Button size="sm" variant="outline" icon={Calculator} to={`/profit-calculator?commodity=${encodeURIComponent(commodity.name)}&variety=${encodeURIComponent(variety)}&market=${encodeURIComponent(sellMarket)}`}>
                                      Estimate cost &amp; breakeven
                                    </Button>
                                  </div>
                                </Card>
                              )}

                              {r.storage && (
                                <Card tone="white">
                                  <PanelHeading
                                    eyebrow="Can you wait?"
                                    title="Storage and shelf life"
                                    right={(
                                      <Badge tone={r.storage.perishable ? 'clay' : 'moss'} size="sm" dot>
                                        {r.storage.perishable ? 'Perishable' : 'Storable'}
                                      </Badge>
                                    )}
                                  />
                                  <p className="mt-2 text-sm leading-relaxed text-ink-soft">{r.storage.note}</p>
                                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                    <MiniStat label="Typical safe holding" value={`about ${num(r.storage.max_hold_days, 0)} days`} hint="With ordinary on-farm storage" tone="beige" />
                                    <MiniStat label="Perishability override" value={r.storage.perishability_override ? 'Applied' : 'Not needed'} hint={r.storage.perishability_override ? 'Spoilage risk changed the recommendation to selling in parts.' : 'The recommendation already respects shelf life.'} tone="beige" />
                                  </div>
                                </Card>
                              )}
                            </div>
                          </div>

                          {/* Next steps */}
                          {(r.next_steps || []).length > 0 && (
                            <Card tone="beige">
                              <PanelHeading eyebrow="What to do next" title="Practical steps for this recommendation" />
                              <div className="mt-4">
                                <BulletList items={r.next_steps} numbered />
                              </div>
                              <div className="mt-5 flex flex-wrap gap-2 border-t border-coffee-200/60 pt-4">
                                <Button size="sm" variant="outline" icon={ArrowLeftRight} to={`/compare?commodity=${encodeURIComponent(r.commodity)}&variety=${encodeURIComponent(r.variety || '')}&market=${encodeURIComponent(r.market)}`}>
                                  Compare nearby markets
                                </Button>
                                <Button size="sm" variant="outline" icon={Calculator} to={`/profit-calculator?commodity=${encodeURIComponent(r.commodity)}&variety=${encodeURIComponent(r.variety || '')}&market=${encodeURIComponent(r.market)}`}>
                                  Open profit calculator
                                </Button>
                                <Button size="sm" variant="outline" icon={TrendingUp} to={`/market?commodity=${encodeURIComponent(r.commodity)}&variety=${encodeURIComponent(r.variety || '')}&market=${encodeURIComponent(r.market)}&tab=forecast`}>
                                  Read the full price forecast
                                </Button>
                              </div>
                            </Card>
                          )}

                          <Disclaimer title="Selling check disclaimer">
                            {r.disclaimer || 'This selling check is decision support built from stored price data, arrival and seasonal patterns and standard assumptions. It is not financial or market advice and does not guarantee the price you will get. Always verify current mandi rates, quality requirements and local demand before selling.'}
                          </Disclaimer>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </>
        );
      })()}
    </div>
  );
}
