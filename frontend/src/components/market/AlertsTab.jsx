import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell, BellRing, CheckCircle2, Clock3, Info, Pencil, Plus,
  Trash2, TrendingUp, Zap,
} from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiDelete, apiPatch, apiPost } from '../../services/api';
import { ALERT_TYPE_OPTIONS, dateShort, dateTime, inr, num } from '../../utils/format';
import {
  Badge, Button, Card, ConfirmDialog, Disclaimer, EmptyState, ErrorState, Field, InfoNote,
  Input, LoadingState, Modal, Segmented, Select, Switch,
} from '../ui';
import { PanelHeading } from './shared';

const PCT_TYPES = ['pct_increase', 'pct_decrease'];
const PRICE_TYPES = ['target_above', 'target_below'];
const FALLBACK_TYPES = ALERT_TYPE_OPTIONS;

function unitFor(type) {
  if (type === 'new_data') return null;
  if (PCT_TYPES.includes(type) || type === 'nearby_opportunity') return '%';
  return 'INR/quintal';
}

function thresholdLabel(type) {
  switch (type) {
    case 'target_above': return 'Target price (₹ per quintal)';
    case 'target_below': return 'Alert level (₹ per quintal)';
    case 'pct_increase': return 'Minimum single-day rise (%)';
    case 'pct_decrease': return 'Minimum single-day fall (%)';
    case 'nearby_opportunity': return 'Minimum % above the average across markets';
    default: return 'Threshold';
  }
}

function thresholdHelp(type) {
  switch (type) {
    case 'target_above': return 'You will be notified in-app when this commodity trades at or above this modal price (₹ per quintal).';
    case 'target_below': return 'You will be notified in-app when this commodity trades at or below this modal price (₹ per quintal).';
    case 'pct_increase': return 'You will be notified when the modal price rises by at least this percentage in a single day (0–100).';
    case 'pct_decrease': return 'You will be notified when the modal price falls by at least this percentage in a single day (0–100).';
    case 'nearby_opportunity': return 'You will be notified when any tracked market offers a modal price at least this percentage above the average across markets (up to 200).';
    default: return '';
  }
}

function validateThreshold(type, raw) {
  if (type === 'new_data') return { value: null, error: '' };
  const text = String(raw ?? '').trim();
  if (text === '') return { value: null, error: 'Enter a threshold value.' };
  const value = Number(text);
  if (!Number.isFinite(value)) return { value: null, error: 'Enter a valid number.' };
  if (value <= 0) return { value: null, error: 'Threshold must be greater than zero.' };
  if (PCT_TYPES.includes(type) && value > 100) return { value: null, error: 'A percentage threshold cannot exceed 100.' };
  if (type === 'nearby_opportunity' && value > 200) return { value: null, error: 'Percentage above the average looks too large — please check the threshold.' };
  if (PRICE_TYPES.includes(type) && value > 200000) return { value: null, error: 'Target price looks too large — check it is per quintal.' };
  return { value, error: '' };
}

function thresholdText(value, unit) {
  if (value == null) return '—';
  if (unit === '%') return `${num(value, 2)}%`;
  if (unit === 'INR/quintal') return `${inr(value)}/q`;
  return num(value, 2);
}

