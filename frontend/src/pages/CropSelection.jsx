import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight, CalendarDays, Check, CheckCircle2, ChevronDown, ChevronUp, Compass, History, IndianRupee,
  Leaf, Plus, RefreshCw, Scale, Sprout, Star, TrendingUp, TriangleAlert,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiPost } from '../services/api';
import {
  IRRIGATION_OPTIONS, SEASON_OPTIONS, SOIL_OPTIONS, WATER_OPTIONS, dateShort, dateTime, inr, num, titleCase, todayISO,
} from '../utils/format';
import CropImage from '../components/app/CropImage';
import {
  Badge, Button, Card, DataBadge, Disclaimer, EmptyState, ErrorState, Field, InfoNote, Input, LoadingState,
  Modal, PageHeader, ProgressBar, ScoreRing, Select,
} from '../components/ui';

const AREA_UNITS = [
  { value: 'acre', label: 'Acre' },
  { value: 'hectare', label: 'Hectare' },
  { value: 'bigha', label: 'Bigha' },
  { value: 'guntha', label: 'Guntha' },
];

const EMPTY_INPUTS = {
  state: '', district: '', season: 'rabi', soil_type: 'loamy', soil_ph: '', land_area: '', area_unit: 'acre',
  water_availability: 'limited', irrigation_method: 'rainfed', temperature_c: '', expected_rainfall_mm: '',
  crop_preference: '', top_n: 5,
};

const ESTIMATED_LABELS = { temperature: 'temperature', rainfall: 'expected rainfall' };

function scoreTone(score) {
  if (score >= 70) return 'moss';
  if (score >= 50) return 'ochre';
  return 'clay';
}

function scoreColor(score) {
  if (score >= 70) return '#5F6C3F';
  if (score >= 50) return '#A97B2B';
  return '#A1553A';
}

