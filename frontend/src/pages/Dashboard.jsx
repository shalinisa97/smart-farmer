import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity, ArrowRight, Bell, Bot, CalendarDays, CheckCircle2, ChevronRight, Circle, Cloud, CloudFog,
  CloudLightning, CloudRain, CloudSun, Droplets, LayoutDashboard, ListChecks, MapPin, RefreshCw,
  Snowflake, Sprout, Sun, Thermometer, TriangleAlert, TrendingUp, Wind,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiPatch, apiPost } from '../services/api';
import { dateShort, dateTime, inr, num, pct, riskTone, todayISO, trendBadgeTone, titleCase } from '../utils/format';
import CropImage from '../components/app/CropImage';
import {
  Badge, Button, Card, DataBadge, Disclaimer, EmptyState, ErrorState, InfoNote, LoadingState,
  PageHeader, ProgressBar, ScoreRing, StatCard,
} from '../components/ui';

const WEATHER_ICONS = {
  clear: Sun, sunny: Sun, partly_cloudy: CloudSun, cloudy: Cloud, overcast: Cloud,
  fog: CloudFog, mist: CloudFog, drizzle: CloudRain, rain: CloudRain, showers: CloudRain,
  heavy_rain: CloudRain, thunderstorm: CloudLightning, snow: Snowflake, windy: Wind,
};

function WeatherGlyph({ icon, className = 'h-6 w-6' }) {
  const Icon = WEATHER_ICONS[String(icon || '').toLowerCase()] || CloudSun;
  return <Icon className={className} aria-hidden="true" />;
}

const URGENCY_TONE = { overdue: 'clay', today: 'ochre', soon: 'ochre', upcoming: 'neutral', completed: 'moss' };

function dueLabel(task) {
  if (task.status === 'completed') return 'Completed';
  if (task.days_until_due == null) return dateShort(task.due_date);
  if (task.days_until_due < 0) return `${Math.abs(task.days_until_due)}d overdue`;
  if (task.days_until_due === 0) return 'Due today';
  return `Due in ${task.days_until_due}d`;
}

function stepText(step) {
  if (typeof step === 'string') return step;
  return step?.label || step?.title || step?.text || step?.description || titleCase(step?.key || '');
}

function stepLink(step) {
  if (step && typeof step === 'object') return step.to || step.link || step.href || null;
  return null;
}