function AlertCard({ alert, busy, onToggle, onEdit, onDelete }) {
  const active = Boolean(alert.active);
  const scope = alert.market && alert.market !== 'Any market' ? `${alert.market}${alert.state ? `, ${alert.state}` : ''}` : alert.state ? `Any market in ${alert.state}` : 'Any tracked market';
  return (
    <article className={`rounded-3xl border p-5 shadow-soft transition sm:p-6 ${active ? 'border-coffee-200/70 bg-white' : 'border-coffee-200/50 bg-cream-50/70'}`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={active ? 'coffee' : 'neutral'} size="sm" dot>{active ? 'Active' : 'Paused'}</Badge>
            <Badge tone="neutral" size="sm">{alert.commodity}</Badge>
            <Badge tone="white" size="sm">{scope}</Badge>
          </div>
          <h3 className="mt-2.5 font-display text-lg font-semibold leading-snug text-coffee">{alert.alert_type_label}</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-ink">{alert.description}</p>
        </div>
        <div className="flex shrink-0 items-center gap-3 self-end sm:self-start">
          <div className="flex flex-col items-end gap-1">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Alerts on</span>
            <Switch
              checked={active}
              onChange={(next) => onToggle(alert, next)}
              disabled={busy}
              label={`Turn ${alert.alert_type_label.toLowerCase()} alert for ${alert.commodity} ${active ? 'off' : 'on'}`}
              className="[&>label]:sr-only"
            />
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
        <div className="rounded-2xl border border-coffee-200/70 bg-cream-50 px-3.5 py-2.5">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Threshold</p>
          <p className="stat-number mt-1 text-lg">{alert.alert_type === 'new_data' ? 'Any new data' : thresholdText(alert.threshold_value, alert.threshold_unit)}</p>
        </div>
        <div className="rounded-2xl border border-coffee-200/70 bg-cream-50 px-3.5 py-2.5">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Times triggered</p>
          <p className="stat-number mt-1 text-lg">{num(alert.triggered_count ?? 0, 0)}</p>
        </div>
        <div className="rounded-2xl border border-coffee-200/70 bg-cream-50 px-3.5 py-2.5">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Last triggered</p>
          <p className="stat-number mt-1 text-lg">{alert.last_triggered_on ? dateShort(alert.last_triggered_on) : 'Not yet'}</p>
        </div>
      </div>

      {alert.last_message && (
        <div className="mt-3.5 rounded-2xl border border-coffee-200/70 bg-cream-50/80 px-4 py-3 text-[12.5px] leading-relaxed text-ink-soft">
          <span className="font-medium text-coffee">Last notification: </span>{alert.last_message}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-coffee-100 pt-4">
        <p className="text-[11px] text-ink-muted">Created {dateTime(alert.created_at)}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {alert.alert_type !== 'new_data' && (
            <Button size="xs" variant="outline" icon={Pencil} onClick={() => onEdit(alert)} disabled={busy}>Edit threshold</Button>
          )}
          <Button size="xs" variant="danger" icon={Trash2} onClick={() => onDelete(alert)} disabled={busy}>Delete</Button>
        </div>
      </div>
    </article>
  );
}

export default function AlertsTab({ filters, commodity, market }) {
  const { user } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useApi('/market/alerts');

  const commodities = filters?.commodities || [];
  const allMarkets = filters?.markets || [];
  const marketMeta = useMemo(() => Object.fromEntries(allMarkets.map((m) => [m.name, m])), [allMarkets]);
  const alertTypes = data?.alert_types || filters?.alert_types || FALLBACK_TYPES;

  const [formCommodity, setFormCommodity] = useState(commodity.name);
  const [formMarket, setFormMarket] = useState(market || '');
  const [alertType, setAlertType] = useState('target_above');
  const [threshold, setThreshold] = useState('');
  const [formState, setFormState] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [formError, setFormError] = useState('');
  const [creating, setCreating] = useState(false);

  const [busyId, setBusyId] = useState(null);
  const [evalBusy, setEvalBusy] = useState(false);
  const [evalResult, setEvalResult] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [editError, setEditError] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [scopeFilter, setScopeFilter] = useState('all');

  // Keep the create form in step with the page filter bar.
  useEffect(() => {
    setFormCommodity(commodity.name);
  }, [commodity.name]);
  useEffect(() => {
    setFormMarket(market || '');
  }, [market]);

  const formCommodityCfg = commodities.find((c) => c.name === formCommodity) || commodity;
  const formMarkets = formCommodityCfg?.markets || [];

  useEffect(() => {
    if (formMarket && !formMarkets.includes(formMarket)) setFormMarket('');
  }, [formMarkets, formMarket]);

  // States available for the "nearby opportunity" alert (from this commodity's markets).
  const stateOptions = useMemo(() => {
    const seen = new Set();
    formMarkets.forEach((m) => {
      const st = marketMeta[m]?.state;
      if (st) seen.add(st);
    });
    return [...seen].sort();
  }, [formMarkets, marketMeta]);

  useEffect(() => {
    if (stateOptions.length === 0) {
      if (formState) setFormState('');
      return;
    }
    if (formState && formState !== '__all__' && !stateOptions.includes(formState)) {
      setFormState('');
    }
  }, [stateOptions, formState]);

  // When switching to nearby_opportunity, default to the user's state if tracked for this commodity.
  useEffect(() => {
    if (alertType !== 'nearby_opportunity') return;
    setFormState((prev) => {
      if (prev) return prev;
      return user?.state && stateOptions.includes(user.state) ? user.state : '';
    });
  }, [alertType, user?.state, stateOptions]);

  const marketDisabled = alertType === 'new_data' || alertType === 'nearby_opportunity';
  const selectedType = alertTypes.find((t) => t.key === alertType) || { key: alertType, label: alertType };
  const unit = unitFor(alertType);

  function resetMessages() {
    setFieldError('');
    setFormError('');
  }

  function handleTypeChange(next) {
    setAlertType(next);
    resetMessages();
    if (next === 'new_data' || next === 'nearby_opportunity') setFormMarket('');
    setThreshold('');
  }

  function handleCommodityChange(next) {
    resetMessages();
    setFormCommodity(next);
    const cfg = commodities.find((c) => c.name === next);
    if (formMarket && !(cfg?.markets || []).includes(formMarket)) setFormMarket('');
    setFormState('');
  }

  async function createAlert(e) {
    e.preventDefault();
    resetMessages();
    if (!formCommodity) {
      setFormError('Choose a commodity for the alert.');
      return;
    }
    const { value, error: thrError } = validateThreshold(alertType, threshold);
    if (thrError) {
      setFieldError(thrError);
      return;
    }
    const body = {
      commodity: formCommodity,
      alert_type: alertType,
    };
    if (alertType !== 'new_data') body.threshold_value = value;
    if (!marketDisabled && formMarket) body.market = formMarket;
    if (alertType === 'nearby_opportunity') {
      if (formState) body.state = formState;
      else body.all_states = true;
    }
    setCreating(true);
    try {
      const res = await apiPost('/market/alerts', body);
      toast.success(res?.message || 'Price alert created.');
      setThreshold('');
      reload();
    } catch (err) {
      setFormError(err?.message || 'Could not create the alert. Please check the details and try again.');
      toast.error(err?.message || 'Could not create the alert.');
    } finally {
      setCreating(false);
    }
  }

  async function toggleAlert(alert, nextActive) {
    if (busyId) return;
    setBusyId(alert.id);
    try {
      await apiPatch(`/market/alerts/${alert.id}`, { active: nextActive });
      toast.success(nextActive ? `Alert resumed for ${alert.commodity}.` : `Alert paused for ${alert.commodity}.`);
      reload();
    } catch (err) {
      toast.error(err?.message || 'Could not update the alert.');
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await apiDelete(`/market/alerts/${deleteTarget.id}`);
      toast.success(`Alert deleted for ${deleteTarget.commodity}.`);
      setDeleteTarget(null);
      reload();
    } catch (err) {
      toast.error(err?.message || 'Could not delete the alert.');
    } finally {
      setDeleting(false);
    }
  }

  function openEdit(alert) {
    if (alert.alert_type === 'new_data') return;
    setEditTarget(alert);
    setEditValue(alert.threshold_value != null ? String(alert.threshold_value) : '');
    setEditError('');
  }

  async function saveEdit(e) {
    e.preventDefault();
    if (!editTarget || editSaving) return;
    const { value, error: thrError } = validateThreshold(editTarget.alert_type, editValue);
    if (thrError) {
      setEditError(thrError);
      return;
    }
    setEditSaving(true);
    try {
      const res = await apiPatch(`/market/alerts/${editTarget.id}`, { threshold_value: value });
      toast.success(res?.message || 'Price alert updated.');
      setEditTarget(null);
      reload();
    } catch (err) {
      setEditError(err?.message || 'Could not update the threshold.');
    } finally {
      setEditSaving(false);
    }
  }

  async function evaluateAlerts() {
    if (evalBusy) return;
    setEvalBusy(true);
    try {
      const res = await apiPost('/market/alerts/evaluate', {});
      setEvalResult(res);
      if (res?.count > 0) toast.success(res.message || `${res.count} alert(s) matched the latest prices.`);
      else toast.info(res?.message || 'No alert conditions matched the latest prices right now.');
      reload();
      window.dispatchEvent(new CustomEvent('sf:notifications:changed'));
    } catch (err) {
      toast.error(err?.message || 'Could not check your alerts right now.');
    } finally {
      setEvalBusy(false);
    }
  }

  const alerts = data?.alerts || [];
  const filteredAlerts = scopeFilter === 'current' ? alerts.filter((a) => a.commodity === commodity.name) : alerts;
  const activeCount = alerts.filter((a) => a.active).length;
  const pausedCount = alerts.length - activeCount;

  return (
    <div className="space-y-5">
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,390px)_minmax(0,1fr)] xl:grid-cols-[410px_minmax(0,1fr)]">
        {/* Create alert */}
        <div className="space-y-4">
          <Card tone="beige">
            <PanelHeading
              eyebrow="New alert"
              title="Set a price alert"
              description="Choose what you want to be told about. Alerts are checked against the latest stored prices whenever market prices or your notifications refresh."
            />
            <form onSubmit={createAlert} className="mt-5 space-y-4" noValidate>
              <Field label="Commodity" htmlFor="alert-commodity" required>
                <Select id="alert-commodity" value={formCommodity} onChange={(e) => handleCommodityChange(e.target.value)}>
                  {commodities.length === 0 && <option value={formCommodity}>{formCommodity}</option>}
                  {commodities.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                </Select>
              </Field>

              <Field label="Alert type" htmlFor="alert-type" required>
                <Select id="alert-type" value={alertType} onChange={(e) => handleTypeChange(e.target.value)}>
                  {alertTypes.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                </Select>
              </Field>

              <Field
                label="Market"
                htmlFor="alert-market"
                hint={alertType === 'new_data'
                  ? 'New-data alerts watch the whole commodity across all markets.'
                  : alertType === 'nearby_opportunity'
                    ? 'This alert compares every tracked market, so no single market is selected.'
                    : 'Leave as “Any market” to watch every market tracked for this commodity.'}
              >
                <Select
                  id="alert-market"
                  value={marketDisabled ? '' : formMarket}
                  onChange={(e) => setFormMarket(e.target.value)}
                  disabled={marketDisabled}
                  placeholder="Any market"
                >
                  {formMarkets.map((m) => <option key={m} value={m}>{m}</option>)}
                </Select>
              </Field>

              {alertType === 'nearby_opportunity' && (
                <Field
                  label="State to compare"
                  htmlFor="alert-state"
                  hint="Only markets in this state are compared. Choose “All tracked states” to compare across every market for the commodity."
                >
                  <Select id="alert-state" value={formState} onChange={(e) => setFormState(e.target.value)}>
                    <option value="">All tracked states</option>
                    {stateOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                  </Select>
                </Field>
              )}

              {alertType !== 'new_data' && (
                <Field
                  label={thresholdLabel(alertType)}
                  htmlFor="alert-threshold"
                  required
                  error={fieldError}
                  hint={thresholdHelp(alertType)}
                >
                  <Input
                    id="alert-threshold"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={threshold}
                    onChange={(e) => { setThreshold(e.target.value); setFieldError(''); }}
                    placeholder={unit === '%' ? 'e.g. 5' : 'e.g. 6000'}
                    invalid={Boolean(fieldError)}
                    aria-describedby="alert-threshold-help"
                  />
                </Field>
              )}

              {alertType === 'new_data' && (
                <InfoNote tone="note" title="No threshold needed">
                  You will get an in-app notification whenever fresh price observations for {formCommodity || 'this commodity'} arrive — across all markets and varieties.
                </InfoNote>
              )}

              {formError && <InfoNote tone="danger" title="Alert not created">{formError}</InfoNote>}

              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" icon={Plus} loading={creating}>Create alert</Button>
                <span className="text-xs text-ink-soft">In-app notification only</span>
              </div>
            </form>
          </Card>

          <InfoNote tone="note" title="How alerts are delivered">
            {data?.delivery_note || 'Alerts trigger in-app notifications only. SMS and WhatsApp are not sent in this build.'}{' '}
            You can review them in your <Link to="/notifications" className="font-medium text-coffee underline decoration-coffee-300 underline-offset-2">Notifications</Link> inbox or change channel preferences in <Link to="/profile#notifications" className="font-medium text-coffee underline decoration-coffee-300 underline-offset-2">Profile &amp; settings</Link>.
          </InfoNote>
        </div>

        {/* Existing alerts */}
        <div className="space-y-4">
          <Card tone="white" padded={false} className="overflow-hidden">
            <div className="flex flex-col gap-4 border-b border-coffee-200/70 bg-cream-50/70 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div>
                <p className="eyebrow">Your alerts</p>
                <h2 className="mt-1 font-display text-xl font-semibold text-coffee">Price alerts on this account</h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">
                  {alerts.length === 0
                    ? 'No alerts have been created yet. Use the form to add your first one.'
                    : `${activeCount} active · ${pausedCount} paused · ${alerts.length} total. Checked against the latest stored prices.`}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" icon={Bell} to="/notifications">Inbox</Button>
                <Button variant="primary" size="sm" icon={Zap} onClick={evaluateAlerts} loading={evalBusy} disabled={alerts.length === 0 && !evalBusy}>
                  Check alerts now
                </Button>
              </div>
            </div>

            {alerts.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-b border-coffee-100 px-5 py-3 sm:px-6">
                <span className="text-xs font-medium text-ink-soft">Show</span>
                <Segmented
                  size="sm"
                  value={scopeFilter}
                  onChange={setScopeFilter}
                  options={[
                    { value: 'all', label: `All alerts (${alerts.length})` },
                    { value: 'current', label: `${commodity.name} only (${alerts.filter((a) => a.commodity === commodity.name).length})` },
                  ]}
                />
              </div>
            )}

            {loading && !data && (
              <div className="p-5 sm:p-6">
                <LoadingState label="Loading your price alerts…" rows={4} className="border-0 bg-transparent p-0" />
              </div>
            )}

            {error && !data && (
              <div className="p-5 sm:p-6">
                <ErrorState title="Could not load your price alerts" message={error.message || 'The server did not respond. Try again.'} onRetry={reload} compact />
              </div>
            )}

            {data && alerts.length === 0 && (
              <div className="p-5 sm:p-6">
                <EmptyState
                  icon={BellRing}
                  title="No price alerts yet"
                  message="Set a target price, a single-day percentage move, a nearby-market opportunity or a new-data alert. Smart Farmer will watch the stored prices and add an in-app notification when your condition is met."
                />
              </div>
            )}

            {data && alerts.length > 0 && filteredAlerts.length === 0 && (
              <div className="p-5 sm:p-6">
                <EmptyState
                  compact
                  icon={BellRing}
                  title={`No alerts for ${commodity.name}`}
                  message="Switch to “All alerts” to see alerts for other commodities, or create a new alert for this one."
                  action={<Button size="sm" variant="outline" onClick={() => setScopeFilter('all')}>Show all alerts</Button>}
                />
              </div>
            )}

            {data && filteredAlerts.length > 0 && (
              <div className="space-y-4 p-5 sm:p-6">
                {error && (
                  <InfoNote tone="warning" title="The latest refresh failed">
                    {error.message} Showing the last loaded alerts.
                  </InfoNote>
                )}
                {filteredAlerts.map((a) => (
                  <AlertCard
                    key={a.id}
                    alert={a}
                    busy={busyId === a.id || deleting}
                    onToggle={toggleAlert}
                    onEdit={openEdit}
                    onDelete={setDeleteTarget}
                  />
                ))}
              </div>
            )}
          </Card>

          {evalResult && (
            <Card tone={evalResult.count > 0 ? 'sand' : 'beige'}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-coffee-500 shadow-soft">
                    {evalResult.count > 0 ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <Info className="h-4 w-4" aria-hidden="true" />}
                  </span>
                  <div className="min-w-0">
                    <p className="eyebrow">Latest alert check</p>
                    <h3 className="mt-0.5 font-display text-base font-semibold text-coffee">
                      {evalResult.count > 0 ? `${evalResult.count} alert${evalResult.count === 1 ? '' : 's'} matched the latest prices` : 'No alert conditions matched right now'}
                    </h3>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{evalResult.message}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEvalResult(null)}
                  className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium text-ink-soft transition hover:bg-white hover:text-coffee"
                >
                  Dismiss
                </button>
              </div>
              {evalResult.triggered?.length > 0 && (
                <ul className="mt-4 space-y-2.5">
                  {evalResult.triggered.map((t) => (
                    <li key={`${t.alert_id}-${t.triggered_on}`} className="rounded-2xl border border-coffee-200/70 bg-white/85 p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="moss" size="sm" dot>Triggered</Badge>
                        <Badge tone="neutral" size="sm">{t.commodity}</Badge>
                        {t.triggered_on && <Badge tone="white" size="sm" icon={Clock3}>{dateShort(t.triggered_on)}</Badge>}
                      </div>
                      <p className="mt-2 font-display text-sm font-semibold text-coffee">{t.title}</p>
                      <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{t.message}</p>
                    </li>
                  ))}
                </ul>
              )}
              {evalResult.count > 0 && (
                <div className="mt-4">
                  <Button size="sm" variant="outline" icon={Bell} to="/notifications">Open notifications inbox</Button>
                </div>
              )}
            </Card>
          )}

          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
            <TrendingUp className="h-3.5 w-3.5 text-coffee-500" aria-hidden="true" />
            <span>Need current prices first? Head back to the</span>
            <span className="font-medium text-coffee">Current prices</span>
            <span>tab above.</span>
          </div>
        </div>
      </div>

      <Disclaimer title="Price alert disclaimer">
        Alerts are evaluated on the prices stored in Smart Farmer (demonstration data unless live ingestion is configured) each time they are checked. A trigger means the stored price met your condition on that date — it does not guarantee you can sell at that price. Confirm rates with your mandi or buyer before acting. Alerts notify you in-app only; nothing is sent by SMS or WhatsApp.
      </Disclaimer>

      {/* Edit threshold modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={editSaving ? () => {} : () => setEditTarget(null)}
        title="Edit alert threshold"
        subtitle={editTarget ? `${editTarget.commodity} · ${editTarget.alert_type_label}` : ''}
        icon={Pencil}
        size="sm"
        footer={(
          <>
            <Button variant="outline" size="sm" onClick={() => setEditTarget(null)} disabled={editSaving}>Cancel</Button>
            <Button size="sm" type="submit" form="edit-alert-form" loading={editSaving}>Save threshold</Button>
          </>
        )}
      >
        {editTarget && (
          <form id="edit-alert-form" onSubmit={saveEdit} className="space-y-4" noValidate>
            <Field
              label={thresholdLabel(editTarget.alert_type)}
              htmlFor="edit-alert-threshold"
              required
              error={editError}
              hint={thresholdHelp(editTarget.alert_type)}
            >
              <Input
                id="edit-alert-threshold"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={editValue}
                onChange={(e) => { setEditValue(e.target.value); setEditError(''); }}
                invalid={Boolean(editError)}
                autoFocus
              />
            </Field>
            <p className="text-xs leading-relaxed text-ink-soft">
              Changing the threshold applies from the next alert check. Trigger history stays as recorded.
            </p>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => { if (!deleting) setDeleteTarget(null); }}
        onConfirm={confirmDelete}
        title="Delete this price alert?"
        message={deleteTarget
          ? `“${deleteTarget.alert_type_label}” for ${deleteTarget.commodity} will be removed permanently. You will stop receiving notifications for this condition.`
          : ''}
        confirmLabel="Delete alert"
        cancelLabel="Keep alert"
        tone="danger"
        icon={Trash2}
        loading={deleting}
      />
    </div>
  );
}
