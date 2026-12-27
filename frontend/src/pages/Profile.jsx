import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell, Eye, EyeOff, KeyRound, Lock, LogOut, MapPin, Phone, RefreshCw, Save, ShieldCheck,
  Sprout, User,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiPatch, apiPost } from '../services/api';
import { dateShort, dateTime, titleCase } from '../utils/format';
import NotificationPrefs from '../components/app/NotificationPrefs';
import { PanelHeading } from '../components/market/shared';
import {
  Badge, Button, Card, Detail, Disclaimer, Field, InfoNote, Input, PageHeader, Select,
} from '../components/ui';

function normalizePhone(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

function fromUser(user) {
  return {
    full_name: user?.full_name || '',
    phone: user?.phone || '',
    state: user?.state || '',
    district: user?.district || '',
    village: user?.village || '',
  };
}

function initialsOf(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'F';
  return parts.slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');
}

function PasswordField({
  id, label, value, onChange, error, hint, autoComplete, show, onToggle, disabled, placeholder,
}) {
  return (
    <Field label={label} htmlFor={id} error={error} hint={hint} required>
      <div className="relative">
        <Input
          id={id}
          type={show ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          placeholder={placeholder}
          disabled={disabled}
          invalid={Boolean(error)}
          className="pr-11"
          icon={Lock}
        />
        <button
          type="button"
          onClick={onToggle}
          disabled={disabled}
          className="absolute inset-y-0 right-1 my-auto flex h-8 w-8 items-center justify-center rounded-full text-ink-soft transition hover:bg-cream-100 hover:text-coffee disabled:opacity-50"
          aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={show}
        >
          {show ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>
    </Field>
  );
}

export default function Profile() {
  const { user, updateUser, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const {
    data: meta, loading: metaLoading, error: metaError, reload: reloadMeta,
  } = useApi('/meta');
  const states = meta?.states || [];

  /* ------------------------------- Profile details ------------------------------- */
  const [form, setForm] = useState(() => fromUser(user));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const saved = useMemo(() => fromUser(user), [user]);
  const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(saved), [form, saved]);

  useEffect(() => {
    setForm(fromUser(user));
    setErrors({});
    setFormError('');
    // Only re-seed when the signed-in account changes — not on every profile refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // If the saved state changes (e.g. after saving), drop a district that no longer fits.
  useEffect(() => {
    if (!states.length) return;
    if (form.state && !states.some((s) => s.name === form.state)) {
      setForm((f) => ({ ...f, state: '', district: '' }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [states]);

  const districts = useMemo(() => {
    const st = states.find((s) => s.name === form.state);
    return st?.districts || [];
  }, [states, form.state]);

  const selectedState = states.find((s) => s.name === form.state) || null;

  function update(field, value) {
    setForm((f) => {
      if (field === 'state') return { ...f, state: value, district: '' };
      return { ...f, [field]: value };
    });
    setErrors((e) => ({
      ...e,
      [field]: undefined,
      ...(field === 'state' ? { district: undefined } : {}),
    }));
    if (formError) setFormError('');
  }

  function validateProfile() {
    const e = {};
    const name = form.full_name.trim().replace(/\s+/g, ' ');
    if (name.length < 2) e.full_name = 'Enter your full name (at least 2 characters).';

    const phone = normalizePhone(form.phone);
    if (!phone) e.phone = 'Enter your 10-digit mobile number.';
    else if (!/^[6-9]\d{9}$/.test(phone)) e.phone = 'Enter a valid 10-digit Indian mobile number (starting 6–9).';

    const stateObj = states.find((s) => s.name === form.state);
    if (!stateObj) e.state = form.state ? 'Choose a state from the list.' : 'Choose your state.';

    if (!form.district) e.district = stateObj ? 'Choose your district.' : 'Choose your state first.';
    else if (stateObj && !stateObj.districts.includes(form.district)) {
      e.district = 'Choose a district in the selected state.';
    }

    const village = form.village.trim().replace(/\s+/g, ' ');
    if (!village) e.village = 'Enter your village or town.';

    setErrors(e);
    if (Object.keys(e).length > 0) return null;
    return { full_name: name, phone, state: form.state, district: form.district, village };
  }

  async function saveProfile(ev) {
    ev.preventDefault();
    if (saving) return;
    setFormError('');
    const clean = validateProfile();
    if (!clean) return;
    setSaving(true);
    try {
      const res = await apiPatch('/auth/me', clean);
      const nextUser = res?.user || { ...user, ...clean };
      updateUser(nextUser);
      setForm(fromUser(nextUser));
      setErrors({});
      toast.success('Profile details saved.', { title: 'Updated' });
    } catch (err) {
      setFormError(err?.message || 'Could not save your profile. Please check the fields and try again.');
    } finally {
      setSaving(false);
    }
  }

  function resetProfile() {
    setForm(fromUser(user));
    setErrors({});
    setFormError('');
  }

  /* ------------------------------- Password ------------------------------- */
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwErrors, setPwErrors] = useState({});
  const [pwError, setPwError] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwShow, setPwShow] = useState({ current: false, next: false, confirm: false });

  function updatePw(field, value) {
    setPw((p) => ({ ...p, [field]: value }));
    setPwErrors((e) => ({ ...e, [field]: undefined }));
    if (pwError) setPwError('');
  }

  function validatePw() {
    const e = {};
    if (!pw.current) e.current = 'Enter your current password.';
    if (!pw.next) e.next = 'Enter a new password.';
    else if (pw.next.length < 8) e.next = 'Use at least 8 characters.';
    else if (!/[A-Za-z]/.test(pw.next) || !/\d/.test(pw.next)) e.next = 'Include at least one letter and one number.';
    else if (pw.current && pw.next === pw.current) e.next = 'New password must be different from the current password.';
    if (!pw.confirm) e.confirm = 'Re-enter the new password.';
    else if (pw.confirm !== pw.next) e.confirm = 'Passwords do not match.';
    setPwErrors(e);
    return Object.keys(e).length === 0;
  }

  async function savePassword(ev) {
    ev.preventDefault();
    if (pwSaving) return;
    setPwError('');
    if (!validatePw()) return;
    setPwSaving(true);
    try {
      const res = await apiPost('/auth/change-password', {
        current_password: pw.current,
        new_password: pw.next,
      });
      toast.success(res?.message || 'Password updated. Use your new password the next time you log in.', { title: 'Password changed' });
      setPw({ current: '', next: '', confirm: '' });
      setPwErrors({});
      setPwShow({ current: false, next: false, confirm: false });
    } catch (err) {
      setPwError(err?.message || 'Could not change your password. Please try again.');
    } finally {
      setPwSaving(false);
    }
  }

  /* ------------------------------- Account ------------------------------- */
  function handleLogout() {
    logout();
    toast.info('You have been signed out on this device.', { title: 'Logged out' });
    navigate('/', { replace: true });
  }

  const locationText = [user?.village, user?.district, user?.state].filter(Boolean).join(', ');
  const isDemoAccount = user?.email === 'demo@smartfarmer.in';
  const pwEmpty = !pw.current && !pw.next && !pw.confirm;

  return (
    <div className="container-page space-y-6 py-7 sm:py-9">
      <PageHeader
        eyebrow="Account & settings"
        icon={User}
        title="Profile & settings"
        description="Keep your contact details and location current so crop guidance, advisories and market distance estimates match your farm. Review notification preferences and change your password here."
        actions={(
          <>
            <Button size="sm" variant="outline" icon={MapPin} to="/farm-profile">Farm profile</Button>
            <Button size="sm" variant="ghost" icon={Bell} to="/notifications">Inbox</Button>
          </>
        )}
      />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,330px)] xl:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
        {/* Main column */}
        <div className="min-w-0 space-y-5">
          {/* Profile details */}
          <Card tone="white" className="space-y-5">
            <PanelHeading
              eyebrow="Your details"
              title="Farmer profile"
              description="Used across crop selection, weather advisories, market distance estimates and your notifications."
              right={dirty
                ? <Badge tone="ochre" size="sm" dot>Unsaved changes</Badge>
                : <Badge tone="moss" size="sm">Saved</Badge>}
            />

            {formError && (
              <InfoNote tone="danger" title="Profile not saved">
                {formError}
              </InfoNote>
            )}

            {metaError && !meta && (
              <InfoNote
                tone="warning"
                title="Could not load the state and district list"
                action={<Button size="xs" variant="outline" icon={RefreshCw} onClick={reloadMeta}>Retry</Button>}
              >
                {metaError.message || 'State and district choices are needed before you can save an address change.'}
              </InfoNote>
            )}

            <form onSubmit={saveProfile} noValidate className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name" htmlFor="prof-name" error={errors.full_name} required>
                  <Input
                    id="prof-name"
                    icon={User}
                    value={form.full_name}
                    onChange={(e) => update('full_name', e.target.value)}
                    autoComplete="name"
                    maxLength={120}
                    placeholder="e.g. Demo Farmer"
                    invalid={Boolean(errors.full_name)}
                    disabled={saving}
                  />
                </Field>

                <Field
                  label="Mobile number"
                  htmlFor="prof-phone"
                  error={errors.phone}
                  hint="10-digit Indian mobile number starting 6–9."
                  required
                >
                  <Input
                    id="prof-phone"
                    icon={Phone}
                    type="tel"
                    inputMode="numeric"
                    value={form.phone}
                    onChange={(e) => update('phone', e.target.value)}
                    autoComplete="tel-national"
                    maxLength={16}
                    placeholder="e.g. 9876543210"
                    invalid={Boolean(errors.phone)}
                    disabled={saving}
                  />
                </Field>

                <Field
                  label="State"
                  htmlFor="prof-state"
                  error={errors.state}
                  hint={metaLoading && !meta
                    ? 'Loading states…'
                    : 'Changing state clears the district so you can pick again.'}
                  required
                >
                  <Select
                    id="prof-state"
                    value={form.state}
                    onChange={(e) => update('state', e.target.value)}
                    placeholder="Choose a state"
                    invalid={Boolean(errors.state)}
                    disabled={saving || !states.length}
                  >
                    {states.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
                  </Select>
                </Field>

                <Field
                  label="District"
                  htmlFor="prof-district"
                  error={errors.district}
                  hint={form.state
                    ? 'Pick the district where your village is located.'
                    : 'Choose a state first.'}
                  required
                >
                  <Select
                    id="prof-district"
                    value={form.district}
                    onChange={(e) => update('district', e.target.value)}
                    placeholder="Choose a district"
                    invalid={Boolean(errors.district)}
                    disabled={saving || !form.state || !districts.length}
                  >
                    {districts.map((d) => <option key={d} value={d}>{d}</option>)}
                  </Select>
                </Field>
              </div>

              <Field
                label="Village / town"
                htmlFor="prof-village"
                error={errors.village}
                hint="Shown in greetings and used to describe your farm location."
                required
              >
                <Input
                  id="prof-village"
                  icon={MapPin}
                  value={form.village}
                  onChange={(e) => update('village', e.target.value)}
                  autoComplete="address-level3"
                  maxLength={120}
                  placeholder="e.g. Hadinaru"
                  invalid={Boolean(errors.village)}
                  disabled={saving}
                />
              </Field>

              <div className="flex flex-wrap items-center gap-2 border-t border-coffee-100 pt-4">
                <Button type="submit" icon={Save} loading={saving} disabled={saving || !dirty}>
                  Save changes
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  icon={RefreshCw}
                  onClick={resetProfile}
                  disabled={saving || !dirty}
                >
                  Reset
                </Button>
                <span className="text-[11.5px] leading-relaxed text-ink-soft">
                  {dirty ? 'You have unsaved edits.' : 'All changes are saved.'}
                </span>
              </div>
            </form>
          </Card>

          {/* Notification preferences (anchor target for /profile#notifications) */}
          <NotificationPrefs id="notifications" />

          {/* Password */}
          <Card tone="white" className="space-y-5">
            <PanelHeading
              eyebrow="Security"
              title="Change password"
              description="Use at least 8 characters with at least one letter and one number. You stay signed in on this device after changing it."
            />

            {pwError && (
              <InfoNote tone="danger" title="Password not changed">
                {pwError}
              </InfoNote>
            )}

            <form onSubmit={savePassword} noValidate className="space-y-4">
              <div className="grid gap-4 md:grid-cols-3">
                <PasswordField
                  id="pw-current"
                  label="Current password"
                  value={pw.current}
                  onChange={(e) => updatePw('current', e.target.value)}
                  error={pwErrors.current}
                  autoComplete="current-password"
                  show={pwShow.current}
                  onToggle={() => setPwShow((s) => ({ ...s, current: !s.current }))}
                  disabled={pwSaving}
                />
                <PasswordField
                  id="pw-next"
                  label="New password"
                  value={pw.next}
                  onChange={(e) => updatePw('next', e.target.value)}
                  error={pwErrors.next}
                  hint="At least 8 characters, with a letter and a number."
                  autoComplete="new-password"
                  show={pwShow.next}
                  onToggle={() => setPwShow((s) => ({ ...s, next: !s.next }))}
                  disabled={pwSaving}
                />
                <PasswordField
                  id="pw-confirm"
                  label="Confirm new password"
                  value={pw.confirm}
                  onChange={(e) => updatePw('confirm', e.target.value)}
                  error={pwErrors.confirm}
                  autoComplete="new-password"
                  show={pwShow.confirm}
                  onToggle={() => setPwShow((s) => ({ ...s, confirm: !s.confirm }))}
                  disabled={pwSaving}
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-coffee-100 pt-4">
                <Button type="submit" icon={KeyRound} loading={pwSaving} disabled={pwSaving || pwEmpty}>
                  Update password
                </Button>
                <span className="text-[11.5px] leading-relaxed text-ink-soft">
                  {isDemoAccount ? (
                    <>
                      Demo account password: <code className="rounded bg-cream-100 px-1.5 py-0.5 font-mono text-[11px] text-coffee">Smart@123</code>. If you change it, sign in with the new password next time.
                    </>
                  ) : 'Choose a password you do not reuse on other sites.'}
                </span>
              </div>
            </form>
          </Card>
        </div>

        {/* Sidebar */}
        <aside className="min-w-0 space-y-5">
          <Card tone="sand" className="relative overflow-hidden">
            <Sprout className="pointer-events-none absolute -bottom-6 -right-5 h-32 w-32 rotate-12 text-coffee-300/25" aria-hidden="true" />
            <div className="relative flex items-center gap-4">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-coffee font-display text-lg font-semibold text-cream-50 shadow-soft">
                {initialsOf(user?.full_name)}
              </span>
              <div className="min-w-0">
                <p className="eyebrow">Account</p>
                <h2 className="truncate font-display text-lg font-semibold leading-snug text-coffee">{user?.full_name}</h2>
                <p className="truncate text-xs text-ink-soft">{user?.email}</p>
              </div>
            </div>

            <dl className="relative mt-4 divide-y divide-coffee-200/60 rounded-2xl border border-coffee-200/70 bg-white/85 px-4 py-1.5">
              <Detail label="Login email" value={user?.email || '—'} />
              <Detail label="Mobile" value={user?.phone ? `+91 ${user.phone}` : 'Not set'} mono />
              <Detail label="Account role" value={titleCase(user?.role || 'farmer')} />
              <Detail label="Location" value={locationText || 'Not set'} />
              <Detail
                label="Member since"
                value={user?.created_at ? <span title={dateTime(user.created_at)}>{dateShort(user.created_at)}</span> : '—'}
              />
            </dl>

            <p className="relative mt-3 text-[11.5px] leading-relaxed text-ink-soft">
              Your login email is fixed. Edit your name, mobile, state, district or village in the profile form — changes feed straight into crop scoring, weather advisories and distance-based market tools.
            </p>
          </Card>

          <Card tone="white" className="space-y-3">
            <h3 className="font-display text-sm font-semibold text-coffee">Shortcuts</h3>
            <div className="grid gap-2">
              <Button size="sm" variant="outline" icon={MapPin} to="/farm-profile" className="justify-start">
                Farm profile &amp; location
              </Button>
              <Button size="sm" variant="outline" icon={Bell} to="/notifications" className="justify-start">
                Notification inbox
              </Button>
              <Button size="sm" variant="outline" icon={ShieldCheck} to="/about" className="justify-start">
                About Smart Farmer
              </Button>
            </div>
            <div className="border-t border-coffee-100 pt-3">
              <Button size="sm" variant="danger" icon={LogOut} onClick={handleLogout} className="w-full">
                Log out of this device
              </Button>
              <p className="mt-2 text-[11.5px] leading-relaxed text-ink-soft">
                Logging out removes the saved sign-in token from this browser. Your farm records stay in the local Smart Farmer database.
              </p>
            </div>
          </Card>

          <Disclaimer title="Your data & advice">
            Profile details are stored in the local Smart Farmer database and only power your own farm&apos;s crop, weather, threat and market views. Demonstration datasets are labelled wherever they appear. Farming answers and risk scores are guidance, not a substitute for a soil test, lab diagnosis or your KVK / agriculture officer.
          </Disclaimer>
        </aside>
      </div>
    </div>
  );
}
