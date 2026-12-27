import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity, BookOpen, Bug, Camera, CheckCircle2, ChevronDown, Clock, ExternalLink, Eye, Gauge,
  Image as ImageIcon, Info, Leaf, Loader2, MapPin, RefreshCw, Search, ShieldAlert, ShieldCheck,
  Sparkles, Trash2, TriangleAlert, Upload, Wind,
} from 'lucide-react';
import { useApi, useDebounced } from '../hooks/useApi';
import { useToast } from '../context/ToastContext';
import { apiDelete, apiPost, assetUrl } from '../services/api';
import {
  dateShort, dateTime, num, riskTone, severityTone, titleCase, todayISO,
} from '../utils/format';
import CropImage from '../components/app/CropImage';
import {
  Accordion, Badge, BulletList, Button, Card, ConfirmDialog, DataBadge, Detail, Disclaimer,
  EmptyState, ErrorState, Field, InfoNote, LoadingState, PageHeader, ProgressBar, Select, Tabs,
} from '../components/ui';

const RISK_TONE_KEY = { clay: 'clay', ochre: 'ochre', moss: 'moss', neutral: 'neutral' };

function ThreatFacts({ threat }) {
  const conds = threat.conditions || {};
  const condItems = [
    conds.temp_min != null && conds.temp_max != null ? `Temperature ${conds.temp_min}–${conds.temp_max}°C` : null,
    conds.humidity_max != null ? `Humidity up to ${conds.humidity_max}%` : null,
    conds.rain_7d_max != null ? `7-day rain up to ${conds.rain_7d_max} mm` : null,
  ].filter(Boolean);
  return (
    <>
      {threat.summary && <p className="text-sm leading-relaxed text-ink">{threat.summary}</p>}

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-coffee-200/70 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-clay">Symptoms to look for</p>
          <BulletList items={threat.symptoms || []} tone="clay" className="mt-2.5 text-[13px] text-ink-soft" empty="No symptom list recorded." />
        </div>
        <div className="rounded-2xl border border-coffee-200/70 bg-white p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-coffee-500">What favours it</p>
          <BulletList items={threat.causes || []} tone="ochre" className="mt-2.5 text-[13px] text-ink-soft" empty="No cause notes recorded." />
        </div>
        <div className="rounded-2xl border border-moss/20 bg-moss-50/50 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-moss-700">Prevention &amp; monitoring</p>
          <BulletList items={threat.prevention || []} tone="moss" className="mt-2.5 text-[13px] text-ink-soft" empty="No prevention notes recorded." />
        </div>
        <div className="rounded-2xl border border-ochre/25 bg-ochre-50/60 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ochre-700">Safe next steps</p>
          <BulletList items={threat.next_steps || []} numbered tone="ochre" className="mt-2.5 text-[13px] text-ink-soft" empty="No next steps recorded." />
        </div>
      </div>

      {(condItems.length > 0 || threat.condition_notes) && (
        <div className="mt-4 rounded-2xl border border-coffee-200/70 bg-cream-50 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-soft">Weather conditions that raise risk</p>
          {condItems.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {condItems.map((c) => <Badge key={c} tone="sand" size="sm">{c}</Badge>)}
            </div>
          )}
          {threat.condition_notes && <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{threat.condition_notes}</p>}
        </div>
      )}

      <p className="mt-4 rounded-xl border border-dashed border-coffee-300/70 bg-cream-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-ink-soft">
        <ShieldCheck className="mr-1.5 inline h-3.5 w-3.5 text-moss-700" aria-hidden="true" />
        Smart Farmer explains symptoms, causes, prevention and safe next steps only. It does not recommend pesticide products or doses. Confirm any treatment with your KVK or extension officer and follow the product label exactly.
      </p>
    </>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* My crops threats                                                                               */
/* --------------------------------------------------------------------------------------------- */
function MyThreats({ onOpenLibrary }) {
  const { data, loading, error, reload } = useApi('/threats/my?refresh=true');
  const [expanded, setExpanded] = useState(() => new Set());
  const [refreshing, setRefreshing] = useState(false);

  function toggle(code) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  function doRefresh() {
    setRefreshing(true);
    // The hook reload is synchronous; show a short-lived busy state while the request runs.
    reload();
    window.setTimeout(() => setRefreshing(false), 700);
  }

  if (loading && !data) return <LoadingState label="Scoring crop threats against the 7-day forecast…" rows={6} />;
  if (error && !data) {
    return (
      <ErrorState
        title="Could not assess crop threats"
        message={error.message || 'The server did not respond. Check that the backend is running and try again.'}
        onRetry={reload}
      />
    );
  }
  if (!data) return null;

  const crops = data.crops || [];
  const alerts = data.active_alerts || [];
  const w = data.weather_used || {};

  if (crops.length === 0) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="No active crops to assess"
        message="Add a crop with its sowing date in Smart Crop Selection. Smart Farmer will then compare the 7-day forecast and your crop's growth stage against the threat library."
        action={<Button to="/crop-selection" icon={Leaf}>Choose a crop</Button>}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <DataBadge isDemo={Boolean(data.weather_is_demo)} labels={{ demo: 'Demo weather used for scoring', live: 'Live weather used for scoring' }} />
          <Badge tone="neutral" size="sm" icon={Wind}>
            {num(w.avg_temp, 1)}°C avg · {num(w.avg_humidity, 0)}% RH · {num(w.rain_7d, 1)} mm rain · {num(w.avg_wind, 1)} km/h wind (7 days)
          </Badge>
        </div>
        <Button variant="outline" size="sm" icon={RefreshCw} onClick={doRefresh} loading={refreshing || loading}>Re-assess now</Button>
      </div>

      {data.weather_is_demo && (
        <InfoNote tone="warning" title="Risk scores currently use the demonstration weather forecast">
          The live weather service was not reachable, so the 7-day weather inputs in this scoring run are simulated ({data.weather_source || 'demonstration forecast'}). Scores are illustrative; open Weather Intelligence to retry the live forecast.
        </InfoNote>
      )}

      {alerts.length > 0 ? (
        <Card tone="clay" className="border-clay/25 bg-clay-50/70">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-clay-700 shadow-soft"><ShieldAlert className="h-4 w-4" aria-hidden="true" /></span>
              <div>
                <p className="eyebrow text-clay-700">Active risk alerts</p>
                <h2 className="font-display text-lg font-semibold text-coffee">{alerts.length} high or medium risk{alerts.length > 1 ? 's' : ''} need attention this week</h2>
              </div>
            </div>
            <Badge tone="clay" size="sm" dot>Scored {dateShort(data.assessed_on || todayISO())}</Badge>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {alerts.map((a) => (
              <span key={`${a.farmer_crop_id}-${a.threat_code}`} className="inline-flex max-w-full items-center gap-2 rounded-full border border-clay/25 bg-white py-1.5 pl-3 pr-2 text-xs shadow-soft">
                <span className={`h-2 w-2 shrink-0 rounded-full ${String(a.risk_level).toLowerCase() === 'high' ? 'bg-clay' : 'bg-ochre'}`} aria-hidden="true" />
                <span className="truncate font-medium text-coffee">{a.threat_name}</span>
                <span className="shrink-0 text-ink-soft">on {a.crop_name}</span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${String(a.risk_level).toLowerCase() === 'high' ? 'bg-clay-50 text-clay-700' : 'bg-ochre-50 text-ochre-700'}`}>{a.risk_level} · {a.risk_score}</span>
              </span>
            ))}
          </div>
        </Card>
      ) : (
        <InfoNote tone="success" title="No high or medium risk alerts right now">
          All assessed threats for your active crops are currently in the low band. Keep scouting weekly and re-assess after a weather change.
        </InfoNote>
      )}

      {crops.map((c) => {
        const active = (c.threats || []).filter((t) => t.status === 'active');
        const resolved = (c.threats || []).filter((t) => t.status !== 'active');
        return (
          <Card key={c.farmer_crop_id} tone="beige" padded={false} className="overflow-hidden">
            <div className="flex flex-col gap-4 border-b border-coffee-200/70 bg-cream-50/70 p-5 sm:flex-row sm:items-center">
              <div className="h-24 w-full shrink-0 sm:h-20 sm:w-28">
                <CropImage src={c.crop?.image} alt={c.crop?.name || c.crop?.slug} rounded="rounded-2xl" className="h-full w-full" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="eyebrow">Crop threat assessment</p>
                <h2 className="mt-0.5 font-display text-xl font-semibold text-coffee">{c.crop?.name || c.crop?.slug}</h2>
                <p className="mt-1 text-xs text-ink-soft">
                  {c.stage || 'Stage not set'} · Day {c.days_after_sowing ?? '—'} after sowing
                  {c.crop?.variety ? ` · ${c.crop.variety}` : ''}
                </p>
                <div className="mt-2.5 max-w-xs">
                  <ProgressBar value={c.stage_progress?.progress_pct ?? 0} label="Stage progress" showValue tone="coffee" />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                {active.length > 0
                  ? <Badge tone="clay" size="sm" dot>{active.length} active risk{active.length > 1 ? 's' : ''}</Badge>
                  : <Badge tone="moss" size="sm" icon={CheckCircle2}>No active risk</Badge>}
                <span className="text-[11px] text-ink-soft">Assessed {dateShort(c.assessed_on || todayISO())}</span>
                <Button to={`/tracking/${c.farmer_crop_id}`} size="xs" variant="outline" icon={Activity}>Log an observation</Button>
              </div>
            </div>

            <div className="space-y-3 p-5">
              {[...active, ...resolved].map((t) => {
                const open = expanded.has(t.code);
                const tone = RISK_TONE_KEY[riskTone(t.risk_level)] || 'neutral';
                const isResolved = t.status !== 'active';
                return (
                  <div key={t.code} className={`overflow-hidden rounded-2xl border transition ${isResolved ? 'border-coffee-200/60 bg-cream-50/50' : 'border-coffee-200 bg-white shadow-soft'}`}>
                    <button
                      type="button"
                      onClick={() => toggle(t.code)}
                      aria-expanded={open}
                      className="flex w-full items-start justify-between gap-3 p-4 text-left transition hover:bg-cream-50/60"
                    >
                      <span className="flex min-w-0 items-start gap-3">
                        <span className={`flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl border text-[11px] font-semibold leading-none ${tone === 'clay' ? 'border-clay/25 bg-clay-50 text-clay-700' : tone === 'ochre' ? 'border-ochre/30 bg-ochre-50 text-ochre-700' : 'border-moss/25 bg-moss-50 text-moss-700'}`}>
                          <span className="text-[15px] tabular-nums">{t.risk_score}</span>
                          <span className="mt-0.5 text-[8.5px] font-medium uppercase tracking-wider opacity-80">/95</span>
                        </span>
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="font-display text-[15px] font-semibold text-coffee">{t.name}</span>
                            <Badge tone={isResolved ? 'neutral' : tone} size="sm" dot>{t.risk_level} risk</Badge>
                            {isResolved
                              ? <Badge tone="neutral" size="sm">Outside risk window</Badge>
                              : t.in_stage_window && <Badge tone="sand" size="sm">In stage window</Badge>}
                          </span>
                          <span className="mt-1 block text-xs text-ink-soft">{t.category} · Usual risk window: day {t.stage_from}–{t.stage_to} after sowing</span>
                          <span className="mt-1.5 line-clamp-2 block text-[13px] leading-relaxed text-ink-soft">{t.summary}</span>
                        </span>
                      </span>
                      <ChevronDown className={`mt-1 h-4 w-4 shrink-0 text-ink-soft transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </button>
                    {open && (
                      <div className="animate-rise border-t border-coffee-200/60 bg-cream-50/50 p-4 sm:p-5">
                        <ThreatFacts threat={t} />
                        {t.triggered_by?.length > 0 && (
                          <div className="mt-4 rounded-2xl border border-coffee-200/70 bg-white p-4">
                            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-soft">
                              <Gauge className="h-3.5 w-3.5 text-coffee-500" aria-hidden="true" />Why this score ({t.risk_score}/95)
                            </p>
                            <BulletList items={t.triggered_by} className="mt-2.5 text-[13px] text-ink-soft" />
                            <p className="mt-3 border-t border-dashed border-coffee-200 pt-2.5 text-[11px] leading-relaxed text-ink-soft">
                              Base risk: {titleCase(t.base_risk || '—')}. The full scoring formula is explained under “How scoring works” below.
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        );
      })}

      <Card tone="sand" className="border-coffee-300/60">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-coffee-500 shadow-soft"><BookOpen className="h-4 w-4" aria-hidden="true" /></span>
            <div>
              <h2 className="font-display text-base font-semibold text-coffee">How scoring works</h2>
              <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-ink-soft">{data.scoring_method}</p>
              {data.weather_source && <p className="mt-1.5 text-xs text-ink-soft">Weather source for this run: {data.weather_source}</p>}
            </div>
          </div>
          <Button variant="outline" size="sm" icon={BookOpen} onClick={onOpenLibrary} className="shrink-0">Open threat library</Button>
        </div>
      </Card>

      <Disclaimer title="Safety note">{data.safety_note}</Disclaimer>
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Threat library                                                                                 */
/* --------------------------------------------------------------------------------------------- */
function ThreatLibrary({ cropParam, threatParam, onThreatConsumed }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [crop, setCrop] = useState(cropParam || '');
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounced(query, 180);
  const [openThreat, setOpenThreat] = useState(threatParam || '');
  const meta = useApi('/meta');
  const lib = useApi(`/threats/library${crop ? `?crop=${encodeURIComponent(crop)}` : ''}`, {}, [crop]);

  useEffect(() => {
    if (cropParam !== null && cropParam !== undefined) setCrop(cropParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cropParam]);

  useEffect(() => {
    if (threatParam) {
      setOpenThreat(threatParam);
      setQuery('');
      onThreatConsumed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threatParam]);

  function changeCrop(value) {
    setCrop(value);
    const next = new URLSearchParams(searchParams);
    if (value) next.set('crop', value); else next.delete('crop');
    setSearchParams(next, { replace: true });
  }

  const crops = meta.data?.crops || [];
  const all = lib.data?.threats || [];
  const q = debouncedQuery.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!q) return all;
    return all.filter((t) => [t.name, t.category, t.summary, ...(t.symptoms || []), ...(t.crop_names || [])]
      .filter(Boolean).join(' ').toLowerCase().includes(q));
  }, [all, q]);
  const known = openThreat && all.some((t) => t.code === openThreat);

  const items = filtered.map((t) => {
    const tone = RISK_TONE_KEY[riskTone(t.base_risk)] || 'neutral';
    return {
      key: t.code,
      title: t.name,
      subtitle: `${t.category} · ${t.generic ? 'Applies to several crops' : (t.crop_names || []).join(', ')} · Risk window day ${t.stage_from}–${t.stage_to} after sowing`,
      icon: Bug,
      badge: (
        <span className="hidden items-center gap-1.5 sm:inline-flex">
          <Badge tone={tone} size="sm" dot>{titleCase(t.base_risk || 'low')} base risk</Badge>
        </span>
      ),
      content: <ThreatFacts threat={t} />,
    };
  });

  return (
    <div className="space-y-5">
      {threatParam && lib.data && !known && (
        <InfoNote tone="info" title="That threat code is not in the library view">
          The link asked for <span className="font-medium text-coffee">{threatParam}</span>, which is not listed{crop ? ` for the selected crop filter (${titleCase(crop)})` : ''}. Clear the crop filter or search the library below.
          {crop && <div className="mt-2"><Button size="xs" variant="outline" onClick={() => changeCrop('')}>Show all crops</Button></div>}
        </InfoNote>
      )}

      <Card tone="beige" className="grid gap-4 md:grid-cols-[1fr_1.2fr_auto] md:items-end">
        <Field label="Search the library" htmlFor="threat-search">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
            <input
              id="threat-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. pod borer, wilting, yellowing…"
              className="input-base pl-9"
            />
          </div>
        </Field>
        <Field label="Filter by crop" htmlFor="threat-crop">
          <Select id="threat-crop" value={crop} onChange={(e) => changeCrop(e.target.value)} placeholder="All crops">
            {crops.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </Select>
        </Field>
        <Badge tone="neutral" size="sm" icon={BookOpen} className="mb-1 w-fit">
          {filtered.length} of {all.length} threat{all.length === 1 ? '' : 's'}
        </Badge>
      </Card>

      {lib.loading && !lib.data && <LoadingState label="Opening the threat library…" rows={5} />}
      {lib.error && !lib.data && (
        <ErrorState title="Could not load the threat library" message={lib.error.message || 'The server did not respond.'} onRetry={lib.reload} />
      )}
      {lib.data && all.length === 0 && (
        <EmptyState icon={BookOpen} title="No threats listed for this filter" message="Try another crop or clear the crop filter to see the full library." action={<Button size="sm" variant="outline" onClick={() => changeCrop('')}>Show all crops</Button>} />
      )}
      {lib.data && all.length > 0 && filtered.length === 0 && (
        <EmptyState icon={Search} title="No threats match your search" message={`Nothing in the library matches “${query.trim()}”. Try a symptom like “holes” or “wilt”, or clear the search.`} action={<Button size="sm" variant="outline" onClick={() => setQuery('')}>Clear search</Button>} />
      )}
      {filtered.length > 0 && (
        <>
          <Accordion
            key={`${crop || 'all'}-${openThreat || 'none'}-${known ? 'known' : 'plain'}-${all.length}`}
            items={items}
            defaultOpen={known ? [openThreat] : []}
            tone="white"
          />
          <p className="text-xs leading-relaxed text-ink-soft">
            Showing {filtered.length} of {lib.data?.count ?? all.length} entries from the Smart Farmer threat library. Risk windows are counted in days after sowing; base risk is the typical importance of the problem when the crop is in its vulnerable stage.
          </p>
        </>
      )}

      <Disclaimer title="Safety note">{lib.data?.safety_note}</Disclaimer>
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Leaf photo upload & history                                                                    */
/* --------------------------------------------------------------------------------------------- */
const FALLBACK_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_BYTES = 5 * 1024 * 1024;

function humanSize(bytes) {
  if (!Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${num(bytes / 1024, 0)} KB`;
  return `${num(bytes / (1024 * 1024), 2)} MB`;
}

function PhotoResult({ result }) {
  if (!result) return null;
  const preds = result.top_predictions || [];
  const unavailable = result.status !== 'ok' || !preds.length;
  const level = result.status === 'ok' ? 'success' : 'warning';
  return (
    <Card tone="white" className={unavailable ? 'border-ochre/30' : 'border-moss/25'}>
      <div className="flex flex-col gap-4 sm:flex-row">
        <a href={assetUrl(result.url)} target="_blank" rel="noreferrer" className="block h-36 w-full shrink-0 overflow-hidden rounded-2xl border border-coffee-200 bg-cream-100 sm:w-44" title="Open the uploaded photo">
          <img src={assetUrl(result.url)} alt={result.original_name || 'Uploaded crop photo'} className="h-full w-full object-cover" />
        </a>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={unavailable ? 'ochre' : 'moss'} size="sm" dot>
              {result.status === 'ok' ? 'Automated estimate ready' : 'Saved · model unavailable'}
            </Badge>
            <span className="text-[11px] text-ink-soft">{dateTime(result.created_at)}</span>
          </div>
          <h3 className="mt-1.5 font-display text-lg font-semibold text-coffee">{result.original_name || 'Crop photo'}</h3>
          <p className="mt-0.5 text-xs text-ink-soft">{humanSize(result.size_bytes)} · {result.content_type}</p>

          {result.status === 'ok' && preds.length > 0 ? (
            <div className="mt-3 space-y-2">
              <p className="text-sm text-ink">
                <span className="font-medium text-coffee">Top estimate: </span>
                {result.predicted_label || preds[0].label}
                {result.confidence != null && <span className="text-ink-soft"> · confidence {Math.round(result.confidence * 100)}%</span>}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {preds.slice(0, 3).map((p, i) => (
                  <Badge key={i} tone="sand" size="sm">{p.label}{p.confidence != null ? ` · ${Math.round(p.confidence * 100)}%` : ''}</Badge>
                ))}
              </div>
              {result.advisory && <p className="text-[13px] leading-relaxed text-ink-soft">{result.advisory}</p>}
            </div>
          ) : (
            <p className="mt-2.5 rounded-xl border border-ochre/25 bg-ochre-50/70 p-3 text-[13px] leading-relaxed text-ink-soft">
              {result.advisory || 'Your photo has been saved, but no automated diagnosis was made. No pesticide product or dose is recommended by Smart Farmer.'}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button href={assetUrl(result.url)} target="_blank" rel="noreferrer" variant="outline" size="xs" icon={ExternalLink}>Open full photo</Button>
            <Button to={`/tracking${result.farmer_crop_id ? `/${result.farmer_crop_id}` : ''}`} variant="ghost" size="xs" icon={Activity}>Log in Progress Tracking</Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

function LeafPhotos() {
  const toast = useToast();
  const status = useApi('/threats/model-status');
  const images = useApi('/threats/images');
  const crops = useApi('/crops/my');
  const fileRef = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [cropId, setCropId] = useState('');
  const [fileError, setFileError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const st = status.data;
  const accepted = st?.accepted_types || FALLBACK_TYPES;
  const maxBytes = st?.max_bytes || MAX_BYTES;
  const model = st?.model || {};
  const modelAvailable = Boolean(model.available);
  const cropList = crops.data?.crops || [];
  const list = images.data?.images || [];

  function pickFile(next) {
    setFileError('');
    setResult(null);
    if (!next) return;
    const type = String(next.type || '').toLowerCase();
    if (!accepted.includes(type)) {
      setFileError('Please choose a JPEG, PNG or WebP image.');
      setFile(null);
      return;
    }
    if (next.size > maxBytes) {
      setFileError(`That image is ${humanSize(next.size)}. Please choose a photo under ${humanSize(maxBytes)}.`);
      setFile(null);
      return;
    }
    if (next.size === 0) {
      setFileError('That file appears to be empty. Please choose another photo.');
      setFile(null);
      return;
    }
    setFile(next);
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(next);
    });
  }

  function clearFile() {
    setFile(null);
    setFileError('');
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return '';
    });
    if (fileRef.current) fileRef.current.value = '';
  }

  async function upload(ev) {
    ev?.preventDefault?.();
    if (!file) {
      setFileError('Choose a leaf or plant photo first.');
      return;
    }
    if (uploading) return;
    setUploading(true);
    setFileError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (cropId) fd.append('farmer_crop_id', cropId);
      const res = await apiPost('/threats/images', fd);
      setResult(res);
      toast.success('Photo saved to your crop photo history.');
      clearFile();
      images.reload();
    } catch (err) {
      setFileError(err?.message || 'Could not upload that photo. Please try again.');
    } finally {
      setUploading(false);
    }
  }

  async function confirmDelete() {
    if (!toDelete || deleting) return;
    setDeleting(true);
    try {
      await apiDelete(`/threats/images/${toDelete.id}`);
      toast.success('Photo deleted.');
      if (result?.id === toDelete.id) setResult(null);
      setToDelete(null);
      images.reload();
    } catch (err) {
      toast.error(err?.message || 'Could not delete that photo.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Model status */}
      {status.loading && !st && <LoadingState label="Checking the leaf-image model status…" rows={2} />}
      {status.error && !st && <ErrorState compact title="Could not check the photo model status" message={status.error.message || 'The server did not respond.'} onRetry={status.reload} />}
      {st && (
        <InfoNote tone={modelAvailable ? 'info' : 'warning'} title={modelAvailable ? 'Automated leaf-image model is available' : 'Automated leaf-image model is not installed on this server'}>
          <span className="block">{modelAvailable ? (model.note || st.label) : (model.note || 'The optional leaf-image model files are not installed, so no automated diagnosis is made.')}</span>
          <span className="mt-1.5 block text-xs">
            You can still upload a photo for your field records. Smart Farmer will store it safely and show an honest “no automated diagnosis” result — it never invents a prediction. Compare what you see with the Threat Library and confirm with your KVK before spending money on any treatment.
          </span>
        </InfoNote>
      )}

      <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr] lg:items-start">
        {/* Upload form */}
        <Card tone="beige">
          <p className="eyebrow">Leaf &amp; plant photo</p>
          <h2 className="mt-1 font-display text-xl font-semibold text-coffee">Save a photo for your crop records</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
            Take a clear, close photo of the affected leaf in daylight. A photo estimate is never a confirmed diagnosis — different pests, nutrient deficiencies and weather damage can look alike.
          </p>

          <form onSubmit={upload} className="mt-5 space-y-4" noValidate>
            <div>
              <input
                ref={fileRef}
                id="leaf-photo-input"
                type="file"
                accept={accepted.join(',')}
                className="sr-only"
                onChange={(e) => pickFile(e.target.files?.[0] || null)}
              />
              <label
                htmlFor="leaf-photo-input"
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); pickFile(e.dataTransfer.files?.[0] || null); }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed px-5 py-8 text-center transition ${dragging ? 'border-coffee-500 bg-white' : 'border-coffee-300/80 bg-white/70 hover:border-coffee-400 hover:bg-white'}`}
              >
                {preview ? (
                  <img src={preview} alt="Selected crop photo preview" className="mb-3 h-40 w-auto max-w-full rounded-2xl border border-coffee-200 object-contain" />
                ) : (
                  <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-cream-100 text-coffee-500"><Camera className="h-5 w-5" aria-hidden="true" /></span>
                )}
                <span className="font-display text-sm font-semibold text-coffee">{file ? 'Choose a different photo' : 'Click to choose a photo, or drop one here'}</span>
                <span className="mt-1 text-xs text-ink-soft">JPEG, PNG or WebP · up to {humanSize(maxBytes)}</span>
              </label>
              {preview && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-coffee-200/70 bg-white px-3.5 py-2.5">
                  <span className="min-w-0 truncate text-xs text-coffee"><span className="font-medium">{file?.name}</span> · {humanSize(file?.size)}</span>
                  <Button type="button" size="xs" variant="ghost" onClick={clearFile} disabled={uploading}>Remove</Button>
                </div>
              )}
              {fileError && <p className="mt-2 flex items-start gap-1.5 text-xs font-medium text-clay-700" role="alert"><TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />{fileError}</p>}
            </div>

            <Field label="Attach to a crop (optional)" htmlFor="leaf-photo-crop" hint="Links the photo with a crop in your account; you can also leave it unassigned.">
              <Select id="leaf-photo-crop" value={cropId} onChange={(e) => setCropId(e.target.value)} placeholder="Not linked to a specific crop" disabled={uploading}>
                {cropList.map((c) => <option key={c.id} value={String(c.id)}>{c.name}{c.variety ? ` — ${c.variety}` : ''}</option>)}
              </Select>
            </Field>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" icon={Upload} loading={uploading} disabled={!file}>
                {uploading ? 'Uploading photo…' : modelAvailable ? 'Upload & estimate' : 'Upload photo'}
              </Button>
              {file && !uploading && <Button type="button" variant="ghost" size="md" onClick={clearFile}>Cancel</Button>}
            </div>
            <p className="text-[11px] leading-relaxed text-ink-soft">
              By uploading you confirm this is a crop photo you have permission to share. Photos are stored on this server under <code className="rounded bg-cream-100 px-1 py-0.5 text-[10.5px]">/uploads/crop_images/</code>.
            </p>
          </form>
        </Card>

        {/* Result / guidance */}
        <div className="space-y-4">
          {result ? (
            <>
              <p className="eyebrow">Latest upload</p>
              <PhotoResult result={result} />
            </>
          ) : (
            <Card tone="white">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-cream-100 text-coffee-500"><Sparkles className="h-5 w-5" aria-hidden="true" /></span>
                <div>
                  <h3 className="font-display text-base font-semibold text-coffee">{modelAvailable ? 'What happens after upload' : 'What you will see after upload'}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
                    {modelAvailable
                      ? 'The server runs the leaf-image model and shows the top label estimates with confidence. Treat them as a prompt to look closer, not a confirmed diagnosis.'
                      : 'Your photo is saved to your private history and the server reports honestly that the optional model is not installed. No label, condition or treatment is invented.'}
                  </p>
                </div>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-coffee-200/70 bg-cream-50 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-coffee-500">1 · Save safely</p>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">Only JPEG, PNG or WebP up to {humanSize(maxBytes)} is accepted. Files are stored in your account.</p>
                </div>
                <div className="rounded-2xl border border-coffee-200/70 bg-cream-50 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-coffee-500">2 · Compare &amp; confirm</p>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">Compare symptoms with the <Link to="/threats?tab=library" className="font-medium text-coffee underline decoration-coffee-300 underline-offset-2">Threat Library</Link> and confirm with your KVK.</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button to="/tracking" variant="outline" size="sm" icon={Activity}>Log an observation</Button>
                <Button to="/threats?tab=library" variant="ghost" size="sm" icon={BookOpen}>Open threat library</Button>
              </div>
            </Card>
          )}
          {st?.disclaimer && <Disclaimer title="Diagnosis note">{st.disclaimer}</Disclaimer>}
        </div>
      </div>

      {/* Saved photos */}
      <section aria-labelledby="saved-photos-heading">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="eyebrow">Your crop photo history</p>
            <h2 id="saved-photos-heading" className="mt-1 font-display text-2xl font-semibold tracking-tight text-coffee">Saved leaf &amp; plant photos</h2>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="neutral" size="sm" icon={ImageIcon}>{list.length} photo{list.length === 1 ? '' : 's'}</Badge>
            <Button variant="outline" size="sm" icon={RefreshCw} onClick={images.reload} loading={images.loading}>Refresh</Button>
          </div>
        </div>

        {images.loading && !images.data && <LoadingState label="Loading your saved photos…" rows={2} />}
        {images.error && !images.data && <ErrorState compact title="Could not load your saved photos" message={images.error.message || 'The server did not respond.'} onRetry={images.reload} />}
        {images.data && list.length === 0 && (
          <EmptyState icon={Camera} title="No crop photos saved yet" message="Upload a leaf or plant photo above to keep a visual record of what you saw in the field — useful when you talk to your KVK or extension officer." />
        )}
        {list.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((img) => {
              const cropName = cropList.find((c) => c.id === img.farmer_crop_id)?.name;
              return (
                <Card key={img.id} tone="beige" padded={false} className="overflow-hidden">
                  <a href={assetUrl(img.url)} target="_blank" rel="noreferrer" className="block h-44 w-full overflow-hidden bg-cream-100" title="Open full photo">
                    <img src={assetUrl(img.url)} alt={img.original_name || 'Crop photo'} loading="lazy" className="h-full w-full object-cover transition duration-500 hover:scale-[1.03]" />
                  </a>
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-coffee">{img.original_name || 'Crop photo'}</p>
                        <p className="mt-0.5 text-[11px] text-ink-soft">{dateTime(img.created_at)} · {humanSize(img.size_bytes)}</p>
                      </div>
                      <Badge tone={img.status === 'ok' ? 'moss' : 'ochre'} size="sm" dot>{img.status === 'ok' ? 'Estimate' : 'Model unavailable'}</Badge>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {cropName && <Badge tone="sand" size="sm" icon={Leaf}>{cropName}</Badge>}
                      {img.status === 'ok' && img.predicted_label && <Badge tone="white" size="sm">{img.predicted_label}</Badge>}
                    </div>
                    {img.status !== 'ok' && (
                      <p className="mt-2.5 text-xs leading-relaxed text-ink-soft">Saved with no automated diagnosis. {img.advisory ? img.advisory.slice(0, 150) : ''}</p>
                    )}
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <Button href={assetUrl(img.url)} target="_blank" rel="noreferrer" size="xs" variant="outline" icon={Eye}>View</Button>
                      <Button size="xs" variant="danger" icon={Trash2} onClick={() => setToDelete(img)} aria-label={`Delete photo ${img.original_name || ''}`}>Delete</Button>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(toDelete)}
        onClose={() => { if (!deleting) setToDelete(null); }}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Delete this photo?"
        message={`“${toDelete?.original_name || 'This photo'}” will be removed from your crop photo history. This cannot be undone.`}
        confirmLabel="Delete photo"
      />
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Page                                                                                           */
/* --------------------------------------------------------------------------------------------- */
export default function Threats() {
  const [searchParams, setSearchParams] = useSearchParams();
  const threatParam = searchParams.get('threat') || '';
  const cropParam = searchParams.get('crop') || '';
  const tabParam = searchParams.get('tab');
  const [tab, setTab] = useState(() => {
    if (tabParam && ['my', 'library', 'photos'].includes(tabParam)) return tabParam;
    return threatParam || cropParam ? 'library' : 'my';
  });
  const [openThreat, setOpenThreat] = useState(threatParam);

  useEffect(() => {
    if (tabParam && ['my', 'library', 'photos'].includes(tabParam)) setTab(tabParam);
  }, [tabParam]);

  useEffect(() => {
    if (threatParam) {
      setOpenThreat(threatParam);
      setTab('library');
    } else if (cropParam) {
      setTab('library');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threatParam, cropParam]);

  function changeTab(next) {
    setTab(next);
    const params = new URLSearchParams(searchParams);
    params.delete('threat');
    params.delete('crop');
    if (next === 'library') params.delete('tab'); else params.set('tab', next);
    setSearchParams(params, { replace: true });
  }

  const tabs = [
    { key: 'my', label: 'My crop threats', icon: ShieldAlert },
    { key: 'library', label: 'Threat library', icon: BookOpen },
    { key: 'photos', label: 'Leaf & plant photos', icon: Camera },
  ];

  return (
    <div className="container-page space-y-6 py-7 sm:py-9">
      <PageHeader
        eyebrow="Crop threat intelligence"
        icon={ShieldAlert}
        title="Spot risk early, act safely"
        description="Risk scores for the threats that matter at your crop's current stage, built from the crop's vulnerability window and the 7-day weather forecast — plus a searchable threat library and a place to keep leaf photos."
        actions={(
          <Button to="/weather" variant="outline" icon={Wind}>Weather intelligence</Button>
        )}
      />

      <Tabs tabs={tabs} value={tab} onChange={changeTab} />

      {tab === 'my' && <MyThreats onOpenLibrary={() => changeTab('library')} />}
      {tab === 'library' && (
        <ThreatLibrary
          cropParam={cropParam}
          threatParam={openThreat}
          onThreatConsumed={() => {
            setOpenThreat('');
            const params = new URLSearchParams(searchParams);
            params.delete('threat');
            setSearchParams(params, { replace: true });
          }}
        />
      )}
      {tab === 'photos' && <LeafPhotos />}
    </div>
  );
}
