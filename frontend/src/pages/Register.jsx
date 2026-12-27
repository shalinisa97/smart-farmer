import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Lock, Mail, MapPin, Phone, User } from 'lucide-react';
import AuthShell from '../components/app/AuthShell';
import { Alert, Button, Field, Input, Select } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useApi } from '../hooks/useApi';

function cleanPhone(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

function safeFrom(state) {
  const from = typeof state?.from === 'string' ? state.from : null;
  if (!from || !from.startsWith('/') || from.startsWith('//')) return '/dashboard';
  if (from.startsWith('/login') || from.startsWith('/register')) return '/dashboard';
  return from;
}

const EMPTY = {
  full_name: '', email: '', phone: '', password: '', confirm: '',
  state: '', district: '', village: '',
};

export default function Register() {
  const { user, register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = safeFrom(location.state);
  const { data: meta, loading: metaLoading } = useApi('/meta');
  const states = meta?.states || [];

  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const districts = useMemo(() => {
    const s = states.find((x) => x.name === form.state);
    return s?.districts || [];
  }, [states, form.state]);

  useEffect(() => {
    if (form.state && !states.some((s) => s.name === form.state)) {
      setForm((f) => ({ ...f, state: '', district: '' }));
    }
  }, [states, form.state]);

  if (user) return <Navigate to={from} replace />;

  function update(field, value) {
    setForm((f) => {
      const next = { ...f, [field]: value };
      if (field === 'state') next.district = '';
      return next;
    });
    setErrors((e) => ({ ...e, [field]: undefined }));
    setFormError('');
  }

  function validate() {
    const e = {};
    const name = form.full_name.trim();
    if (name.length < 2) e.full_name = 'Enter your full name (at least 2 characters).';
    const email = form.email.trim();
    if (!email) e.email = 'Enter your email address.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = 'Enter a valid email address.';
    const phone = cleanPhone(form.phone);
    if (!phone) e.phone = 'Enter your mobile number.';
    else if (!/^[6-9]\d{9}$/.test(phone)) e.phone = 'Enter a valid 10-digit Indian mobile number.';
    if (!form.password) e.password = 'Create a password.';
    else if (form.password.length < 8) e.password = 'Use at least 8 characters.';
    else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) e.password = 'Include at least one letter and one number.';
    if (!form.confirm) e.confirm = 'Re-enter your password.';
    else if (form.confirm !== form.password) e.confirm = 'Passwords do not match.';
    if (!form.state) e.state = 'Choose your state.';
    if (!form.district) e.district = 'Choose your district.';
    if (!form.village.trim()) e.village = 'Enter your village or town.';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function onSubmit(ev) {
    ev.preventDefault();
    if (submitting || !validate()) return;
    setSubmitting(true);
    setFormError('');
    try {
      const u = await register({
        full_name: form.full_name.trim().replace(/\s+/g, ' '),
        email: form.email.trim().toLowerCase(),
        phone: cleanPhone(form.phone),
        password: form.password,
        state: form.state,
        district: form.district,
        village: form.village.trim().replace(/\s+/g, ' '),
      });
      const first = (u.full_name || 'Farmer').split(' ')[0];
      toast.success(`Account created. Welcome, ${first}! Next, tell us about your farm.`, { title: 'You are in' });
      navigate(from, { replace: true });
    } catch (err) {
      setFormError(err?.message || 'Could not create your account. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      eyebrow="Create your account"
      title="Start your season with Smart Farmer"
      subtitle="Two minutes to set up. Your farm profile then powers crop selection, guides, weather, threat watch and market tools."
      side={{
        badge: 'Free demo account',
        title: 'One farm profile. Every decision from sowing to selling.',
        text: 'Tell us where your farm is, what the soil and water are like, then pick a crop that fits, follow a stage-wise guide, log field progress and compare what each mandi actually pays you.',
        bullets: [
          'Transparent 8-factor crop suitability scoring',
          'Stage-wise cultivation guide and task calendar',
          'Weather advisories and pest / disease risk watch',
          'Mandi prices, forecasts, profit and selling signals',
        ],
        note: 'Your details stay in this local Smart Farmer database. Demonstration data is always labelled; confirm field and chemical decisions with your KVK or agriculture officer.',
      }}
    >
      {formError && (
        <Alert tone="danger" className="mb-5" title="Could not create account">
          {formError}
        </Alert>
      )}

      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label="Full name" htmlFor="reg-name" error={errors.full_name} required>
          <Input
            id="reg-name"
            autoComplete="name"
            placeholder="e.g. Lakshmi Devi"
            icon={User}
            value={form.full_name}
            onChange={(e) => update('full_name', e.target.value)}
            invalid={Boolean(errors.full_name)}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email address" htmlFor="reg-email" error={errors.email} required>
            <Input
              id="reg-email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              icon={Mail}
              value={form.email}
              onChange={(e) => update('email', e.target.value)}
              invalid={Boolean(errors.email)}
            />
          </Field>
          <Field label="Mobile number" htmlFor="reg-phone" error={errors.phone} hint="10-digit Indian mobile number" required>
            <Input
              id="reg-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              placeholder="98765 43210"
              icon={Phone}
              value={form.phone}
              onChange={(e) => update('phone', e.target.value)}
              invalid={Boolean(errors.phone)}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Password" htmlFor="reg-pw" error={errors.password} hint="At least 8 characters with a letter and a number" required>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
              <input
                id="reg-pw"
                type={showPw ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Create a password"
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
              >
                {showPw ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
          </Field>
          <Field label="Confirm password" htmlFor="reg-confirm" error={errors.confirm} required>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
              <input
                id="reg-confirm"
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Repeat your password"
                value={form.confirm}
                onChange={(e) => update('confirm', e.target.value)}
                aria-invalid={Boolean(errors.confirm)}
                className={`input-base pl-9 pr-11 ${errors.confirm ? 'border-clay focus:border-clay focus:ring-clay/15' : ''}`}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-2 text-ink-soft transition hover:bg-cream-100 hover:text-coffee"
                aria-label={showConfirm ? 'Hide password' : 'Show password'}
              >
                {showConfirm ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
          </Field>
        </div>

        <div className="rounded-2xl border border-coffee-200/70 bg-cream-50/70 p-4">
          <p className="mb-3 flex items-center gap-2 font-display text-[13.5px] font-semibold text-coffee">
            <MapPin className="h-4 w-4 text-clay" aria-hidden="true" /> Where is your farm?
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="State" htmlFor="reg-state" error={errors.state} required>
              <Select
                id="reg-state"
                value={form.state}
                onChange={(e) => update('state', e.target.value)}
                placeholder={metaLoading ? 'Loading states…' : 'Choose a state'}
                disabled={metaLoading}
                invalid={Boolean(errors.state)}
              >
                {states.map((s) => (
                  <option key={s.name} value={s.name}>{s.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="District" htmlFor="reg-district" error={errors.district} required>
              <Select
                id="reg-district"
                value={form.district}
                onChange={(e) => update('district', e.target.value)}
                placeholder={form.state ? 'Choose a district' : 'Choose a state first'}
                disabled={!form.state}
                invalid={Boolean(errors.district)}
              >
                {districts.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </Select>
            </Field>
            <Field label="Village / town" htmlFor="reg-village" error={errors.village} className="sm:col-span-2" required>
              <Input
                id="reg-village"
                autoComplete="address-level3"
                placeholder="e.g. Hadinaru"
                value={form.village}
                onChange={(e) => update('village', e.target.value)}
                invalid={Boolean(errors.village)}
              />
            </Field>
          </div>
          <p className="mt-2.5 text-[11.5px] leading-relaxed text-ink-muted">
            Your village and district help resolve a default weather location. You can add exact farm coordinates later on the Farm Profile page.
          </p>
        </div>

        <Button type="submit" size="lg" full loading={submitting} iconRight={submitting ? undefined : ArrowRight}>
          {submitting ? 'Creating your account…' : 'Create account & continue'}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-ink-soft">
        Already have an account?{' '}
        <Link to="/login" state={location.state} className="font-semibold text-coffee underline decoration-coffee-300 underline-offset-4 transition hover:decoration-coffee">
          Log in
        </Link>
      </p>
    </AuthShell>
  );
}
