import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight, Bell, BellRing, Check, CheckCircle2, ClipboardList, CloudSun, ExternalLink, Info,
  LineChart, Loader2, RefreshCw, Settings, ShieldAlert, Trash2, TrendingUp,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useToast } from '../context/ToastContext';
import { apiDelete, apiPatch, apiPost, assetUrl, qs } from '../services/api';
import { dateTime, relativeTime, severityTone, titleCase } from '../utils/format';
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, InfoNote, LoadingState, PageHeader,
  Segmented, Tabs,
} from '../components/ui';
import NotificationPrefs from '../components/app/NotificationPrefs';

const TYPE_KEYS = ['all', 'task', 'weather', 'threat', 'price', 'market', 'general'];

const TYPE_META = {
  all: { label: 'All', icon: Bell, single: 'notification' },
  task: { label: 'Tasks', icon: ClipboardList, single: 'Task reminder' },
  weather: { label: 'Weather', icon: CloudSun, single: 'Weather alert' },
  threat: { label: 'Threats', icon: ShieldAlert, single: 'Crop threat' },
  price: { label: 'Price alerts', icon: TrendingUp, single: 'Price alert' },
  market: { label: 'Market updates', icon: LineChart, single: 'Market update' },
  general: { label: 'General', icon: Info, single: 'General' },
};

const TYPE_TILE = {
  task: 'border-ochre/25 bg-ochre-50 text-ochre-700',
  weather: 'border-coffee-300/50 bg-cream-sand/60 text-coffee-700',
  threat: 'border-clay/25 bg-clay-50 text-clay-700',
  price: 'border-moss/25 bg-moss-50 text-moss-700',
  market: 'border-coffee-200 bg-cream-100 text-coffee-700',
  general: 'border-coffee-200 bg-cream-100 text-coffee-700',
};

const UNREAD_OPTIONS = [
  { value: 'all', label: 'All notifications' },
  { value: 'unread', label: 'Unread only' },
];

function emitChanged() {
  window.dispatchEvent(new CustomEvent('sf:notifications:changed'));
}

function linkTarget(link) {
  if (!link) return null;
  const raw = String(link).trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw) || raw.startsWith('/uploads/') || raw.startsWith('/api/')) {
    return { kind: 'external', href: assetUrl(raw) };
  }
  return { kind: 'internal', to: raw };
}

