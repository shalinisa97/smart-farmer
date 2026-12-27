import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  CloudSun,
  Compass,
  Database,
  ExternalLink,
  FlaskConical,
  Leaf,
  MapPin,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sprout,
  TrendingUp,
  X,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import credits from '../data/image_credits.json';
import { Accordion, Badge, Button, Card, InfoNote, PageHeader } from '../components/ui';

const MODULES = [
  { icon: Compass, title: 'Smart Crop Selection', text: 'Scores crops on soil, pH, temperature, rainfall, season, water availability, irrigation method and regional suitability.', to: '/crop-selection' },
  { icon: BookOpen, title: 'Cultivation Guide', text: '19 guide sections per crop, varieties, growth stages and a sowing-to-harvest task calendar you can track.', to: '/guide' },
  { icon: CloudSun, title: 'Weather Intelligence', text: '7-day forecast for your resolved farm location and rule-based crop-stage advisories.', to: '/weather' },
  { icon: ShieldAlert, title: 'Crop Threat Intelligence', text: '45-entry pest, disease and disorder library plus farm-specific risk scoring and an optional leaf-photo check.', to: '/threats' },
  { icon: Activity, title: 'Crop Health & Progress', text: 'Growth records, plant-height chart, task calendar and a field-activity score based on your own record-keeping.', to: '/tracking' },
  { icon: TrendingUp, title: 'Market Price Intelligence', text: 'Current prices, history, arrivals, seasonality, ML forecast and in-app price alerts with labelled sources.', to: '/market' },
  { icon: Scale, title: 'Market Comparison & Selling', text: 'Net-realisation comparison, profit calculator with saved expenses, and a transparent selling-decision assistant.', to: '/compare' },
  { icon: Bot, title: 'AI Farming Assistant', text: 'Context-aware agriculture-only chat with retrieval grounding, cited sources and a strict pesticide safety gate.', to: '/chat' },
];