export default function Dashboard() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useApi('/tracking/dashboard');
  const [busyTask, setBusyTask] = useState(null);
  const [busyNotif, setBusyNotif] = useState(null);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = (user?.full_name || 'Farmer').split(' ')[0];

  async function toggleTask(task) {
    if (busyTask) return;
    setBusyTask(task.id);
    try {
      const res = await apiPost(`/tracking/tasks/${task.id}/toggle`, { completed: task.status !== 'completed' });
      toast.success(res?.message || 'Task updated.');
      reload();
    } catch (err) {
      toast.error(err?.message || 'Could not update that task.');
    } finally {
      setBusyTask(null);
    }
  }

  async function markRead(n) {
    if (busyNotif) return;
    setBusyNotif(n.id);
    try {
      await apiPatch(`/notifications/${n.id}`, { is_read: true });
      window.dispatchEvent(new CustomEvent('sf:notifications:changed'));
      reload();
    } catch (err) {
      toast.error(err?.message || 'Could not mark that notification as read.');
    } finally {
      setBusyNotif(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="container-page py-8">
        <LoadingState label="Opening your farm dashboard…" rows={5} />
      </div>
    );
  }
  if (error && !data) {
    return (
      <div className="container-page py-8">
        <ErrorState
          title="Could not load your dashboard"
          message={error.message || 'The server did not respond. Check that the backend is running and try again.'}
          onRetry={reload}
        />
      </div>
    );
  }
  if (!data) return null;

  const summary = data.summary || {};
  const farm = data.farm;
  const weather = data.weather;
  const crops = data.crops || [];
  const tasks = data.tasks || [];
  const snapshots = data.market_snapshot || [];
  const latestNotifs = data.notifications?.latest || [];
  const unread = data.notifications?.unread_count ?? summary.unread_notifications ?? 0;
  const setupSteps = Array.isArray(data.setup_steps) ? data.setup_steps : [];

  return (
    <div className="container-page space-y-6 py-7 sm:py-9">
      <PageHeader
        eyebrow={`Dashboard · ${dateShort(data.date || todayISO())}`}
        title={`${greeting}, ${firstName}.`}
        description={
          farm
            ? `${farm.name} · ${[farm.village, farm.district, farm.state].filter(Boolean).join(', ')} — here is where your season stands today.`
            : 'Your farm profile is not set up yet. Add a few basics and the rest of Smart Farmer will start working for you.'
        }
        icon={LayoutDashboard}
        actions={
          <>
            <Button to="/tracking" icon={Activity} size="md">Open crop tracking</Button>
            <Button to="/chat" variant="outline" icon={Bot}>Ask the assistant</Button>
          </>
        }
      />

      {/* Setup checklist for new accounts */}
      {(data.setup_required || setupSteps.length > 0) && (
        <Card tone="sand" className="border-coffee-300/60">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div>
              <p className="eyebrow">Finish setting up</p>
              <h2 className="mt-1.5 font-display text-xl font-semibold text-coffee">A few steps unlock the full workspace</h2>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">Complete these to get accurate crop suggestions, weather for your farm and stage-aware task reminders.</p>
            </div>
            {!farm && <Button to="/farm-profile" iconRight={ArrowRight}>Set up farm profile</Button>}
          </div>
          {setupSteps.length > 0 ? (
            <ul className="mt-5 space-y-2">
              {setupSteps.map((step, i) => {
                const to = stepLink(step);
                const done = Boolean(step?.done ?? step?.completed);
                const key = step?.key || step?.id || i;
                const inner = (
                  <>
                    <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${done ? 'border-moss bg-moss text-white' : 'border-coffee-300 bg-white text-coffee-400'}`}>
                      {done ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <Circle className="h-3 w-3" aria-hidden="true" />}
                    </span>
                    <span className={`min-w-0 flex-1 text-sm ${done ? 'text-ink-muted line-through' : 'text-coffee'}`}>{stepText(step)}</span>
                    {to && !done && <ChevronRight className="h-4 w-4 shrink-0 text-coffee-400" aria-hidden="true" />}
                  </>
                );
                return (
                  <li key={key}>
                    {to && !done ? (
                      <Link to={to} className="flex items-center gap-3 rounded-2xl border border-coffee-200/70 bg-white/80 px-4 py-3 transition hover:border-coffee-300 hover:bg-white">{inner}</Link>
                    ) : (
                      <div className="flex items-center gap-3 rounded-2xl border border-coffee-200/60 bg-white/60 px-4 py-3">{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              {!farm && <Badge tone="ochre" dot>Farm profile &amp; soil details</Badge>}
              {crops.length === 0 && <Badge tone="ochre" dot>Pick and add your first crop</Badge>}
            </div>
          )}
        </Card>
      )}

      {/* Summary */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active crops"
          value={summary.active_crops ?? crops.length}
          icon={Sprout}
          hint={farm ? `${num(farm.area_acres ?? summary.total_area_acres, 2)} acres in your farm profile` : 'No farm profile yet'}
          to="/tracking"
          tone="beige"
        />
        <StatCard
          label="Pending tasks"
          value={summary.tasks_pending ?? 0}
          icon={ListChecks}
          hint={
            (summary.tasks_overdue ?? 0) > 0
              ? `${summary.tasks_overdue} overdue — open your crop calendar`
              : 'Nothing overdue right now'
          }
          badge={(summary.tasks_overdue ?? 0) > 0 ? <Badge tone="clay" dot>{summary.tasks_overdue} overdue</Badge> : <Badge tone="moss" dot>On track</Badge>}
          to="/tracking"
          tone="white"
        />
        <StatCard
          label="Flagged crop risks"
          value={summary.active_crop_risks ?? 0}
          icon={TriangleAlert}
          hint="Pest, disease and disorder risks from stage + weather"
          to="/threats"
          tone="beige"
        />
        <StatCard
          label="Unread notifications"
          value={summary.unread_notifications ?? unread}
          icon={Bell}
          hint="Task, weather, threat and price alerts in-app"
          to="/notifications"
          tone="sand"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr]">
        {/* Left column: crops + tasks */}
        <div className="min-w-0 space-y-6">
          <section className="space-y-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="eyebrow">Your crops</p>
                <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-coffee">Progress in the field</h2>
              </div>
              <Button to="/crop-selection" variant="ghost" size="sm" iconRight={ArrowRight}>Add a crop</Button>
            </div>

            {crops.length === 0 ? (
              <EmptyState
                icon={Sprout}
                title="No crops in your calendar yet"
                message="Start with Smart Crop Selection to see which crops suit your soil, water and season — or browse the catalogue and add a crop with its sowing date."
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button to="/crop-selection" iconRight={ArrowRight}>Find my best-fit crop</Button>
                    {!farm && <Button to="/farm-profile" variant="outline">Set up farm profile</Button>}
                  </div>
                }
              />
            ) : (
              <div className="space-y-4">
                {crops.map((c) => {
                  const prog = c.stage_progress || {};
                  const act = c.field_activity || {};
                  const nt = c.next_task;
                  const risk = c.top_threat;
                  return (
                    <Card key={c.farmer_crop_id} tone="white" className="p-5 sm:p-6">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                        <CropImage
                          src={c.image}
                          alt={c.name}
                          className="h-24 w-full shrink-0 sm:h-24 sm:w-24"
                          rounded="rounded-2xl"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h3 className="font-display text-[19px] font-semibold leading-snug text-coffee">{c.name}</h3>
                              <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">{c.variety || 'Common variety'}</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge tone="sand" size="sm">{c.stage || 'Stage not set'}</Badge>
                              <Badge tone="neutral" size="sm">Day {c.days_after_sowing ?? '—'}</Badge>
                            </div>
                          </div>

                          <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-center">
                            <div>
                              <ProgressBar
                                value={prog.progress_pct ?? 0}
                                label="Season progress"
                                showValue
                                tone={(prog.progress_pct ?? 0) >= 60 ? 'moss' : 'ochre'}
                              />
                              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-ink-soft">
                                <span>{c.area_acres != null ? `${num(c.area_acres, 2)} acres` : `${num(c.area_used, 2)} ${c.area_unit || ''}`}</span>
                                <span>Sown {dateShort(c.sowing_date)}</span>
                                {prog.stage_index && prog.stage_count ? <span>Stage {prog.stage_index} of {prog.stage_count}</span> : null}
                                {prog.days_to_harvest != null && <span>~{prog.days_to_harvest} days to harvest window</span>}
                              </div>
                            </div>
                            <div className="flex items-center gap-3 rounded-2xl border border-coffee-200/60 bg-cream-50 px-3.5 py-2.5">
                              <ScoreRing
                                value={act.score ?? 0}
                                max={100}
                                size={56}
                                stroke={5}
                                tone={(act.score ?? 0) >= 75 ? '#5F6C3F' : (act.score ?? 0) >= 50 ? '#A97B2B' : '#A1553A'}
                                label={act.score ?? '—'}
                              />
                              <div>
                                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted">Field activity</p>
                                <p className="mt-0.5 font-display text-[13px] font-semibold text-coffee">{act.label || 'No data yet'}</p>
                                <Link to={`/tracking/${c.farmer_crop_id}`} className="mt-0.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-clay-700 hover:underline">
                                  Open crop <ChevronRight className="h-3 w-3" aria-hidden="true" />
                                </Link>
                              </div>
                            </div>
                          </div>

                          {risk && (
                            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                              <TriangleAlert className="h-3.5 w-3.5 text-clay-700" aria-hidden="true" />
                              <span>Top threat:</span>
                              <span className="font-medium text-coffee">{risk.name}</span>
                              <Badge tone={riskTone(risk.risk_level)} size="sm">{risk.risk_level} · {risk.risk_score}</Badge>
                              <span>({c.active_risks ?? 0} flagged)</span>
                              <Link to="/threats" className="font-medium text-clay-700 hover:underline">Review risks</Link>
                            </div>
                          )}

                          {nt ? (
                            <div className="mt-3 flex flex-col gap-2.5 rounded-2xl border border-coffee-200/70 bg-cream-50 p-3 sm:flex-row sm:items-center">
                              <button
                                type="button"
                                onClick={() => toggleTask(nt)}
                                disabled={busyTask === nt.id}
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-coffee-400 transition hover:bg-white hover:text-moss-700 disabled:opacity-50"
                                aria-label={`Mark "${nt.title}" as complete`}
                              >
                                {busyTask === nt.id ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Circle className="h-5 w-5" aria-hidden="true" />}
                              </button>
                              <div className="min-w-0 flex-1">
                                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted">Next task</p>
                                <p className="mt-0.5 text-[13px] font-medium leading-snug text-coffee">{nt.title}</p>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <Badge tone={URGENCY_TONE[nt.urgency] || 'neutral'} size="sm">{dueLabel(nt)}</Badge>
                                <Badge tone="white" size="sm">{titleCase(nt.category)}</Badge>
                              </div>
                            </div>
                          ) : (
                            <p className="mt-3 rounded-2xl border border-dashed border-coffee-200 bg-cream-50 px-4 py-2.5 text-xs text-ink-soft">
                              No pending task for this crop. Add your own on the crop tracking page.
                            </p>
                          )}

                          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-ink-soft">
                            <span className="inline-flex items-center gap-1.5">
                              <Activity className="h-3.5 w-3.5" aria-hidden="true" /> {c.records_count ?? 0} field record{(c.records_count ?? 0) === 1 ? '' : 's'}
                              {c.last_record_date ? ` · last ${dateShort(c.last_record_date)}` : ''}
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <ListChecks className="h-3.5 w-3.5" aria-hidden="true" /> {c.tasks?.pending ?? 0} pending
                              {(c.tasks?.overdue ?? 0) > 0 ? ` · ${c.tasks.overdue} overdue` : ''}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap gap-2 border-t border-coffee-100 pt-4">
                        <Button to={`/tracking/${c.farmer_crop_id}`} size="sm" icon={Activity}>Track growth &amp; tasks</Button>
                        <Button to={`/guide/${c.farmer_crop_id}`} size="sm" variant="outline" icon={Sprout}>Cultivation guide</Button>
                        <Button to="/weather" size="sm" variant="ghost" icon={CloudSun}>Weather</Button>
                        <Button to="/threats" size="sm" variant="ghost" icon={TriangleAlert}>Threat watch</Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          {/* Due & upcoming tasks */}
          <section>
            <Card tone="white">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="eyebrow">Farm calendar</p>
                  <h2 className="mt-1 font-display text-[21px] font-semibold text-coffee">Tasks needing attention</h2>
                </div>
                <Button to="/tracking" variant="outline" size="sm" iconRight={ArrowRight}>All tasks</Button>
              </div>
              {tasks.length === 0 ? (
                <div className="mt-4 rounded-2xl border border-dashed border-coffee-200 bg-cream-50 p-5 text-center text-sm text-ink-soft">
                  No pending tasks — add one from the crop tracking page whenever something needs doing.
                </div>
              ) : (
                <ul className="mt-4 divide-y divide-coffee-100">
                  {tasks.map((t) => {
                    const done = t.status === 'completed';
                    return (
                      <li key={t.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                        <button
                          type="button"
                          onClick={() => toggleTask(t)}
                          disabled={busyTask === t.id}
                          className="mt-0.5 shrink-0 rounded-full text-coffee-400 transition hover:text-moss-700 disabled:opacity-50"
                          aria-label={done ? `Reopen "${t.title}"` : `Mark "${t.title}" as complete`}
                        >
                          {busyTask === t.id ? (
                            <RefreshCw className="h-5 w-5 animate-spin" aria-hidden="true" />
                          ) : done ? (
                            <CheckCircle2 className="h-5 w-5 text-moss-600" aria-hidden="true" />
                          ) : (
                            <Circle className="h-5 w-5" aria-hidden="true" />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className={`text-[13.5px] font-medium leading-snug ${done ? 'text-ink-muted line-through' : 'text-coffee'}`}>{t.title}</p>
                          <p className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-ink-soft">
                            <span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3" aria-hidden="true" />{dateShort(t.due_date)}</span>
                            <span>· {t.crop_name}</span>
                            <span>· {titleCase(t.category)}</span>
                          </p>
                        </div>
                        <Badge tone={URGENCY_TONE[t.urgency] || 'neutral'} size="sm">{dueLabel(t)}</Badge>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </section>
        </div>

        {/* Right column: weather, market, notifications */}
        <div className="min-w-0 space-y-6">
          {/* Weather */}
          <Card tone="beige" className="overflow-hidden">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Weather at your farm</p>
                <p className="mt-1 text-[11.5px] text-ink-soft">{weather?.location?.label || farm?.village || 'Location not set'}</p>
              </div>
              <DataBadge isDemo={weather?.is_demo} source={weather?.source_short || weather?.source} size="sm" />
            </div>
            {weather ? (
              <>
                <div className="mt-4 flex items-center gap-4">
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white text-coffee shadow-soft">
                    <WeatherGlyph icon={weather.icon} className="h-8 w-8" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-display text-4xl font-semibold leading-none tracking-tight text-coffee">
                      {num(weather.temp, 1)}<span className="align-top text-xl">°C</span>
                    </p>
                    <p className="mt-1.5 text-sm font-medium text-coffee">{weather.condition}</p>
                    <p className="text-[11.5px] text-ink-soft">Feels like {num(weather.feels_like, 1)}°C · {num(weather.tmin, 1)}° – {num(weather.tmax, 1)}°</p>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                  {[
                    { icon: Droplets, label: 'Humidity', value: `${num(weather.humidity, 0)}%` },
                    { icon: Wind, label: 'Wind', value: `${num(weather.wind, 1)} km/h` },
                    { icon: CloudRain, label: 'Rain chance today', value: `${num(weather.rain_prob_today, 0)}%` },
                    { icon: CloudRain, label: 'Rain expected today', value: `${num(weather.rain_mm_today, 1)} mm` },
                  ].map((w) => (
                    <div key={w.label} className="flex items-center gap-2.5 rounded-xl border border-coffee-200/60 bg-white/70 px-3 py-2.5">
                      <w.icon className="h-4 w-4 shrink-0 text-coffee-500" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-[10px] uppercase tracking-[0.1em] text-ink-muted">{w.label}</p>
                        <p className="font-medium text-coffee">{w.value}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-[11.5px] leading-relaxed text-ink-soft">
                  7-day outlook: {num(weather.rain_7d, 0)} mm rain expected in total. {weather.is_demo ? 'Simulated demonstration forecast — not live weather.' : 'Live forecast via the configured weather service.'}
                </p>
              </>
            ) : (
              <div className="mt-4 rounded-2xl border border-dashed border-coffee-200 bg-white/60 p-4 text-sm text-ink-soft">
                Weather could not be loaded for your farm right now. You can still open the weather page to retry.
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2 border-t border-coffee-200/60 pt-4">
              <Button to="/weather" size="sm" icon={CloudSun}>Weather intelligence</Button>
              <Button to="/weather" size="sm" variant="ghost" icon={Thermometer}>7-day outlook</Button>
            </div>
          </Card>

          {/* Market snapshot */}
          <Card tone="white">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Market snapshot</p>
                <h2 className="mt-1 font-display text-[21px] font-semibold text-coffee">Prices for your crops</h2>
              </div>
              <Button to="/market" variant="ghost" size="sm" iconRight={ArrowRight}>Market</Button>
            </div>
            {snapshots.length === 0 ? (
              <p className="mt-4 rounded-2xl border border-dashed border-coffee-200 bg-cream-50 p-4 text-sm text-ink-soft">
                Market snapshots appear here once commodity prices are available for your crops. Open Market Price Intelligence to browse all commodities.
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {snapshots.map((s) => (
                  <li key={`${s.commodity}-${s.variety || ''}`} className="rounded-2xl border border-coffee-200/70 bg-cream-50 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-display text-[15px] font-semibold text-coffee">{s.commodity}</p>
                        <p className="text-[11.5px] text-ink-soft">{s.variety || 'All varieties'} · {s.markets_count} markets · {dateShort(s.price_date)}</p>
                      </div>
                      <DataBadge isDemo={s.is_demo} source={s.basis} size="sm" />
                    </div>
                    <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <p className="stat-number text-2xl leading-none">{inr(s.avg_modal_price)}<span className="ml-1 font-sans text-[11px] font-medium text-ink-soft">/quintal avg</span></p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={trendBadgeTone(s.trend?.tone === 'up' ? 'up' : s.trend?.tone === 'down' ? 'down' : 'neutral')} size="sm">
                          {s.trend?.label || 'Stable'} {pct(s.avg_change_pct, 1)}
                        </Badge>
                      </div>
                    </div>
                    {s.best_market && (
                      <p className="mt-2.5 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-ink-soft">
                        <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-moss-700" aria-hidden="true" />
                        Highest average modal price: <span className="font-medium text-coffee">{s.best_market.market}, {s.best_market.state}</span> at {inr(s.best_market.modal_price)}/q
                      </p>
                    )}
                    <Link
                      to={`/market?commodity=${encodeURIComponent(s.commodity)}&variety=${encodeURIComponent(s.variety || '')}`}
                      className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-clay-700 hover:underline"
                    >
                      Open prices, history &amp; forecast <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-ink-muted">
              <MapPin className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
              Prices are mandi modal rates per quintal. Compare net realisation after transport and charges on the Market Comparison page.
            </p>
          </Card>

          {/* Notifications preview */}
          <Card tone="beige">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="eyebrow">Inbox</p>
                <h2 className="mt-1 font-display text-[21px] font-semibold text-coffee">
                  {unread > 0 ? `${unread} unread notification${unread === 1 ? '' : 's'}` : 'You are all caught up'}
                </h2>
              </div>
              <Button to="/notifications" variant="ghost" size="sm" iconRight={ArrowRight}>View all</Button>
            </div>
            {latestNotifs.length === 0 ? (
              <p className="mt-4 rounded-2xl border border-dashed border-coffee-200 bg-white/60 p-4 text-sm text-ink-soft">
                Nothing here yet. Sync your inbox on the Notifications page to pick up task reminders, weather advisories, threat alerts and price alerts.
              </p>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {latestNotifs.map((n) => (
                  <li key={n.id} className={`rounded-2xl border p-3.5 ${n.is_read ? 'border-coffee-200/60 bg-white/60' : 'border-coffee-300/70 bg-white'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[13px] font-semibold leading-snug text-coffee">{n.title}</p>
                      {!n.is_read && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-clay" aria-label="Unread" />}
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-soft">{n.message}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Badge tone="neutral" size="sm">{titleCase(n.type)}</Badge>
                      <span className="text-[10.5px] text-ink-muted">{dateTime(n.created_at)}</span>
                      <span className="ml-auto flex items-center gap-2">
                        {!n.is_read && (
                          <button
                            type="button"
                            onClick={() => markRead(n)}
                            disabled={busyNotif === n.id}
                            className="text-[11px] font-semibold text-clay-700 hover:underline disabled:opacity-50"
                          >
                            Mark read
                          </button>
                        )}
                        {n.link && (
                          <Link to={n.link} className="text-[11px] font-semibold text-coffee underline decoration-coffee-300 underline-offset-2 hover:decoration-coffee">
                            Open
                          </Link>
                        )}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <InfoNote tone="info" title="Reading your dashboard">
        Field activity is a practice-tracking score based on your own task completion and field records — it is not a yield prediction. Threat flags and weather advisories are decision support from crop stage and weather, not a field diagnosis. Always confirm decisions with your KVK or agriculture officer.
      </InfoNote>
    </div>
  );
}
