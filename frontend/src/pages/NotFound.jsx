import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Compass, Home as HomeIcon, LayoutDashboard, LogIn, Sprout } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button, Card } from '../components/ui';

const SUGGESTIONS = [
  { label: 'Crop selection', to: '/crop-selection', note: 'Match crops to your soil, water, season and district', icon: Sprout },
  { label: 'Market prices', to: '/market', note: 'Current rates, trends, arrivals and forecasts', icon: Compass },
  { label: 'About Smart Farmer', to: '/about', note: 'How the platform works and where the data comes from', icon: ArrowRight },
];

/**
 * Calm 404 page shown inside the main layout for any unknown address.
 * Offers a way back home, to the dashboard when signed in, or to sign in.
 */
export default function NotFound() {
  const { user, booting } = useAuth();
  const location = useLocation();
  const signedIn = Boolean(user) && !booting;

  return (
    <div className="container-page flex min-h-[calc(100vh-260px)] items-center justify-center py-12 sm:py-16">
      <div className="w-full max-w-2xl animate-rise text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl border border-coffee-200 bg-cream-100 font-display text-[22px] font-semibold text-coffee shadow-soft">
          404
        </span>
        <p className="eyebrow mt-6">Page not found</p>
        <h1 className="mt-2.5 text-balance font-display text-3xl font-semibold leading-tight tracking-tight text-coffee sm:text-[40px]">
          This field has no crop yet
        </h1>
        <p className="mx-auto mt-3 max-w-lg text-pretty text-sm leading-relaxed text-ink-soft sm:text-[15px]">
          The address you opened does not match any Smart Farmer page. It may have been mistyped or moved — use one of the
          routes below to get back to your farming work.
        </p>
        {location.pathname && (
          <p className="mt-3 inline-block max-w-full truncate rounded-full border border-coffee-200/70 bg-cream-50 px-3.5 py-1.5 font-mono text-[11.5px] text-ink-soft" title={location.pathname}>
            {location.pathname}
          </p>
        )}

        <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
          <Button to="/" icon={HomeIcon}>
            Back to home
          </Button>
          {signedIn ? (
            <Button to="/dashboard" variant="outline" icon={LayoutDashboard}>
              Open dashboard
            </Button>
          ) : (
            <Button to="/login" variant="outline" icon={LogIn}>
              Sign in
            </Button>
          )}
        </div>

        <Card tone="beige" className="mt-9 grid gap-2 p-3 text-left sm:grid-cols-3">
          {SUGGESTIONS.map((s) => {
            const Icon = s.icon;
            return (
              <Link
                key={s.to}
                to={s.to}
                className="group rounded-2xl border border-transparent bg-white/70 px-4 py-3.5 transition hover:-translate-y-0.5 hover:border-coffee-200 hover:bg-white hover:shadow-soft"
              >
                <span className="flex items-center gap-2 font-display text-[13.5px] font-semibold text-coffee">
                  <Icon className="h-4 w-4 text-coffee-500" aria-hidden="true" />
                  {s.label}
                </span>
                <span className="mt-1 block text-[11.5px] leading-relaxed text-ink-soft">{s.note}</span>
              </Link>
            );
          })}
        </Card>
      </div>
    </div>
  );
}
