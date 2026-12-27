import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2, Crosshair, ExternalLink, LocateFixed, MapPin, RefreshCw, Save, Sprout, Tractor, Trash2, TriangleAlert,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useToast } from '../context/ToastContext';
import { apiDelete, apiPatch, apiPut } from '../services/api';
import { IRRIGATION_OPTIONS, SEASON_OPTIONS, SOIL_OPTIONS, WATER_OPTIONS, dateTime, num } from '../utils/format';
import LeafletMap from '../components/app/LeafletMap';
import {
  Badge, Button, Card, Detail, Disclaimer, ErrorState, Field, InfoNote, Input, LoadingState,
  PageHeader, Select, Textarea,
} from '../components/ui';

const AREA_UNIT_OPTIONS_FALLBACK = [
  { value: 'acre', label: 'Acre' },
  { value: 'hectare', label: 'Hectare' },
  { value: 'bigha', label: 'Bigha' },
  { value: 'guntha', label: 'Guntha' },
];

function formatAreaUnit(unit) {
  return AREA_UNIT_OPTIONS_FALLBACK.find((u) => u.value === unit)?.label.toLowerCase() || unit || 'acres';
}

const EMPTY_FORM = {
  name: '', state: '', district: '', village: '', county: '',
  total_area: '', area_unit: 'acre', soil_type: 'loamy', soil_ph: '',
  water_availability: 'limited', irrigation_method: 'rainfed', farming_season: 'kharif', previous_crops: '',
};

function toForm(farm, user) {
  if (!farm) {
    return {
      ...EMPTY_FORM,
      state: user?.state || '',
      district: user?.district || '',
      village: user?.village || '',
    };
  }
  return {
    name: farm.name || '',
    state: farm.state || '',
    district: farm.district || '',
    village: farm.village || '',
    total_area: farm.total_area != null ? String(farm.total_area) : '',
    area_unit: farm.area_unit || 'acre',
    soil_type: farm.soil_type || 'loamy',
    soil_ph: farm.soil_ph != null ? String(farm.soil_ph) : '',
    water_availability: farm.water_availability || 'limited',
    irrigation_method: farm.irrigation_method || 'rainfed',
    farming_season: farm.farming_season || 'kharif',
    previous_crops: farm.previous_crops || '',
  };
}

