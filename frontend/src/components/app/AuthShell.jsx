import { Check, Sprout } from 'lucide-react';
import CropImage from './CropImage';

/** Two-column editorial shell for the Login and Register pages. */
export default function AuthShell({ eyebrow, title, subtitle, children, footer, side }) {
  return (
    <div className="grid min-h-[calc(100vh-72px)] lg:grid-cols-[1.05fr_0.95fr]">
      <div className="flex items-center justify-center px-5 py-10 sm:px-10 lg:py-14">
        <div className="w-full max-w-md animate-rise">
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="mt-2.5 text-balance font-display text-[30px] font-semibold leading-tight tracking-tight text-coffee sm:text-[36px]">{title}</h1>
          <p className="mt-2.5 text-pretty text-sm leading-relaxed text-ink-soft">{subtitle}</p>
          <div className="mt-7">{children}</div>
          {footer && <div className="mt-6 text-center text-sm text-ink-soft">{footer}</div>}
        </div>
      </div>

      <aside className="relative hidden overflow-hidden bg-cream-sand lg:flex lg:flex-col lg:justify-between">
        <div className="paper-grain pointer-events-none absolute inset-0 opacity-70" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full border border-coffee-300/40" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-10 top-6 h-64 w-64 rounded-full border border-coffee-300/30" aria-hidden="true" />
        <div className="relative ml-auto w-[62%] pr-10 pt-10 xl:w-[58%]">
          <div className="overflow-hidden rounded-t-[130px] rounded-b-[32px] border-[5px] border-white/70 shadow-lift">
            <CropImage src={side.image || '/images/section-field.jpg'} alt={side.imageAlt || 'Indian farm landscape'} rounded="rounded-t-[120px] rounded-b-[26px]" className="aspect-[4/5] w-full" eager />
          </div>
        </div>
        <div className="relative -mt-10 px-10 pb-12 xl:px-14">
          <div className="max-w-md rounded-[2rem] border border-white/70 bg-white/85 p-6 shadow-lift backdrop-blur-sm xl:p-8">
            <span className="inline-flex items-center gap-2 rounded-full bg-cream-100 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-coffee-700">
              <Sprout className="h-3.5 w-3.5 text-moss-700" aria-hidden="true" /> {side.badge || 'Smart Farmer'}
            </span>
            <h2 className="mt-4 text-balance font-display text-2xl font-semibold leading-snug tracking-tight text-coffee">{side.title}</h2>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-soft">{side.text}</p>
            <ul className="mt-5 space-y-2.5">
              {(side.bullets || []).map((b) => (
                <li key={b} className="flex items-start gap-2.5 text-[13.5px] leading-snug text-coffee-800">
                  <span className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-moss-50 text-moss-700" style={{ height: 18, width: 18 }}>
                    <Check className="h-3 w-3" aria-hidden="true" />
                  </span>
                  {b}
                </li>
              ))}
            </ul>
            {side.note && <p className="mt-5 border-t border-coffee-100 pt-4 text-[11.5px] leading-relaxed text-ink-muted">{side.note}</p>}
          </div>
        </div>
      </aside>
    </div>
  );
}
