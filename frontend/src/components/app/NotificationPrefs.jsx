import { useEffect, useState } from 'react';
import {
  Bell, Mail, MessageCircle, RefreshCw, Save, Smartphone,
} from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { useToast } from '../../context/ToastContext';
import { apiPut } from '../../services/api';
import {
  Badge, Button, Card, ErrorState, InfoNote, LoadingState, Switch,
} from '../ui';
import { PanelHeading } from '../market/shared';

export const CATEGORY_PREFS = [
  {
    key: 'task_reminders',
    label: 'Task reminders',
    description: 'Overdue and upcoming field tasks for your crops.',
  },
  {
    key: 'weather_alerts',
    label: 'Weather alerts',
    description: 'Heavy rain, dry spells, heat and other forecast-based advisories.',
  },
  {
    key: 'threat_alerts',
    label: 'Crop threat alerts',
    description: 'Pest and disease risk indicators for your active crops.',
  },
  {
    key: 'price_alerts',
    label: 'Price alerts',
    description: 'When one of your saved price alerts matches the latest market prices.',
  },
  {
    key: 'market_updates',
    label: 'Market updates',
    description: 'A short in-app note whenever fresh price data arrives.',
  },
];

export const CHANNEL_PREFS = [
  {
    key: 'in_app',
    label: 'In-app inbox',
    description: 'Shown under the bell menu and on the Notifications page. Always on in this build.',
    icon: Bell,
    locked: true,
  },
  {
    key: 'sms',
    label: 'SMS',
    description: 'Recorded as a preference only — no SMS gateway is configured.',
    icon: Smartphone,
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    description: 'Recorded as a preference only — no WhatsApp gateway is configured.',
    icon: MessageCircle,
  },
  {
    key: 'email',
    label: 'E-mail',
    description: 'Recorded as a preference only — no e-mail service is configured.',
    icon: Mail,
  },
];

function normalizePrefs(raw) {
  const base = {
    task_reminders: true,
    weather_alerts: true,
    threat_alerts: true,
    price_alerts: true,
    market_updates: false,
    channels: { in_app: true, sms: false, whatsapp: false, email: false },
  };
  if (!raw) return base;
  return {
    ...base,
    ...raw,
    channels: { ...base.channels, ...(raw.channels || {}), in_app: true },
  };
}

/**
 * Notification category + delivery channel preferences.
 * Shared by the Notifications page and the Profile & Settings page (#notifications).
 * Only in-app delivery exists in this build; the other channels are saved as intent.
 */