export default function FarmProfile() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi('/farm');
  const { data: meta } = useApi('/meta');
  const states = meta?.states || [];
  const units = meta?.units?.area_units || meta?.units?.area || null;

  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [coords, setCoords] = useState({ lat: '', lon: '' });
  const [locSource, setLocSource] = useState('map');
  const [locBusy, setLocBusy] = useState('');
  const [formError, setFormError] = useState('');

  const farm = data?.farm || null;
  const resolved = data?.resolved_location || null;
  const locations = data?.locations || [];

  useEffect(() => {
    if (!data) return;
    setForm(toForm(data.farm, null));
    if (data.farm?.latitude != null && data.farm?.longitude != null) {
      setCoords({ lat: String(data.farm.latitude), lon: String(data.farm.longitude) });
      setLocSource(data.farm.location_source || 'manual');
    } else {
      setCoords({ lat: '', lon: '' });
    }
    setErrors({});
    setFormError('');
  }, [data]);

  const districts = useMemo(() => {
    const s = states.find((x) => x.name === form.state);
    return s?.districts || [];
  }, [states, form.state]);

  const latN = Number(coords.lat);
  const lonN = Number(coords.lon);
  const hasCoords = coords.lat !== '' && coords.lon !== '' && Number.isFinite(latN) && Number.isFinite(lonN);
  const mapCenter = hasCoords
    ? [latN, lonN]
    : resolved
      ? [resolved.lat, resolved.lon]
      : [22.9734, 78.6569];
  const mapZoom = hasCoords ? 12 : resolved ? 9 : 5;

  function update(field, value) {
    setForm((f) => {
      const next = { ...f, [field]: value };
      if (field === 'state') next.district = '';
      return next;
    });
    setErrors((e) => ({ ...e, [field]: undefined }));
    setFormError('');
  }

  function validate() {
    const e = {};
    if (form.name.trim().length < 2) e.name = 'Give your farm a name (at least 2 characters).';
    if (!form.state) e.state = 'Choose your state.';
    if (!form.district) e.district = 'Choose your district.';
    if (!form.village.trim()) e.village = 'Enter your village or town.';
    const area = Number(form.total_area);
    if (!form.total_area || !Number.isFinite(area) || area <= 0) e.total_area = 'Enter your total farm area (greater than 0).';
    if (form.soil_ph !== '' && (Number.isNaN(Number(form.soil_ph)) || Number(form.soil_ph) < 3 || Number(form.soil_ph) > 10)) {
      e.soil_ph = 'Soil pH should be between 3.0 and 10.0. Leave blank if unknown.';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function saveFarm(ev) {
    ev?.preventDefault?.();
    if (saving || !validate()) return;
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        name: form.name.trim().replace(/\s+/g, ' '),
        state: form.state,
        district: form.district,
        village: form.village.trim().replace(/\s+/g, ' '),
        total_area: Number(form.total_area),
        area_unit: form.area_unit,
        soil_type: form.soil_type,
        soil_ph: form.soil_ph === '' ? null : Number(form.soil_ph),
        water_availability: form.water_availability,
        irrigation_method: form.irrigation_method,
        farming_season: form.farming_season,
        previous_crops: form.previous_crops.trim() || null,
        latitude: hasCoords ? latN : null,
        longitude: hasCoords ? lonN : null,
        location_source: hasCoords ? (['gps', 'manual', 'map'].includes(locSource) ? locSource : 'manual') : null,
      };
      const res = await apiPut('/farm', payload);
      toast.success(res?.message || 'Farm profile saved.', { title: farm ? 'Profile updated' : 'Farm created' });
      reload();
    } catch (err) {
      setFormError(err?.message || 'Could not save the farm profile.');
      toast.error(err?.message || 'Could not save the farm profile.');
    } finally {
      setSaving(false);
    }
  }

  function placePin([lat, lon]) {
    setCoords({ lat: String(lat), lon: String(lon) });
    setLocSource('map');
  }

  async function saveLocation(sourceOverride) {
    if (!farm) {
      toast.info('Save your farm profile first, then drop a pin or use GPS.');
      return;
    }
    if (!hasCoords) {
      toast.warning('Place a pin on the map or enter latitude and longitude first.');
      return;
    }
    const source = sourceOverride || (['gps', 'manual', 'map'].includes(locSource) ? locSource : 'manual');
    setLocBusy('save');
    try {
      const res = await apiPatch('/farm/location', {
        latitude: latN,
        longitude: lonN,
        source,
        label: source === 'gps' ? 'GPS location' : source === 'map' ? 'Map pin' : 'Manual coordinates',
      });
      toast.success(res?.message || 'Farm coordinates saved.');
      reload();
    } catch (err) {
      toast.error(err?.message || 'Could not save farm coordinates.');
    } finally {
      setLocBusy('');
    }
  }

  async function removeLocation() {
    if (!farm) return;
    setLocBusy('remove');
    try {
      const res = await apiDelete('/farm/location');
      toast.success(res?.message || 'Coordinates cleared.');
      reload();
    } catch (err) {
      toast.error(err?.message || 'Could not clear farm coordinates.');
    } finally {
      setLocBusy('');
    }
  }

  function useGps() {
    if (!navigator.geolocation) {
      toast.warning('This browser does not share GPS location. Drop a pin on the map or type coordinates instead.');
      return;
    }
    setLocBusy('gps');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lon = Number(pos.coords.longitude.toFixed(6));
        setCoords({ lat: String(lat), lon: String(lon) });
        setLocSource('gps');
        setLocBusy('');
        if (farm) {
          apiPatch('/farm/location', { latitude: lat, longitude: lon, source: 'gps', label: 'GPS location' })
            .then(() => {
              toast.success('Farm coordinates captured from this device’s GPS.');
              reload();
            })
            .catch((err) => toast.error(err?.message || 'GPS captured, but could not be saved to your farm.'));
        } else {
          toast.info('Location captured. Save your farm profile to keep these coordinates.');
        }
      },
      (err) => {
        setLocBusy('');
        const msg =
          err?.code === 1
            ? 'Location permission was denied. Drop a pin on the map or enter coordinates manually.'
            : 'Could not get a GPS fix. Drop a pin on the map or enter coordinates manually.';
        toast.warning(msg);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  }

  if (loading && !data) {
    return (
      <div className="container-page py-8">
        <LoadingState label="Loading your farm profile…" rows={5} />
      </div>
    );
  }
  if (error && !data) {
    return (
      <div className="container-page py-8">
        <ErrorState
          title="Could not load your farm profile"
          message={error.message || 'Please check your connection and try again.'}
          onRetry={reload}
        />
      </div>
    );
  }

  return (
    <div className="container-page space-y-6 py-7 sm:py-9">
      <PageHeader
        eyebrow="Farm profile"
        title={farm ? farm.name : 'Tell us about your farm'}
        description="Your land, soil, water and location inputs power crop suitability, weather advisories, stage-aware guides and market distance estimates. Save once — every module reads from here."
        icon={Tractor}
        actions={
          farm ? (
            <Badge tone="moss" dot>
              {num(farm.total_area, 2)} {formatAreaUnit(farm.area_unit)} · {farm.village}, {farm.state}
            </Badge>
          ) : null
        }
      />

      {formError && (
        <InfoNote tone="danger" title="Could not save farm profile">
          {formError}
        </InfoNote>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        {/* Form */}
        <form onSubmit={saveFarm} noValidate className="space-y-6">
          <Card tone="white" className="p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-cream-100 text-coffee-600"><Sprout className="h-4 w-4" aria-hidden="true" /></span>
              <h2 className="font-display text-lg font-semibold text-coffee">Farm identity</h2>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Farm name" htmlFor="farm-name" error={errors.name} required className="sm:col-span-2">
                <Input
                  id="farm-name"
                  placeholder="e.g. Lakshmi Devi Farm"
                  value={form.name}
                  onChange={(e) => update('name', e.target.value)}
                  invalid={Boolean(errors.name)}
                />
              </Field>
              <Field label="State" htmlFor="farm-state" error={errors.state} required>
                <Select
                  id="farm-state"
                  value={form.state}
                  onChange={(e) => update('state', e.target.value)}
                  placeholder={states.length ? 'Choose a state' : 'Loading states…'}
                  disabled={states.length === 0}
                  invalid={Boolean(errors.state)}
                >
                  {states.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
                </Select>
              </Field>
              <Field label="District" htmlFor="farm-district" error={errors.district} required>
                <Select
                  id="farm-district"
                  value={form.district}
                  onChange={(e) => update('district', e.target.value)}
                  placeholder={form.state ? 'Choose a district' : 'Choose a state first'}
                  disabled={!form.state}
                  invalid={Boolean(errors.district)}
                >
                  {districts.map((d) => <option key={d} value={d}>{d}</option>)}
                </Select>
              </Field>
              <Field label="Village / town" htmlFor="farm-village" error={errors.village} required className="sm:col-span-2">
                <Input
                  id="farm-village"
                  placeholder="e.g. Hadinaru"
                  value={form.village}
                  onChange={(e) => update('village', e.target.value)}
                  invalid={Boolean(errors.village)}
                />
              </Field>
            </div>
          </Card>

          <Card tone="white" className="p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-cream-100 text-coffee-600"><Tractor className="h-4 w-4" aria-hidden="true" /></span>
              <h2 className="font-display text-lg font-semibold text-coffee">Land &amp; season</h2>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Total farm area" htmlFor="farm-area" error={errors.total_area} required>
                <Input
                  id="farm-area"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  placeholder="e.g. 2.5"
                  value={form.total_area}
                  onChange={(e) => update('total_area', e.target.value)}
                  invalid={Boolean(errors.total_area)}
                />
              </Field>
              <Field label="Area unit" htmlFor="farm-unit" required>
                <Select id="farm-unit" value={form.area_unit} onChange={(e) => update('area_unit', e.target.value)}>
                  {AREA_UNIT_OPTIONS_FALLBACK.map((u) => (
                    <option key={u.value} value={u.value}>{u.label}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Current / upcoming season" htmlFor="farm-season" required hint="Used to compare crop calendars and seasonal recommendations.">
                <Select id="farm-season" value={form.farming_season} onChange={(e) => update('farming_season', e.target.value)}>
                  {SEASON_OPTIONS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </Select>
              </Field>
              <Field label="Previous crops (optional)" htmlFor="farm-prev" className="sm:col-span-2" hint="What grew here in the last 1–2 seasons? Helps with rotation and residual-moisture advice.">
                <Textarea
                  id="farm-prev"
                  rows={2}
                  placeholder="e.g. Rice (kharif), onion (rabi)"
                  value={form.previous_crops}
                  onChange={(e) => update('previous_crops', e.target.value)}
                />
              </Field>
            </div>
            {units && (
              <p className="mt-3 text-[11px] text-ink-muted">
                Conversions used across the app: {typeof units === 'object' ? Object.entries(units).map(([k, v]) => `${k}: ${v}`).slice(0, 5).join(' · ') : ''}
              </p>
            )}
          </Card>

          <Card tone="white" className="p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-cream-100 text-coffee-600"><TriangleAlert className="h-4 w-4" aria-hidden="true" /></span>
              <h2 className="font-display text-lg font-semibold text-coffee">Soil, water &amp; irrigation</h2>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Soil type" htmlFor="farm-soil" required>
                <Select id="farm-soil" value={form.soil_type} onChange={(e) => update('soil_type', e.target.value)}>
                  {SOIL_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </Select>
              </Field>
              <Field label="Soil pH (optional)" htmlFor="farm-ph" error={errors.soil_ph} hint="From a soil test if available — 6.5–7.5 is neutral. Leave blank if unknown.">
                <Input
                  id="farm-ph"
                  type="number"
                  inputMode="decimal"
                  min="3"
                  max="10"
                  step="0.1"
                  placeholder="e.g. 7.2"
                  value={form.soil_ph}
                  onChange={(e) => update('soil_ph', e.target.value)}
                  invalid={Boolean(errors.soil_ph)}
                />
              </Field>
              <Field label="Water availability" htmlFor="farm-water" required>
                <Select id="farm-water" value={form.water_availability} onChange={(e) => update('water_availability', e.target.value)}>
                  {WATER_OPTIONS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
                </Select>
              </Field>
              <Field label="Irrigation method" htmlFor="farm-irr" required>
                <Select id="farm-irr" value={form.irrigation_method} onChange={(e) => update('irrigation_method', e.target.value)}>
                  {IRRIGATION_OPTIONS.map((i) => <option key={i.value} value={i.value}>{i.label}</option>)}
                </Select>
              </Field>
            </div>

            <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-ochre/30 bg-ochre-50 p-3.5 text-xs leading-relaxed text-coffee-800">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-ochre-700" aria-hidden="true" />
              <span>
                <strong className="font-semibold text-coffee">Soil inputs are self-reported.</strong> Smart Farmer does not test soil. Planting and nutrient decisions work best when soil type, pH and organic carbon are confirmed with a soil test from your KVK or agriculture department. GPS coordinates are never a soil test.
              </span>
            </div>
          </Card>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" size="lg" loading={saving} icon={Save}>
              {saving ? 'Saving farm…' : farm ? 'Save farm profile' : 'Create farm profile'}
            </Button>
            <span className="text-xs text-ink-soft">Fields marked <span className="text-clay">*</span> are required.</span>
          </div>
        </form>

        {/* Location column */}
        <div className="space-y-6">
          <Card tone="beige" className="p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Farm location</p>
                <h2 className="mt-1 font-display text-lg font-semibold text-coffee">Pin your field on the map</h2>
              </div>
              <MapPin className="h-5 w-5 shrink-0 text-clay" aria-hidden="true" />
            </div>
            <p className="mt-2 text-[12.5px] leading-relaxed text-ink-soft">
              A pin sharpens weather advisories and straight-line distance estimates to mandis. Click the map to place it, or use your device&apos;s GPS.
            </p>

            <div className="mt-4">
              <LeafletMap
                center={mapCenter}
                zoom={mapZoom}
                height={300}
                markers={hasCoords ? [{ id: 'farm-pin', position: [latN, lonN], variant: 'origin' }] : []}
                onPick={placePin}
              />
            </div>

            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              <Field label="Latitude" htmlFor="farm-lat">
                <Input
                  id="farm-lat"
                  type="number"
                  step="0.000001"
                  min="6"
                  max="38"
                  placeholder="e.g. 12.2958"
                  value={coords.lat}
                  onChange={(e) => { setCoords((c) => ({ ...c, lat: e.target.value })); setLocSource('manual'); }}
                />
              </Field>
              <Field label="Longitude" htmlFor="farm-lon">
                <Input
                  id="farm-lon"
                  type="number"
                  step="0.000001"
                  min="67"
                  max="98.5"
                  placeholder="e.g. 76.6394"
                  value={coords.lon}
                  onChange={(e) => { setCoords((c) => ({ ...c, lon: e.target.value })); setLocSource('manual'); }}
                />
              </Field>
            </div>
            <p className="mt-1.5 text-[11px] text-ink-muted">Coordinates must be inside India (lat 6–38, lon 67–98.5).</p>

            <div className="mt-4 flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" icon={LocateFixed} onClick={useGps} loading={locBusy === 'gps'} disabled={Boolean(locBusy) && locBusy !== 'gps'}>
                Use my GPS location
              </Button>
              <Button type="button" size="sm" onClick={() => saveLocation()} loading={locBusy === 'save'} disabled={!farm || !hasCoords || (Boolean(locBusy) && locBusy !== 'save')} icon={CheckCircle2}>
                Save pin to farm
              </Button>
              {farm && (farm.latitude != null || farm.longitude != null) && (
                <Button type="button" size="sm" variant="danger" icon={Trash2} onClick={removeLocation} loading={locBusy === 'remove'} disabled={Boolean(locBusy) && locBusy !== 'remove'}>
                  Remove saved coordinates
                </Button>
              )}
            </div>
            {!farm && (
              <p className="mt-2.5 rounded-xl border border-dashed border-coffee-200 bg-white/70 px-3 py-2 text-[11.5px] text-ink-soft">
                Save your farm profile first (left) — the pin you drop here is included when you save for the first time.
              </p>
            )}
            {farm && (
              <p className="mt-2.5 text-[11px] leading-relaxed text-ink-soft">
                Tip: &ldquo;Save pin to farm&rdquo; updates coordinates right away without resubmitting the whole form. Saving the full farm profile also stores the pin shown above.
              </p>
            )}
          </Card>

          <Card tone="white" className="p-5 sm:p-6">
            <p className="eyebrow">Resolved weather location</p>
            {resolved ? (
              <>
                <h3 className="mt-1.5 font-display text-[17px] font-semibold text-coffee">{resolved.label}</h3>
                <dl className="mt-3 divide-y divide-coffee-100">
                  <Detail label="Latitude, longitude" value={`${num(resolved.lat, 4)}, ${num(resolved.lon, 4)}`} mono />
                  <Detail label="Precision" value={<Badge tone="neutral" size="sm">{resolved.precision || '—'}</Badge>} />
                  <Detail label="Source" value={resolved.source || '—'} />
                </dl>
                <p className="mt-3 text-[11.5px] leading-relaxed text-ink-soft">
                  This is the point Smart Farmer uses for weather forecasts. Exact farm coordinates rank above village, district and state centre fallbacks.
                </p>
              </>
            ) : (
              <p className="mt-2 rounded-2xl border border-dashed border-coffee-200 bg-cream-50 p-4 text-sm text-ink-soft">
                Add your state and district (or a pin) so we can resolve a weather location.
              </p>
            )}
            {data?.soil_note && (
              <p className="mt-4 flex items-start gap-2 rounded-2xl border border-coffee-200/70 bg-cream-50 p-3 text-[11.5px] leading-relaxed text-ink-soft">
                <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ochre-700" aria-hidden="true" />
                {data.soil_note}
              </p>
            )}
          </Card>

          <Card tone="beige" className="p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <p className="eyebrow">Saved locations</p>
              <Badge tone="neutral" size="sm">{locations.length} saved</Badge>
            </div>
            {locations.length === 0 ? (
              <p className="mt-3 rounded-2xl border border-dashed border-coffee-200 bg-white/60 p-4 text-sm text-ink-soft">
                No location history yet. Save your farm profile or drop a pin to record one.
              </p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {locations.slice(0, 6).map((loc) => (
                  <li key={loc.id} className="rounded-2xl border border-coffee-200/70 bg-white/80 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[13px] font-medium text-coffee">{loc.label || 'Unnamed location'}</p>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {loc.is_primary && <Badge tone="moss" size="sm">In use</Badge>}
                        <Badge tone="neutral" size="sm">{loc.source}</Badge>
                      </div>
                    </div>
                    <p className="mt-1 text-[11.5px] text-ink-soft">
                      {loc.latitude != null && loc.longitude != null
                        ? `${num(loc.latitude, 4)}, ${num(loc.longitude, 4)}`
                        : 'Village / district fallback (no coordinates)'}
                      {loc.created_at ? ` · ${dateTime(loc.created_at)}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-ink-muted">
              Location history is kept so you can see what each advisory used. When coordinates are removed, weather falls back to village → district → state.
            </p>
          </Card>
        </div>
      </div>

      <Disclaimer>
        Smart Farmer is a decision-support tool for planning. Your farm profile is self-reported and is not a substitute for a soil test, a field visit or advice from your Krishi Vigyan Kendra (KVK) / agriculture officer. Weather is simulated when live weather is disabled in this build; every advisory shows its source.
      </Disclaimer>
    </div>
  );
}
