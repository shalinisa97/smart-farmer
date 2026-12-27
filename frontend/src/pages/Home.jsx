import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BellRing,
  BookOpen,
  Bot,
  Calculator,
  Check,
  CloudSun,
  Compass,
  FlaskConical,
  Leaf,
  LineChart,
  MapPin,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sprout,
  TrendingUp,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import CropImage from '../components/app/CropImage';
import { Badge, Button, Card, DataBadge, InfoNote } from '../components/ui';

const FEATURES = [
  {
    icon: Compass,
    title: 'Smart Crop Selection',
    text: 'A transparent 8-factor suitability score built from your soil, pH, water, irrigation, season and local climate — with cost, yield range and harvest window estimates.',
    to: '/crop-selection',
    tag: 'Plan',
  },
  {
    icon: BookOpen,
    title: 'Cultivation Guide',
    text: 'A stage-wise playbook for every crop in the catalogue: land preparation, seed selection, spacing, nutrient and water schedule, IPM, harvest and storage.',
    to: '/guide',
    tag: 'Grow',
  },
  {
    icon: CloudSun,
    title: 'Weather Intelligence',
    text: 'Seven-day temperature, humidity, wind and rain outlook for your farm coordinates, turned into crop-stage advisories — heat, dry spell, humidity and heavy rain.',
    to: '/weather',
    tag: 'Watch',
  },
  {
    icon: ShieldAlert,
    title: 'Crop Threat Intelligence',
    text: 'Pest, disease and disorder risks ranked for the crops you actually grow, using crop stage, weather and a transparent scoring method. No pesticide product or dose advice.',
    to: '/threats',
    tag: 'Protect',
  },
  {
    icon: Activity,
    title: 'Crop Health & Progress Tracking',
    text: 'Log field observations, follow plant height over time, use the crop calendar and keep a personal task list. Field activity score is based on your own record-keeping.',
    to: '/tracking',
    tag: 'Track',
  },
  {
    icon: TrendingUp,
    title: 'Market Price Intelligence',
    text: 'Current modal prices, 7-day to 1-year history, arrivals and seasonality patterns, plus a GradientBoostingRegressor price forecast with its error metrics shown openly.',
    to: '/market',
    tag: 'Sell',
  },
  {
    icon: Scale,
    title: 'Market Comparison & Profit Tools',
    text: 'Compare markets by distance, transport, loading and market charges to see net realisation, then work out your profit, breakeven price and selling options.',
    to: '/compare',
    tag: 'Decide',
  },
  {
    icon: Bot,
    title: 'AI Farming Assistant',
    text: 'Ask in plain language about your farm, crop, weather or prices. It answers only from stored data and a curated agriculture knowledge base — and declines pesticide product/dose questions.',
    to: '/chat',
    tag: 'Ask',
  },
];

const STEPS = [
  {
    n: '01',
    title: 'Tell us about your farm',
    text: 'Pin your village or GPS location, add area, soil type, pH, water availability and irrigation method. Use a soil test result if you have one — GPS is never treated as a soil test.',
  },
  {
    n: '02',
    title: 'Pick a crop that fits',
    text: 'See ranked crops with the exact reasons for and against, factor-by-factor scores and clearly labelled cost, yield and harvest estimates. Compare shortlisted crops side by side.',
  },
  {
    n: '03',
    title: 'Follow the cultivation guide',
    text: 'Add the crop with its sowing date and get a stage-aware calendar of tasks, the full agronomy guide, varieties and growth stages — from land preparation to storage.',
  },
  {
    n: '04',
    title: 'Watch the field every week',
    text: 'Check weather advisories, crop threat risks and log growth observations. Mark tasks as done; the field activity score nudges you when records are overdue.',
  },
  {
    n: '05',
    title: 'Sell with your eyes open',
    text: 'Track prices and arrivals, compare net realisation across mandis, estimate profit at your own cost, set price alerts and let the selling assistant weigh the signals for you.',
  },
];