function numOrNull(v) {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export default function CropSelection() {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const { data: meta, loading: metaLoading, error: metaError, reload: reloadMeta } = useApi('/meta');
  const { data: farmData } = useApi('/farm');
  const {
    data: historyData, loading: historyLoading, reload: reloadHistory,
  } = useApi('/crops/recommendations');

  const states = meta?.states || [];
  const allCrops = meta?.crops || [];
  const seasonalInfo = meta?.seasons || [];

  const [inputs, setInputs] = useState(EMPTY_INPUTS);
  const [prefilled, setPrefilled] = useState(false);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [resultError, setResultError] = useState('');
  const [expanded, setExpanded] = useState(() => new Set());

  const [selectedSlugs, setSelectedSlugs] = useState([]);
  const [compareResult, setCompareResult] = useState(null);
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState('');

  const [addCrop, setAddCrop] = useState(null);
  const [addForm, setAddForm] = useState({ variety: '', sowing_date: todayISO(), area_used: '', area_unit: 'acre' });
  const [addError, setAddError] = useState('');
  const [adding, setAdding] = useState(false);

  // Prefill from the saved farm (or account) once meta + farm are ready.
  useEffect(() => {
    if (prefilled || !meta) return;
    const farm = farmData?.farm;
    const base = farm
      ? {
          state: farm.state || '',
          district: farm.district || '',
          season: farm.farming_season || 'rabi',
          soil_type: farm.soil_type || 'loamy',
          soil_ph: farm.soil_ph != null ? String(farm.soil_ph) : '',
          land_area: farm.total_area != null ? String(farm.total_area) : '',
          area_unit: farm.area_unit || 'acre',
          water_availability: farm.water_availability || 'limited',
          irrigation_method: farm.irrigation_method || 'rainfed',
        }
      : {
          state: user?.state && states.some((s) => s.name === user.state) ? user.state : '',
          district: user?.district || '',
        };
    setInputs((prev) => ({ ...prev, ...base }));
    setPrefilled(true);
  }, [meta, farmData, user, states, prefilled]);

  function prefillFromFarm() {
    const farm = farmData?.farm;
    if (!farm) {
      toast.info('No farm profile saved yet. Fill the basics below or add your farm on the Farm Profile page.');
      return;
    }
    setInputs((prev) => ({
      ...prev,
      state: farm.state || prev.state,
      district: farm.district || prev.district,
      season: farm.farming_season || prev.season,
      soil_type: farm.soil_type || prev.soil_type,
      soil_ph: farm.soil_ph != null ? String(farm.soil_ph) : prev.soil_ph,
      land_area: farm.total_area != null ? String(farm.total_area) : prev.land_area,
      area_unit: farm.area_unit || prev.area_unit,
      water_availability: farm.water_availability || prev.water_availability,
      irrigation_method: farm.irrigation_method || prev.irrigation_method,
    }));
    setErrors({});
    toast.info('Inputs filled from your saved farm profile.');
  }

  const districts = useMemo(() => {
    const s = states.find((x) => x.name === inputs.state);
    return s?.districts || [];
  }, [states, inputs.state]);

  function update(field, value) {
    setInputs((f) => {
      const next = { ...f, [field]: value };
      if (field === 'state') next.district = '';
      return next;
    });
    setErrors((e) => ({ ...e, [field]: undefined }));
  }

  function validate() {
    const e = {};
    if (!inputs.state) e.state = 'Choose your state.';
    if (!inputs.district) e.district = 'Choose your district.';
    if (!inputs.season) e.season = 'Choose a season.';
    if (!inputs.soil_type) e.soil_type = 'Choose your soil type.';
    if (!inputs.water_availability) e.water_availability = 'Choose water availability.';
    if (!inputs.irrigation_method) e.irrigation_method = 'Choose an irrigation method.';
    if (inputs.land_area !== '') {
      const a = Number(inputs.land_area);
      if (!Number.isFinite(a) || a <= 0) e.land_area = 'Enter an area greater than 0, or leave blank.';
    }
    if (inputs.soil_ph !== '') {
      const ph = Number(inputs.soil_ph);
      if (!Number.isFinite(ph) || ph < 3 || ph > 10) e.soil_ph = 'Soil pH must be between 3.0 and 10.0.';
    }
    if (inputs.temperature_c !== '') {
      const t = Number(inputs.temperature_c);
      if (!Number.isFinite(t) || t < -10 || t > 55) e.temperature_c = 'Temperature should be between -10 and 55 °C.';
    }
    if (inputs.expected_rainfall_mm !== '') {
      const r = Number(inputs.expected_rainfall_mm);
      if (!Number.isFinite(r) || r < 0 || r > 6000) e.expected_rainfall_mm = 'Rainfall should be between 0 and 6000 mm.';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function buildPayload() {
    return {
      state: inputs.state,
      district: inputs.district,
      season: inputs.season,
      soil_type: inputs.soil_type,
      soil_ph: numOrNull(inputs.soil_ph),
      land_area: numOrNull(inputs.land_area),
      area_unit: inputs.area_unit,
      water_availability: inputs.water_availability,
      irrigation_method: inputs.irrigation_method,
      temperature_c: numOrNull(inputs.temperature_c),
      expected_rainfall_mm: numOrNull(inputs.expected_rainfall_mm),
      crop_preference: inputs.crop_preference ? inputs.crop_preference : null,
      top_n: Number(inputs.top_n) || 5,
    };
  }

  async function runRecommend(ev) {
    ev?.preventDefault?.();
    if (submitting) return;
    if (!validate()) {
      toast.warning('Please correct the highlighted inputs.');
      return;
    }
    setSubmitting(true);
    setResultError('');
    setCompareResult(null);
    setCompareError('');
    try {
      const res = await apiPost('/crops/recommend', buildPayload());
      setResult(res);
      setExpanded(new Set(res.top?.[0] ? [res.top[0].slug] : []));
      reloadHistory();
      toast.success(`Scored ${res.count ?? 'the'} crops for your farm. Top pick: ${res.top?.[0]?.name || 'see results'}.`);
      requestAnimationFrame(() => {
        document.getElementById('recommendation-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } catch (err) {
      setResultError(err?.message || 'Could not score crops right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  function toggleExpanded(slug) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  }

  function toggleSlug(slug) {
    setSelectedSlugs((prev) => {
      if (prev.includes(slug)) return prev.filter((s) => s !== slug);
      if (prev.length >= 6) {
        toast.info('You can compare up to 6 crops at a time.');
        return prev;
      }
      return [...prev, slug];
    });
  }

  async function runCompare() {
    if (selectedSlugs.length < 2) {
      toast.info('Select at least 2 crops to compare.');
      return;
    }
    if (!validate()) {
      toast.warning('Fix the highlighted farm inputs before comparing crops.');
      return;
    }
    setComparing(true);
    setCompareError('');
    try {
      const res = await apiPost('/crops/compare', { ...buildPayload(), crop_slugs: selectedSlugs });
      setCompareResult(res);
      requestAnimationFrame(() => {
        document.getElementById('compare-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } catch (err) {
      setCompareError(err?.message || 'Could not compare those crops. Please try again.');
    } finally {
      setComparing(false);
    }
  }

  function openAdd(crop) {
    setAddCrop(crop);
    setAddError('');
    setAddForm({
      variety: crop.default_variety || '',
      sowing_date: todayISO(),
      area_used: inputs.land_area || (farmData?.farm?.total_area != null ? String(farmData.farm.total_area) : '1'),
      area_unit: inputs.area_unit || 'acre',
    });
  }

  async function submitAdd(ev) {
    ev.preventDefault();
    if (adding || !addCrop) return;
    const area = Number(addForm.area_used);
    if (!addForm.sowing_date) {
      setAddError('Choose a sowing date.');
      return;
    }
    if (!Number.isFinite(area) || area <= 0) {
      setAddError('Enter the area used for this crop (greater than 0).');
      return;
    }
    setAdding(true);
    setAddError('');
    try {
      const res = await apiPost('/crops/my', {
        crop_slug: addCrop.slug,
        variety: addForm.variety.trim() || null,
        sowing_date: addForm.sowing_date,
        area_used: area,
        area_unit: addForm.area_unit,
      });
      toast.success(res?.message || `${addCrop.name} was added to your crops.`, { title: 'Crop added' });
      const id = res?.crop?.id;
      setAddCrop(null);
      if (id) navigate(`/tracking/${id}`);
    } catch (err) {
      setAddError(err?.message || 'Could not add this crop. Please try again.');
    } finally {
      setAdding(false);
    }
  }

  function loadHistoryItem(item) {
    const partial = {};
    const map = { state: 'state', district: 'district', season: 'season', soil_type: 'soil_type', soil_ph: 'soil_ph', land_area: 'land_area', area_unit: 'area_unit', water_availability: 'water_availability', irrigation_method: 'irrigation_method' };
    Object.entries(item.inputs || {}).forEach(([k, v]) => {
      if (v == null || v === '') return;
      const target = map[k];
      if (!target) return;
      if (k === 'state' && !states.some((s) => s.name === v)) return;
      partial[target] = String(v);
    });
    setInputs((prev) => ({ ...prev, ...partial }));
    setErrors({});
    toast.info('Saved inputs loaded into the form. You can adjust and re-run the scoring.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (metaLoading && !meta) {
    return (
      <div className="container-page py-8">
        <LoadingState label="Loading the crop catalogue…" rows={4} />
      </div>
    );
  }
  if (metaError && !meta) {
    return (
      <div className="container-page py-8">
        <ErrorState title="Could not load crop inputs" message={metaError.message} onRetry={reloadMeta} />
      </div>
    );
  }

  const top = result?.top || [];
  const topPick = top[0] || null;
  const resultItems = top;
  const historyItems = historyData?.items || [];
  const estimatedGlobal = result?.estimated_inputs || [];

  return (
    <div className="container-page space-y-6 py-7 sm:py-9">
      <PageHeader
        eyebrow="Smart crop selection"
        title="What should I grow this season?"
        description="Tell us about your soil, water and season. Every crop in the catalogue is scored out of 100 across eight transparent factors — so you can see exactly why a crop fits and where it struggles on your farm."
        icon={Compass}
        actions={
          <>
            <Button type="button" variant="outline" icon={RefreshCw} onClick={prefillFromFarm}>Use my farm details</Button>
            <Button type="button" variant="ghost" icon={History} onClick={() => document.getElementById('past-recommendations')?.scrollIntoView({ behavior: 'smooth' })}>
              Past results
            </Button>
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
        {/* Inputs form */}
        <form onSubmit={runRecommend} noValidate>
          <Card tone="white" className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-coffee">
                <Sprout className="h-4.5 w-4.5 text-coffee-500" aria-hidden="true" /> Your farm inputs
              </h2>
              <span className="text-[11px] text-ink-muted">Fields marked <span className="text-clay">*</span> are required</span>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="State" htmlFor="cs-state" error={errors.state} required>
                <Select id="cs-state" value={inputs.state} onChange={(e) => update('state', e.target.value)} placeholder="Choose a state" invalid={Boolean(errors.state)}>
                  {states.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
                </Select>
              </Field>
              <Field label="District" htmlFor="cs-district" error={errors.district} required>
                <Select id="cs-district" value={inputs.district} onChange={(e) => update('district', e.target.value)} placeholder={inputs.state ? 'Choose a district' : 'Choose a state first'} disabled={!inputs.state} invalid={Boolean(errors.district)}>
                  {districts.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              </Field>
              <Field label="Season" htmlFor="cs-season" error={errors.season} required hint={seasonalInfo.find((s) => s.key === inputs.season)?.months}>
                <Select id="cs-season" value={inputs.season} onChange={(e) => update('season', e.target.value)} invalid={Boolean(errors.season)}>
                  {SEASON_OPTIONS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </Select>
              </Field>

              <Field label="Soil type" htmlFor="cs-soil" error={errors.soil_type} required hint="Self-reported — use a soil test if available.">
                <Select id="cs-soil" value={inputs.soil_type} onChange={(e) => update('soil_type', e.target.value)} invalid={Boolean(errors.soil_type)}>
                  {SOIL_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </Select>
              </Field>
              <Field label="Soil pH (optional)" htmlFor="cs-ph" error={errors.soil_ph} hint="3.0–10.0; neutral is around 7.">
                <Input id="cs-ph" type="number" inputMode="decimal" min="3" max="10" step="0.1" placeholder="Unknown — leave blank" value={inputs.soil_ph} onChange={(e) => update('soil_ph', e.target.value)} invalid={Boolean(errors.soil_ph)} />
              </Field>
              <Field label="Land area being planned (optional)" htmlFor="cs-area" error={errors.land_area}>
                <div className="flex gap-2">
                  <Input id="cs-area" type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="e.g. 2.5" value={inputs.land_area} onChange={(e) => update('land_area', e.target.value)} invalid={Boolean(errors.land_area)} />
                  <div className="w-32 shrink-0">
                    <Select aria-label="Area unit" value={inputs.area_unit} onChange={(e) => update('area_unit', e.target.value)}>
                      {AREA_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                    </Select>
                  </div>
                </div>
              </Field>

              <Field label="Water availability" htmlFor="cs-water" error={errors.water_availability} required>
                <Select id="cs-water" value={inputs.water_availability} onChange={(e) => update('water_availability', e.target.value)} invalid={Boolean(errors.water_availability)}>
                  {WATER_OPTIONS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
                </Select>
              </Field>
              <Field label="Irrigation method" htmlFor="cs-irr" error={errors.irrigation_method} required>
                <Select id="cs-irr" value={inputs.irrigation_method} onChange={(e) => update('irrigation_method', e.target.value)} invalid={Boolean(errors.irrigation_method)}>
                  {IRRIGATION_OPTIONS.map((i) => <option key={i.value} value={i.value}>{i.label}</option>)}
                </Select>
              </Field>
              <Field label="Crop preference (optional)" htmlFor="cs-pref" hint="Boosts crops that match your preference (8 points).">
                <Select id="cs-pref" value={inputs.crop_preference} onChange={(e) => update('crop_preference', e.target.value)} placeholder="No preference">
                  {allCrops.map((c) => <option key={c.slug} value={c.name}>{c.name}</option>)}
                </Select>
              </Field>
            </div>

            <div className="mt-5 rounded-2xl border border-coffee-200/70 bg-cream-50 p-4">
              <p className="flex flex-wrap items-center gap-2 text-[12.5px] font-semibold text-coffee">
                Optional climate inputs
                <Badge tone="neutral" size="sm">Left blank = estimated from regional climate norms</Badge>
              </p>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <Field label="Expected seasonal temperature (°C)" htmlFor="cs-temp" error={errors.temperature_c}>
                  <Input id="cs-temp" type="number" inputMode="decimal" step="0.1" placeholder="Estimate from region if blank" value={inputs.temperature_c} onChange={(e) => update('temperature_c', e.target.value)} invalid={Boolean(errors.temperature_c)} />
                </Field>
                <Field label="Expected seasonal rainfall (mm)" htmlFor="cs-rain" error={errors.expected_rainfall_mm}>
                  <Input id="cs-rain" type="number" inputMode="decimal" min="0" step="1" placeholder="Estimate from region if blank" value={inputs.expected_rainfall_mm} onChange={(e) => update('expected_rainfall_mm', e.target.value)} invalid={Boolean(errors.expected_rainfall_mm)} />
                </Field>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="label-base">How many top results?</p>
                <div className="inline-flex gap-1 rounded-full border border-coffee-200 bg-cream-100 p-1" role="group" aria-label="Number of results">
                  {[3, 5, 7, 10].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => update('top_n', n)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${Number(inputs.top_n) === n ? 'bg-coffee text-cream-50 shadow-soft' : 'text-coffee-700 hover:bg-white/70'}`}
                      aria-pressed={Number(inputs.top_n) === n}
                    >
                      Top {n}
                    </button>
                  ))}
                </div>
              </div>
              <Button type="submit" size="lg" loading={submitting} iconRight={submitting ? undefined : ArrowRight}>
                {submitting ? 'Scoring crops…' : 'Find my best-fit crops'}
              </Button>
            </div>

            {resultError && (
              <InfoNote tone="danger" className="mt-4" title="Could not score crops">
                {resultError}
              </InfoNote>
            )}
          </Card>

          <InfoNote tone="warning" className="mt-4" title="GPS is not a soil test">
            Soil type, pH, temperature and rainfall inputs decide most of the score. GPS or map coordinates only personalise weather and distance — they never measure your soil. Confirm soil type, pH and nutrients with a soil test from your KVK or agriculture department.
          </InfoNote>
        </form>

        {/* History + compare picker */}
        <div className="space-y-6">
          <Card tone="beige" className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-coffee">
                <Scale className="h-4.5 w-4.5 text-coffee-500" aria-hidden="true" /> Compare crops
              </h2>
              <Badge tone="neutral" size="sm">{selectedSlugs.length}/6 selected</Badge>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
              Pick 2–6 crops to line up side by side using the same inputs and scoring rules.
            </p>
            <div className="mt-3 flex max-h-60 flex-wrap gap-1.5 overflow-y-auto pr-1">
              {allCrops.map((c) => {
                const active = selectedSlugs.includes(c.slug);
                return (
                  <button
                    key={c.slug}
                    type="button"
                    onClick={() => toggleSlug(c.slug)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-medium transition ${active ? 'border-coffee bg-coffee text-cream-50' : 'border-coffee-200 bg-white text-coffee-700 hover:border-coffee-300'}`}
                  >
                    {active && <Check className="h-3 w-3" aria-hidden="true" />}
                    {c.name.replace(/\s*\(.*\)$/, '')}
                  </button>
                );
              })}
            </div>
            <Button type="button" variant="secondary" size="sm" className="mt-4" icon={Scale} onClick={runCompare} loading={comparing} disabled={selectedSlugs.length < 2}>
              {comparing ? 'Comparing…' : `Compare ${selectedSlugs.length || ''} selected`}
            </Button>
            {compareError && (
              <InfoNote tone="danger" className="mt-3">{compareError}</InfoNote>
            )}
            <p className="mt-2.5 text-[11px] leading-relaxed text-ink-muted">
              Comparison uses the farm inputs currently in the form. It does not change your saved farm profile.
            </p>
          </Card>

          <Card tone="white" className="p-5 sm:p-6" id="past-recommendations">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-coffee">
                <History className="h-4.5 w-4.5 text-coffee-500" aria-hidden="true" /> Past results
              </h2>
              <Badge tone="neutral" size="sm">Last 10</Badge>
            </div>
            {historyLoading && historyItems.length === 0 ? (
              <div className="mt-4 flex items-center gap-2 text-sm text-ink-soft"><RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading history…</div>
            ) : historyItems.length === 0 ? (
              <p className="mt-3 rounded-2xl border border-dashed border-coffee-200 bg-cream-50 p-4 text-sm leading-relaxed text-ink-soft">
                No recommendations saved yet. Run the scoring once and your results will be kept here for reference.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-coffee-100">
                {historyItems.map((h) => (
                  <li key={h.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-display text-[13.5px] font-semibold text-coffee">
                          {h.top_crop_name || titleCase(h.top_crop_slug || 'Result')}
                          {h.top_pick?.score != null && <span className="ml-1.5 font-sans text-[11.5px] font-medium text-ink-soft">· {num(h.top_pick.score, 0)}/100</span>}
                        </p>
                        <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-soft">
                          {[titleCase(h.inputs?.season || ''), titleCase((h.inputs?.soil_type || '').replace(/_/g, ' ')), h.inputs?.water_availability ? `${titleCase(h.inputs.water_availability)} water` : '', h.inputs?.state].filter(Boolean).join(' · ')}
                        </p>
                        <p className="mt-0.5 text-[10.5px] text-ink-muted">{dateTime(h.created_at)}</p>
                      </div>
                      <Button type="button" size="xs" variant="outline" onClick={() => loadHistoryItem(h)}>Load inputs</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {farmData?.farm && (
              <p className="mt-4 border-t border-coffee-100 pt-3 text-[11px] leading-relaxed text-ink-muted">
                Farm snapshot: {farmData.farm.name} · {farmData.farm.village}, {farmData.farm.district}, {farmData.farm.state}. Update these on the Farm Profile page.
              </p>
            )}
          </Card>
        </div>
      </div>

      {/* Comparison results */}
      {compareResult && (
        <section id="compare-results" className="scroll-mt-24">
          <Card tone="white" className="p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Side-by-side comparison</p>
                <h2 className="mt-1 font-display text-2xl font-semibold text-coffee">{compareResult.items?.length || 0} crops scored on the same inputs</h2>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => setCompareResult(null)}>Clear comparison</Button>
            </div>
            <div className="mt-5 overflow-x-auto rounded-2xl border border-coffee-200/70">
              <table className="w-full min-w-[760px] text-left text-[13px]">
                <thead className="bg-cream-100 text-[11px] uppercase tracking-[0.12em] text-ink-soft">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Crop</th>
                    <th className="px-4 py-3 font-semibold">Score</th>
                    <th className="px-4 py-3 font-semibold">Indicative input cost</th>
                    <th className="px-4 py-3 font-semibold">Yield range / acre</th>
                    <th className="px-4 py-3 font-semibold">Harvest if sown today</th>
                    <th className="px-4 py-3 font-semibold">Estimated inputs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-coffee-100 bg-white">
                  {(compareResult.items || []).map((it) => (
                    <tr key={it.slug} className="align-top">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <CropImage src={it.image} alt={it.name} className="h-10 w-10 shrink-0" rounded="rounded-xl" />
                          <div className="min-w-0">
                            <p className="font-display text-[13.5px] font-semibold text-coffee">{it.name}</p>
                            <Badge tone={scoreTone(it.score)} size="sm" className="mt-1">{it.label}</Badge>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <p className="stat-number text-xl">{num(it.score, 0)}<span className="text-[11px] font-normal text-ink-soft">/100</span></p>
                        <ProgressBar value={it.score} tone={scoreTone(it.score)} className="mt-1.5 w-24" />
                      </td>
                      <td className="px-4 py-3">
                        {it.cost_estimate ? (
                          <>
                            <p className="font-medium text-coffee">{inr(it.cost_estimate.total_min)} – {inr(it.cost_estimate.total_max)}</p>
                            <p className="text-[11px] text-ink-soft">{inr(it.cost_estimate.per_acre_min)} – {inr(it.cost_estimate.per_acre_max)} per acre</p>
                          </>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-3">
                        {it.yield_estimate ? (
                          <>
                            <p className="font-medium text-coffee">{num(it.yield_estimate.per_acre_min, 1)} – {num(it.yield_estimate.per_acre_max, 1)} q/acre</p>
                            <p className="text-[11px] text-ink-soft">Estimate, not a guarantee</p>
                          </>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-3 text-[12px] text-ink-soft">
                        {it.harvest_if_sown_today ? `${dateShort(it.harvest_if_sown_today.earliest)} – ${dateShort(it.harvest_if_sown_today.latest)}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-[12px] text-ink-soft">
                        {(it.estimated_inputs || []).length ? (it.estimated_inputs || []).map((k) => ESTIMATED_LABELS[k] || k).join(', ') : 'All from your inputs'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {(compareResult.items || []).map((it) => (
                <div key={it.slug} className="rounded-2xl border border-coffee-200/70 bg-cream-50 p-4">
                  <p className="font-display text-[13.5px] font-semibold text-coffee">{it.name}</p>
                  {it.favourable_points?.length > 0 && (
                    <p className="mt-2 flex items-start gap-1.5 text-[12px] leading-relaxed text-ink-soft"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-moss-700" aria-hidden="true" /><span><span className="font-medium text-coffee">For:</span> {it.favourable_points[0]}</span></p>
                  )}
                  {it.limiting_points?.length > 0 && (
                    <p className="mt-2 flex items-start gap-1.5 text-[12px] leading-relaxed text-ink-soft"><TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ochre-700" aria-hidden="true" /><span><span className="font-medium text-coffee">Watch:</span> {it.limiting_points[0]}</span></p>
                  )}
                </div>
              ))}
            </div>
            <p className="mt-4 text-[11.5px] leading-relaxed text-ink-muted">{compareResult.methodology}</p>
            <Disclaimer className="mt-3">{compareResult.disclaimer}</Disclaimer>
          </Card>
        </section>
      )}

      {/* Recommendation results */}
      <section id="recommendation-results" className="scroll-mt-24 space-y-5">
        {!result ? (
          <Card tone="beige" className="p-0">
            <EmptyState
              icon={Compass}
              title="Your ranked crop shortlist will appear here"
              message="Fill in your farm inputs above and press “Find my best-fit crops”. Each result shows its score, the factors behind it, estimated costs and the harvest window if you sow today."
              className="border-0 bg-transparent"
            />
          </Card>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="eyebrow">Results · {dateShort(result.generated_at)}</p>
                <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-coffee sm:text-[28px]">
                  {topPick ? `${topPick.name} is your top pick` : 'Ranked crop results'}
                </h2>
                <p className="mt-1 text-[13px] text-ink-soft">
                  {result.count} crops scored for {result.inputs?.district ? `${result.inputs.district}, ` : ''}{result.inputs?.state} · {titleCase(result.inputs?.season)} · {titleCase(result.inputs?.soil_type?.replace(/_/g, ' '))} soil
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral" size="sm">Region norm: {num(result.region_norm?.temperature_c, 1)}°C · {num(result.region_norm?.rainfall_mm, 0)} mm</Badge>
                {result.recommendation_id && <Badge tone="moss" size="sm">Saved · #{result.recommendation_id}</Badge>}
              </div>
            </div>

            {(estimatedGlobal.length > 0 || topPick?.estimated_inputs?.length > 0) && (
              <InfoNote tone="warning" title="Some climate inputs were estimated">
                You left {[...new Set([...(estimatedGlobal || []), ...(topPick?.estimated_inputs || [])])].map((k) => ESTIMATED_LABELS[k] || k).join(' and ')} blank, so Smart Farmer used regional seasonal norms
                {result.region_norm ? ` (${num(result.region_norm.temperature_c, 1)}°C and ${num(result.region_norm.rainfall_mm, 0)} mm for ${result.region_norm.state}, ${titleCase(result.region_norm.season)})` : ''}. Those factors are flagged as estimated below — enter your own values for a sharper score.
              </InfoNote>
            )}

            {/* Top pick highlight */}
            {topPick && (
              <Card tone="coffee" className="relative overflow-hidden p-5 sm:p-7">
                <div className="paper-grain pointer-events-none absolute inset-0 opacity-20" aria-hidden="true" />
                <div className="relative grid gap-5 lg:grid-cols-[auto_1fr_auto] lg:items-center">
                  <div className="flex items-center gap-4">
                    <CropImage src={topPick.image} alt={topPick.name} className="h-24 w-24 shrink-0" rounded="rounded-3xl" eager />
                    <ScoreRing
                      value={topPick.score}
                      max={100}
                      size={88}
                      stroke={7}
                      tone="#E3CDB5"
                      track="rgba(245,235,221,0.2)"
                      label={num(topPick.score, 0)}
                      sublabel="Score"
                      textClass="text-cream-50 text-2xl"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-cream-100 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-coffee">
                        <Star className="h-3 w-3 fill-ochre text-ochre" aria-hidden="true" /> Top pick
                      </span>
                      <span className="rounded-full border border-cream-100/25 bg-white/10 px-2.5 py-1 text-[10.5px] font-medium text-cream-100">{topPick.label}</span>
                      <span className="rounded-full border border-cream-100/25 bg-white/10 px-2.5 py-1 text-[10.5px] font-medium text-cream-100">{topPick.category}</span>
                    </div>
                    <h3 className="mt-2 font-display text-2xl font-semibold leading-snug text-cream-50 sm:text-[26px]">{topPick.name}</h3>
                    <p className="mt-1 text-[13px] leading-relaxed text-cream-100/85">{topPick.why}</p>
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-cream-200/85">
                      <span>Default variety: <span className="font-medium text-cream-50">{topPick.default_variety}</span></span>
                      <span>Confidence: <span className="font-medium text-cream-50">{topPick.confidence}</span></span>
                      <span>{(topPick.seasons || []).map(titleCase).join(', ')}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-2">
                    <Button type="button" variant="secondary" className="bg-cream-100 text-coffee hover:bg-white" icon={Plus} onClick={() => openAdd(topPick)}>
                      Add to my crops
                    </Button>
                    <Button type="button" variant="outline" className="border-cream-100/35 bg-transparent text-cream-50 hover:bg-white/10 hover:text-cream-50" onClick={() => document.getElementById(`crop-card-${topPick.slug}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>
                      See full breakdown
                    </Button>
                  </div>
                </div>
              </Card>
            )}

            {/* Result cards */}
            <div className="space-y-4">
              {resultItems.map((crop, idx) => {
                const open = expanded.has(crop.slug);
                const factors = crop.factors || [];
                return (
                  <Card key={crop.slug} id={`crop-card-${crop.slug}`} tone="white" className="scroll-mt-24 p-5 sm:p-6">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                      <CropImage src={crop.image} alt={crop.name} className="h-28 w-full shrink-0 sm:h-28 sm:w-28" rounded="rounded-2xl" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-cream-100 text-[11px] font-semibold text-coffee">#{idx + 1}</span>
                              <h3 className="font-display text-[20px] font-semibold leading-snug text-coffee">{crop.name}</h3>
                              <Badge tone={scoreTone(crop.score)}>{crop.label}</Badge>
                            </div>
                            <p className="mt-1 text-xs text-ink-soft">
                              {crop.category} · {crop.commodity} · Default variety: <span className="font-medium text-coffee">{crop.default_variety}</span>
                              {crop.local_names?.length > 0 ? ` · Also called ${crop.local_names.slice(0, 3).join(', ')}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <ScoreRing value={crop.score} max={100} size={58} stroke={5} tone={scoreColor(crop.score)} label={num(crop.score, 0)} />
                          </div>
                        </div>

                        <p className="mt-3 text-[13.5px] leading-relaxed text-ink">{crop.why}</p>

                        <div className="mt-3 flex flex-wrap gap-1.5">
                          <Badge tone="moss" size="sm" icon={Check}>+{num(crop.favourable_points?.length || 0, 0)} strengths</Badge>
                          {(crop.limiting_points?.length || 0) > 0 && (
                            <Badge tone="ochre" size="sm" icon={TriangleAlert}>{crop.limiting_points.length} limitation{crop.limiting_points.length === 1 ? '' : 's'}</Badge>
                          )}
                          {(crop.estimated_inputs || []).length > 0 && (
                            <Badge tone="neutral" size="sm">Estimated: {(crop.estimated_inputs || []).map((k) => ESTIMATED_LABELS[k] || k).join(', ')}</Badge>
                          )}
                          <Badge tone="neutral" size="sm">Confidence: {crop.confidence}</Badge>
                        </div>
                      </div>
                    </div>

                    {/* Estimates grid */}
                    <div className="mt-5 grid gap-3 md:grid-cols-3">
                      <div className="rounded-2xl border border-coffee-200/70 bg-cream-50 p-4">
                        <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-muted"><IndianRupee className="h-3.5 w-3.5" aria-hidden="true" /> Indicative input cost</p>
                        {crop.cost_estimate ? (
                          <>
                            <p className="stat-number mt-1.5 text-xl">{inr(crop.cost_estimate.total_min)} – {inr(crop.cost_estimate.total_max)}</p>
                            <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                              {inr(crop.cost_estimate.per_acre_min)} – {inr(crop.cost_estimate.per_acre_max)}/acre for {num(crop.cost_estimate.area_acres, 2)} {crop.cost_estimate.area_unit_used || inputs.area_unit}
                            </p>
                          </>
                        ) : <p className="mt-2 text-sm text-ink-soft">Not available</p>}
                      </div>
                      <div className="rounded-2xl border border-coffee-200/70 bg-cream-50 p-4">
                        <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-muted"><TrendingUp className="h-3.5 w-3.5" aria-hidden="true" /> Yield estimate</p>
                        {crop.yield_estimate ? (
                          <>
                            <p className="stat-number mt-1.5 text-xl">{num(crop.yield_estimate.per_acre_min, 1)} – {num(crop.yield_estimate.per_acre_max, 1)} <span className="font-sans text-xs font-medium text-ink-soft">q/acre</span></p>
                            <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">Broad range, not a guaranteed yield. {crop.yield_estimate.note}</p>
                          </>
                        ) : <p className="mt-2 text-sm text-ink-soft">Not available</p>}
                      </div>
                      <div className="rounded-2xl border border-coffee-200/70 bg-cream-50 p-4">
                        <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-muted"><CalendarDays className="h-3.5 w-3.5" aria-hidden="true" /> Harvest if sown today</p>
                        {crop.harvest_if_sown_today ? (
                          <>
                            <p className="stat-number mt-1.5 text-[17px] leading-snug">{dateShort(crop.harvest_if_sown_today.earliest, { year: false })} – {dateShort(crop.harvest_if_sown_today.latest)}</p>
                            <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">{crop.harvest_if_sown_today.note}</p>
                          </>
                        ) : <p className="mt-2 text-sm text-ink-soft">Not available</p>}
                      </div>
                    </div>

                    {/* Strengths & limitations */}
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-moss-700">What works in your favour</p>
                        <ul className="mt-2 space-y-1.5">
                          {(crop.favourable_points || []).map((p, i) => (
                            <li key={i} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-soft"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-moss-700" aria-hidden="true" /><span>{p}</span></li>
                          ))}
                          {(crop.favourable_points || []).length === 0 && <li className="text-xs text-ink-muted">No strong favourable factors for these inputs.</li>}
                        </ul>
                      </div>
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-clay-700">Limitations &amp; risks to plan for</p>
                        <ul className="mt-2 space-y-1.5">
                          {[...(crop.limiting_points || []), ...(crop.risks || [])].map((p, i) => (
                            <li key={i} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-ink-soft">
                              <TriangleAlert className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${i < (crop.limiting_points?.length || 0) ? 'text-ochre-700' : 'text-clay-700'}`} aria-hidden="true" />
                              <span>{p}</span>
                            </li>
                          ))}
                          {(crop.limiting_points || []).length + (crop.risks || []).length === 0 && <li className="text-xs text-ink-muted">No major limitations flagged for these inputs.</li>}
                        </ul>
                      </div>
                    </div>

                    {/* Factor breakdown */}
                    <div className="mt-5 border-t border-coffee-100 pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleExpanded(crop.slug)}
                          aria-expanded={open}
                          className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-coffee transition hover:text-coffee-700"
                        >
                          {open ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
                          {open ? 'Hide factor-by-factor breakdown' : 'See factor-by-factor breakdown (8 factors)'}
                        </button>
                        <Button type="button" size="sm" icon={Plus} onClick={() => openAdd(crop)}>Add to my crops</Button>
                      </div>

                      {open && (
                        <div className="mt-4">
                          <div className="grid gap-2.5 sm:grid-cols-2">
                            {factors.map((f) => {
                              const tone = f.status === 'favourable' ? 'moss' : f.status === 'limiting' || f.status === 'unsuitable' ? 'clay' : 'ochre';
                              return (
                                <div key={f.key} className="rounded-2xl border border-coffee-200/60 bg-cream-50/70 p-3">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="text-[12.5px] font-semibold text-coffee">
                                      {f.label}
                                      {f.estimated && <span className="ml-1.5 rounded-full bg-ochre-50 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-ochre-700">Estimated</span>}
                                    </p>
                                    <span className="shrink-0 text-[11.5px] font-medium tabular-nums text-ink-soft">{num(f.score, f.score % 1 === 0 ? 0 : 1)} / {f.max}</span>
                                  </div>
                                  <ProgressBar value={f.score} max={f.max} tone={tone} className="mt-2" />
                                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-soft">{f.note}</p>
                                </div>
                              );
                            })}
                          </div>

                          {crop.requirement_summary && (
                            <div className="mt-4 rounded-2xl border border-coffee-200/60 bg-white p-4">
                              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">Crop requirement snapshot</p>
                              <div className="mt-2 grid gap-x-6 gap-y-1.5 text-[12px] sm:grid-cols-2 lg:grid-cols-3">
                                {[
                                  ['Soil types', (crop.requirement_summary.soil_types || []).map(titleCase).join(', ')],
                                  ['Soil pH', crop.requirement_summary.ph_range || (crop.requirement_summary.ph_min != null ? `${crop.requirement_summary.ph_min}–${crop.requirement_summary.ph_max}` : null)],
                                  ['Temperature', crop.requirement_summary.temperature_c != null ? `${crop.requirement_summary.temperature_c}°C` : crop.requirement_summary.temp_range || null],
                                  ['Rainfall', crop.requirement_summary.rainfall_mm != null ? `${crop.requirement_summary.rainfall_mm} mm` : null],
                                  ['Water requirement', crop.requirement_summary.water_requirement],
                                  ['Duration', crop.requirement_summary.duration_days != null ? `${crop.requirement_summary.duration_days} days` : null],
                                  ['Seasons', (crop.requirement_summary.seasons || []).map(titleCase).join(', ')],
                                  ['Sowing window', crop.requirement_summary.sowing_window],
                                  ['Harvest window', crop.requirement_summary.harvest_window],
                                ].filter(([, v]) => v != null && v !== '' && !(Array.isArray(v) && v.length === 0)).map(([k, v]) => (
                                  <p key={k} className="text-ink-soft"><span className="font-medium text-coffee">{k}:</span> {String(v)}</p>
                                ))}
                              </div>
                            </div>
                          )}

                          <p className="mt-3 text-[11px] leading-relaxed text-ink-muted">
                            Indicative costs, yields and harvest dates are broad ranges from the crop knowledge base — actual results depend on variety, sowing date, management, weather and market. Confirm locally.
                          </p>
                        </div>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>

            <Card tone="beige" className="p-5">
              <h3 className="font-display text-[15px] font-semibold text-coffee">How the score is built</h3>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-soft">{result.methodology}</p>
              {result.weights && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {Object.entries(result.weights).map(([k, v]) => (
                    <span key={k} className="rounded-full border border-coffee-200 bg-white px-2.5 py-1 text-[11px] font-medium text-coffee-700">{titleCase(k)} · {v}</span>
                  ))}
                </div>
              )}
            </Card>
            <Disclaimer>{result.disclaimer}</Disclaimer>
          </>
        )}
      </section>

      {/* Add crop modal */}
      <Modal
        open={Boolean(addCrop)}
        onClose={() => { if (!adding) setAddCrop(null); }}
        title={addCrop ? `Add ${addCrop.name} to my crops` : 'Add crop'}
        subtitle="We will prepare a sowing-to-harvest task calendar from the sowing date you enter."
        icon={Sprout}
        size="md"
      >
        {addCrop && (
          <form onSubmit={submitAdd} noValidate className="space-y-4">
            {addError && <InfoNote tone="danger">{addError}</InfoNote>}
            <div className="flex items-center gap-3 rounded-2xl border border-coffee-200/70 bg-cream-50 p-3.5">
              <CropImage src={addCrop.image} alt={addCrop.name} className="h-14 w-14 shrink-0" rounded="rounded-xl" />
              <div className="min-w-0">
                <p className="font-display text-sm font-semibold text-coffee">{addCrop.name}</p>
                <p className="text-xs text-ink-soft">Score {num(addCrop.score, 0)}/100 · {addCrop.label} · {addCrop.category}</p>
              </div>
            </div>
            <Field label="Variety / seed type (optional)" htmlFor="add-variety" hint={`Default variety: ${addCrop.default_variety || 'common'}. Type a local variety if you know it.`}>
              <Input id="add-variety" placeholder={addCrop.default_variety || 'e.g. local variety'} value={addForm.variety} onChange={(e) => setAddForm((f) => ({ ...f, variety: e.target.value }))} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Sowing date" htmlFor="add-sowing" required>
                <Input id="add-sowing" type="date" max={todayISO()} value={addForm.sowing_date} onChange={(e) => setAddForm((f) => ({ ...f, sowing_date: e.target.value }))} />
              </Field>
              <Field label="Area used for this crop" htmlFor="add-area" required>
                <div className="flex gap-2">
                  <Input id="add-area" type="number" inputMode="decimal" min="0.01" step="0.01" value={addForm.area_used} onChange={(e) => setAddForm((f) => ({ ...f, area_used: e.target.value }))} />
                  <div className="w-28 shrink-0">
                    <Select aria-label="Area unit" value={addForm.area_unit} onChange={(e) => setAddForm((f) => ({ ...f, area_unit: e.target.value }))}>
                      {AREA_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                    </Select>
                  </div>
                </div>
              </Field>
            </div>
            <p className="text-[11.5px] leading-relaxed text-ink-soft">
              Sowing date drives days after sowing, the current growth stage, weather advisories, threat windows and task due dates. Choosing a date in the past is fine — Smart Farmer starts from today&apos;s stage.
            </p>
            <div className="flex flex-wrap justify-end gap-2 border-t border-coffee-100 pt-4">
              <Button type="button" variant="ghost" onClick={() => setAddCrop(null)} disabled={adding}>Cancel</Button>
              <Button type="submit" loading={adding} icon={Plus}>{adding ? 'Adding crop…' : 'Add crop & build calendar'}</Button>
            </div>
          </form>
        )}
      </Modal>

      <Disclaimer>
        Suitability scores, cost estimates, yield ranges and harvest windows are planning aids built from the crop knowledge base and the inputs you provide. They are not guarantees and do not replace a soil test, local weather forecast or advice from your KVK / agriculture officer.
      </Disclaimer>
    </div>
  );
}