export default function NotificationPrefs({ id = 'notifications', compact = false, onSaved }) {
  const toast = useToast();
  const { data, loading, error, reload, setData } = useApi('/notifications/prefs');
  const [prefs, setPrefs] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (data?.prefs) setPrefs(normalizePrefs(data.prefs));
  }, [data]);

  const channelNote = data?.channel_note
    || 'In-app notifications are active. SMS, WhatsApp and e-mail are recorded as preferences only in this build — no SMS/WhatsApp gateway is configured, so nothing is sent to your phone.';

  function toggleCategory(key, value) {
    setPrefs((p) => ({ ...normalizePrefs(p), [key]: value }));
    setSaveError('');
  }

  function toggleChannel(key, value) {
    if (key === 'in_app') return;
    setPrefs((p) => {
      const cur = normalizePrefs(p);
      return { ...cur, channels: { ...cur.channels, [key]: value, in_app: true } };
    });
    setSaveError('');
  }

  async function save() {
    if (saving || !prefs) return;
    setSaving(true);
    setSaveError('');
    try {
      const payload = {
        task_reminders: Boolean(prefs.task_reminders),
        weather_alerts: Boolean(prefs.weather_alerts),
        threat_alerts: Boolean(prefs.threat_alerts),
        price_alerts: Boolean(prefs.price_alerts),
        market_updates: Boolean(prefs.market_updates),
        channels: {
          in_app: true,
          sms: Boolean(prefs.channels?.sms),
          whatsapp: Boolean(prefs.channels?.whatsapp),
          email: Boolean(prefs.channels?.email),
        },
      };
      const res = await apiPut('/notifications/prefs', payload);
      const next = normalizePrefs(res?.prefs);
      setPrefs(next);
      setData((d) => ({ ...(d || {}), prefs: next, channel_note: res?.channel_note || channelNote }));
      toast.success(res?.message || 'Notification preferences saved.', { title: 'Preferences' });
      window.dispatchEvent(new CustomEvent('sf:notifications:changed'));
      onSaved?.(next);
    } catch (err) {
      setSaveError(err?.message || 'Could not save your notification preferences. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  function retry() {
    reload();
  }

  return (
    <Card tone="white" id={id} className="scroll-mt-28 space-y-5">
      <PanelHeading
        eyebrow="Notification preferences"
        title="What should reach your inbox?"
        description="Choose which kinds of updates create in-app notifications. Channel choices are recorded for future delivery — only the in-app inbox is wired up in this build."
        right={data?.prefs ? <Badge tone="sand" size="sm">In-app only</Badge> : null}
      />

      <InfoNote tone="note" title="Delivery channels in this build">
        {channelNote}
      </InfoNote>

      {loading && !prefs && <LoadingState label="Loading your notification preferences…" rows={4} />}

      {error && !prefs && (
        <ErrorState
          compact
          title="Could not load notification preferences"
          message={error.message || 'The server did not respond. Try again.'}
          onRetry={retry}
        />
      )}

      {prefs && (
        <>
          {error && (
            <InfoNote tone="warning" title="The latest refresh failed">
              {error.message || 'Try saving or reloading.'} Showing the last loaded preferences.
            </InfoNote>
          )}

          <div className={compact ? 'grid gap-5' : 'grid gap-6 lg:grid-cols-2'}>
            {/* Categories */}
            <section aria-labelledby="pref-categories-title">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 id="pref-categories-title" className="font-display text-[13px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  Inbox categories
                </h3>
                <Badge tone="neutral" size="sm">In-app</Badge>
              </div>
              <div className="divide-y divide-coffee-100 rounded-2xl border border-coffee-200/70 bg-cream-50/60 px-4">
                {CATEGORY_PREFS.map((c) => (
                  <Switch
                    key={c.key}
                    id={`pref-${c.key}`}
                    checked={Boolean(prefs[c.key])}
                    onChange={(v) => toggleCategory(c.key, v)}
                    label={c.label}
                    description={c.description}
                    disabled={saving}
                    className="py-3.5"
                  />
                ))}
              </div>
              <p className="mt-2 text-[11.5px] leading-relaxed text-ink-soft">
                Task alerts are generated from pending and overdue tasks; weather and threat alerts from the latest forecast and crop risk checks; price alerts from the alerts you save in Market Price Intelligence.
              </p>
            </section>

            {/* Channels */}
            <section aria-labelledby="pref-channels-title">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 id="pref-channels-title" className="font-display text-[13px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  Delivery channels
                </h3>
                <Badge tone="ochre" size="sm">SMS / WhatsApp / e-mail not connected</Badge>
              </div>
              <div className="divide-y divide-coffee-100 rounded-2xl border border-coffee-200/70 bg-cream-50/60 px-4">
                {CHANNEL_PREFS.map((ch) => {
                  const Icon = ch.icon;
                  const checked = ch.locked ? true : Boolean(prefs.channels?.[ch.key]);
                  return (
                    <div key={ch.key} className="flex items-start gap-3 py-3.5">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-coffee-200 bg-white text-coffee-500">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <Switch
                        id={`channel-${ch.key}`}
                        checked={checked}
                        onChange={(v) => toggleChannel(ch.key, v)}
                        label={ch.label}
                        description={ch.description}
                        disabled={saving || ch.locked}
                        className="min-w-0 flex-1"
                      />
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-[11.5px] leading-relaxed text-ink-soft">
                In-app delivery stays on because it is the only working channel here. Turning on SMS, WhatsApp or e-mail only records your preference — nothing is sent outside Smart Farmer.
              </p>
            </section>
          </div>

          {saveError && (
            <InfoNote tone="danger" title="Preferences not saved">
              {saveError}
            </InfoNote>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-coffee-100 pt-4">
            <p className="text-xs leading-relaxed text-ink-soft">
              Turning a category off stops new notifications of that kind from being created. Existing notifications stay in your inbox until you delete them.
            </p>
            <Button type="button" icon={saving ? undefined : Save} loading={saving} onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save preferences'}
            </Button>
          </div>
        </>
      )}

      {loading && prefs && (
        <p className="flex items-center gap-1.5 text-[11.5px] text-ink-muted" role="status">
          <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" /> Refreshing preferences…
        </p>
      )}
    </Card>
  );
}