export default function Home() {
  const { user } = useAuth();
  const { data: meta } = useApi('/meta');
  const cropsCount = meta?.crops?.length ?? 14;
  const statesCount = meta?.states?.length ?? 20;
  const marketsCount = meta?.markets_count ?? 27;
  const primaryTo = user ? '/dashboard' : '/register';

  return (
    <div>
      {/* ------------------------------------------------------------------------------------ */}
      {/* Hero                                                                                  */}
      {/* ------------------------------------------------------------------------------------ */}
      <section className="relative overflow-hidden bg-cream-sand">
        <div className="paper-grain pointer-events-none absolute inset-0 opacity-70" aria-hidden="true" />
        <div className="pointer-events-none absolute -left-28 top-24 h-72 w-72 rounded-full border border-coffee-300/40" aria-hidden="true" />
        <div className="pointer-events-none absolute -left-10 top-44 h-44 w-44 rounded-full border border-coffee-300/30" aria-hidden="true" />
        <svg className="pointer-events-none absolute -right-8 bottom-0 hidden h-72 w-72 text-coffee-500/20 lg:block" viewBox="0 0 200 200" fill="none" aria-hidden="true">
          <path d="M100 200V60" stroke="currentColor" strokeWidth="2" />
          <path d="M100 92c-30 0-46-16-46-44 28 0 46 14 46 44Z" stroke="currentColor" strokeWidth="2" />
          <path d="M100 76c0-28 16-46 46-46 0 26-16 46-46 46Z" stroke="currentColor" strokeWidth="2" />
          <path d="M100 140c-26 0-42-8-54-28" stroke="currentColor" strokeWidth="1.6" strokeDasharray="4 6" />
        </svg>

        <div className="container-page relative grid items-center gap-12 py-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:py-20">
          <div className="animate-rise">
            <span className="inline-flex items-center gap-2 rounded-full border border-coffee-300/70 bg-white/70 px-3.5 py-1.5 text-[11.5px] font-semibold uppercase tracking-[0.18em] text-coffee-700">
              <Leaf className="h-3.5 w-3.5 text-moss-700" aria-hidden="true" />
              Agriculture decision support
            </span>
            <h1 className="mt-5 text-balance font-display text-[38px] font-semibold leading-[1.06] tracking-tight text-coffee sm:text-5xl lg:text-[58px]">
              From seed selection
              <span className="relative ml-0 block w-fit">
                to smart selling.
                <svg className="absolute -bottom-2 left-0 h-3 w-full text-clay/70" viewBox="0 0 320 12" preserveAspectRatio="none" fill="none" aria-hidden="true">
                  <path d="M3 8.5C70 3 150 2.5 235 5.5c30 1 58 2.2 82 3.5" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
                </svg>
              </span>
            </h1>
            <p className="mt-7 max-w-xl text-pretty text-[15.5px] leading-relaxed text-coffee-800/85 sm:text-base">
              Smart Farmer brings crop planning, stage-wise cultivation guidance, weather and pest-threat intelligence, field tracking, mandi prices and selling tools into one calm workspace. You see the reasoning, the sources and the limits of every estimate.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button to={primaryTo} size="lg" variant="primary" iconRight={ArrowRight}>
                {user ? 'Go to your dashboard' : 'Start with your farm'}
              </Button>
              <Button to="/#how-it-works" size="lg" variant="outline">
                See how it works
              </Button>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-coffee-800/80">
              <Link to="/login" state={{ demo: true }} className="group inline-flex items-center gap-2 rounded-full border border-coffee-300/70 bg-white/70 px-3.5 py-2 font-medium text-coffee transition hover:bg-white">
                <FlaskConical className="h-3.5 w-3.5 text-clay" aria-hidden="true" />
                Try the demo farmer
                <span className="hidden text-ink-soft sm:inline">demo@smartfarmer.in · Smart@123</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            </div>

            <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-coffee-700">
              {['Demonstration data always labelled', 'No pesticide product or dose advice', 'No guaranteed yields or prices'].map((t) => (
                <li key={t} className="inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-moss-700" aria-hidden="true" />
                  {t}
                </li>
              ))}
            </ul>
          </div>

          <div className="relative mx-auto w-full max-w-[460px] animate-rise lg:max-w-none">
            <div className="relative ml-auto w-[86%]">
              <div className="absolute -right-5 -top-5 h-24 w-24 rounded-full bg-ochre/25 blur-2xl" aria-hidden="true" />
              <div className="relative overflow-hidden rounded-t-[150px] rounded-b-[40px] border-[6px] border-white/70 bg-cream-100 shadow-lift">
                <CropImage
                  src="/images/hero-farm.jpg"
                  alt="Paddy fields at sunset in India"
                  rounded="rounded-t-[140px] rounded-b-[32px]"
                  className="aspect-[4/5] w-full"
                  eager
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-coffee-900/55 via-transparent to-transparent" />
                <div className="absolute inset-x-5 bottom-5 flex items-end justify-between gap-3 text-cream-50">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-cream-200/90">One workspace</p>
                    <p className="mt-1 font-display text-lg font-semibold leading-snug">Plan · Grow · Protect · Sell</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="absolute left-0 top-8 z-10 w-[190px] rounded-2xl border border-coffee-200/80 bg-white/95 p-3.5 shadow-lift backdrop-blur sm:top-12 sm:w-[210px]">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-muted">In this demo</p>
              <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
                {[
                  { n: cropsCount, l: 'crops' },
                  { n: statesCount, l: 'states' },
                  { n: marketsCount, l: 'mandis' },
                ].map((s) => (
                  <div key={s.l} className="rounded-xl bg-cream-50 px-1 py-2">
                    <p className="font-display text-lg font-semibold leading-none text-coffee">{s.n}</p>
                    <p className="mt-1 text-[10px] text-ink-soft">{s.l}</p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-ink-muted">Catalogue &amp; market coverage loaded from the running API.</p>
            </div>

            <div className="absolute -bottom-5 right-0 z-10 w-[230px] rounded-2xl border border-coffee-200/80 bg-white/95 p-4 shadow-lift backdrop-blur sm:w-[250px]">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-moss-50 text-moss-700"><Sprout className="h-4 w-4" aria-hidden="true" /></span>
                <div>
                  <p className="font-display text-[13px] font-semibold text-coffee">Your season, in order</p>
                  <p className="text-[10.5px] text-ink-muted">A guided path, not a pile of dashboards</p>
                </div>
              </div>
              <ol className="mt-3 space-y-1.5 text-[11.5px] font-medium text-coffee-700">
                {['Farm profile', 'Crop suitability', 'Tasks & field log', 'Weather & threats', 'Prices, profit, selling'].map((t, i) => (
                  <li key={t} className="flex items-center gap-2">
                    <span className="flex h-4.5 w-4.5 items-center justify-center rounded-full bg-cream-100 text-[9.5px] font-semibold text-coffee" style={{ height: 18, width: 18 }}>{i + 1}</span>
                    {t}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------------------------ */}
      {/* Feature rail                                                                          */}
      {/* ------------------------------------------------------------------------------------ */}
      <section className="border-b border-coffee-100 bg-white">
        <div className="container-page grid gap-px overflow-hidden py-8 sm:grid-cols-2 lg:grid-cols-4 lg:py-10">
          {[
            { icon: Compass, title: 'Fit before you sow', text: 'Score crops against your real soil, water and season — see every factor.' },
            { icon: BookOpen, title: 'Guidance by stage', text: 'Know what matters this week, from sowing to storage.' },
            { icon: ShieldAlert, title: 'Risks with reasons', text: 'Weather-linked pest and disease watch, never a blind diagnosis.' },
            { icon: Scale, title: 'Net, not just modal', text: 'Compare what actually reaches your pocket after selling costs.' },
          ].map((p) => (
            <div key={p.title} className="flex items-start gap-3.5 px-1 py-3 sm:px-5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-cream-100 text-coffee-600">
                <p.icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div>
                <h3 className="font-display text-[15px] font-semibold text-coffee">{p.title}</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{p.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------------------------------ */}
      {/* Features                                                                              */}
      {/* ------------------------------------------------------------------------------------ */}
      <section id="features" className="scroll-mt-24 bg-white py-16 sm:py-20">
        <div className="container-page">
          <div className="max-w-2xl">
            <p className="eyebrow">Everything in one place</p>
            <h2 className="mt-3 text-balance font-display text-3xl font-semibold leading-tight tracking-tight text-coffee sm:text-[40px]">
              Eight tools that follow your crop from field to mandi.
            </h2>
            <p className="mt-4 text-pretty text-[15px] leading-relaxed text-ink-soft">
              Each module works on its own, and each one feeds the next. Your farm profile powers crop selection; your crops power the guide, weather advisories, threat watch and task calendar; your crop and expenses power the profit tools.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {FEATURES.map((f, i) => (
              <Link
                key={f.title}
                to={f.to}
                className="group relative flex flex-col rounded-3xl border border-coffee-200/70 bg-cream-50 p-5 transition-all duration-300 hover:-translate-y-1 hover:border-coffee-300 hover:bg-cream hover:shadow-lift"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-coffee text-cream-50 shadow-soft transition-transform duration-300 group-hover:-rotate-3">
                    <f.icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="rounded-full border border-coffee-200 bg-white px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-soft">{f.tag}</span>
                </div>
                <h3 className="mt-5 font-display text-[17px] font-semibold leading-snug text-coffee">{f.title}</h3>
                <p className="mt-2 flex-1 text-[13px] leading-relaxed text-ink-soft">{f.text}</p>
                <span className="mt-5 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-coffee">
                  Open module
                  <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
                <span className="pointer-events-none absolute right-5 top-5 font-display text-4xl font-semibold text-coffee-100/0 transition group-hover:text-coffee-100/60" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------------------------ */}
      {/* How it works                                                                          */}
      {/* ------------------------------------------------------------------------------------ */}
      <section id="how-it-works" className="scroll-mt-24 border-y border-coffee-100 bg-cream-50 py-16 sm:py-20">
        <div className="container-page grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
          <div>
            <p className="eyebrow">How it works</p>
            <h2 className="mt-3 text-balance font-display text-3xl font-semibold leading-tight tracking-tight text-coffee sm:text-[40px]">
              A season-long rhythm, not a one-time report.
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-ink-soft">
              Smart Farmer is built around the questions a farmer actually asks through a season — what should I sow, what do I do this week, what is threatening my field, and when should I sell.
            </p>
            <div className="relative mt-8 overflow-hidden rounded-[2rem] border-[5px] border-white shadow-lift">
              <CropImage src="/images/section-field.jpg" alt="Farm fields in India" rounded="rounded-[1.6rem]" className="aspect-[4/3] w-full" />
              <div className="absolute bottom-4 left-4 right-4 rounded-2xl border border-white/40 bg-white/90 p-3.5 backdrop-blur">
                <p className="font-display text-[13px] font-semibold text-coffee">Built for Indian farms</p>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">Area units in acre, hectare, bigha and guntha · prices in ₹ per quintal · 20 states in the demo catalogue.</p>
              </div>
            </div>
          </div>

          <ol className="relative">
            {STEPS.map((s, i) => (
              <li key={s.n} className="group relative grid grid-cols-[56px_1fr] gap-4 pb-8 last:pb-0 sm:grid-cols-[72px_1fr] sm:gap-6">
                <div className="relative flex flex-col items-center">
                  <span className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border border-coffee-200 bg-white font-display text-base font-semibold text-coffee shadow-soft" style={{ height: 52, width: 52 }}>
                    {s.n}
                  </span>
                  {i < STEPS.length - 1 && <span className="mt-2 w-px flex-1 bg-gradient-to-b from-coffee-300 to-coffee-200/30" aria-hidden="true" />}
                </div>
                <div className="pt-1">
                  <h3 className="font-display text-xl font-semibold text-coffee">{s.title}</h3>
                  <p className="mt-2 max-w-xl text-[14.5px] leading-relaxed text-ink-soft">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ------------------------------------------------------------------------------------ */}
      {/* Market intelligence highlight                                                         */}
      {/* ------------------------------------------------------------------------------------ */}
      <section className="relative overflow-hidden bg-cream-sand py-16 sm:py-20">
        <div className="paper-grain pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="container-page relative grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
          <div>
            <p className="eyebrow">Market intelligence</p>
            <h2 className="mt-3 text-balance font-display text-3xl font-semibold leading-tight tracking-tight text-coffee sm:text-[40px]">
              Know the price. Then know what you actually keep.
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-coffee-800/85">
              Mandi prices are only the starting point. Smart Farmer separates the headline modal price from the money that reaches you after transport, loading and market charges — and shows how confident each number is.
            </p>
            <ul className="mt-6 space-y-3 text-[14.5px] text-coffee-800/90">
              {[
                'Daily prices with day-over-day change and honest trend bands (stable, slight, rising/falling).',
                'History from 7 days to 1 year or a custom window, with highs, lows, averages and volatility.',
                'A GradientBoostingRegressor v1 forecast with a chronological holdout, MAE, RMSE, MAPE and an 80% band.',
                'Arrivals, monthly seasonality, multi-market net-realisation comparison, profit and breakeven, price alerts and a selling-decision assistant.',
              ].map((t) => (
                <li key={t} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-coffee text-cream-50"><Check className="h-3 w-3" aria-hidden="true" /></span>
                  <span>{t}</span>
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button to="/market" size="lg" iconRight={ArrowRight}>Explore Market Intelligence</Button>
              <Button to="/profit-calculator" size="lg" variant="outline">Open profit calculator</Button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {[
              { icon: LineChart, k: 'Current & history', t: 'Modal, min and max prices across 27 mandis with 7D / 15D / 30D / 3M / 6M / 1Y / custom windows.' },
              { icon: TrendingUp, k: 'ML price forecast', t: 'GradientBoostingRegressor v1. Errors measured on the most recent days hidden from training; 80% prediction band.' },
              { icon: Scale, k: 'Net realisation', t: 'Distance, transport rate, loading cost and market charge applied so you compare what you keep per quintal.' },
              { icon: Calculator, k: 'Profit & breakeven', t: 'Saved crop expenses, price modes (market, forecast, manual), sensitivity table and per-acre view.' },
              { icon: BellRing, k: 'Price alerts', t: 'Target price, % moves, nearby opportunity or new-data alerts — evaluated and delivered in-app.' },
              { icon: Compass, k: 'Selling assistant', t: 'Weighs momentum, forecast, arrivals, seasonality, storage and urgency into a transparent signal score.' },
            ].map((c) => (
              <div key={c.k} className="rounded-3xl border border-white/60 bg-white/80 p-4 shadow-soft backdrop-blur-sm sm:p-5">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-coffee text-cream-50"><c.icon className="h-[18px] w-[18px]" aria-hidden="true" /></span>
                <h3 className="mt-4 font-display text-[15px] font-semibold text-coffee">{c.k}</h3>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-soft">{c.t}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------------------------ */}
      {/* Assistant                                                                             */}
      {/* ------------------------------------------------------------------------------------ */}
      <section className="bg-white py-16 sm:py-20">
        <div className="container-page grid items-center gap-12 lg:grid-cols-[1fr_1fr] lg:gap-16">
          <div className="order-2 lg:order-1">
            <div className="relative mx-auto max-w-lg rounded-[2rem] border border-coffee-200/80 bg-cream-50 p-5 shadow-lift">
              <div className="flex items-center gap-3 border-b border-coffee-200/60 pb-4">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-coffee text-cream-50"><Bot className="h-5 w-5" aria-hidden="true" /></span>
                <div>
                  <p className="font-display text-sm font-semibold text-coffee">Smart Farmer assistant</p>
                  <p className="text-[11px] text-ink-soft">Retrieval-based by default · optional LLM · shows sources</p>
                </div>
                <span className="ml-auto"><Badge tone="moss" dot>Agriculture only</Badge></span>
              </div>
              <div className="mt-4 space-y-3">
                <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-coffee px-4 py-2.5 text-[13.5px] text-cream-50">Which crop should I grow this season?</div>
                <div className="w-fit max-w-[90%] rounded-2xl rounded-bl-md border border-coffee-200 bg-white px-4 py-3 text-[13.5px] leading-relaxed text-ink">
                  I&apos;ll score the catalogue against your farm&apos;s soil, pH, water, irrigation and season. You&apos;ll see the top picks, the reasons for and against, and which inputs were estimated.
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {['Crop suitability engine', 'Farm profile', 'Catalogue'].map((s) => (
                      <span key={s} className="rounded-full border border-coffee-200 bg-cream-50 px-2.5 py-1 text-[10.5px] text-ink-soft">{s}</span>
                    ))}
                  </div>
                </div>
                <div className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-md bg-coffee px-4 py-2.5 text-[13.5px] text-cream-50">Which pesticide should I spray for pod borer?</div>
                <div className="w-fit max-w-[92%] rounded-2xl rounded-bl-md border border-clay/25 bg-clay-50 px-4 py-3 text-[13.5px] leading-relaxed text-coffee-800">
                  I can&apos;t recommend pesticide products or give chemical doses, mixing quantities or spray schedules. Here&apos;s what you can do instead: scout 20 plants across 5 spots, use pheromone traps and hand-pick larvae, and ask your KVK for a locally approved option.
                </div>
              </div>
              <p className="mt-4 text-center text-[10.5px] text-ink-muted">Illustrative conversation — the live assistant answers from your own farm data and stored sources.</p>
            </div>
          </div>

          <div className="order-1 lg:order-2">
            <p className="eyebrow">AI farming assistant</p>
            <h2 className="mt-3 text-balance font-display text-3xl font-semibold leading-tight tracking-tight text-coffee sm:text-[40px]">
              Helpful in the field. Honest about the limits.
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-ink-soft">
              Ask about your crops, weather, threats or market in everyday language. The assistant reads your live farm context, retrieves grounded agriculture knowledge and cites its sources after each answer.
            </p>
            <div className="mt-7 space-y-3">
              {[
                { icon: ShieldCheck, title: 'Stays in its lane', text: 'Non-farming questions are politely redirected back to agriculture.' },
                { icon: FlaskConical, title: 'No chemical prescriptions', text: 'Pesticide product recommendations and dose or mixing questions are refused — with safer IPM alternatives offered instead.' },
                { icon: MapPin, title: 'Shows where answers come from', text: 'Sources are listed under every reply. An optional LLM can rephrase answers, but never invents prices or forecasts.' },
              ].map((b) => (
                <div key={b.title} className="flex items-start gap-3.5 rounded-2xl border border-coffee-200/70 bg-cream-50 p-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-coffee-600 shadow-soft"><b.icon className="h-4 w-4" aria-hidden="true" /></span>
                  <div>
                    <h3 className="font-display text-[15px] font-semibold text-coffee">{b.title}</h3>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{b.text}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button to="/chat" iconRight={ArrowRight}>Ask the assistant</Button>
              <Button to="/about" variant="ghost">How answers are built</Button>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------------------------------ */}
      {/* Crop catalogue                                                                        */}
      {/* ------------------------------------------------------------------------------------ */}
      {meta?.crops?.length > 0 && (
        <section className="border-y border-coffee-100 bg-cream-50 py-16">
          <div className="container-page">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div className="max-w-2xl">
                <p className="eyebrow">Crop catalogue</p>
                <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-coffee sm:text-[34px]">{meta.crops.length} crops, each with a full cultivation guide.</h2>
                <p className="mt-3 text-[14.5px] leading-relaxed text-ink-soft">Cereals, pulses, oilseeds, a cash crop and vegetables — the catalogue is loaded from the running API along with each crop&apos;s stage calendar.</p>
              </div>
              <Button to="/crop-selection" variant="outline" iconRight={ArrowRight}>Find my best fit</Button>
            </div>
            <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
              {meta.crops.map((c) => (
                <Link key={c.slug} to="/crop-selection" className="group overflow-hidden rounded-2xl border border-coffee-200/70 bg-white shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-lift">
                  <CropImage src={c.image} alt={c.name} rounded="rounded-none" className="aspect-[5/4] w-full" imgClassName="transition-transform duration-500 group-hover:scale-105" />
                  <div className="p-3">
                    <p className="truncate font-display text-[13px] font-semibold text-coffee">{c.name}</p>
                    <p className="mt-0.5 truncate text-[11px] text-ink-soft">{c.category} · {c.duration_min_days}–{c.duration_max_days} days</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------------------------------ */}
      {/* Demo CTA                                                                              */}
      {/* ------------------------------------------------------------------------------------ */}
      <section className="bg-white py-16 sm:py-20">
        <div className="container-page">
          <div className="relative overflow-hidden rounded-[2.5rem] bg-coffee px-6 py-12 text-cream-50 shadow-lift sm:px-12 sm:py-14">
            <div className="paper-grain pointer-events-none absolute inset-0 opacity-30" aria-hidden="true" />
            <div className="pointer-events-none absolute -right-20 -top-24 h-80 w-80 rounded-full border border-cream-100/15" aria-hidden="true" />
            <div className="pointer-events-none absolute -right-6 -top-10 h-56 w-56 rounded-full border border-cream-100/10" aria-hidden="true" />
            <Sprout className="pointer-events-none absolute -bottom-8 right-10 h-56 w-56 rotate-12 text-cream-100/10" aria-hidden="true" />
            <div className="relative grid items-center gap-8 lg:grid-cols-[1.3fr_0.7fr]">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-cream-200/80">Try it locally</p>
                <h2 className="mt-3 max-w-xl text-balance font-display text-3xl font-semibold leading-tight tracking-tight text-cream-50 sm:text-[36px]">
                  Walk a full season with the demo farmer.
                </h2>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-cream-100/80">
                  The demo account comes with a 2.5-acre rainfed farm in Mysuru, a chickpea crop in vegetative growth, a stage-aware task calendar, field records, saved expenses and a price alert. Everything is clearly labelled as demonstration data.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-2.5 text-sm">
                  <span className="rounded-full border border-cream-100/25 bg-white/10 px-3.5 py-1.5 font-medium">demo@smartfarmer.in</span>
                  <span className="rounded-full border border-cream-100/25 bg-white/10 px-3.5 py-1.5 font-medium">Smart@123</span>
                </div>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row lg:flex-col lg:items-stretch">
                <Button to="/login" state={{ demo: true }} size="lg" variant="secondary" className="bg-cream-100 text-coffee hover:bg-white" iconRight={ArrowRight} full>
                  Log in as demo farmer
                </Button>
                <Button to="/register" size="lg" variant="outline" className="border-cream-100/40 bg-transparent text-cream-50 hover:bg-white/10 hover:text-cream-50" full>
                  Create a new account
                </Button>
              </div>
            </div>
          </div>
          <InfoNote tone="info" className="mt-6" title="A note on honesty">
            Smart Farmer is a decision-support demonstration. Weather falls back to a clearly-labelled simulated forecast when live data is disabled; market prices come from a simulated demonstration dataset unless a live data.gov.in key is configured; the leaf-image diagnosis model is optional and reports “not installed” rather than inventing a diagnosis. Always confirm field decisions with your KVK or agriculture officer.
          </InfoNote>
        </div>
      </section>
    </div>
  );
}
