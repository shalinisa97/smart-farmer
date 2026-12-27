import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight, BookOpen, CalendarDays, CheckCircle2, Circle, Clock, Droplets, FlaskConical,
  Leaf, ListChecks, MapPin, Ruler, ScrollText, Sprout, Thermometer, TrendingUp, Wheat,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useToast } from '../context/ToastContext';
import { apiPost } from '../services/api';
import {
  dateShort, inr, num, paragraphs, SEASON_OPTIONS, titleCase, todayISO,
} from '../utils/format';
import CropImage from '../components/app/CropImage';
import {
  Badge, Button, Card, DataBadge, Disclaimer, EmptyState, ErrorState, InfoNote, LoadingState,
  PageHeader, ProgressBar,
} from '../components/ui';

/* --------------------------------------------------------------------------------------------- */
/* Guide list — one card per saved crop                                                           */
/* --------------------------------------------------------------------------------------------- */
function cropTaskLine(t) {
  if (!t) return '';
  return `${t.pending ?? 0} pending${t.overdue ? ` · ${t.overdue} overdue` : ''}`;
}

export default function GuideList() {
  const { data, loading, error, reload } = useApi('/crops/my');
  const [searchParams] = useSearchParams();
  const cropParam = searchParams.get('crop');
  const sectionParam = searchParams.get('section');
  const crops = useMemo(() => data?.crops || [], [data]);

  // Deep links from the chatbot look like /cultivation-guide?crop=slug&section=key.
  // When that crop is saved, continue straight into its guide at the requested section.
  const requested = cropParam ? crops.find((c) => c.slug === cropParam) : null;
  if (requested) {
    const q = sectionParam ? `?section=${encodeURIComponent(sectionParam)}` : '';
    return <Navigate to={`/guide/${requested.id}${q}`} replace />;
  }

  return (
    <div className="container-page space-y-6 py-7 sm:py-9">
      <PageHeader
        eyebrow="Cultivation guide"
        icon={BookOpen}
        title="A stage-wise guide for every crop you grow"
        description="Each saved crop gets a full package of practice — from soil preparation and seed treatment to harvest, storage and selling — plus a task calendar drawn from that guide."
        actions={(
          <Button to="/crop-selection" variant="primary" icon={Sprout}>Add a crop</Button>
        )}
      />

      {cropParam && !requested && !loading && !error && (
        <InfoNote tone="info" title="That crop is not in your saved crops yet">
          You opened a guide for <span className="font-medium text-coffee">{titleCase(cropParam.replace(/_/g, ' '))}</span>, but it is not saved to your farm profile. Add it in Smart Crop Selection and its cultivation guide and task calendar will appear here.
          <div className="mt-3">
            <Button to={`/crop-selection?crop=${encodeURIComponent(cropParam)}`} size="sm" variant="outline" iconRight={ArrowRight}>
              Open crop selection
            </Button>
          </div>
        </InfoNote>
      )}

      {loading && !data && <LoadingState label="Loading your crop guides…" rows={4} />}

      {error && !data && (
        <ErrorState
          title="Could not load your crop guides"
          message={error.message || 'The server did not respond. Check that the backend is running and try again.'}
          onRetry={reload}
        />
      )}

      {data && crops.length === 0 && (
        <EmptyState
          icon={BookOpen}
          title="No crop guides yet"
          message="Guides are personalised to the crops you save. Pick a crop that suits your soil, water and season in Smart Crop Selection — Smart Farmer will build its guide and task calendar for you."
          action={<Button to="/crop-selection" icon={Sprout}>Choose a crop</Button>}
        />
      )}

      {crops.length > 0 && (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {crops.map((c) => {
            const pending = c.tasks?.pending ?? 0;
            const overdue = c.tasks?.overdue ?? 0;
            return (
              <Card key={c.id} tone="beige" padded={false} hover className="flex flex-col overflow-hidden">
                <div className="relative h-44 w-full">
                  <CropImage src={c.image} alt={c.name} rounded="rounded-none" className="h-full w-full" />
                  <div className="absolute inset-0 bg-gradient-to-t from-coffee-900/55 via-coffee-900/5 to-transparent" aria-hidden="true" />
                  <div className="absolute left-4 top-4 flex flex-wrap gap-1.5">
                    <Badge tone="white" size="sm">{c.category}</Badge>
                    <Badge tone={c.status === 'active' ? 'moss' : 'neutral'} size="sm" dot>{titleCase(c.status || 'active')}</Badge>
                  </div>
                  <div className="absolute bottom-3 left-4 right-4">
                    <h3 className="font-display text-lg font-semibold leading-tight text-cream-50 drop-shadow-sm">{c.name}</h3>
                    {c.variety && <p className="mt-0.5 truncate text-xs text-cream-100/90">{c.variety}</p>}
                  </div>
                </div>

                <div className="flex flex-1 flex-col p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="coffee" size="sm" icon={Leaf}>{c.stage || 'Stage not set'}</Badge>
                    <Badge tone="neutral" size="sm" icon={Clock}>Day {c.days_after_sowing ?? '—'} after sowing</Badge>
                  </div>

                  <div className="mt-4">
                    <ProgressBar
                      value={c.stage_progress?.progress_pct ?? 0}
                      label={`${c.stage || 'Crop'} stage progress`}
                      showValue
                      tone={c.stage_progress?.progress_pct >= 70 ? 'moss' : 'coffee'}
                    />
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl border border-coffee-200/70 bg-white/70 px-3 py-2.5">
                      <p className="text-ink-soft">Sowing date</p>
                      <p className="mt-0.5 font-medium text-coffee">{dateShort(c.sowing_date)}</p>
                    </div>
                    <div className="rounded-xl border border-coffee-200/70 bg-white/70 px-3 py-2.5">
                      <p className="text-ink-soft">Harvest window</p>
                      <p className="mt-0.5 font-medium text-coffee">{c.harvest_window || '—'}</p>
                    </div>
                    <div className="rounded-xl border border-coffee-200/70 bg-white/70 px-3 py-2.5">
                      <p className="text-ink-soft">Area</p>
                      <p className="mt-0.5 font-medium text-coffee">{num(c.area_acres, 2)} acres</p>
                    </div>
                    <div className="rounded-xl border border-coffee-200/70 bg-white/70 px-3 py-2.5">
                      <p className="text-ink-soft">Task calendar</p>
                      <p className="mt-0.5 font-medium text-coffee">
                        {cropTaskLine(c.tasks)}
                        {overdue > 0 && <span className="ml-1 text-clay-700">!</span>}
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2 pt-1">
                    <Button to={`/guide/${c.id}`} size="sm" icon={BookOpen} iconRight={ArrowRight} className="flex-1">
                      Open guide
                    </Button>
                    <Button to={`/tracking/${c.id}`} size="sm" variant="outline" icon={ListChecks}>Progress</Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <InfoNote tone="note" title="Built from the crop package of practice" icon={ScrollText}>
          Sections follow the standard steps — soil, seed, sowing, water, nutrients, weeds, pests, harvest, storage and selling.
        </InfoNote>
        <InfoNote tone="note" title="Tasks are tied to your sowing date" icon={CalendarDays}>
          Every stage adds tasks at the right day after sowing. Tick them off here or in Progress Tracking.
        </InfoNote>
        <InfoNote tone="note" title="No chemical product or dose advice" icon={FlaskConical}>
          Pest and disease sections explain scouting, prevention and safe Next steps. Confirm any treatment with your KVK or extension officer.
        </InfoNote>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Guide detail                                                                                   */
/* --------------------------------------------------------------------------------------------- */
function Fact({ icon: Icon, label, value, hint, wide }) {
  return (
    <div className={`rounded-2xl border border-coffee-200/70 bg-white/75 p-3.5 ${wide ? 'sm:col-span-2' : ''}`}>
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">
        {Icon && <Icon className="h-3.5 w-3.5 text-coffee-500" aria-hidden="true" />}
        {label}
      </div>
      <p className="mt-1.5 text-sm font-medium leading-snug text-coffee">{value}</p>
      {hint && <p className="mt-1 text-xs leading-relaxed text-ink-soft">{hint}</p>}
    </div>
  );
}

function seasonLabels(seasons = []) {
  if (!seasons.length) return '—';
  return seasons.map((s) => SEASON_OPTIONS.find((o) => o.key === s)?.label || titleCase(s)).join(', ');
}

export function GuideDetail() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const toast = useToast();
  const { data, loading, error, reload, setData } = useApi(`/crops/my/${id}/guide`, { enabled: Boolean(id) });
  const [activeSection, setActiveSection] = useState(searchParams.get('section') || '');
  const [busyTask, setBusyTask] = useState(null);

  const crop = data?.crop;
  const fc = data?.farmer_crop;
  const calendar = data?.calendar || [];

  const sections = useMemo(() => {
    if (!crop) return [];
    const labels = crop.guide_sections && typeof crop.guide_sections === 'object' ? crop.guide_sections : {};
    const guide = crop.guide || {};
    const ordered = Object.keys(labels).filter((k) => guide[k] != null && String(guide[k]).trim() !== '');
    const extras = Object.keys(guide).filter((k) => !labels[k] && guide[k] != null && String(guide[k]).trim() !== '');
    return [...ordered, ...extras].map((key) => ({ key, label: labels[key] || titleCase(key) }));
  }, [crop]);

  const sectionParam = searchParams.get('section') || '';

  // Scroll to the requested section once the guide is on screen (deep links from chat/elsewhere).
  useEffect(() => {
    if (!data || !sections.length) return undefined;
    const key = sectionParam && sections.some((s) => s.key === sectionParam) ? sectionParam : '';
    if (key) {
      setActiveSection(key);
      const timer = window.setTimeout(() => {
        document.getElementById(`section-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 140);
      return () => window.clearTimeout(timer);
    }
    if (!activeSection) setActiveSection(sections[0].key);
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, sectionParam]);

  function openSection(key) {
    setActiveSection(key);
    const next = new URLSearchParams(searchParams);
    next.set('section', key);
    setSearchParams(next, { replace: true });
    document.getElementById(`section-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function toggleCalendarTask(task) {
    if (busyTask) return;
    setBusyTask(task.id);
    const completed = task.status !== 'completed';
    try {
      const res = await apiPost(`/tracking/tasks/${task.id}/toggle`, { completed });
      toast.success(res?.message || (completed ? 'Task marked as completed.' : 'Task reopened.'));
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          calendar: (prev.calendar || []).map((t) => (t.id === task.id
            ? { ...t, status: completed ? 'completed' : 'pending', completed_at: completed ? new Date().toISOString() : null }
            : t)),
        };
      });
    } catch (err) {
      toast.error(err?.message || 'Could not update that task.');
    } finally {
      setBusyTask(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="container-page py-7 sm:py-9">
        <LoadingState label="Opening the cultivation guide…" rows={6} />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="container-page space-y-5 py-7 sm:py-9">
        <PageHeader eyebrow="Cultivation guide" icon={BookOpen} title="We could not open that guide" backTo="/guide" backLabel="All crop guides" />
        <ErrorState
          title="Guide not available"
          message={error.status === 404 ? 'That crop was not found in your account. It may have been removed.' : (error.message || 'The server did not respond.')}
          onRetry={reload}
        />
      </div>
    );
  }

  if (!data || !crop || !fc) {
    return (
      <div className="container-page py-7 sm:py-9">
        <EmptyState icon={BookOpen} title="Guide not available" message="We could not find this crop guide. Go back to your crop guides and try again." action={<Button to="/guide">All crop guides</Button>} />
      </div>
    );
  }

  const stageIndex = fc.stage_progress?.stage_index ?? -1;
  const stages = crop.stages || [];
  const doneTasks = calendar.filter((t) => t.status === 'completed').length;
  const overdue = calendar.filter((t) => t.status !== 'completed' && t.urgency === 'overdue').length;
  const risks = crop.risks || [];
  const varieties = data.varieties || crop.varieties || [];

  return (
    <div className="container-page space-y-6 py-7 sm:py-9">
      <PageHeader
        eyebrow={`Cultivation guide · ${crop.category || 'Crop'}`}
        icon={BookOpen}
        title={crop.name}
        description={crop.description}
        backTo="/guide"
        backLabel="All crop guides"
        actions={(
          <>
            <Button to={`/tracking/${fc.id}`} variant="outline" icon={ListChecks}>Track progress</Button>
            <Button to={`/market?commodity=${encodeURIComponent(crop.commodity || '')}&variety=${encodeURIComponent(crop.default_variety || '')}`} icon={TrendingUp}>Market prices</Button>
          </>
        )}
      >
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge tone="coffee" icon={Leaf}>{fc.stage || 'Current stage'}</Badge>
          <Badge tone="neutral" icon={Clock}>Day {fc.days_after_sowing ?? '—'} after sowing</Badge>
          <Badge tone="neutral" icon={CalendarDays}>Sown {dateShort(fc.sowing_date)}</Badge>
          {fc.stage_progress?.days_to_harvest != null && (
            <Badge tone="moss" icon={Wheat}>{fc.stage_progress.days_to_harvest} days to estimated harvest</Badge>
          )}
          {overdue > 0 && <Badge tone="clay" dot>{overdue} task{overdue > 1 ? 's' : ''} overdue</Badge>}
        </div>
      </PageHeader>

      {/* Farmer crop summary card */}
      <Card tone="beige" padded={false} className="overflow-hidden">
        <div className="grid gap-0 lg:grid-cols-[300px_1fr]">
          <div className="relative min-h-[200px]">
            <CropImage src={fc.image || crop.image} alt={crop.name} rounded="rounded-none" className="h-full w-full" />
            <div className="absolute inset-0 bg-gradient-to-t from-coffee-900/45 to-transparent lg:bg-gradient-to-r" aria-hidden="true" />
            <div className="absolute bottom-4 left-4 right-4 lg:hidden">
              <p className="font-display text-xl font-semibold text-cream-50">{crop.name}</p>
              <p className="text-xs text-cream-100/90">{fc.variety || crop.default_variety}</p>
            </div>
          </div>
          <div className="p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="eyebrow">Your crop</p>
                <h2 className="mt-1 font-display text-xl font-semibold text-coffee">{fc.variety || crop.default_variety || 'Recommended variety'}</h2>
                <p className="mt-1 text-sm text-ink-soft">
                  {num(fc.area_acres, 2)} acres · {crop.commodity} · {crop.default_variety || '—'} market variety
                </p>
              </div>
              <Badge tone="sand" icon={Sprout}>{crop.stage_window?.start_day != null ? `Stage window: day ${crop.stage_window.start_day}–${crop.stage_window.end_day}` : 'Stage window not set'}</Badge>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-ink-soft">
                  <span>{fc.stage || 'Stage'} progress</span>
                  <span className="tabular-nums">{fc.stage_progress?.progress_pct ?? 0}%</span>
                </div>
                <ProgressBar value={fc.stage_progress?.progress_pct ?? 0} tone="coffee" />
                <p className="mt-1.5 text-xs text-ink-soft">
                  Stage {Math.max(1, (fc.stage_progress?.stage_index ?? 0) + 1)} of {fc.stage_progress?.stage_count ?? stages.length} · Expected duration {crop.duration_min_days}–{crop.duration_max_days} days
                </p>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-ink-soft">
                  <span>Task calendar</span>
                  <span className="tabular-nums">{doneTasks} of {calendar.length} done</span>
                </div>
                <ProgressBar value={doneTasks} max={Math.max(1, calendar.length)} tone="moss" />
                <p className="mt-1.5 text-xs text-ink-soft">
                  Tasks from this guide are scheduled against your sowing date · <Link to={`/tracking/${fc.id}`} className="font-medium text-coffee underline decoration-coffee-300 underline-offset-2">Open progress tracking</Link>
                </p>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Quick facts */}
      <section aria-labelledby="quick-facts-heading">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <p className="eyebrow">At a glance</p>
            <h2 id="quick-facts-heading" className="mt-1 font-display text-2xl font-semibold tracking-tight text-coffee">Quick facts for this crop</h2>
          </div>
          <Badge tone="neutral" size="sm" icon={ScrollText}>Crop knowledge base</Badge>
        </div>
        <Card tone="sand" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Fact icon={Clock} label="Duration" value={`${crop.duration_min_days}–${crop.duration_max_days} days`} hint="Depending on variety and management" />
          <Fact icon={CalendarDays} label="Seasons" value={seasonLabels(crop.seasons)} />
          <Fact icon={Sprout} label="Sowing window" value={crop.sowing_window || '—'} />
          <Fact icon={Wheat} label="Harvest window" value={crop.harvest_window || '—'} />
          <Fact icon={Droplets} label="Water requirement" value={titleCase(crop.water_requirement || '—')} hint={(crop.irrigation_critical || []).length ? `Critical irrigation: ${crop.irrigation_critical.join(', ')}` : null} />
          <Fact icon={Leaf} label="Suitable soils" value={(crop.soil_types || []).map(titleCase).join(', ') || '—'} />
          <Fact icon={FlaskConical} label="Soil pH" value={crop.ph_min != null ? `${crop.ph_min}–${crop.ph_max}` : '—'} />
          <Fact icon={Thermometer} label="Temperature" value={crop.temp_min_c != null ? `${crop.temp_min_c}–${crop.temp_max_c} °C` : '—'} />
          <Fact icon={Droplets} label="Seasonal rainfall" value={crop.rainfall_min_mm != null ? `${crop.rainfall_min_mm}–${crop.rainfall_max_mm} mm` : '—'} />
          <Fact icon={Ruler} label="Seed rate" value={crop.seed_rate || '—'} />
          <Fact icon={Ruler} label="Spacing" value={crop.spacing || '—'} />
          <Fact icon={ScrollText} label="Indicative input cost" value={crop.input_cost_min != null ? `${inr(crop.input_cost_min)}–${inr(crop.input_cost_max)} per acre` : '—'} hint="Indicative range, not a quotation" />
          <Fact icon={Wheat} label="Indicative yield" value={crop.yield_min != null ? `${num(crop.yield_min, 1)}–${num(crop.yield_max, 1)} quintals per acre` : '—'} hint={crop.yield_note || 'Indicative range, not a guarantee'} />
          <Fact icon={FlaskConical} label="Nutrient approach" value={crop.npk_note || 'Follow your soil test and local recommendations.'} wide />
          {risks.length > 0 && (
            <div className="rounded-2xl border border-clay/20 bg-clay-50/70 p-3.5 sm:col-span-2 lg:col-span-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-clay-700">Key risks to watch</p>
              <ul className="mt-2 grid gap-1.5 text-sm leading-relaxed text-ink sm:grid-cols-2 lg:grid-cols-3">
                {risks.map((r, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-clay" aria-hidden="true" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </section>

      {/* Guide sections + sticky TOC */}
      <div className="grid gap-6 lg:grid-cols-[250px_minmax(0,1fr)] lg:items-start">
        <aside className="lg:sticky lg:top-24">
          <Card tone="beige" padded={false} className="overflow-hidden">
            <div className="flex items-center gap-2 border-b border-coffee-200/70 px-5 py-4">
              <ScrollText className="h-4 w-4 text-clay" aria-hidden="true" />
              <h2 className="font-display text-sm font-semibold text-coffee">Guide sections</h2>
            </div>

            {/* Mobile: pick a section */}
            <div className="border-b border-coffee-200/60 p-4 lg:hidden">
              <label htmlFor="guide-section-select" className="label-base">Jump to section</label>
              <select
                id="guide-section-select"
                className="input-base"
                value={sections.some((s) => s.key === activeSection) ? activeSection : sections[0]?.key || ''}
                onChange={(e) => openSection(e.target.value)}
              >
                {sections.map((s, i) => (
                  <option key={s.key} value={s.key}>{i + 1}. {s.label}</option>
                ))}
              </select>
            </div>

            <nav aria-label="Guide sections" className="hidden max-h-[65vh] overflow-y-auto p-2.5 lg:block">
              <ol className="space-y-0.5">
                {sections.map((s, i) => {
                  const active = s.key === activeSection;
                  return (
                    <li key={s.key}>
                      <button
                        type="button"
                        onClick={() => openSection(s.key)}
                        aria-current={active ? 'location' : undefined}
                        className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] leading-snug transition ${active ? 'bg-white font-medium text-coffee shadow-soft' : 'text-ink-soft hover:bg-white/60 hover:text-coffee'}`}
                      >
                        <span className={`mt-px w-4 shrink-0 text-right text-[11px] font-semibold tabular-nums ${active ? 'text-clay' : 'text-ink-muted'}`}>{i + 1}</span>
                        <span className="min-w-0">{s.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>
          </Card>

          <div className="mt-4 hidden rounded-2xl border border-dashed border-coffee-300/70 bg-cream-50/70 p-4 text-xs leading-relaxed text-ink-soft lg:block">
            <p className="font-display text-[13px] font-semibold text-coffee">Need a crop-specific answer?</p>
            <p className="mt-1">Ask the farming assistant — it answers from this guide and your crop context, with sources.</p>
            <Button to={`/chat?crop=${encodeURIComponent(crop.slug)}`} size="xs" variant="outline" className="mt-3" iconRight={ArrowRight}>Ask the assistant</Button>
          </div>
        </aside>

        <div className="min-w-0 space-y-5">
          {sections.length === 0 && (
            <EmptyState icon={ScrollText} title="No guide sections available" message="This crop's detailed guide is not loaded in the knowledge base yet." />
          )}

          {sections.map((s, i) => {
            const text = crop.guide?.[s.key] || '';
            const isActive = s.key === activeSection;
            return (
              <article
                key={s.key}
                id={`section-${s.key}`}
                className={`scroll-mt-24 rounded-3xl border p-5 transition sm:p-7 ${isActive ? 'border-coffee-300 bg-cream-50 shadow-soft' : 'border-coffee-200/70 bg-white'}`}
              >
                <div className="flex items-start gap-3">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-display text-[13px] font-semibold ${isActive ? 'bg-coffee text-cream-50' : 'bg-cream-100 text-coffee-600'}`}>
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="eyebrow">Section {i + 1} of {sections.length}</p>
                    <h2 className="mt-0.5 font-display text-[21px] font-semibold leading-snug tracking-tight text-coffee sm:text-[23px]">{s.label}</h2>
                  </div>
                </div>

                <div className="rich-text mt-4 space-y-3">
                  {paragraphs(text).map((p, pi) => (
                    <p key={pi}>{p}</p>
                  ))}
                </div>

                {s.key === 'suitable_varieties' && varieties.length > 0 && (
                  <div className="mt-4 rounded-2xl border border-coffee-200/70 bg-cream-50 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Varieties noted for your state</p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {varieties.map((v) => (
                        <Badge key={v} tone="sand" size="sm" icon={Sprout}>{v}</Badge>
                      ))}
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-ink-soft">Confirm the notified variety and seed availability for your district with your KVK or agriculture officer.</p>
                  </div>
                )}
              </article>
            );
          })}

          {/* Stage-wise timeline */}
          {stages.length > 0 && (
            <Card tone="beige" className="scroll-mt-24" id="growth-stages">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="eyebrow">Stage timeline</p>
                  <h2 className="mt-1 font-display text-xl font-semibold text-coffee">From sowing to harvest</h2>
                </div>
                <Badge tone="neutral" size="sm" icon={Clock}>Day 0 = sowing date</Badge>
              </div>

              <ol className="mt-5 space-y-3">
                {stages.map((st, si) => {
                  const current = si === stageIndex;
                  const done = stageIndex >= 0 && si < stageIndex;
                  const dayRange = st.start_day < 0
                    ? `${Math.abs(st.start_day)}–${Math.abs(st.end_day)} days before sowing`
                    : `Day ${st.start_day}–${st.end_day}`;
                  return (
                    <li key={`${st.name}-${si}`} className={`rounded-2xl border p-4 transition sm:p-5 ${current ? 'border-coffee-300 bg-white shadow-soft' : 'border-coffee-200/60 bg-white/55'}`}>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-3">
                          <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${current ? 'bg-coffee text-cream-50' : done ? 'bg-moss text-white' : 'bg-cream-200 text-coffee-700'}`}>
                            {done ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : si + 1}
                          </span>
                          <div className="min-w-0">
                            <h3 className="font-display text-[15px] font-semibold leading-snug text-coffee">{st.name}</h3>
                            <p className="mt-0.5 text-xs text-ink-soft">{dayRange}</p>
                          </div>
                        </div>
                        {current && <Badge tone="coffee" size="sm" dot>Current stage</Badge>}
                        {done && <Badge tone="moss" size="sm" icon={CheckCircle2}>Completed</Badge>}
                      </div>

                      {Array.isArray(st.tasks) && st.tasks.length > 0 && (
                        <ul className="mt-3 space-y-2 sm:pl-10">
                          {st.tasks.map((t, ti) => (
                            <li key={ti} className="rounded-xl border border-coffee-200/60 bg-cream-50/80 px-3.5 py-2.5">
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <p className="text-[13px] font-medium leading-snug text-coffee">{t.title}</p>
                                <Badge tone="outline" size="sm">{titleCase(t.category || 'general')}</Badge>
                              </div>
                              {t.description && <p className="mt-1 text-xs leading-relaxed text-ink-soft">{t.description}</p>}
                              <p className="mt-1 text-[11px] text-ink-muted">
                                {t.offset_days < 0 ? `${Math.abs(t.offset_days)} days before sowing` : t.offset_days === 0 ? 'On sowing day' : `Around day ${t.offset_days} after sowing`}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ol>
            </Card>
          )}
        </div>
      </div>

      {/* Task calendar */}
      <Card tone="beige" id="calendar">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">Your task calendar</p>
            <h2 className="mt-1 font-display text-xl font-semibold text-coffee">Tasks generated from this guide</h2>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-soft">
              Scheduled against your sowing date ({dateShort(fc.sowing_date)}). Tick tasks off as you finish them — the field-activity score in Progress Tracking updates with every completed task.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone="moss" size="sm" icon={CheckCircle2}>{doneTasks} completed</Badge>
            <Badge tone="neutral" size="sm" icon={Clock}>{calendar.length - doneTasks} pending</Badge>
            {overdue > 0 && <Badge tone="clay" size="sm" dot>{overdue} overdue</Badge>}
          </div>
        </div>

        {calendar.length === 0 ? (
          <div className="mt-5">
            <EmptyState compact icon={CalendarDays} title="No tasks scheduled" message="Refresh the calendar from Progress Tracking, or add your own tasks there." action={<Button to={`/tracking/${fc.id}`} size="sm" variant="outline">Open Progress Tracking</Button>} />
          </div>
        ) : (
          <ul className="mt-5 grid gap-2.5 lg:grid-cols-2">
            {calendar.map((t) => {
              const done = t.status === 'completed';
              const isOverdue = !done && t.urgency === 'overdue';
              return (
                <li
                  key={t.id}
                  className={`flex items-start gap-3 rounded-2xl border p-4 transition ${done ? 'border-moss/20 bg-moss-50/50' : isOverdue ? 'border-clay/25 bg-clay-50/50' : 'border-coffee-200/70 bg-white/80'}`}
                >
                  <button
                    type="button"
                    onClick={() => toggleCalendarTask(t)}
                    disabled={busyTask === t.id}
                    aria-pressed={done}
                    aria-label={done ? `Reopen task: ${t.title}` : `Mark task completed: ${t.title}`}
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition disabled:opacity-50 ${done ? 'border-moss bg-moss text-white' : 'border-coffee-300 bg-white text-transparent hover:border-coffee-500 hover:text-coffee-300'}`}
                  >
                    {done ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <Circle className="h-4 w-4" aria-hidden="true" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm font-medium leading-snug ${done ? 'text-ink-soft line-through decoration-coffee-300' : 'text-coffee'}`}>{t.title}</p>
                    {t.description && <p className="mt-1 text-xs leading-relaxed text-ink-soft">{t.description}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Badge tone="outline" size="sm">{titleCase(t.category || 'general')}</Badge>
                      <span className="inline-flex items-center gap-1 text-[11px] text-ink-soft">
                        <CalendarDays className="h-3 w-3" aria-hidden="true" />
                        {dateShort(t.due_date)}
                        {t.due_date === todayISO() && !done && <span className="font-medium text-ochre-700"> · today</span>}
                      </span>
                      {isOverdue && <Badge tone="clay" size="sm" dot>Overdue</Badge>}
                      {done && <Badge tone="moss" size="sm">Done</Badge>}
                      {!t.is_auto && <Badge tone="sand" size="sm">Added by you</Badge>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-ink-soft">Manage all tasks, log observations and record plant height in Progress Tracking.</p>
          <Button to={`/tracking/${fc.id}`} size="sm" variant="outline" iconRight={ArrowRight} icon={ListChecks}>Open Progress Tracking</Button>
        </div>
      </Card>

      <Disclaimer title="Guide notes">
        {crop.name} guidance in this knowledge base is general and region-adapted. Follow your soil test and local KVK / agriculture department recommendations before applying nutrients or any plant-protection step. Smart Farmer does not recommend pesticide products or doses, and indicative yield and cost ranges are not guarantees.
      </Disclaimer>
    </div>
  );
}
