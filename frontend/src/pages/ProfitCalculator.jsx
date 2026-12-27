import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowRight, Calculator, IndianRupee, Package, Plus, RefreshCw, Scale, Sparkles, Sprout,
  Target, Trash2, TrendingDown, TrendingUp, Truck, Wallet,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useToast } from '../context/ToastContext';
import { apiDelete, apiPost } from '../services/api';
import {
  EXPENSE_CATEGORY_OPTIONS, dateShort, inr, isoDaysAgo, isNum, num, pct, signed, todayISO,
} from '../utils/format';
import { ChartLegend, ProfitSensitivityChart } from '../components/charts';
import {
  Badge, Button, Card, ConfirmDialog, DataBadge, Detail, Disclaimer, EmptyState, ErrorState, Field,
  InfoNote, Input, LoadingState, PageHeader, Segmented, Select, StatCard,
} from '../components/ui';
import { MiniStat, PanelHeading } from '../components/market/shared';

const PRICE_MODES = [
  { value: 'market', label: 'Mandi price' },
  { value: 'forecast', label: 'Forecast' },
  { value: 'manual', label: 'Enter price' },
];

function toNumber(text) {
  const t = String(text ?? '').trim();
  if (t === '') return NaN;
  return Number(t);
}

function isBlank(text) {
  return String(text ?? '').trim() === '';
}

function parseCostMode(value) {
  if (value === 'all') return { mode: 'all', farmerCropId: null };
  if (String(value).startsWith('crop:')) return { mode: 'crop', farmerCropId: Number(String(value).slice(5)) };
  return { mode: 'none', farmerCropId: null };
}

