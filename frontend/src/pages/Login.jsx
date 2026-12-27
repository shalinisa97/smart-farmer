import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, FlaskConical, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import AuthShell from '../components/app/AuthShell';
import { Alert, Button, Field, InfoNote, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const DEMO = { email: 'demo@smartfarmer.in', password: 'Smart@123' };

const SAFE_REDIRECTS = ['/dashboard', '/farm-profile', '/crop-selection', '/guide', '/weather', '/threats', '/tracking', '/market', '/compare', '/profit-calculator', '/chat', '/notifications', '/profile'];

function safeFrom(state) {
  const from = typeof state?.from === 'string' ? state.from : null;
  if (!from || !from.startsWith('/') || from.startsWith('//')) return '/dashboard';
  if (from.startsWith('/login') || from.startsWith('/register')) return '/dashboard';
  return from;
}

export default function Login() {
  const { user, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = safeFrom(location.state);

  const [form, setForm] = useState({ email: '', password: '' });
  const [showPw, setShowPw] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [demoFilled, setDemoFilled] = useState(false);
  const passwordRef = useRef(null);
  const demoRequested = Boolean(location.state?.demo);

  useEffect(() => {
    if (demoRequested) fillDemo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoRequested]);

  if (user) return <Navigate to={from} replace />;

  function fillDemo() {
    setForm({ ...DEMO });
    setErrors({});
    setFormError('');
    setDemoFilled(true);
    setTimeout(() => passwordRef.current?.focus(), 40);
  }

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
    setFormError('');
    setDemoFilled(false);
  }

  function validate() {
    const e = {};
    if (!form.email.trim()) e.email = 'Enter your email address.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = 'Enter a valid email address.';
    if (!form.password) e.password = 'Enter your password.';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function onSubmit(ev) {
    ev.preventDefault();
    if (!validate() || submitting) return;
    setSubmitting(true);
    setFormError('');
    try {
      const u = await login(form.email.trim(), form.password);
      toast.success(`Welcome back, ${u.full_name.split(' ')[0]}!`, { title: 'Logged in' });
      navigate(from, { replace: true });
    } catch (err) {
      setFormError(err?.message || 'Could not log in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Log in to your farm workspace"
      subtitle="Pick up where you left off — your crops, tasks, field records, alerts and market watch are waiting."
      side={{
        badge: 'Smart Farmer',
        title: 'From seed selection to smart selling — in one calm workspace.',
        text: 'Your farm profile feeds crop suitability, stage-wise guidance, weather advisories, threat watch and market tools. Log in to see your own season laid out clearly.',
        bullets: [
          'Stage-aware task calendar for every crop you grow',
          'Weather and threat advisories tied to your crop stage',
          'Mandi prices, forecasts, profit and selling signals',
          'A farming assistant that cites its sources',
        ],
        note: 'Demonstration data is always clearly labelled. Smart Farmer is decision support — confirm field decisions with your KVK or agriculture officer.',
      }}
    >
      {location.state?.from && (
        <InfoNote tone="info" className="mb-5">
          Please log in to continue to that page.
        </InfoNote>
      )}

      <div className="mb-5 rounded-2xl border border-coffee-200 bg-cream-50 p-4">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-clay shadow-soft"><FlaskConical className="h-4 w-4" aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-sm font-semibold text-coffee">Demo farmer account</p>
            <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">
              <span className="font-medium text-coffee-800">demo@smartfarmer.in</span> · <span className="font-medium text-coffee-800">Smart@123</span>
              <br />A pre-loaded farm, chickpea crop, tasks, expenses and a price alert.
            </p>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={fillDemo} className="shrink-0">
            {demoFilled ? 'Filled' : 'Use demo'}
          </Button>
        </div>
      </div>

      {formError && (
        <Alert tone="danger" className="mb-5" title="Could not log in">
          {formError}
        </Alert>
      )}

      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label="Email address" htmlFor="login-email" error={errors.email} required>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            icon={Mail}
            value={form.email}
            onChange={(e) => update('email', e.target.value)}
            invalid={Boolean(errors.email)}
            aria-invalid={Boolean(errors.email)}
          />
        </Field>

        <Field label="Password" htmlFor="login-password" error={errors.password} required>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
            <input
              id="login-password"
              ref={passwordRef}
              type={showPw ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              value={form.password}
              onChange={(e) => update('password', e.target.value)}
              aria-invalid={Boolean(errors.password)}
              className={`input-base pl-9 pr-11 ${errors.password ? 'border-clay focus:border-clay focus:ring-clay/15' : ''}`}
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-2 text-ink-soft transition hover:bg-cream-100 hover:text-coffee"
              aria-label={showPw ? 'Hide password' : 'Show password'}
              aria-pressed={showPw}
            >
              {showPw ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </Field>

        <Button type="submit" size="lg" full loading={submitting} iconRight={submitting ? undefined : ArrowRight}>
          {submitting ? 'Logging in…' : 'Log in'}
        </Button>
      </form>

      <div className="mt-5 flex items-start gap-2 rounded-2xl border border-dashed border-coffee-200 p-3.5 text-xs leading-relaxed text-ink-soft">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-moss-700" aria-hidden="true" />
        <span>
          <span className="font-medium text-coffee">Forgot your password?</span> Self-service reset is not part of this local demo. Use the demo farmer above or create a fresh account — passwords are stored only as salted hashes.
        </span>
      </div>

      <p className="mt-6 text-center text-sm text-ink-soft">
        New to Smart Farmer?{' '}
        <Link to="/register" className="font-semibold text-coffee underline decoration-coffee-300 underline-offset-4 transition hover:decoration-coffee">
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}