function NotificationCard({ item, busy, onToggleRead, onDelete }) {
  const meta = TYPE_META[item.type] || TYPE_META.general;
  const tile = TYPE_TILE[item.type] || TYPE_TILE.general;
  const Icon = meta.icon;
  const target = linkTarget(item.link);
  const unread = !item.is_read;
  const severityLabel = titleCase(item.severity || 'info');

  const openAndRead = () => {
    if (!item.is_read) onToggleRead(item, true, { quiet: true });
  };

  return (
    <article
      className={`rounded-3xl border p-4 shadow-soft transition sm:p-5 ${
        unread ? 'border-coffee-300/70 bg-white' : 'border-coffee-200/60 bg-cream-50/50'
      }`}
      aria-label={`${unread ? 'Unread' : 'Read'} ${meta.single}: ${item.title}`}
    >
      <div className="flex items-start gap-3.5">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border ${tile} ${unread ? '' : 'opacity-70'}`}>
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {unread ? (
              <Badge tone="clay" size="sm" dot>Unread</Badge>
            ) : (
              <Badge tone="neutral" size="sm">Read</Badge>
            )}
            <Badge tone="white" size="sm" icon={Icon}>{meta.single}</Badge>
            <Badge tone={severityTone(item.severity)} size="sm">{severityLabel}</Badge>
            <time
              dateTime={item.created_at || undefined}
              title={dateTime(item.created_at)}
              className="ml-auto whitespace-nowrap text-[11px] text-ink-muted"
            >
              {relativeTime(item.created_at)}
            </time>
          </div>

          <h3 className={`mt-2 font-display text-[15.5px] font-semibold leading-snug ${unread ? 'text-coffee' : 'text-coffee-700'}`}>
            {item.title}
          </h3>
          <p className="mt-1 whitespace-pre-line break-words text-[13.5px] leading-relaxed text-ink-soft">
            {item.message}
          </p>
          <p className="mt-1.5 text-[11px] text-ink-muted">{dateTime(item.created_at)}</p>

          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            {target?.kind === 'internal' && (
              <Button size="xs" variant="outline" iconRight={ArrowRight} to={target.to} onClick={openAndRead}>
                Open
              </Button>
            )}
            {target?.kind === 'external' && (
              <a
                href={target.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={openAndRead}
                className="inline-flex items-center gap-1.5 rounded-full border border-coffee-300 bg-white px-3.5 py-2 text-xs font-medium text-coffee transition hover:bg-cream-50"
              >
                Open <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
            <Button
              size="xs"
              variant="ghost"
              icon={unread ? Check : Bell}
              onClick={() => onToggleRead(item, unread)}
              loading={busy}
              disabled={busy}
            >
              {unread ? 'Mark as read' : 'Mark as unread'}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              icon={Trash2}
              onClick={() => onDelete(item)}
              disabled={busy}
              className="text-clay-700 hover:bg-clay-50"
            >
              Delete
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}

export default function Notifications() {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();

  const rawType = String(searchParams.get('type') || 'all').toLowerCase();
  const typeFilter = TYPE_KEYS.includes(rawType) ? rawType : 'all';
  const unreadOnly = searchParams.get('unread') === '1';

  const [limit, setLimit] = useState(50);
  const listPath = `/notifications${qs({
    sync: 'false',
    type: typeFilter === 'all' ? '' : typeFilter,
    unread_only: unreadOnly ? 'true' : '',
    limit,
    offset: 0,
  })}`;
  const { data, loading, error, reload, setData } = useApi(listPath);

  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);
  const didAutoSync = useRef(false);
  const [bulkBusy, setBulkBusy] = useState('');
  const [busyIds, setBusyIds] = useState(() => new Set());
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [clearReadOpen, setClearReadOpen] = useState(false);
  const [clearingRead, setClearingRead] = useState(false);

  const tabs = useMemo(
    () => TYPE_KEYS.map((key) => ({ key, label: TYPE_META[key].label, icon: TYPE_META[key].icon })),
    [],
  );

  async function runSync({ silent = false } = {}) {
    if (syncingRef.current) return null;
    syncingRef.current = true;
    setSyncing(true);
    try {
      const query = typeFilter === 'all' ? '' : qs({ type: typeFilter });
      const res = await apiPost(`/notifications/sync${query}`, undefined);
      const created = Number(res?.created) || 0;
      if (created > 0) {
        toast.info(res?.message || `${created} new notification(s) added.`, { title: 'Inbox refreshed' });
      } else if (!silent) {
        toast.info(res?.message || "You're up to date — no new notifications.", { title: 'Inbox synced' });
      }
      emitChanged();
      reload();
      return res;
    } catch (err) {
      if (!silent) toast.error(err?.message || 'Could not sync the inbox. Check the backend is running and try again.');
      return null;
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }

  // Refresh task, weather, threat and price-alert notifications once when the inbox opens.
  useEffect(() => {
    if (didAutoSync.current) return;
    didAutoSync.current = true;
    runSync({ silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function setFilters(patch) {
    const next = new URLSearchParams(searchParams);
    if ('type' in patch) {
      if (patch.type && patch.type !== 'all') next.set('type', patch.type);
      else next.delete('type');
    }
    if ('unread' in patch) {
      if (patch.unread) next.set('unread', '1');
      else next.delete('unread');
    }
    setLimit(50);
    setSearchParams(next, { replace: true });
  }

  async function toggleRead(n, nextRead, opts = {}) {
    if (busyIds.has(n.id)) return;
    setBusyIds((prev) => new Set(prev).add(n.id));
    const snapshot = data;
    if (data) {
      setData((d) => {
        if (!d) return d;
        const items = (d.items || []).map((it) => (it.id === n.id ? { ...it, is_read: nextRead } : it));
        const changed = Boolean(n.is_read) !== nextRead;
        const delta = changed ? (nextRead ? -1 : 1) : 0;
        return { ...d, items, unread_count: Math.max(0, (d.unread_count || 0) + delta) };
      });
    }
    try {
      await apiPatch(`/notifications/${n.id}`, { is_read: nextRead });
      emitChanged();
      if (!opts.quiet) {
        toast.success(nextRead ? 'Marked as read.' : 'Marked as unread.', { title: 'Notification' });
      }
      if (unreadOnly && nextRead) reload();
    } catch (err) {
      if (snapshot) setData(snapshot);
      toast.error(err?.message || 'Could not update that notification. Please try again.');
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(n.id);
        return next;
      });
    }
  }

  async function markAllRead() {
    if (bulkBusy) return;
    setBulkBusy('read');
    try {
      const res = await apiPost('/notifications/read-all');
      const updated = Number(res?.updated) || 0;
      if (updated > 0) toast.success(res?.message || `${updated} notification(s) marked as read.`, { title: 'Inbox' });
      else toast.info('Everything is already marked as read.', { title: 'Inbox' });
      emitChanged();
      reload();
    } catch (err) {
      toast.error(err?.message || 'Could not mark notifications as read. Please try again.');
    } finally {
      setBulkBusy('');
    }
  }

  async function clearRead() {
    if (clearingRead) return;
    setClearingRead(true);
    try {
      const res = await apiPost('/notifications/clear-read');
      const deleted = Number(res?.deleted) || 0;
      if (deleted > 0) toast.success(res?.message || `${deleted} read notification(s) cleared.`, { title: 'Inbox' });
      else toast.info('No read notifications to clear.', { title: 'Inbox' });
      setClearReadOpen(false);
      emitChanged();
      reload();
    } catch (err) {
      toast.error(err?.message || 'Could not clear read notifications. Please try again.');
    } finally {
      setClearingRead(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await apiDelete(`/notifications/${deleteTarget.id}`);
      toast.success(res?.message || 'Notification deleted.', { title: 'Inbox' });
      setDeleteTarget(null);
      emitChanged();
      reload();
    } catch (err) {
      toast.error(err?.message || 'Could not delete that notification. Please try again.');
    } finally {
      setDeleting(false);
    }
  }

  const items = data?.items || [];
  const total = data?.total ?? 0;
  const unreadCount = data?.unread_count ?? 0;
  const channelNote = data?.channel_note
    || data?.channels_note
    || 'In-app notifications are active. SMS, WhatsApp and e-mail are recorded as preferences only in this build — no SMS/WhatsApp gateway is configured, so nothing is sent to your phone.';
  const hasFilters = typeFilter !== 'all' || unreadOnly;
  const readCountInView = items.filter((i) => i.is_read).length;
  const canShowMore = total > items.length && limit < 200;

  return (
    <div className="container-page space-y-6 py-7 sm:py-9">
      <PageHeader
        eyebrow="Notification inbox"
        icon={Bell}
        title="What needs your attention — in one calm place"
        description="Task reminders, weather advisories, crop threat alerts, price alerts and market updates land here. In-app delivery is the only working channel in this build; sync refreshes everything from your farm records and the latest market data."
        actions={(
          <>
            <Button
              size="sm"
              icon={RefreshCw}
              onClick={() => runSync()}
              loading={syncing}
              disabled={syncing}
            >
              {syncing ? 'Syncing…' : 'Sync inbox'}
            </Button>
            <Button size="sm" variant="outline" icon={BellRing} to="/market?tab=alerts">
              Price alerts
            </Button>
            <Button size="sm" variant="ghost" icon={Settings} to="/profile#notifications">
              Preferences
            </Button>
          </>
        )}
      />

      <InfoNote
        tone="note"
        title="In-app inbox only"
        action={(
          <Link
            to="/profile#notifications"
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-coffee-200 bg-white px-3 py-1.5 text-[11.5px] font-medium text-coffee transition hover:bg-cream-50"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" /> Manage
          </Link>
        )}
      >
        {channelNote}
      </InfoNote>

      {/* Filters + bulk actions */}
      <Card tone="beige" className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Tabs tabs={tabs} value={typeFilter} onChange={(key) => setFilters({ type: key })} />
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              options={UNREAD_OPTIONS}
              value={unreadOnly ? 'unread' : 'all'}
              onChange={(v) => setFilters({ unread: v === 'unread' })}
              size="sm"
            />
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-coffee-200/60 pt-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
            {data ? (
              <>
                <Badge tone={unreadCount > 0 ? 'clay' : 'moss'} size="sm" dot>
                  {unreadCount} unread
                </Badge>
                <Badge tone="white" size="sm">
                  Showing {items.length} of {total}
                </Badge>
                {typeFilter !== 'all' && <Badge tone="sand" size="sm">{TYPE_META[typeFilter].single} only</Badge>}
                {unreadOnly && <Badge tone="sand" size="sm">Unread only</Badge>}
                {loading && (
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] text-ink-muted" role="status">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Updating…
                  </span>
                )}
              </>
            ) : (
              <span>Loading your inbox…</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="xs"
              variant="outline"
              icon={CheckCircle2}
              onClick={markAllRead}
              loading={bulkBusy === 'read'}
              disabled={Boolean(bulkBusy) || !data || unreadCount === 0}
              title={unreadCount === 0 ? 'No unread notifications' : 'Mark every unread notification as read'}
            >
              Mark all read
            </Button>
            <Button
              size="xs"
              variant="outline"
              icon={Trash2}
              onClick={() => setClearReadOpen(true)}
              disabled={Boolean(bulkBusy) || !data || (total === 0)}
              title="Delete every notification that is already read"
            >
              Clear read
            </Button>
            {hasFilters && (
              <Button size="xs" variant="ghost" onClick={() => setFilters({ type: 'all', unread: false })}>
                Reset filters
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Inbox states */}
      {loading && !data && <LoadingState label="Loading your notifications…" rows={6} />}

      {error && !data && (
        <ErrorState
          title="Could not load your notifications"
          message={error.message || 'The server did not respond. Check that the backend is running and try again.'}
          onRetry={reload}
        />
      )}

      {data && (
        <div className="space-y-4" aria-busy={loading}>
          {error && (
            <InfoNote
              tone="warning"
              title="The latest refresh failed"
              action={<Button size="xs" variant="outline" icon={RefreshCw} onClick={reload}>Retry</Button>}
            >
              {error.message || 'Try refreshing again.'} Showing the last loaded notifications.
            </InfoNote>
          )}

          {items.length === 0 ? (
            <Card tone="white">
              {hasFilters ? (
                <EmptyState
                  icon={Bell}
                  title="No notifications match this filter"
                  message={unreadOnly
                    ? `There are no unread ${typeFilter === 'all' ? '' : `${TYPE_META[typeFilter].label.toLowerCase()} `}notifications right now. Try all notifications or reset the filters.`
                    : `No ${TYPE_META[typeFilter]?.label?.toLowerCase() || ''} notifications have been recorded yet.`}
                  action={(
                    <Button size="sm" variant="outline" onClick={() => setFilters({ type: 'all', unread: false })}>
                      Show all notifications
                    </Button>
                  )}
                />
              ) : (
                <EmptyState
                  icon={Bell}
                  title="Your inbox is clear"
                  message="Task reminders, weather advisories, crop threat alerts and price alerts will appear here as your season progresses. Press “Sync inbox” to check for new ones."
                  action={(
                    <Button size="sm" variant="outline" icon={RefreshCw} onClick={() => runSync()} loading={syncing}>
                      Check for updates
                    </Button>
                  )}
                />
              )}
            </Card>
          ) : (
            <>
              <div className={`space-y-3 transition-opacity duration-200 ${loading ? 'opacity-60' : 'opacity-100'}`}>
                {items.map((item) => (
                  <NotificationCard
                    key={item.id}
                    item={item}
                    busy={busyIds.has(item.id)}
                    onToggleRead={toggleRead}
                    onDelete={(n) => setDeleteTarget(n)}
                  />
                ))}
              </div>

              <div className="flex flex-col items-center justify-between gap-2 rounded-2xl border border-coffee-200/60 bg-cream-50/60 px-4 py-3 text-xs text-ink-soft sm:flex-row">
                <span>
                  Showing {items.length} of {total} notification{total === 1 ? '' : 's'}
                  {readCountInView > 0 ? ` · ${readCountInView} read in this view` : ''}.
                </span>
                {canShowMore ? (
                  <Button
                    size="xs"
                    variant="outline"
                    icon={RefreshCw}
                    onClick={() => setLimit((l) => Math.min(200, l + 50))}
                    loading={loading}
                  >
                    Show more
                  </Button>
                ) : (
                  <span className="text-[11.5px] text-ink-muted">
                    {total > items.length ? 'Showing the newest notifications.' : 'You have reached the end of your inbox.'}
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Preferences */}
      <NotificationPrefs id="prefs" />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => { if (!deleting) setDeleteTarget(null); }}
        onConfirm={confirmDelete}
        title="Delete this notification?"
        message={deleteTarget ? `“${deleteTarget.title}” will be removed from your inbox permanently.` : ''}
        confirmLabel="Delete notification"
        cancelLabel="Keep it"
        tone="danger"
        icon={Trash2}
        loading={deleting}
      />

      <ConfirmDialog
        open={clearReadOpen}
        onClose={() => { if (!clearingRead) setClearReadOpen(false); }}
        onConfirm={clearRead}
        title="Clear all read notifications?"
        message="Every notification you have already read will be deleted permanently. Unread notifications stay in your inbox."
        confirmLabel="Clear read notifications"
        cancelLabel="Cancel"
        tone="danger"
        icon={Trash2}
        loading={clearingRead}
      />
    </div>
  );
}