/* --------------------------------------------------------------------------------------------- */
/* Saved farm expenses manager (also feeds the calculator's cultivation cost)                    */
/* --------------------------------------------------------------------------------------------- */
function ExpensesPanel({ crops, data, loading, error, reload, onToast }) {
  const [form, setForm] = useState({ amount: '', category: 'Seeds', description: '', date: todayISO(), cropId: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
    setFormError('');
  }

  async function addExpense(e) {
    e.preventDefault();
    setFormError('');
    const errs = {};
    const amount = toNumber(form.amount);
    if (isBlank(form.amount) || !Number.isFinite(amount) || amount <= 0) errs.amount = 'Enter an amount greater than zero.';
    if (form.description.trim().length > 200) errs.description = 'Keep the description under 200 characters.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    const body = {
      amount,
      category: form.category || 'Other',
      description: form.description.trim(),
      expense_date: form.date || undefined,
    };
    if (form.cropId) body.farmer_crop_id = Number(form.cropId);
    setSaving(true);
    try {
      const res = await apiPost('/market/expenses', body);
      onToast(res?.message || 'Expense saved.');
      setForm((f) => ({ ...f, amount: '', description: '' }));
      reload();
    } catch (err) {
      setFormError(err?.message || 'Could not save the expense. Check the details and try again.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await apiDelete(`/market/expenses/${deleteTarget.id}`);
      onToast('Expense deleted.');
      setDeleteTarget(null);
      reload();
    } catch (err) {
      onToast(err?.message || 'Could not delete the expense.', 'error');
    } finally {
      setDeleting(false);
    }
  }

  const expenses = data?.expenses || [];
  const maxDate = todayISO();

  return (
    <Card tone="white" className="space-y-5">
      <PanelHeading
        eyebrow="Saved farm expenses"
        title="Your cultivation costs, in one place"
        description="Add the money you have spent on seeds, fertiliser, labour and other field operations. The profit calculator can use these saved expenses instead of a cost you type in."
        right={data ? <Badge tone="sand" size="sm">Total {inr(data.total)} · {num(data.count, 0)} entr{data.count === 1 ? 'y' : 'ies'}</Badge> : null}
      />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <form onSubmit={addExpense} noValidate className="space-y-4 rounded-2xl border border-coffee-200/70 bg-cream-50 p-4 sm:p-5">
          <p className="font-display text-sm font-semibold text-coffee">Add an expense</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Amount (₹)" htmlFor="exp-amount" error={errors.amount} required>
              <Input
                id="exp-amount"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                placeholder="e.g. 2500"
                value={form.amount}
                onChange={(e) => update('amount', e.target.value)}
                invalid={Boolean(errors.amount)}
                icon={IndianRupee}
              />
            </Field>
            <Field label="Category" htmlFor="exp-category">
              <Select id="exp-category" value={form.category} onChange={(e) => update('category', e.target.value)}>
                {EXPENSE_CATEGORY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </Field>
            <Field label="Date" htmlFor="exp-date">
              <Input id="exp-date" type="date" max={maxDate} value={form.date} onChange={(e) => update('date', e.target.value)} />
            </Field>
            <Field label="Link to crop" htmlFor="exp-crop" hint="Optional — helps crop-wise profit.">
              <Select id="exp-crop" value={form.cropId} onChange={(e) => update('cropId', e.target.value)} placeholder="General / whole farm">
                {(crops || []).map((c) => (
                  <option key={c.farmer_crop_id} value={c.farmer_crop_id}>{c.name}{c.status === 'active' ? '' : ' (past)'}</option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Description" htmlFor="exp-desc" error={errors.description} hint="What was bought or done, and for how much area (optional).">
            <Input
              id="exp-desc"
              type="text"
              maxLength={200}
              placeholder="e.g. Urea top dressing for 2 acres"
              value={form.description}
              onChange={(e) => update('description', e.target.value)}
              invalid={Boolean(errors.description)}
            />
          </Field>
          {formError && <InfoNote tone="danger" title="Expense not saved">{formError}</InfoNote>}
          <Button type="submit" icon={Plus} loading={saving}>Save expense</Button>
        </form>

        <div className="min-w-0">
          {loading && !data && <LoadingState label="Loading your saved expenses…" rows={4} />}
          {error && !data && (
            <ErrorState title="Could not load saved expenses" message={error.message || 'The server did not respond. Try again.'} onRetry={reload} compact />
          )}
          {data && expenses.length === 0 && (
            <EmptyState
              compact
              icon={Wallet}
              title="No saved expenses yet"
              message="Add your first expense on the left. Saved expenses can be included in the profit calculator to get a more honest margin."
            />
          )}
          {data && expenses.length > 0 && (
            <>
              {error && (
                <InfoNote tone="warning" title="The latest refresh failed" className="mb-3">
                  {error.message} Showing the last loaded list.
                </InfoNote>
              )}
              <div className="space-y-2">
                {expenses.map((ex) => {
                  const crop = (crops || []).find((c) => c.farmer_crop_id === ex.farmer_crop_id);
                  return (
                    <div key={ex.id} className="flex items-start justify-between gap-3 rounded-2xl border border-coffee-200/70 bg-white px-4 py-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-display text-sm font-semibold text-coffee">{ex.category}</p>
                          <Badge tone="neutral" size="sm">{dateShort(ex.expense_date)}</Badge>
                          {crop ? <Badge tone="sand" size="sm">{crop.name}</Badge> : <Badge tone="white" size="sm">Whole farm</Badge>}
                        </div>
                        {ex.description && <p className="mt-1 text-xs leading-relaxed text-ink-soft">{ex.description}</p>}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="stat-number text-[15px] tabular-nums">{inr(ex.amount)}</span>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(ex)}
                          className="rounded-full p-2 text-ink-soft transition hover:bg-clay-50 hover:text-clay-700"
                          aria-label={`Delete ${ex.category} expense of ${inr(ex.amount)}`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {(data.by_category || []).length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {data.by_category.map((c) => (
                    <Badge key={c.category} tone="white" size="sm">{c.category}: {inr(c.amount)}</Badge>
                  ))}
                </div>
              )}
              <p className="mt-3 text-[11.5px] leading-relaxed text-ink-soft">
                These are the actual costs you recorded for this account, not estimates. Deleting an expense removes it from all cost totals.
              </p>
            </>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => { if (!deleting) setDeleteTarget(null); }}
        onConfirm={confirmDelete}
        title="Delete this saved expense?"
        message={deleteTarget ? `${deleteTarget.category} — ${inr(deleteTarget.amount)}${deleteTarget.description ? ` (${deleteTarget.description})` : ''} will be removed permanently from your farm records.` : ''}
        confirmLabel="Delete expense"
        cancelLabel="Keep it"
        tone="danger"
        icon={Trash2}
        loading={deleting}
      />
    </Card>
  );
}

export default function ProfitCalculator() {
  const [searchParams] = useSearchParams();
  const toast = useToast();
  const { data: filters, loading: filtersLoading, error: filtersError, reload: reloadFilters } = useApi('/market/filters');
  const { data: dashboard, loading: cropsLoading } = useApi('/tracking/dashboard');
  const {
    data: expData, loading: expLoading, error: expError, reload: reloadExpenses,
  } = useApi('/market/expenses');

  const commodities = filters?.commodities || [];
  const crops = dashboard?.crops || [];

  const resolved = useMemo(() => {
    if (!commodities.length) return null;
    const find = (raw) => {
      if (!raw) return null;
      const q = String(raw).trim().toLowerCase();
      return commodities.find((c) => c.name.toLowerCase() === q || (c.slug && c.slug.toLowerCase() === q)) || null;
    };
    const activeFirst = [...crops].sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active'));
    const myCommodity = activeFirst.map((c) => commodities.find((cm) => cm.slug === c.slug)).find(Boolean) || null;
    const commodity = find(searchParams.get('commodity')) || myCommodity || commodities[0];
    const rawVariety = searchParams.get('variety') || '';
    const variety = commodity.varieties.find((v) => v.toLowerCase() === rawVariety.trim().toLowerCase()) || commodity.default_variety;
    const rawMarket = searchParams.get('market') || '';
    const market = commodity.markets.includes(rawMarket) ? rawMarket : (commodity.markets[0] || '');
    const myCrop = activeFirst.find((c) => c.slug === commodity.slug) || null;
    return { commodity, variety, market, myCrop };
  }, [commodities, crops, searchParams]);

  function defaultsFor(filtersData, res) {
    const a = filtersData?.assumptions || {};
    const mode = res?.myCrop ? `crop:${res.myCrop.farmer_crop_id}` : 'none';
    return {
      commodity: res.commodity.name,
      variety: res.variety,
      market: res.market,
      quantity: '10',
      area: res.myCrop?.area_acres != null ? String(res.myCrop.area_acres) : '',
      yieldPerAcre: '',
      priceMode: 'market',
      manualPrice: '',
      horizon: String(filtersData?.forecast?.default_horizon_days || 14),
      costSource: mode,
      cultivationCost: '',
      otherSelling: '',
      transportRate: String(a.transport_rate_per_quintal_per_km ?? 1.6),
      loadingCost: String(a.loading_cost_per_quintal ?? 30),
      marketCharge: String(a.market_charge_pct ?? 2),
      distance: '',
    };
  }

  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const didAuto = useRef(false);

  useEffect(() => {
    if (!filters || !resolved || cropsLoading) return;
    if (didAuto.current) return;
    didAuto.current = true;
    const initial = defaultsFor(filters, resolved);
    setForm(initial);
    runCalc(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, cropsLoading, resolved]);

  useEffect(() => {
    if (formError) setFormError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form]);

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  }

  function handleCommodity(name) {
    const cfg = commodities.find((c) => c.name === name);
    if (!cfg) return;
    const activeFirst = [...crops].sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active'));
    const match = activeFirst.find((c) => c.slug === cfg.slug) || null;
    setErrors({});
    setForm((f) => ({
      ...f,
      commodity: cfg.name,
      variety: cfg.default_variety,
      market: cfg.markets[0] || '',
      costSource: match ? `crop:${match.farmer_crop_id}` : (String(f.costSource).startsWith('crop:') ? 'none' : f.costSource),
      area: match?.area_acres != null ? String(match.area_acres) : '',
      farmerCropId: match?.farmer_crop_id ?? '',
    }));
  }

  function validate(f) {
    const e = {};
    const qtyBlank = isBlank(f.quantity);
    const qty = toNumber(f.quantity);
    const area = toNumber(f.area);
    const yld = toNumber(f.yieldPerAcre);
    if (qtyBlank) {
      if (isBlank(f.area) || isBlank(f.yieldPerAcre)) e.quantity = 'Enter quantity in quintals, or fill both area and yield to estimate it.';
      else if (!(area > 0) || !(yld > 0)) e.quantity = 'Area and yield must both be greater than zero to estimate quantity.';
    } else if (!Number.isFinite(qty) || qty <= 0) {
      e.quantity = 'Quantity must be greater than zero (in quintals).';
    }
    if (!isBlank(f.area) && (!Number.isFinite(area) || area < 0)) e.area = 'Area must be 0 or more.';
    if (!isBlank(f.yieldPerAcre) && (!Number.isFinite(yld) || yld < 0)) e.yieldPerAcre = 'Yield must be 0 or more.';
    if (f.priceMode === 'manual') {
      const mp = toNumber(f.manualPrice);
      if (isBlank(f.manualPrice) || !Number.isFinite(mp) || mp <= 0) e.manualPrice = 'Enter the price per quintal you expect (greater than zero).';
    } else if (!f.market) {
      e.market = f.priceMode === 'forecast' ? 'Choose a market to forecast.' : 'Choose the market whose modal price to use.';
    }
    if (f.priceMode === 'forecast') {
      const h = toNumber(f.horizon);
      if (isBlank(f.horizon) || !Number.isInteger(h) || h < 1 || h > 30) e.horizon = 'Horizon must be a whole number of days from 1 to 30.';
    }
    if (String(f.costSource).startsWith('crop:') && !parseCostMode(f.costSource).farmerCropId) e.costSource = 'Choose which crop\u2019s saved expenses to use.';
    if (f.costSource === 'none' && !isBlank(f.cultivationCost)) {
      const c = toNumber(f.cultivationCost);
      if (!Number.isFinite(c) || c < 0) e.cultivationCost = 'Cultivation cost must be 0 or more.';
    }
    const rate = toNumber(f.transportRate);
    if (isBlank(f.transportRate) || !Number.isFinite(rate) || rate < 0) e.transportRate = 'Enter a transport rate of 0 or more.';
    const loading = toNumber(f.loadingCost);
    if (isBlank(f.loadingCost) || !Number.isFinite(loading) || loading < 0) e.loadingCost = 'Enter a loading cost of 0 or more.';
    const charge = toNumber(f.marketCharge);
    if (isBlank(f.marketCharge) || !Number.isFinite(charge) || charge < 0 || charge > 100) e.marketCharge = 'Market charge must be between 0 and 100 (%).';
    if (!isBlank(f.distance)) {
      const d = toNumber(f.distance);
      if (!Number.isFinite(d) || d < 0) e.distance = 'Distance must be 0 or more (km).';
    }
    if (!isBlank(f.otherSelling)) {
      const o = toNumber(f.otherSelling);
      if (!Number.isFinite(o) || o < 0) e.otherSelling = 'Other selling costs must be 0 or more.';
    }
    return e;
  }

  function buildPayload(f) {
    const payload = {
      commodity: f.commodity,
      variety: f.variety,
      market: f.market || undefined,
      price_mode: f.priceMode,
    };
    const qty = toNumber(f.quantity);
    const area = toNumber(f.area);
    const yld = toNumber(f.yieldPerAcre);
    if (!isBlank(f.quantity) && qty > 0) payload.quantity_quintals = qty;
    if (!isBlank(f.area) && area > 0) payload.area_acres = area;
    if (!isBlank(f.yieldPerAcre) && yld > 0) payload.yield_quintals_per_acre = yld;
    if (f.priceMode === 'manual') payload.manual_price = toNumber(f.manualPrice);
    if (f.priceMode === 'forecast') payload.forecast_horizon_days = toNumber(f.horizon);
    const cost = parseCostMode(f.costSource);
    if (cost.mode === 'crop') payload.farmer_crop_id = cost.farmerCropId;
    else if (cost.mode === 'all') payload.include_saved_expenses = true;
    else if (!isBlank(f.cultivationCost)) payload.cultivation_cost_total = toNumber(f.cultivationCost);
    payload.transport_rate_per_quintal_per_km = toNumber(f.transportRate);
    payload.loading_cost_per_quintal = toNumber(f.loadingCost);
    payload.market_charge_pct = toNumber(f.marketCharge);
    if (!isBlank(f.otherSelling)) payload.other_selling_cost = toNumber(f.otherSelling);
    if (!isBlank(f.distance)) payload.distance_km = toNumber(f.distance);
    return payload;
  }

  async function runCalc(source) {
    const f = source || form;
    if (!f || submitting) return;
    const errs = validate(f);
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      setFormError('Please fix the highlighted fields, then calculate again.');
      return;
    }
    setFormError('');
    setSubmitting(true);
    try {
      const res = await apiPost('/market/profit-calculator', buildPayload(f));
      setResult(res);
    } catch (err) {
      setFormError(err?.message || 'Could not calculate profit. Please check the inputs and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  function onSubmit(e) {
    e.preventDefault();
    runCalc();
  }

  function resetForm() {
    if (!filters || !resolved) return;
    setForm(defaultsFor(filters, resolved));
    setErrors({});
    setFormError('');
  }

  function changeMode(mode) {
    update('priceMode', mode);
  }

  const expByCrop = useMemo(() => {
    const map = {};
    (expData?.expenses || []).forEach((ex) => {
      if (ex.farmer_crop_id != null) {
        map[ex.farmer_crop_id] = (map[ex.farmer_crop_id] || 0) + Number(ex.amount || 0);
      }
    });
    return map;
  }, [expData]);

  function costModeHint(value) {
    const parsed = parseCostMode(value);
    if (parsed.mode === 'all' && expData) {
      return `${num(expData.count, 0)} saved expense${expData.count === 1 ? '' : 's'} totalling ${inr(expData.total)} will be used as cultivation cost.`;
    }
    if (parsed.mode === 'crop' && expData) {
      const n = (expData.expenses || []).filter((e) => e.farmer_crop_id === parsed.farmerCropId).length;
      const total = expByCrop[parsed.farmerCropId] || 0;
      return n > 0
        ? `${n} saved expense${n === 1 ? '' : 's'} for this crop totalling ${inr(total)} will be used.`
        : 'This crop has no saved expenses yet — cultivation cost will be ₹0. Add expenses below or enter a manual cost.';
    }
    if (parsed.mode === 'none') return 'Leave the manual cost blank if you want ₹0 cultivation cost (selling costs will still be deducted).';
    return '';
  }

  const headerActions = resolved ? (
    <>
      <Button
        size="sm"
        variant="outline"
        icon={Scale}
        to={`/compare?commodity=${encodeURIComponent(resolved.commodity.name)}&variety=${encodeURIComponent(resolved.variety)}${resolved.market ? `&market=${encodeURIComponent(resolved.market)}` : ''}`}
      >
        Compare markets
      </Button>
      <Button
        size="sm"
        variant="outline"
        icon={Sparkles}
        to={`/compare?tab=selling&commodity=${encodeURIComponent(resolved.commodity.name)}&variety=${encodeURIComponent(resolved.variety)}${resolved.market ? `&market=${encodeURIComponent(resolved.market)}` : ''}`}
      >
        Selling check
      </Button>
    </>
  ) : null;

  return (
    <div className="container-page space-y-6 py-7 sm:py-9">
      <PageHeader
        eyebrow="Profit calculator"
        icon={Calculator}
        title="What will you actually take home?"
        description="Work out gross revenue, cultivation and selling costs, profit, margin and breakeven for your quantity. Use a stored mandi price, a model forecast or your own price — and test how profit changes if the price moves against you."
        actions={headerActions}
      />

      {filtersLoading && !filters && <LoadingState label="Loading commodities and cost assumptions…" rows={5} />}

      {filtersError && !filters && (
        <ErrorState
          title="Could not load the calculator options"
          message={filtersError.message || 'The server did not respond. Check that the backend is running and try again.'}
          onRetry={reloadFilters}
        />
      )}

      {filters && (cropsLoading || !resolved || !form) && <LoadingState label="Preparing the profit calculator…" rows={4} />}

      {filters && !cropsLoading && resolved && form && (
        <>
          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,430px)_minmax(0,1fr)]">
            {/* -------------------------------- Inputs -------------------------------- */}
            <form onSubmit={onSubmit} noValidate className="min-w-0 space-y-5">
              {/* Crop & market */}
              <Card tone="beige" className="space-y-4">
                <PanelHeading eyebrow="Step 1 · What are you selling?" title="Crop, variety and market" />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Commodity" htmlFor="pc-commodity">
                    <Select id="pc-commodity" value={form.commodity} onChange={(e) => handleCommodity(e.target.value)}>
                      {commodities.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="Variety" htmlFor="pc-variety">
                    <Select id="pc-variety" value={form.variety} onChange={(e) => update('variety', e.target.value)}>
                      {(commodities.find((c) => c.name === form.commodity)?.varieties || []).map((v) => <option key={v} value={v}>{v}</option>)}
                    </Select>
                  </Field>
                </div>
                <Field
                  label="Market"
                  htmlFor="pc-market"
                  error={errors.market}
                  hint={form.priceMode === 'manual'
                    ? 'Optional when you enter your own price — the market is only used to estimate distance for transport.'
                    : 'The stored modal price or forecast is taken for this market.'}
                >
                  <Select id="pc-market" value={form.market} onChange={(e) => update('market', e.target.value)} invalid={Boolean(errors.market)} placeholder="Select a market">
                    {(commodities.find((c) => c.name === form.commodity)?.markets || []).map((m) => <option key={m} value={m}>{m}</option>)}
                  </Select>
                </Field>
              </Card>

              {/* Quantity */}
              <Card tone="beige" className="space-y-4">
                <PanelHeading eyebrow="Step 2 · How much?" title="Quantity, area and yield" />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Quantity to sell (quintals)"
                    htmlFor="pc-qty"
                    error={errors.quantity}
                    hint="1 quintal = 100 kg. Leave blank to estimate from area × yield."
                  >
                    <Input
                      id="pc-qty"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="e.g. 8"
                      value={form.quantity}
                      onChange={(e) => update('quantity', e.target.value)}
                      invalid={Boolean(errors.quantity)}
                    />
                  </Field>
                  <Field label="Area (acres)" htmlFor="pc-area" error={errors.area} hint="Used for per-acre profit; with yield, also estimates quantity.">
                    <Input
                      id="pc-area"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="e.g. 2"
                      value={form.area}
                      onChange={(e) => update('area', e.target.value)}
                      invalid={Boolean(errors.area)}
                    />
                  </Field>
                  <Field label="Expected yield (quintals / acre)" htmlFor="pc-yield" error={errors.yieldPerAcre} hint="Fill this with area only if you do not know the total quantity.">
                    <Input
                      id="pc-yield"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="e.g. 4"
                      value={form.yieldPerAcre}
                      onChange={(e) => update('yieldPerAcre', e.target.value)}
                      invalid={Boolean(errors.yieldPerAcre)}
                    />
                  </Field>
                </div>
                <p className="text-xs leading-relaxed text-ink-soft">
                  Yield is never assumed by the calculator — it only multiplies the number you enter with your area. Actual yields depend on soil, weather, seed, management and pests.
                </p>
              </Card>

              {/* Price */}
              <Card tone="beige" className="space-y-4">
                <PanelHeading eyebrow="Step 3 · At what price?" title="Choose the price source" />
                <div className="overflow-x-auto pb-1 no-scrollbar">
                  <Segmented options={PRICE_MODES} value={form.priceMode} onChange={changeMode} size="sm" />
                </div>
                {form.priceMode === 'market' && (
                  <p className="text-xs leading-relaxed text-ink-soft">Uses the latest stored modal price for the selected variety and market. If live ingestion is not configured, the demonstration price is used and labelled below.</p>
                )}
                {form.priceMode === 'forecast' && (
                  <>
                    <Field label="Forecast horizon (days)" htmlFor="pc-horizon" error={errors.horizon} hint="1–30 days. Uses the last day of the model forecast, a statistical estimate — not a guarantee.">
                      <Input
                        id="pc-horizon"
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max="30"
                        step="1"
                        value={form.horizon}
                        onChange={(e) => update('horizon', e.target.value)}
                        invalid={Boolean(errors.horizon)}
                      />
                    </Field>
                    <InfoNote tone="note" title="Forecasts are estimates">
                      The model needs at least {filters.forecast?.min_rows ?? 50} stored price points for this selection. If it cannot forecast, try another market or use the mandi price.
                    </InfoNote>
                  </>
                )}
                {form.priceMode === 'manual' && (
                  <Field label="Your expected price (₹ per quintal)" htmlFor="pc-manual" error={errors.manualPrice} hint="For example a price quoted by a trader, a contract or what you hope to get." required>
                    <Input
                      id="pc-manual"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="e.g. 5800"
                      value={form.manualPrice}
                      onChange={(e) => update('manualPrice', e.target.value)}
                      invalid={Boolean(errors.manualPrice)}
                    />
                  </Field>
                )}
              </Card>

              {/* Costs */}
              <Card tone="beige" className="space-y-4">
                <PanelHeading eyebrow="Step 4 · What did it cost?" title="Cultivation and selling costs" />

                <Field label="Cultivation cost source" htmlFor="pc-cost-source" error={errors.costSource} hint={costModeHint(form.costSource)}>
                  <Select id="pc-cost-source" value={form.costSource} onChange={(e) => update('costSource', e.target.value)}>
                    <option value="none">Enter cultivation cost manually</option>
                    {crops.map((c) => (
                      <option key={c.farmer_crop_id} value={`crop:${c.farmer_crop_id}`}>
                        Saved expenses for {c.name}{c.status === 'active' ? '' : ' (past crop)'}
                      </option>
                    ))}
                    <option value="all">All saved farm expenses</option>
                  </Select>
                </Field>

                {form.costSource === 'none' && (
                  <Field label="Total cultivation cost (₹)" htmlFor="pc-cultivation" error={errors.cultivationCost} hint="Seeds, land preparation, fertiliser, labour, irrigation, harvest — the whole season.">
                    <Input
                      id="pc-cultivation"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="e.g. 18000"
                      value={form.cultivationCost}
                      onChange={(e) => update('cultivationCost', e.target.value)}
                      invalid={Boolean(errors.cultivationCost)}
                    />
                  </Field>
                )}

                <div className="border-t border-coffee-200/60 pt-4">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">Selling costs</p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Distance to market (km)" htmlFor="pc-distance" error={errors.distance} hint="Leave blank to estimate straight-line distance from your saved farm location.">
                      <Input
                        id="pc-distance"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        placeholder="Auto from farm"
                        value={form.distance}
                        onChange={(e) => update('distance', e.target.value)}
                        invalid={Boolean(errors.distance)}
                      />
                    </Field>
                    <Field label="Transport rate (₹ / q / km)" htmlFor="pc-rate" error={errors.transportRate}>
                      <Input
                        id="pc-rate"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={form.transportRate}
                        onChange={(e) => update('transportRate', e.target.value)}
                        invalid={Boolean(errors.transportRate)}
                      />
                    </Field>
                    <Field label="Loading / unloading (₹ / q)" htmlFor="pc-loading" error={errors.loadingCost}>
                      <Input
                        id="pc-loading"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={form.loadingCost}
                        onChange={(e) => update('loadingCost', e.target.value)}
                        invalid={Boolean(errors.loadingCost)}
                      />
                    </Field>
                    <Field label="Market charge (% of gross)" htmlFor="pc-charge" error={errors.marketCharge}>
                      <Input
                        id="pc-charge"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        max="100"
                        step="any"
                        value={form.marketCharge}
                        onChange={(e) => update('marketCharge', e.target.value)}
                        invalid={Boolean(errors.marketCharge)}
                      />
                    </Field>
                    <Field label="Other selling costs (₹ total)" htmlFor="pc-other" error={errors.otherSelling} hint="Commission to an agent, bags, weighing, etc.">
                      <Input
                        id="pc-other"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        placeholder="Optional"
                        value={form.otherSelling}
                        onChange={(e) => update('otherSelling', e.target.value)}
                        invalid={Boolean(errors.otherSelling)}
                      />
                    </Field>
                  </div>
                </div>

                {formError && <InfoNote tone="danger" title="Could not calculate">{formError}</InfoNote>}

                <div className="flex flex-wrap items-center gap-2 border-t border-coffee-200/60 pt-4">
                  <Button type="submit" icon={Calculator} loading={submitting}>Calculate profit</Button>
                  <Button type="button" variant="ghost" icon={RefreshCw} onClick={resetForm} disabled={submitting}>Reset inputs</Button>
                </div>
              </Card>
            </form>

            {/* -------------------------------- Results -------------------------------- */}
            <div className="min-w-0 space-y-5">
              {!result && !submitting && (
                <Card tone="white">
                  <EmptyState
                    icon={Calculator}
                    title="Your profit estimate will appear here"
                    message="We have prefilled the standard assumptions for your crop. Check the quantity, price source and costs on the left, then press “Calculate profit”. You can also add your real expenses below so the result reflects what you actually spent."
                  />
                </Card>
              )}

              {submitting && !result && <LoadingState label="Working through the numbers…" rows={5} />}

              {result && (() => {
                const r = result;
                const br = r.breakdown || {};
                const rs = r.results || {};
                const pr = r.price || {};
                const loss = Boolean(rs.profit_is_negative);
                const qtyText = `${num(r.quantity_quintals, 2)} quintal${r.quantity_quintals === 1 ? '' : 's'}`;
                return (
                  <>
                    {/* Provenance strip */}
                    <div className="flex flex-wrap items-center gap-2">
                      {pr.mode === 'manual' ? (
                        <Badge tone="neutral" size="sm" dot>Your entered price</Badge>
                      ) : (
                        <DataBadge
                          isDemo={Boolean(pr.is_demo)}
                          source={pr.source}
                          labels={{ demo: 'Demonstration price data (simulated)', live: 'Live market price data' }}
                        />
                      )}
                      <Badge tone="neutral" size="sm">{r.commodity}{r.variety ? ` · ${r.variety}` : ''}</Badge>
                      {r.market && <Badge tone="white" size="sm">{r.market}</Badge>}
                      <Badge tone="white" size="sm">{pr.mode === 'forecast' ? 'Forecast price' : pr.mode === 'manual' ? 'Manual price' : 'Mandi modal price'}: {inr(pr.used_price_per_quintal)}/q</Badge>
                      {pr.price_date && <Badge tone="white" size="sm">Price date {dateShort(pr.price_date)}</Badge>}
                    </div>

                    {pr.label && (
                      <p className="text-xs leading-relaxed text-ink-soft">
                        <span className="font-medium text-coffee">Price used: </span>{pr.label}
                        {pr.forecast ? ` · 80% band ${inr(pr.forecast.lower_bound)} – ${inr(pr.forecast.upper_bound)}/q · reliability ${pr.forecast.reliability || '—'} · typical error ${num(pr.forecast.mape_pct, 2)}%` : ''}
                      </p>
                    )}

                    {r.quantity_estimated_from_yield && (
                      <InfoNote tone="note" title="Quantity was estimated from area × yield">
                        {num(r.quantity_quintals, 2)} quintals = {num(br.area_acres ?? r.per_acre?.area_acres, 2)} acres × {num(r.per_acre?.quantity_per_acre, 2)} q/acre. Your actual harvested quantity will differ.
                      </InfoNote>
                    )}

                    {(r.warnings || []).length > 0 && (
                      <div className="space-y-2.5">
                        {r.warnings.map((w, i) => (
                          <InfoNote key={i} tone="warning" title="Worth knowing">{w}</InfoNote>
                        ))}
                      </div>
                    )}

                    {/* Headline profit */}
                    <Card tone="sand" className="relative overflow-hidden">
                      <Target className="pointer-events-none absolute -bottom-10 -right-4 h-48 w-48 text-coffee-300/20" aria-hidden="true" />
                      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
                        <div className="min-w-0">
                          <p className="eyebrow">{loss ? 'Estimated loss' : 'Estimated profit'}</p>
                          <p className={`stat-number mt-2 text-[38px] leading-none sm:text-[46px] ${loss ? 'text-clay-700' : 'text-coffee'}`}>{inr(rs.profit)}</p>
                          <Badge tone={loss ? 'clay' : 'moss'} size="sm" dot className="mt-3">
                            {loss ? 'Selling below total cost' : 'Covers cultivation and selling costs'}
                          </Badge>
                          <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-soft">
                            Selling <span className="font-medium text-coffee">{qtyText}</span> at <span className="font-medium text-coffee">{inr(pr.used_price_per_quintal)}/q</span> gives gross revenue of <span className="font-medium text-coffee">{inr(br.gross_revenue)}</span>. After cultivation cost ({inr(br.cultivation_cost)}) and selling costs ({inr(br.total_selling_costs)}), the estimated {loss ? 'loss' : 'profit'} is <span className="font-semibold text-coffee">{inr(rs.profit)}</span>.
                          </p>
                        </div>
                        <div className="grid w-full shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:w-auto lg:grid-cols-1 xl:grid-cols-3">
                          <MiniStat
                            label="Margin on revenue"
                            value={isNum(rs.margin_on_revenue_pct) ? `${num(rs.margin_on_revenue_pct, 1)}%` : '—'}
                            hint="Profit ÷ gross revenue"
                            tone="white"
                          />
                          <MiniStat
                            label="Return on cost"
                            value={isNum(rs.return_on_cost_pct) ? `${signed(rs.return_on_cost_pct, 1)}%` : '—'}
                            hint="Profit ÷ total cost"
                            tone="white"
                          />
                          <MiniStat
                            label="Profit per quintal"
                            value={`${inr(rs.profit_per_quintal)}/q`}
                            hint="Profit ÷ quantity sold"
                            tone="white"
                          />
                        </div>
                      </div>
                    </Card>

                    {/* KPI row */}
                    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                      <StatCard
                        label="Gross revenue"
                        value={inr(br.gross_revenue)}
                        hint={`${num(r.quantity_quintals, 2)} q × ${inr(pr.used_price_per_quintal)}/q`}
                        icon={IndianRupee}
                        tone="white"
                      />
                      <StatCard
                        label="Total cost"
                        value={inr(br.total_cost)}
                        hint={`Cultivation ${inr(br.cultivation_cost)} + selling ${inr(br.total_selling_costs)}`}
                        icon={Wallet}
                        tone="beige"
                      />
                      <StatCard
                        label="Net after selling costs"
                        value={inr(br.net_realization_after_selling)}
                        hint="What the mandi pays you before deducting your cultivation cost"
                        icon={Truck}
                        tone="white"
                      />
                      <StatCard
                        label="Breakeven price"
                        value={`${inr(rs.breakeven_price_per_quintal)}/q`}
                        hint="Price per quintal needed to cover every cost entered"
                        icon={Target}
                        tone="beige"
                      />
                    </div>

                    {/* Breakdowns */}
                    <div className="grid gap-5 lg:grid-cols-2">
                      <Card tone="white">
                        <PanelHeading
                          eyebrow="Cost breakdown"
                          title="Where the money goes"
                          description="Gross value at the mandi, minus cultivation and selling costs, to arrive at your profit."
                        />
                        <dl className="mt-4 divide-y divide-coffee-100">
                          <Detail label="Gross revenue" value={`${inr(br.gross_revenue)}`} mono />
                          <Detail label="Cultivation cost" value={<span className="text-clay-700">− {inr(br.cultivation_cost)}</span>} mono />
                          <div className="py-1.5 text-[11.5px] leading-relaxed text-ink-soft">
                            Source: {br.cultivation_cost_source || '—'}{br.saved_expenses_count ? ` (${br.saved_expenses_count} saved expense${br.saved_expenses_count === 1 ? '' : 's'})` : ''}.
                          </div>
                          <Detail label="Transport cost" value={<span className="text-clay-700">− {inr(br.transport_cost)}</span>} mono />
                          <div className="py-1.5 text-[11.5px] leading-relaxed text-ink-soft">
                            {isNum(br.distance_km)
                              ? `${num(br.distance_km, 1)} km · ${inr(br.transport_rate_per_quintal_per_km, { decimals: 2 })}/q/km · ${inr(br.transport_per_quintal, { decimals: 2 })}/q · ${br.distance_source || ''}`
                              : 'Distance was not available, so transport cost is excluded. Enter the distance to include it.'}
                          </div>
                          <Detail label="Loading / unloading" value={<span className="text-clay-700">− {inr(br.loading_cost)}</span>} mono />
                          <div className="py-1.5 text-[11.5px] leading-relaxed text-ink-soft">{inr(br.loading_cost_per_quintal, { decimals: 2 })}/q × {num(r.quantity_quintals, 2)} q</div>
                          <Detail label="Market charge" value={<span className="text-clay-700">− {inr(br.market_charge)}</span>} mono />
                          <div className="py-1.5 text-[11.5px] leading-relaxed text-ink-soft">{num(br.market_charge_pct, 2)}% of gross revenue</div>
                          {br.other_selling_cost > 0 && (
                            <>
                              <Detail label="Other selling costs" value={<span className="text-clay-700">− {inr(br.other_selling_cost)}</span>} mono />
                            </>
                          )}
                          <Detail label="Total selling costs" value={`− ${inr(br.total_selling_costs)}`} mono />
                          <Detail label="Net after selling costs" value={<span className="font-semibold text-coffee">{inr(br.net_realization_after_selling)}</span>} mono />
                          <Detail label="Total cost (cultivation + selling)" value={<span className="font-semibold text-coffee">{inr(br.total_cost)}</span>} mono />
                        </dl>
                      </Card>

                      <div className="space-y-5">
                        <Card tone="beige">
                          <PanelHeading
                            eyebrow="Result at a glance"
                            title="Per quintal and breakeven"
                            description="Breakeven is the price per quintal at which revenue exactly covers your cultivation and selling costs."
                          />
                          <dl className="mt-4 divide-y divide-coffee-100">
                            <Detail label="Price used" value={`${inr(pr.used_price_per_quintal)}/q`} mono />
                            <Detail label="Net revenue per quintal (after selling costs)" value={`${inr(rs.net_revenue_per_quintal)}/q`} mono />
                            <Detail label="Total cost per quintal" value={`${inr(rs.total_cost_per_quintal)}/q`} mono />
                            <Detail label="Breakeven price" value={<span className="font-semibold text-coffee">{inr(rs.breakeven_price_per_quintal)}/q</span>} mono />
                            <Detail
                              label="Price buffer above breakeven"
                              value={(
                                <span className={rs.price_buffer_above_breakeven != null && rs.price_buffer_above_breakeven < 0 ? 'font-medium text-clay-700' : 'font-medium text-moss-700'}>
                                  {isNum(rs.price_buffer_above_breakeven) ? `${rs.price_buffer_above_breakeven < 0 ? '−' : '+'}${inr(Math.abs(rs.price_buffer_above_breakeven))}/q` : '—'}
                                </span>
                              )}
                              mono
                            />
                            <Detail label="Profit per quintal" value={<span className={loss ? 'font-semibold text-clay-700' : 'font-semibold text-coffee'}>{inr(rs.profit_per_quintal)}/q</span>} mono />
                          </dl>
                          <p className="mt-3 text-xs leading-relaxed text-ink-soft">
                            If the price you actually receive falls below {inr(rs.breakeven_price_per_quintal)}/q (with these costs and quantity), the lot makes a loss. Check the sensitivity table below to see how quickly that happens.
                          </p>
                        </Card>

                        {r.per_acre && (
                          <Card tone="sand">
                            <PanelHeading
                              eyebrow="Per acre"
                              title={`Across ${num(r.per_acre.area_acres, 2)} acre${r.per_acre.area_acres === 1 ? '' : 's'}`}
                              description="Useful for comparing crops and seasons on your farm."
                            />
                            <div className="mt-4 grid grid-cols-2 gap-3">
                              <MiniStat label="Profit per acre" value={inr(r.per_acre.profit_per_acre)} hint="After all costs entered" tone="white" />
                              <MiniStat label="Gross revenue per acre" value={inr(r.per_acre.gross_per_acre)} tone="white" />
                              <MiniStat label="Total cost per acre" value={inr(r.per_acre.cost_per_acre)} tone="white" />
                              <MiniStat label="Quantity per acre" value={`${num(r.per_acre.quantity_per_acre, 2)} q`} tone="white" />
                            </div>
                          </Card>
                        )}
                      </div>
                    </div>

                    {/* Sensitivity */}
                    {r.sensitivity?.length > 0 && (
                      <Card tone="white" padded={false} className="overflow-hidden">
                        <div className="flex flex-col gap-3 border-b border-coffee-200/70 bg-cream-50/70 p-5 sm:p-7">
                          <PanelHeading
                            eyebrow="Price risk"
                            title="What if the price moves against you?"
                            description={`Profit at selling prices 5%, 10% and 20% below and above the assumed ${inr(pr.used_price_per_quintal)}/q, with quantity, yield and all costs unchanged.`}
                            right={(
                              <ChartLegend
                                items={[
                                  { label: 'Profit', color: '#5F6C3F', box: true },
                                  { label: 'Loss', color: '#A1553A', box: true },
                                ]}
                              />
                            )}
                          />
                        </div>
                        <div className="p-3 sm:p-5">
                          <ProfitSensitivityChart sensitivity={r.sensitivity} height={260} />
                        </div>
                        <div className="overflow-x-auto border-t border-coffee-100">
                          <table className="w-full min-w-[640px] text-left text-sm">
                            <thead className="bg-cream-50/70">
                              <tr className="border-b border-coffee-200/70 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                                <th scope="col" className="px-5 py-3 sm:px-6">Price scenario</th>
                                <th scope="col" className="px-4 py-3 text-right">Selling price</th>
                                <th scope="col" className="px-4 py-3 text-right">Gross revenue</th>
                                <th scope="col" className="px-4 py-3 text-right">Profit</th>
                                <th scope="col" className="px-5 py-3 text-right sm:px-6">Margin on revenue</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-coffee-100">
                              {r.sensitivity.map((s) => {
                                const negative = s.profit < 0;
                                return (
                                  <tr key={s.change_pct} className={`transition hover:bg-cream-50/70 ${s.change_pct === 0 ? 'bg-cream-50/60' : ''}`}>
                                    <td className="whitespace-nowrap px-5 py-2.5 sm:px-6">
                                      <span className="inline-flex items-center gap-2">
                                        {s.change_pct === 0 && <Badge tone="coffee" size="sm">Assumed price</Badge>}
                                        {s.change_pct < 0 && <Badge tone="clay" size="sm" icon={TrendingDown}>{s.change_pct}%</Badge>}
                                        {s.change_pct > 0 && <Badge tone="moss" size="sm" icon={TrendingUp}>+{s.change_pct}%</Badge>}
                                      </span>
                                    </td>
                                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-medium tabular-nums text-coffee">{inr(s.price, { decimals: 2 })}/q</td>
                                    <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-ink-soft">{inr(s.gross)}</td>
                                    <td className={`whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums ${negative ? 'text-clay-700' : 'text-moss-700'}`}>
                                      {s.profit < 0 ? `−${inr(Math.abs(s.profit))}` : inr(s.profit)}
                                    </td>
                                    <td className="whitespace-nowrap px-5 py-2.5 text-right tabular-nums text-ink-soft sm:px-6">{isNum(s.margin_pct) ? `${num(s.margin_pct, 1)}%` : '—'}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                        <p className="border-t border-coffee-100 px-5 py-3.5 text-[11.5px] leading-relaxed text-ink-soft sm:px-6">
                          Breakeven selling price under these costs is about {inr(rs.breakeven_price_per_quintal)}/q. If prices often move more than 10–20% between harvest and sale for {r.commodity}, plan for the lower rows too.
                        </p>
                      </Card>
                    )}

                    {/* Assumptions & notes */}
                    <Card tone="beige" className="space-y-4">
                      <PanelHeading eyebrow="How it was worked out" title="Assumptions behind this result" />
                      <p className="rounded-2xl border border-coffee-200/70 bg-white/80 px-4 py-3 text-xs leading-relaxed text-ink-soft">
                        <span className="font-medium text-coffee">Formula: </span>
                        {r.assumptions?.selling_costs_formula || 'profit = gross revenue − cultivation cost − transport − loading − market charge − other selling costs'}
                      </p>
                      <ul className="space-y-2 text-sm leading-relaxed text-ink">
                        {(r.notes || []).map((note, i) => (
                          <li key={`n-${i}`} className="flex items-start gap-2.5">
                            <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-moss" aria-hidden="true" />
                            <span>{note}</span>
                          </li>
                        ))}
                        <li className="flex items-start gap-2.5">
                          <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-moss" aria-hidden="true" />
                          <span>Quantity used: {qtyText}{r.quantity_estimated_from_yield ? ' (estimated from area × yield)' : ''}. Cultivation cost: {inr(br.cultivation_cost)} ({br.cultivation_cost_source || '—'}).</span>
                        </li>
                        <li className="flex items-start gap-2.5">
                          <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-moss" aria-hidden="true" />
                          <span>Transport is estimated from straight-line distance with a flat per-quintal-km rate; actual freight quotes, road distance and load size will differ.</span>
                        </li>
                      </ul>
                    </Card>

                    <Disclaimer title="Profit calculator disclaimer">
                      {r.disclaimer || 'This is a planning calculator based on the numbers you enter and, for market or forecast prices, the stored price data. It does not guarantee the price, yield or costs you will actually get.'}
                    </Disclaimer>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        icon={Sparkles}
                        to={`/compare?tab=selling&commodity=${encodeURIComponent(r.commodity)}&variety=${encodeURIComponent(r.variety || '')}${r.market ? `&market=${encodeURIComponent(r.market)}` : ''}`}
                      >
                        Run the selling check
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        icon={Scale}
                        to={`/compare?commodity=${encodeURIComponent(r.commodity)}&variety=${encodeURIComponent(r.variety || '')}${r.market ? `&market=${encodeURIComponent(r.market)}` : ''}`}
                      >
                        Compare net realisation across markets
                      </Button>
                      {r.market && (
                        <Button
                          size="sm"
                          variant="ghost"
                          to={`/market?commodity=${encodeURIComponent(r.commodity)}&variety=${encodeURIComponent(r.variety || '')}&market=${encodeURIComponent(r.market)}&tab=forecast`}
                          iconRight={ArrowRight}
                        >
                          Check the price forecast
                        </Button>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* Saved expenses */}
          <ExpensesPanel
            crops={crops}
            data={expData}
            loading={expLoading}
            error={expError}
            reload={reloadExpenses}
            onToast={(msg, tone) => (tone === 'error' ? toast.error(msg) : toast.success(msg))}
          />
        </>
      )}
    </div>
  );
}
