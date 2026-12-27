import { useMemo, useState } from 'react';
import {
  Cloud, CloudFog, CloudLightning, CloudRain, CloudSun, CloudDrizzle, Droplets, Gauge, MapPin,
  RefreshCw, Snowflake, Sun, Thermometer, TriangleAlert, Umbrella, Wind,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import {
  dateShort, dateWithDay, num, riskTone, severityTone, titleCase,
} from '../utils/format';
import CropImage from '../components/app/CropImage';
import LeafletMap from '../components/app/LeafletMap';
import { WeatherChart, ChartLegend } from '../components/charts';
import {
  Badge, BulletList, Button, Card, DataBadge, Disclaimer, EmptyState, ErrorState, InfoNote,
  LoadingState, PageHeader, Segmented, StatCard,
} from '../components/ui';

const WEATHER_ICONS = {
  clear: Sun, sunny: Sun, partly_cloudy: CloudSun, cloudy: Cloud, overcast: Cloud,
  fog: CloudFog, mist: CloudFog, drizzle: CloudDrizzle, rain: CloudRain, showers: CloudRain,
  heavy_rain: CloudRain, thunderstorm: CloudLightning, snow: Snowflake, windy: Wind,
};

function WeatherGlyph({ icon, className = 'h-6 w-6' }) {
  const Icon = WEATHER_ICONS[String(icon || '').toLowerCase()] || CloudSun;
  return <Icon className={className} aria-hidden="true" />;
}

const LEVEL_TONE = { high: 'clay', medium: 'ochre', low: 'moss' };

function AdvisoryCard({ advisory, cropName }) {
  const tone = LEVEL_TONE[String(advisory.level || '').toLowerCase()] || riskTone(advisory.level);
  return (
    <article className="rounded-3xl border border-coffee-200/70 bg-white p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border ${tone === 'clay' ? 'border-clay/25 bg-clay-50 text-clay-700' : tone === 'ochre' ? 'border-ochre/30 bg-ochre-50 text-ochre-700' : 'border-moss/25 bg-moss-50 text-moss-700'}`}>
            <TriangleAlert className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="eyebrow">{cropName ? `For ${cropName}` : 'General farm advisory'}</p>
            <h3 className="mt-0.5 font-display text-lg font-semibold leading-snug text-coffee">{advisory.title}</h3>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone={tone} size="sm" dot>{advisory.level || 'Advisory'} priority</Badge>
          {advisory.code && <Badge tone="outline" size="sm">{titleCase(advisory.code)}</Badge>}
        </div>
      </div>

      {advisory.what && <p className="mt-4 text-sm leading-relaxed text-ink">{advisory.what}</p>}

      <div className="mt-4 grid gap-2 text-xs sm:grid-cols-2">
        {advisory.when && (
          <div className="flex items-start gap-2 rounded-xl border border-coffee-200/70 bg-cream-50 px-3.5 py-2.5">
            <Umbrella className="mt-0.5 h-3.5 w-3.5 shrink-0 text-coffee-500" aria-hidden="true" />
            <span><span className="font-medium text-coffee">When: </span><span className="text-ink-soft">{advisory.when}</span></span>
          </div>
        )}
        {advisory.crop_stage_affected && (
          <div className="flex items-start gap-2 rounded-xl border border-coffee-200/70 bg-cream-50 px-3.5 py-2.5">
            <Gauge className="mt-0.5 h-3.5 w-3.5 shrink-0 text-coffee-500" aria-hidden="true" />
            <span><span className="font-medium text-coffee">Stage affected: </span><span className="text-ink-soft">{advisory.crop_stage_affected}</span></span>
          </div>
        )}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        {[['Before', advisory.before], ['During', advisory.during], ['After', advisory.after]].map(([label, items]) => (
          items?.length ? (
            <div key={label} className="rounded-2xl border border-coffee-200/60 bg-cream-50/70 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-clay">{label}</p>
              <BulletList items={items} className="mt-2.5" tone={tone === 'clay' ? 'clay' : tone === 'ochre' ? 'ochre' : 'moss'} />
            </div>
          ) : null
        ))}
      </div>

      {advisory.trigger && (
        <p className="mt-4 border-t border-dashed border-coffee-200 pt-3 text-[11.5px] leading-relaxed text-ink-soft">
          <span className="font-medium text-coffee">Why this was raised: </span>{advisory.trigger}
        </p>
      )}
    </article>
  );
}

export default function Weather() {
  const [days, setDays] = useState(7);
  const [mode, setMode] = useState('auto');
  const path = `/weather?days=${days}${mode === 'demo' ? '&force_demo=true' : ''}`;
  const { data, loading, error, reload } = useApi(path, {}, [days, mode]);

  const current = data?.forecast?.current;
  const daily = useMemo(() => data?.forecast?.daily || [], [data]);
  const loc = data?.location || data?.forecast?.location;
  const summary = data?.summary || {};
  const cropAdvisories = data?.advisories_by_crop || [];
  const generalAdvisories = data?.general_advisories || [];
  const totalAdvisories = cropAdvisories.reduce((n, c) => n + (c.advisories?.length || 0), 0) + generalAdvisories.length;

  const locationLabel = loc?.label || 'Your farm location';
  const lat = Number(loc?.lat);
  const lon = Number(loc?.lon);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lon);

  return (
    <div className="container-page space-y-6 py-7 sm:py-9">
      <PageHeader
        eyebrow="Weather intelligence"
        icon={CloudSun}
        title="Weather that speaks your crop's language"
        description="A farm-level forecast turned into plain advisories for the stage your crop is in today. When the live service is reachable the forecast comes from Open-Meteo; otherwise a clearly-labelled demonstration forecast is shown."
        actions={(
          <>
            <Segmented
              size="sm"
              value={mode}
              onChange={setMode}
              options={[{ value: 'auto', label: 'Live if available' }, { value: 'demo', label: 'Demo forecast' }]}
            />
            <Segmented
              size="sm"
              value={days}
              onChange={setDays}
              options={[{ value: 7, label: '7 days' }, { value: 3, label: '3 days' }]}
            />
            <Button variant="outline" size="sm" icon={RefreshCw} onClick={reload} loading={loading}>Refresh</Button>
          </>
        )}
      />

      {loading && !data && <LoadingState label="Fetching the forecast for your farm…" rows={6} />}

      {error && !data && (
        <ErrorState
          title="Could not load the weather forecast"
          message={error.message || 'The server did not respond. Check that the backend is running and try again.'}
          onRetry={reload}
        />
      )}

      {data && (
        <>
          {/* Data status */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <DataBadge isDemo={Boolean(data.is_demo)} source={data.source} labels={{ demo: 'Demonstration forecast (simulated)', live: 'Live forecast · Open-Meteo' }} />
              {data.is_demo && <Badge tone="ochre" size="sm" icon={TriangleAlert}>Not live weather</Badge>}
              {data.forecast?.fetched_at && <Badge tone="neutral" size="sm">Fetched {dateShort(data.forecast.fetched_at)} · {String(data.forecast.timezone || 'Asia/Kolkata')}</Badge>}
            </div>
            <p className="text-xs text-ink-soft">Generated for {locationLabel}</p>
          </div>

          {data.is_demo && (
            <InfoNote tone="warning" title="This is a simulated demonstration forecast, not live weather">
              {data.source_note || 'The live weather provider could not be reached, so Smart Farmer generated a deterministic demonstration forecast.'} The numbers below are still useful for seeing how advisories work, but do not use them for real spraying, irrigation or harvest decisions. Try “Live if available” again when you have internet access.
            </InfoNote>
          )}

          {/* Current weather hero */}
          {current && (
            <Card tone="sand" className="relative overflow-hidden">
              <div className="paper-grain pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
              <div className="relative grid gap-6 lg:grid-cols-[1.15fr_1fr] lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="coffee" icon={MapPin} size="sm" className="max-w-full"><span className="truncate">{locationLabel}</span></Badge>
                    <Badge tone="white" size="sm">{current.is_day === false ? 'Night' : 'Daytime'}</Badge>
                  </div>
                  <div className="mt-5 flex items-center gap-5">
                    <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-3xl border border-coffee-300/60 bg-white/70 text-coffee shadow-soft sm:h-24 sm:w-24">
                      <WeatherGlyph icon={current.icon} className="h-11 w-11 sm:h-12 sm:w-12" />
                    </span>
                    <div>
                      <p className="stat-number text-[52px] leading-none sm:text-[64px]">{Math.round(current.temp)}°<span className="text-[0.5em] font-medium text-coffee-600">C</span></p>
                      <p className="mt-1.5 font-display text-base font-medium text-coffee">{current.condition}</p>
                      <p className="text-xs text-ink-soft">Feels like {num(current.feels_like, 1)}°C · Updated {current.time ? current.time.replace('T', ' ') : '—'}</p>
                    </div>
                  </div>
                  <p className="mt-5 max-w-xl text-sm leading-relaxed text-ink-soft">
                    {totalAdvisories === 0
                      ? `Conditions over the next ${days} days look settled for ${locationLabel}. No weather advisory rules were triggered.`
                      : `${totalAdvisories} weather advisor${totalAdvisories > 1 ? 'ies were' : 'y was'} triggered for the next ${days} days. Read them below before planning field work.`}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { icon: Droplets, label: 'Humidity', value: `${num(current.humidity, 0)}%` },
                    { icon: Wind, label: 'Wind speed', value: `${num(current.wind, 1)} km/h` },
                    { icon: Umbrella, label: 'Precipitation now', value: `${num(current.precipitation, 1)} mm` },
                    { icon: Thermometer, label: 'Feels like', value: `${num(current.feels_like, 1)}°C` },
                  ].map((s) => (
                    <div key={s.label} className="rounded-2xl border border-coffee-300/50 bg-white/75 px-4 py-3.5">
                      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">
                        <s.icon className="h-3.5 w-3.5 text-coffee-500" aria-hidden="true" />{s.label}
                      </div>
                      <p className="stat-number mt-1.5 text-xl">{s.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}

          {/* Summary stats */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label={`Average temperature · ${summary.days || days} days`} value={`${num(summary.avg_temp, 1)}°C`} hint={`Highs up to ${num(summary.tmax_max, 1)}°C · Lows down to ${num(summary.tmin_min, 1)}°C`} icon={Thermometer} tone="beige" />
            <StatCard label="Average humidity" value={`${num(summary.avg_humidity, 0)}%`} hint={summary.avg_humidity >= 85 ? 'Persistently humid — watch for fungal disease' : summary.avg_humidity < 35 ? 'Dry air — check soil moisture' : 'Within a moderate range'} icon={Droplets} tone="white" />
            <StatCard label={`Total rain · ${summary.days || days} days`} value={`${num(summary.rain_7d, 1)} mm`} hint={summary.max_daily_rain > 0 ? `Heaviest day: ${num(summary.max_daily_rain, 1)} mm` : 'No measurable rain expected'} icon={Umbrella} tone="beige" />
            <StatCard label="Wind" value={`${num(summary.avg_wind, 1)} km/h avg`} hint={`Peak wind ${num(summary.max_wind, 1)} km/h`} icon={Wind} tone="white" />
          </div>

          {/* Chart */}
          <Card tone="white">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Forecast trend</p>
                <h2 className="mt-1 font-display text-xl font-semibold text-coffee">Temperature and rain chance</h2>
              </div>
              <ChartLegend items={[
                { label: 'Max temp', color: '#A1553A' },
                { label: 'Min temp', color: '#5A3825' },
                { label: 'Rain chance', color: '#E3CDB5', box: true },
              ]} />
            </div>
            {daily.length ? <WeatherChart daily={daily} height={260} /> : <EmptyState compact title="No daily forecast points" message="The forecast did not include daily values." />}
            <p className="mt-2 text-[11px] text-ink-soft">Bars show the chance of rain (%) on the right axis; lines show daily maximum and minimum temperature (°C) on the left axis.</p>
          </Card>

          {/* Daily cards */}
          <section aria-labelledby="daily-heading">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="eyebrow">Day by day</p>
                <h2 id="daily-heading" className="mt-1 font-display text-2xl font-semibold tracking-tight text-coffee">The next {daily.length} days at your farm</h2>
              </div>
              <Badge tone="neutral" size="sm">Dates in India Standard Time</Badge>
            </div>
            {daily.length === 0 ? (
              <EmptyState icon={CloudSun} title="No daily forecast available" message="The weather provider returned no daily entries for this location." />
            ) : (
              <div className="grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-7">
                {daily.map((d, i) => (
                  <Card key={d.date} tone={i === 0 ? 'sand' : 'beige'} padded={false} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">{i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dateWithDay(d.date).split(',')[0]}</p>
                        <p className="mt-0.5 font-display text-sm font-semibold text-coffee">{dateShort(d.date, { year: false })}</p>
                      </div>
                      <WeatherGlyph icon={d.icon} className="h-7 w-7 text-coffee-500" />
                    </div>
                    <p className="mt-3 text-xs font-medium leading-snug text-coffee">{d.condition}</p>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="stat-number text-2xl">{Math.round(d.tmax)}°</span>
                      <span className="text-sm text-ink-soft">/ {Math.round(d.tmin)}°</span>
                    </div>
                    <dl className="mt-3 space-y-1.5 border-t border-coffee-200/70 pt-3 text-[11.5px]">
                      <div className="flex items-center justify-between gap-2">
                        <dt className="flex items-center gap-1 text-ink-soft"><Umbrella className="h-3 w-3" aria-hidden="true" />Rain</dt>
                        <dd className="font-medium tabular-nums text-coffee">{num(d.rain_prob, 0)}% · {num(d.rain_mm, 1)} mm</dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="flex items-center gap-1 text-ink-soft"><Wind className="h-3 w-3" aria-hidden="true" />Wind</dt>
                        <dd className="font-medium tabular-nums text-coffee">{num(d.wind_max, 0)} km/h</dd>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <dt className="flex items-center gap-1 text-ink-soft"><Droplets className="h-3 w-3" aria-hidden="true" />Humidity</dt>
                        <dd className="font-medium tabular-nums text-coffee">{num(d.humidity_mean, 0)}%</dd>
                      </div>
                    </dl>
                  </Card>
                ))}
              </div>
            )}
          </section>

          {/* Advisories */}
          <section aria-labelledby="advisories-heading" className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="eyebrow">What it means for your crops</p>
                <h2 id="advisories-heading" className="mt-1 font-display text-2xl font-semibold tracking-tight text-coffee">Weather advisories</h2>
              </div>
              {totalAdvisories > 0
                ? <Badge tone="clay" size="sm" icon={TriangleAlert}>{totalAdvisories} advisor{totalAdvisories > 1 ? 'ies' : 'y'} triggered</Badge>
                : <Badge tone="moss" size="sm" dot>No advisories triggered</Badge>}
            </div>

            {totalAdvisories === 0 && (
              <InfoNote tone="success" title="No advisories triggered for this forecast">
                None of the advisory rules (heavy rain, heat, cold, strong wind, high humidity, dry spell or sudden temperature swing) crossed their thresholds over the next {days} days
                {cropAdvisories.length > 0 ? ` for ${cropAdvisories.map((c) => c.crop_name).join(', ')}` : ''}. That is good news, not a guarantee — keep scouting your crop and check the forecast again before major field operations.
              </InfoNote>
            )}

            {cropAdvisories.map((c) => (
              <div key={c.farmer_crop_id} className="space-y-3">
                <Card tone="beige" padded={false} className="flex flex-col gap-4 overflow-hidden sm:flex-row sm:items-center">
                  <div className="h-28 w-full shrink-0 sm:h-24 sm:w-36">
                    <CropImage src={c.image} alt={c.crop_name} rounded="rounded-none" className="h-full w-full" />
                  </div>
                  <div className="min-w-0 flex-1 px-5 pb-5 sm:py-4 sm:pl-0 sm:pr-5">
                    <p className="eyebrow">Crop-specific advisories</p>
                    <h3 className="mt-0.5 font-display text-lg font-semibold text-coffee">{c.crop_name}</h3>
                    <p className="mt-1 text-xs text-ink-soft">
                      {c.stage || 'Stage not set'} · Day {c.days_after_sowing ?? '—'} after sowing
                    </p>
                  </div>
                  <div className="px-5 pb-5 sm:py-4 sm:pl-0 sm:pr-6">
                    {c.advisories?.length
                      ? <Badge tone="clay" dot>{c.advisories.length} advisor{c.advisories.length > 1 ? 'ies' : 'y'}</Badge>
                      : <Badge tone="moss" dot>No advisory for this crop</Badge>}
                  </div>
                </Card>
                {c.advisories?.length > 0 && (
                  <div className="space-y-4 sm:pl-4">
                    {c.advisories.map((a, i) => <AdvisoryCard key={`${c.farmer_crop_id}-${a.code}-${i}`} advisory={a} cropName={c.crop_name} />)}
                  </div>
                )}
              </div>
            ))}

            {generalAdvisories.length > 0 && (
              <div className="space-y-3 pt-1">
                <div>
                  <p className="eyebrow">Farm-wide</p>
                  <h3 className="mt-0.5 font-display text-lg font-semibold text-coffee">General farm advisories</h3>
                </div>
                <div className="space-y-4">
                  {generalAdvisories.map((a, i) => <AdvisoryCard key={`g-${a.code}-${i}`} advisory={a} />)}
                </div>
              </div>
            )}

            {cropAdvisories.length === 0 && generalAdvisories.length === 0 && (
              <EmptyState
                icon={CloudSun}
                title="No crops are being watched yet"
                message="Add an active crop with a sowing date in Crop Selection and Smart Farmer will tailor these weather advisories to its growth stage."
              />
            )}
          </section>

          {/* Farm location map + method */}
          <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
            <Card tone="white" padded={false} className="overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-2 px-5 pt-5 sm:px-6 sm:pt-6">
                <div>
                  <p className="eyebrow">Forecast location</p>
                  <h2 className="mt-1 font-display text-lg font-semibold text-coffee">Where this forecast applies</h2>
                </div>
                <Badge tone="neutral" size="sm" icon={MapPin}>{titleCase(loc?.precision || loc?.source || 'Farm')}</Badge>
              </div>
              <div className="px-5 pb-5 pt-4 sm:px-6 sm:pb-6">
                {hasCoords ? (
                  <LeafletMap
                    center={[lat, lon]}
                    zoom={11}
                    height={280}
                    markers={[{ id: 'forecast-loc', position: [lat, lon], variant: 'origin' }]}
                  />
                ) : (
                  <EmptyState compact icon={MapPin} title="Location not set" message="Save your farm coordinates in Farm Profile to see the forecast on a map." />
                )}
                <p className="mt-3 text-xs leading-relaxed text-ink-soft">
                  <span className="font-medium text-coffee">{locationLabel}</span>
                  {loc?.precision_note ? ` — ${loc.precision_note}` : hasCoords ? ` · ${lat.toFixed(3)}, ${lon.toFixed(3)}` : ''}
                  {' '}Map data © OpenStreetMap contributors.
                </p>
              </div>
            </Card>

            <div className="space-y-4">
              <Card tone="beige">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-coffee-500 shadow-soft"><Gauge className="h-4 w-4" aria-hidden="true" /></span>
                  <div>
                    <h2 className="font-display text-base font-semibold text-coffee">How advisories are raised</h2>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">{data.advisory_method}</p>
                  </div>
                </div>
              </Card>
              <InfoNote tone="note" title="Forecasts are uncertain">
                {data.disclaimer}
              </InfoNote>
              <Disclaimer title="Weather data note">
                {data.is_demo
                  ? 'You are viewing demonstration forecast data while the live provider is unavailable. Every weather value on this page is simulated and labelled as such.'
                  : 'This forecast was fetched live from Open-Meteo for your saved farm location.'}{' '}
                For warnings and official bulletins, always check the India Meteorological Department (IMD) and local agriculture department notices.
              </Disclaimer>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