const METHODS = [
  {
    key: 'crop',
    title: 'Crop suitability scoring',
    subtitle: 'Weighted, rule-based and explainable — 8 factors, 100 points',
    body: (
      <div className="space-y-3">
        <p>
          Each crop is scored out of 100 across eight factors: soil type, soil pH, temperature, rainfall, season, water availability, irrigation method and regional suitability. Every factor shows its earned points, maximum points and a short note explaining the score.
        </p>
        <p>
          If you do not enter temperature or expected rainfall, the engine estimates them from regional climate norms for your state, district and season. Those inputs are explicitly flagged as <strong>estimated</strong> in the result, so you always know which numbers came from you and which came from a regional average.
        </p>
        <p>
          Labels such as <em>Suitable</em>, <em>Moderately suitable</em> or <em>Less suitable</em> describe the fit with the inputs you gave. They are not a guarantee of yield or profit, and local experience with your KVK matters more than any score.
        </p>
      </div>
    ),
  },
  {
    key: 'weather',
    title: 'Weather intelligence',
    subtitle: 'Rule-based advisories on top of a 7-day forecast',
    body: (
      <div className="space-y-3">
        <p>
          When live weather is enabled, the backend requests a 7-day forecast from Open-Meteo for your resolved farm location (farm coordinates → village → district → state centroid, with the precision shown). When live weather is disabled or unreachable, a clearly-labelled simulated demonstration forecast is used so the rest of the app remains testable.
        </p>
        <p>
          Advisories are simple, inspectable rules: heat stress (high maximum temperature), cold/frost risk (low minimum temperature), heavy rain, dry spell (several days with little rain and low probability), high humidity (fungal disease risk) and strong wind. Each advisory lists what it means, when it applies, which crop stage is affected, and what to do before, during and after. A benign forecast can legitimately trigger zero advisories.
        </p>
      </div>
    ),
  },
  {
    key: 'threats',
    title: 'Crop threat scoring',
    subtitle: 'Stage window + base risk + current weather — never a diagnosis',
    body: (
      <div className="space-y-3">
        <p>
          Each threat in the library has a base risk level, a crop stage window (days after sowing) and weather conditions that make it more likely. For your crops, the score starts from base risk, rises when the crop is inside the susceptible stage window and adjusts for the current weather forecast. Every risk row shows the level, score, status, stage window and the conditions that triggered it.
        </p>
        <p>
          This is a risk-likelihood indicator, not a field diagnosis. A high score means “conditions suit this problem — go and scout”, not “your crop definitely has it”. The optional MobileNetV2 leaf-image model is not shipped by default; until trained model files are installed the upload feature stores your photo safely and honestly reports that automated diagnosis is unavailable.
        </p>
      </div>
    ),
  },
  {
    key: 'forecast',
    title: 'Price forecast model',
    subtitle: 'GradientBoostingRegressor v1 with a chronological holdout',
    body: (
      <div className="space-y-3">
        <p>
          The forecast uses a scikit-learn <strong>GradientBoostingRegressor v1</strong> trained on stored modal-price history for the selected commodity, variety and market (minimum 50 observations). Features are price lags up to 28 days, rolling means and spreads, and calendar signals; the split is strictly chronological — the most recent days are withheld from training and used to measure error.
        </p>
        <p>
          The model card shows training rows, test rows, MAE, RMSE, MAPE and residual standard deviation. Forecast uncertainty is shown as an 80% prediction band that widens with horizon. Forecasts are statistical estimates: arrivals, quality, demand, policy and weather can move actual prices outside the band. Never treat a forecast as a guarantee or as the only reason to hold or sell.
        </p>
      </div>
    ),
  },
  {
    key: 'market',
    title: 'Market comparison & selling assistant',
    subtitle: 'Editable assumptions and visible signal weights',
    body: (
      <div className="space-y-3">
        <p>
          Net realisation subtracts transport (straight-line distance × rate per quintal per km), loading cost and market charges (% of gross value) from the gross value of your quantity. All three rates are editable assumptions with sensible defaults (₹1.6/quintal/km, ₹30/quintal and 2%), so you can match your own lorry receipt.
        </p>
        <p>
          The selling-decision assistant combines six weighted, explainable signals — 7-day momentum, 3-day momentum, the ML forecast, recent arrivals trend, seasonality position and your urgency/cash need — into a score. Score thresholds map to “lean towards selling”, “staggered selling” or “lean towards holding”, each with a confidence label and a plain-language summary. It is decision support, not an instruction.
        </p>
      </div>
    ),
  },
  {
    key: 'chat',
    title: 'Agriculture-only assistant',
    subtitle: 'Retrieval-grounded answers, with safety gates',
    body: (
      <div className="space-y-3">
        <p>
          Every message is checked by a safety gate first. Requests for pesticide product recommendations, chemical doses, mixing quantities or spray schedules are refused, and safer integrated-pest-management steps are offered instead. Off-topic requests are redirected back to farming.
        </p>
        <p>
          Agriculture questions are answered from your live context (farm, crops, weather, market data) or from a curated knowledge base using BM25 retrieval, and each reply lists its sources. An optional LLM can rephrase answers when an API key is configured, but it is grounded in retrieved passages and never asked to invent prices, forecasts or pesticide advice. Without a key, a deterministic retrieval engine answers — that is the mode used in this local build.
        </p>
      </div>
    ),
  },
];

