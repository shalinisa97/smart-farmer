import { Link } from 'react-router-dom';
import { Leaf, Mail, MapPin, ShieldCheck } from 'lucide-react';
import { Logo } from './Navbar';

const COLUMNS = [
  {
    title: 'Explore',
    links: [
      { label: 'Home', to: '/' },
      { label: 'Features', to: '/#features' },
      { label: 'How it works', to: '/#how-it-works' },
      { label: 'Market Intelligence', to: '/market' },
      { label: 'About the project', to: '/about' },
    ],
  },
  {
    title: 'Farmer tools',
    links: [
      { label: 'Crop selection', to: '/crop-selection' },
      { label: 'Cultivation guide', to: '/guide' },
      { label: 'Weather intelligence', to: '/weather' },
      { label: 'Crop threat intelligence', to: '/threats' },
      { label: 'Crop health & progress', to: '/tracking' },
    ],
  },
  {
    title: 'Plan & sell',
    links: [
      { label: 'Market price intelligence', to: '/market' },
      { label: 'Market comparison', to: '/compare' },
      { label: 'Profit calculator', to: '/profit-calculator' },
      { label: 'AI farming assistant', to: '/chat' },
      { label: 'Notifications', to: '/notifications' },
    ],
  },
];

export default function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="mt-auto border-t border-coffee-200/70 bg-cream-50">
      <div className="container-page py-14">
        <div className="grid gap-10 lg:grid-cols-[1.35fr_1fr_1fr_1fr]">
          <div className="max-w-sm">
            <Logo />
            <p className="mt-4 text-sm leading-relaxed text-ink-soft">
              An end-to-end farming companion — pick a crop that fits your land, follow a stage-wise cultivation guide, watch weather and crop threats, track field progress and make sense of mandi prices before you sell.
            </p>
            <div className="mt-4 flex items-start gap-2 rounded-2xl border border-coffee-200/70 bg-white/70 p-3 text-xs leading-relaxed text-ink-soft">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-moss-700" aria-hidden="true" />
              <span>
                Decision support only. Demonstration datasets are clearly labelled and never passed off as live data. Confirm field decisions with your KVK or agriculture officer.
              </span>
            </div>
          </div>

          {COLUMNS.map((col) => (
            <div key={col.title}>
              <h3 className="font-display text-[13px] font-semibold uppercase tracking-[0.14em] text-coffee">{col.title}</h3>
              <ul className="mt-4 space-y-2.5">
                {col.links.map((l) => (
                  <li key={l.to + l.label}>
                    <Link to={l.to} className="text-sm text-ink-soft transition hover:text-coffee">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 grid gap-4 rounded-3xl border border-coffee-200/70 bg-white/70 p-5 sm:grid-cols-3">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cream-100 text-coffee-600"><Leaf className="h-4 w-4" aria-hidden="true" /></span>
            <div>
              <p className="text-[13px] font-medium text-coffee">Demo farmer account</p>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">demo@smartfarmer.in · Smart@123 — pre-filled farm, chickpea crop, tasks and price alerts.</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cream-100 text-coffee-600"><MapPin className="h-4 w-4" aria-hidden="true" /></span>
            <div>
              <p className="text-[13px] font-medium text-coffee">Project information</p>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">Smart Farmer — “From Seed Selection to Smart Selling”. React + FastAPI, runs locally. Maps © OpenStreetMap contributors.</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cream-100 text-coffee-600"><Mail className="h-4 w-4" aria-hidden="true" /></span>
            <div>
              <p className="text-[13px] font-medium text-coffee">Contact & credits</p>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">
                Demo project contact: <span className="text-coffee">smartfarmer-demo@example.com</span>. Photo credits are listed in the{' '}
                <Link to="/about#credits" className="font-medium text-coffee underline decoration-coffee-300 underline-offset-2 hover:decoration-coffee">About page</Link>.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-3 border-t border-coffee-200/60 pt-6 text-xs text-ink-muted sm:flex-row sm:items-center">
          <p>© {year} Smart Farmer · An educational demonstration project, not a commercial advisory service.</p>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Link to="/about" className="hover:text-coffee">Methodology &amp; limitations</Link>
            <Link to="/about#credits" className="hover:text-coffee">Image credits</Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