const FAQS = [
  {
    key: 'q1',
    title: 'Is the data live?',
    content: 'It depends, and the interface always tells you. Weather uses Open-Meteo when live weather is enabled; otherwise a demonstration forecast is clearly badged. Market prices come from the bundled simulated demonstration dataset unless a data.gov.in (AGMARKNET) API key is configured and live sync is on. Every price, forecast and advisory carries a source note.',
  },
  {
    key: 'q2',
    title: 'How accurate is the price forecast?',
    content: 'The model card reports the error it actually measured on the most recent days that were hidden from training — MAE, RMSE, MAPE and residual spread — for the exact commodity, variety and market you selected. Those numbers describe past performance on stored data, not a promise about tomorrow. The 80% prediction band is there to keep the uncertainty visible.',
  },
  {
    key: 'q3',
    title: 'Will it tell me which pesticide or dose to use?',
    content: 'No. Neither the chatbot nor any other module recommends pesticide products, active-ingredient doses, mixing quantities or spray schedules. The threat module focuses on scouting, prevention, cultural and biological IPM steps, and directs you to your KVK or agriculture officer for any chemical decision.',
  },
  {
    key: 'q4',
    title: 'Does pinning my farm on the map test my soil?',
    content: 'No. GPS or map coordinates only help with weather and distance estimates. Soil type, pH and nutrient status are self-reported inputs; please confirm them with a soil test from your KVK or agriculture department. The app repeats this reminder wherever soil inputs are used.',
  },
  {
    key: 'q5',
    title: 'Why did the weather page show no advisories?',
    content: 'Advisories are triggered only by defined thresholds such as extreme heat or cold, heavy rain, a run of dry days, high humidity or strong wind. A mild week legitimately produces zero advisories on top of the crops’ own irrigation notes.',
  },
  {
    key: 'q6',
    title: 'Where do the photographs come from?',
    content: 'Crop and hero photographs are Creative Commons images from Wikimedia Commons, resized and cropped for this demo. Author, licence and source links for every file are listed in the image credits section below.',
  },
  {
    key: 'q7',
    title: 'Do I need an account?',
    content: 'Home, About, Login and Register are public. Every personalised tool — farm profile, crop selection, guides, weather for your farm, threats, tracking, market tools, alerts, chat and notifications — needs an account so data stays tied to you. The demo farmer account is pre-loaded for quick exploration.',
  },
];

export default function About() {
  const { data: meta } = useApi('/meta');
  const flags = meta?.features || {};
  const creditList = Object.values(credits || {});

  const sourceRows = [
    {
      area: 'Weather',
      mode: flags.weather_live_enabled ? 'live' : 'demo',
      note: flags.weather_live_enabled
        ? 'Open-Meteo live forecast is enabled; the backend falls back to a labelled demonstration forecast if the request fails.'
        : 'Live weather is switched off in this local build — a clearly-labelled simulated forecast (Mysuru-like mild December profile) is served.',
    },
    {
      area: 'Market prices & arrivals',
      mode: flags.market_live_enabled ? 'live' : 'demo',
      note: flags.market_live_enabled
        ? 'data.gov.in AGMARKNET live sync is enabled only when DATA_GOV_API_KEY is configured; the bundled demonstration dataset fills the gaps and is labelled.'
        : 'The bundled demonstration dataset (simulated daily prices and arrivals for 14 commodities across 27 markets) is used and labelled as such everywhere.',
    },
    {
      area: 'Price forecast',
      mode: 'model',
      note: 'GradientBoostingRegressor v1 trained locally on stored history, with chronological holdout metrics shown per request.',
    },
    {
      area: 'Leaf photo diagnosis',
      mode: flags.leaf_model_available ? 'live' : 'off',
      note: flags.leaf_model_available
        ? 'A MobileNetV2 leaf classifier is installed; uploads are analysed and stored.'
        : 'Optional MobileNetV2 model files are not installed. Uploads are stored and the response says plainly that automated diagnosis is unavailable.',
    },
    {
      area: 'AI assistant',
      mode: flags.llm_configured ? 'live' : 'off',
      note: flags.llm_configured
        ? 'An LLM key is configured; the LLM rephrases answers using retrieved passages and live context.'
        : 'No LLM key is configured — the deterministic retrieval engine (BM25 + live context) answers and cites its sources.',
    },
    {
      area: 'Maps',
      mode: 'live',
      note: 'Leaflet with OpenStreetMap tiles. If you are offline the map area remains a plain panel; coordinates still work.',
    },
  ];

  const modeBadge = (mode) => {
    if (mode === 'live') return <Badge tone="moss" dot>Live source</Badge>;
    if (mode === 'demo') return <Badge tone="ochre" dot>Demonstration data</Badge>;
    if (mode === 'model') return <Badge tone="coffee" dot>Local model</Badge>;
    return <Badge tone="neutral" dot>Not enabled</Badge>;
  };

  return (
    <div className="pb-16">
      <div className="container-page pt-8 sm:pt-10">
        <PageHeader
          eyebrow="About Smart Farmer"
          title="Built to make farm decisions clearer — and more honest."
          description="Smart Farmer is a full-season agriculture companion: crop fit, cultivation guidance, weather and threat intelligence, field tracking, market understanding and a grounded assistant. Just as important is what it refuses to pretend."
          icon={Leaf}
          actions={
            <>
              <Button to="/register" iconRight={ArrowRight}>Create your account</Button>
              <Button to="/login" state={{ demo: true }} variant="outline">Try the demo farmer</Button>
            </>
          }
        />
      </div>

      {/* Mission + is / is not */}
      <section className="container-page mt-10 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <Card tone="white" className="p-6 sm:p-8">
          <p className="eyebrow">Why it exists</p>
          <h2 className="mt-3 font-display text-2xl font-semibold leading-snug tracking-tight text-coffee sm:text-[28px]">
            A farmer&apos;s decisions are connected. The tools should be too.
          </h2>
          <div className="mt-4 space-y-3 text-[14.5px] leading-relaxed text-ink-soft">
            <p>
              A crop choice made in June decides which pests show up in September, how much water the field needs in October and what price the produce can fetch in December. Most farm apps answer one question at a time and hide their assumptions. Smart Farmer connects the dots on one farm profile and shows the maths, the source and the uncertainty behind each answer.
            </p>
            <p>
              The project is designed for Indian smallholder contexts: area in acre, hectare, bigha or guntha; prices in ₹ per quintal; seasons as Kharif, Rabi and Zaid; a catalogue of 14 widely grown cereals, pulses, oilseeds, cotton and vegetables with region-aware guidance.
            </p>
          </div>
        </Card>
        <div className="grid gap-4">
          <Card tone="beige" className="p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-moss-50 text-moss-700"><Check className="h-4 w-4" aria-hidden="true" /></span>
              <h3 className="font-display text-base font-semibold text-coffee">What Smart Farmer does</h3>
            </div>
            <ul className="mt-3 space-y-2 text-[13.5px] leading-relaxed text-ink">
              {[
                'Scores crops against your farm and explains every factor.',
                'Builds stage-wise calendars, guides and follow-up tasks.',
                'Turns weather and crop stage into risk advisories and threat watch.',
                'Shows prices, history, arrivals, seasonality, forecasts and net realisation with sources.',
                'Calculates profit, breakeven and selling options from your own costs.',
                'Answers farming questions with cited sources — and refuses chemical prescriptions.',
              ].map((t) => (
                <li key={t} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-moss-700" aria-hidden="true" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card tone="beige" className="p-5 sm:p-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-clay-50 text-clay-700"><X className="h-4 w-4" aria-hidden="true" /></span>
              <h3 className="font-display text-base font-semibold text-coffee">What it never does</h3>
            </div>
            <ul className="mt-3 space-y-2 text-[13.5px] leading-relaxed text-ink">
              {[
                'Recommend pesticide products, chemical doses, mixes or spray schedules.',
                'Guarantee a yield, a price or a forecast.',
                'Pass demonstration data off as live data.',
                'Treat GPS location or a suitability score as a soil test.',
                'Present a leaf-photo model as working when it is not installed.',
                'Invent testimonials, usage numbers or achievements.',
              ].map((t) => (
                <li key={t} className="flex items-start gap-2.5">
                  <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-clay-700" aria-hidden="true" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </section>

      {/* Modules */}
      <section className="container-page mt-14">
        <div className="max-w-2xl">
          <p className="eyebrow">The modules</p>
          <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-coffee">Eight connected modules across one season.</h2>
        </div>
        <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {MODULES.map((m) => (
            <Link key={m.title} to={m.to} className="group flex flex-col rounded-3xl border border-coffee-200/70 bg-cream-50 p-5 transition-all duration-300 hover:-translate-y-1 hover:bg-white hover:shadow-lift">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-coffee text-cream-50"><m.icon className="h-[18px] w-[18px]" aria-hidden="true" /></span>
              <h3 className="mt-4 font-display text-[15.5px] font-semibold text-coffee">{m.title}</h3>
              <p className="mt-1.5 flex-1 text-[13px] leading-relaxed text-ink-soft">{m.text}</p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-coffee">
                Open module <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Methodology */}
      <section className="mt-14 border-y border-coffee-100 bg-cream-50 py-14">
        <div className="container-page grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="eyebrow">Methodology, openly</p>
            <h2 className="mt-3 text-balance font-display text-3xl font-semibold leading-tight tracking-tight text-coffee sm:text-[34px]">How the intelligence actually works.</h2>
            <p className="mt-4 text-[14.5px] leading-relaxed text-ink-soft">
              No black boxes. Each module uses a method that can be explained in a paragraph and inspected in the interface — from weighted scoring rules to a scikit-learn model with published error metrics.
            </p>
            <div className="mt-6 space-y-3">
              <InfoNote tone="info" title="Expert verification">
                Nothing here replaces a soil test, a KVK visit or your own field observation. For anything involving money or chemicals, confirm locally.
              </InfoNote>
              <InfoNote tone="warning" title="GPS ≠ soil test">
                Your coordinates only personalise weather and distance. Soil type, pH and nutrients are self-reported and should be confirmed by a laboratory test.
              </InfoNote>
            </div>
          </div>
          <Accordion items={METHODS.map((m) => ({ key: m.key, title: m.title, subtitle: m.subtitle, content: m.body }))} defaultOpen="crop" tone="white" />
        </div>
      </section>

      {/* Data sources */}
      <section className="container-page mt-14">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <p className="eyebrow">Data sources &amp; honesty</p>
            <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-coffee">What is live, what is demonstrated.</h2>
            <p className="mt-3 text-[14.5px] leading-relaxed text-ink-soft">These flags are read live from the backend&apos;s <code className="rounded bg-cream-100 px-1.5 py-0.5 text-[13px]">/api/meta</code> endpoint, so this table always reflects the build you are running.</p>
          </div>
          <Badge tone="neutral" icon={Database}>Configuration read from backend</Badge>
        </div>
        <div className="mt-6 overflow-hidden rounded-3xl border border-coffee-200/70 bg-white shadow-soft">
          <div className="hidden grid-cols-[180px_190px_1fr] gap-4 border-b border-coffee-200/70 bg-cream-50 px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft md:grid">
            <span>Area</span>
            <span>Mode in this build</span>
            <span>Source / note</span>
          </div>
          {sourceRows.map((r) => (
            <div key={r.area} className="grid gap-2 border-b border-coffee-100 px-5 py-4 last:border-b-0 md:grid-cols-[180px_190px_1fr] md:items-start md:gap-4">
              <p className="font-display text-sm font-semibold text-coffee">{r.area}</p>
              <div>{modeBadge(r.mode)}</div>
              <p className="text-[13px] leading-relaxed text-ink-soft">{r.note}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-muted">
          Demo dataset scope (when market live sync is off): 14 commodities, 27 mandi markets across multiple states, roughly two years of simulated daily modal prices and arrivals. Figures are generated for demonstration and are not real mandi quotes.
        </p>
      </section>

      {/* Tech stack */}
      <section className="container-page mt-14">
        <div className="rounded-[2rem] border border-coffee-200/70 bg-cream-50 p-6 sm:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-xl">
              <p className="eyebrow">Under the hood</p>
              <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-coffee">A small, inspectable stack that runs locally.</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">Secrets stay on the backend in environment variables. The built React app is served by FastAPI on one local port with SQLite by default and PostgreSQL supported through DATABASE_URL.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {['React 18', 'Vite', 'Tailwind CSS 3.4', 'Framer Motion', 'Recharts', 'Leaflet + OpenStreetMap', 'FastAPI', 'SQLAlchemy 2', 'scikit-learn', 'JWT auth', 'SQLite / PostgreSQL', 'pytest'].map((t) => (
                <span key={t} className="rounded-full border border-coffee-200 bg-white px-3 py-1.5 text-xs font-medium text-coffee">{t}</span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="container-page mt-14 grid gap-8 lg:grid-cols-[0.7fr_1.3fr]">
        <div>
          <p className="eyebrow">Questions</p>
          <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-coffee">Honest answers to fair questions.</h2>
          <p className="mt-3 text-sm leading-relaxed text-ink-soft">If something here is still unclear, the assistant can explain — or start with the demo farmer to see each label in context.</p>
          <Button to="/chat" variant="outline" className="mt-5" icon={Bot}>Ask the assistant</Button>
        </div>
        <Accordion items={FAQS} defaultOpen="q1" />
      </section>

      {/* Image credits */}
      <section id="credits" className="container-page mt-14 scroll-mt-28">
        <div className="rounded-[2rem] border border-coffee-200/70 bg-white p-6 shadow-soft sm:p-8">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <p className="eyebrow">Image credits</p>
              <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-coffee">Photographs &amp; attribution</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
                Photographs are Creative Commons / public-domain images from Wikimedia Commons, cropped and optimised for this demo. If a crop image is unavailable, the interface falls back to an earth-tone illustration rather than showing a broken image.
              </p>
            </div>
            <Badge tone="neutral" icon={Sprout}>{creditList.length} photographs</Badge>
          </div>
          {creditList.length === 0 ? (
            <p className="mt-5 rounded-2xl border border-dashed border-coffee-200 bg-cream-50 p-4 text-sm text-ink-soft">No image credits file was found. Run <code className="rounded bg-white px-1.5 py-0.5">scripts/fetch_images.py</code> to download credited photographs.</p>
          ) : (
            <ul className="mt-6 grid gap-x-8 gap-y-4 md:grid-cols-2">
              {creditList.map((c) => (
                <li key={c.file} className="flex gap-3 border-b border-coffee-100 pb-4 last:border-b-0 md:border-b-0">
                  <span className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-cream-100 text-coffee-500"><FlaskConical className="h-3.5 w-3.5" aria-hidden="true" /></span>
                  <div className="min-w-0 text-[13px] leading-relaxed">
                    <p className="font-medium text-coffee">{c.title}</p>
                    <p className="text-ink-soft">by {c.author} · {c.license}</p>
                    <a href={c.source} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-coffee underline decoration-coffee-300 underline-offset-2 hover:decoration-coffee">
                      View source <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-ink-muted">Map data © OpenStreetMap contributors · Weather data by Open-Meteo (when live weather is enabled) · Market live data source: data.gov.in (AGMARKNET) when configured.</p>
        </div>
      </section>

      {/* Contact */}
      <section className="container-page mt-14">
        <div className="flex flex-col items-start justify-between gap-5 rounded-[2rem] bg-coffee px-6 py-8 text-cream-50 sm:flex-row sm:items-center sm:px-10">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-cream-200/80">Project information &amp; contact</p>
            <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight text-cream-50">Questions, feedback or a bug to report?</h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-cream-100/80">
              Smart Farmer is an educational demonstration project — this contact address is a placeholder for the demo. For agronomy advice, always reach out to your local Krishi Vigyan Kendra (KVK) or agriculture department.
            </p>
            <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-cream-100/25 bg-white/10 px-3.5 py-1.5 text-sm font-medium">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> smartfarmer-demo@example.com
            </p>
          </div>
          <Button to="/register" size="lg" variant="secondary" className="bg-cream-100 text-coffee hover:bg-white" iconRight={ArrowRight}>
            Start with your farm
          </Button>
        </div>
      </section>
    </div>
  );
}
