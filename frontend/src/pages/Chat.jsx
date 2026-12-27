import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, ArrowUpRight, BookOpen, Bot, CloudSun, ExternalLink, FileText, History, Info,
  MessageSquare, Plus, RefreshCw, Send, ShieldAlert, Sparkles, Sprout, Trash2, TrendingUp, User,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useToast } from '../context/ToastContext';
import { apiDelete, apiGet, apiPost, assetUrl, qs } from '../services/api';
import { dateTime, relativeTime, titleCase } from '../utils/format';
import Markdown from '../components/app/Markdown';
import {
  Badge, Button, Card, ConfirmDialog, Disclaimer, ErrorState, InfoNote, LoadingState, PageHeader,
} from '../components/ui';

const MAX_CHARS = 1200;

/* --------------------------------------------------------------------------------------------- */
/* Source link mapping — keep chatbot citations pointing at real frontend routes                 */
/* --------------------------------------------------------------------------------------------- */
function sourceTarget(url) {
  if (url === null || url === undefined) return null;
  const raw = String(url).trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return { kind: 'external', href: raw };
  if (raw.startsWith('/uploads/') || raw.startsWith('/api/')) return { kind: 'external', href: assetUrl(raw) };

  const hashIdx = raw.indexOf('#');
  const hash = hashIdx >= 0 ? raw.slice(hashIdx) : '';
  const noHash = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw;
  const qIdx = noHash.indexOf('?');
  const pathname = qIdx >= 0 ? noHash.slice(0, qIdx) : noHash;
  const query = qIdx >= 0 ? noHash.slice(qIdx + 1) : '';

  let nextPath = pathname || '/';
  if (pathname === '/cultivation-guide' || pathname.startsWith('/cultivation-guide/')) {
    nextPath = `/guide${pathname.slice('/cultivation-guide'.length)}`;
  }

  const params = new URLSearchParams(query);
  if (nextPath === '/market' && params.get('tab') === 'compare') {
    nextPath = '/compare';
    params.delete('tab');
  }

  const q = params.toString();
  return { kind: 'internal', to: `${nextPath}${q ? `?${q}` : ''}${hash}` };
}

function sourceIcon(source) {
  const text = `${source?.type || ''} ${source?.category || ''} ${source?.title || ''}`.toLowerCase();
  if (text.includes('threat') || text.includes('pest') || text.includes('disease') || text.includes('risk')) return ShieldAlert;
  if (text.includes('market') || text.includes('price') || text.includes('selling') || text.includes('profit')) return TrendingUp;
  if (text.includes('weather')) return CloudSun;
  if (text.includes('crop') || text.includes('suitab') || text.includes('seed')) return Sprout;
  if (text.includes('guide') || text.includes('knowledge') || text.includes('cultivation') || text.includes('calendar')) return BookOpen;
  return FileText;
}

function SourceChip({ source }) {
  const Icon = sourceIcon(source);
  const target = sourceTarget(source?.url);
  const label = source?.category || source?.type || '';
  const base = 'inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-left text-[11.5px] font-medium transition';
  const inner = (
    <>
      <Icon className="h-3.5 w-3.5 shrink-0 text-coffee-500" aria-hidden="true" />
      <span className="max-w-[220px] truncate text-coffee">{source?.title || 'Source'}</span>
      {label && (
        <span className="shrink-0 rounded-full bg-cream-200 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-coffee-700">
          {titleCase(label)}
        </span>
      )}
    </>
  );
  if (!target) {
    return (
      <span
        className={`${base} border-dashed border-coffee-200 bg-cream-50/70 text-coffee-700`}
        title="Reference from the Smart Farmer knowledge base (no separate page)"
      >
        {inner}
      </span>
    );
  }
  if (target.kind === 'external') {
    return (
      <a
        href={target.href}
        target="_blank"
        rel="noopener noreferrer"
        className={`${base} border-coffee-200 bg-cream-50 text-coffee hover:border-coffee-300 hover:bg-white`}
      >
        {inner}
        <ExternalLink className="h-3 w-3 shrink-0 text-ink-muted" aria-hidden="true" />
      </a>
    );
  }
  return (
    <Link
      to={target.to}
      className={`${base} border-coffee-200 bg-cream-50 text-coffee hover:-translate-y-0.5 hover:border-coffee-300 hover:bg-white hover:shadow-soft`}
    >
      {inner}
      <ArrowUpRight className="h-3 w-3 shrink-0 text-ink-muted" aria-hidden="true" />
    </Link>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Messages                                                                                      */
/* --------------------------------------------------------------------------------------------- */
function SafetyNotes({ safety }) {
  if (!safety) return null;
  return (
    <div className="mt-3 space-y-2">
      {safety.pesticide_refused && (
        <InfoNote tone="warning" title="Pesticide products and doses are out of scope">
          Smart Farmer never recommends pesticide brands, chemical doses or mixing quantities. The reply above lists non-chemical and preventive options instead — confirm any chemical decision with your KVK or agriculture officer.
        </InfoNote>
      )}
      {safety.off_topic && (
        <InfoNote tone="note" title="Farming and agriculture topics only">
          That question was outside agriculture, so the assistant stayed within its farming scope. Try asking about crops, soil, seeds, weather, pests, schemes or market prices.
        </InfoNote>
      )}
    </div>
  );
}

function MessageBubble({ message }) {
  const isUser = message?.role === 'user';
  if (isUser) {
    return (
      <div className="flex justify-end gap-2.5">
        <div className="min-w-0 max-w-[88%] sm:max-w-[80%]">
          <div className="whitespace-pre-wrap break-words rounded-2xl rounded-tr-md bg-coffee px-4 py-3 text-[14px] leading-relaxed text-cream-50 shadow-soft">
            {message.content}
          </div>
          <p className="mt-1 pr-1 text-right text-[10.5px] text-ink-muted" title={dateTime(message.created_at)}>
            You · {relativeTime(message.created_at)}
          </p>
        </div>
        <span className="mt-1 hidden h-8 w-8 shrink-0 items-center justify-center rounded-full border border-coffee-200 bg-cream-100 text-coffee-600 sm:flex" aria-hidden="true">
          <User className="h-4 w-4" />
        </span>
      </div>
    );
  }

  const sources = Array.isArray(message.sources) ? message.sources : [];
  return (
    <div className="flex justify-start gap-2.5">
      <span className="mt-1 hidden h-8 w-8 shrink-0 items-center justify-center rounded-full bg-coffee text-cream-50 shadow-soft sm:flex" aria-hidden="true">
        <Bot className="h-4 w-4" />
      </span>
      <div className="min-w-0 max-w-[94%] sm:max-w-[88%]">
        <div className="rounded-2xl rounded-tl-md border border-coffee-200/70 bg-white px-4 py-3 shadow-soft">
          <Markdown content={message.content} />
          <SafetyNotes safety={message.safety} />
          {sources.length > 0 && (
            <div className="mt-3 border-t border-coffee-100 pt-2.5">
              <p className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-soft">
                <BookOpen className="h-3 w-3" aria-hidden="true" /> Sources used
              </p>
              <div className="flex flex-wrap gap-1.5">
                {sources.map((s, i) => (
                  <SourceChip key={`${s?.title || 'source'}-${i}`} source={s} />
                ))}
              </div>
            </div>
          )}
        </div>
        <p className="mt-1 pl-1 text-[10.5px] text-ink-muted" title={dateTime(message.created_at)}>
          {relativeTime(message.created_at)}
          {message.provider ? ` · ${message.provider === 'retrieval-engine' ? 'Retrieval engine' : message.provider}` : ''}
        </p>
      </div>
    </div>
  );
}

function TypingBubble() {
  return (
    <div className="flex justify-start gap-2.5" role="status" aria-live="polite">
      <span className="mt-1 hidden h-8 w-8 shrink-0 items-center justify-center rounded-full bg-coffee text-cream-50 shadow-soft sm:flex" aria-hidden="true">
        <Bot className="h-4 w-4" />
      </span>
      <div className="rounded-2xl rounded-tl-md border border-coffee-200/70 bg-white px-4 py-3 shadow-soft">
        <div className="flex items-center gap-1.5">
          <span className="h-2 w-2 animate-typing rounded-full bg-coffee-400" />
          <span className="h-2 w-2 animate-typing rounded-full bg-coffee-400" style={{ animationDelay: '0.15s' }} />
          <span className="h-2 w-2 animate-typing rounded-full bg-coffee-400" style={{ animationDelay: '0.3s' }} />
          <span className="ml-2 text-xs text-ink-soft">Reading crop guides, threat library and your farm context…</span>
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* History list (rendered in the desktop sidebar and the mobile history drawer)                  */
/* --------------------------------------------------------------------------------------------- */
function SessionList({
  sessions, loading, error, onRetry, activeId, onOpen, onDelete, loadingId, busy, onClearAll,
}) {
  if (loading && !sessions.length) {
    return <LoadingState label="Loading conversations…" rows={4} />;
  }
  if (error && !sessions.length) {
    return (
      <ErrorState
        compact
        title="Could not load history"
        message={error.message || 'The server did not respond. Try again.'}
        onRetry={onRetry}
      />
    );
  }
  if (!sessions.length) {
    return (
      <p className="rounded-2xl border border-dashed border-coffee-300/70 bg-cream-50/60 px-4 py-6 text-center text-xs leading-relaxed text-ink-soft">
        No conversations yet. Questions you ask will be saved here so you can pick them up later.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {error && (
        <InfoNote tone="warning" className="!p-3 text-[12px]">
          {error.message || 'Could not refresh history.'} Showing the last loaded conversations.
        </InfoNote>
      )}
      <ul className="space-y-1.5">
        {sessions.map((s) => {
          const active = s.session_id === activeId;
          const opening = loadingId === s.session_id;
          const count = Number(s.message_count) || 0;
          return (
            <li
              key={s.session_id}
              className={`flex items-start gap-1 rounded-2xl border px-2 py-1.5 transition ${
                active
                  ? 'border-coffee-300 bg-cream-100'
                  : 'border-transparent hover:border-coffee-200 hover:bg-cream-50'
              }`}
            >
              <button
                type="button"
                onClick={() => onOpen(s)}
                disabled={busy || opening}
                aria-current={active ? 'true' : undefined}
                className="flex min-w-0 flex-1 items-start gap-2.5 rounded-xl px-1.5 py-1.5 text-left transition disabled:opacity-60"
              >
                <span
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                    active ? 'bg-coffee text-cream-50' : 'border border-coffee-200/70 bg-white text-coffee-500'
                  }`}
                >
                  {opening
                    ? <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    : <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-[12.5px] font-semibold text-coffee">
                    {s.title || 'Conversation'}
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-snug text-ink-soft">
                    {s.preview || 'No preview available.'}
                  </span>
                  <span className="mt-1 block text-[10.5px] text-ink-muted">
                    {count} message{count === 1 ? '' : 's'} · {relativeTime(s.updated_at || s.created_at)}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => onDelete(s)}
                disabled={busy}
                className="mt-1.5 rounded-full p-1.5 text-ink-muted transition hover:bg-clay-50 hover:text-clay-700 disabled:opacity-40"
                aria-label={`Delete conversation: ${s.title || 'Untitled'}`}
                title="Delete conversation"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-[11px] text-ink-muted">
          {sessions.length} saved conversation{sessions.length === 1 ? '' : 's'}
        </span>
        <button
          type="button"
          onClick={onClearAll}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11.5px] font-medium text-clay-700 transition hover:bg-clay-50 disabled:opacity-40"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Clear all
        </button>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Page                                                                                          */
/* --------------------------------------------------------------------------------------------- */
export default function Chat() {
  const [searchParams] = useSearchParams();
  const toast = useToast();

  const cropFocus = (searchParams.get('crop') || '').trim();
  const marketFocus = (searchParams.get('market') || '').trim();
  const suggestionsPath = `/chat/suggestions${qs({ crop: cropFocus, market: marketFocus })}`;

  const {
    data: suggestData, loading: suggestLoading, error: suggestError, reload: reloadSuggestions,
  } = useApi(suggestionsPath);
  const {
    data: sessionsData, loading: sessionsLoading, error: sessionsError, reload: reloadSessions,
  } = useApi('/chat/sessions');

  const sessions = sessionsData?.sessions || [];
  const context = suggestData?.context || null;
  const provider = suggestData?.provider || null;
  const baseSuggestions = useMemo(
    () => suggestData?.suggested_questions || [],
    [suggestData],
  );

  const [sessionId, setSessionId] = useState(null);
  const [sessionTitle, setSessionTitle] = useState('');
  const [messages, setMessages] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [composerError, setComposerError] = useState('');
  const [loadingSession, setLoadingSession] = useState('');
  const [sessionError, setSessionError] = useState('');
  const [failedSession, setFailedSession] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [mobileHistory, setMobileHistory] = useState(false);

  const listRef = useRef(null);
  const taRef = useRef(null);
  const reqSeq = useRef(0);
  const sendingRef = useRef(false);

  const displayedSuggestions = suggestions.length ? suggestions : baseSuggestions;

  // Keep the newest message in view inside the chat scroll area.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (loadingSession) return;
    el.scrollTo({ top: el.scrollHeight, behavior: messages.length > 1 ? 'smooth' : 'auto' });
  }, [messages, sending, loadingSession]);

  function focusComposer() {
    window.requestAnimationFrame(() => taRef.current?.focus());
  }

  function startNewChat() {
    if (sendingRef.current) return;
    reqSeq.current += 1;
    setSessionId(null);
    setSessionTitle('');
    setMessages([]);
    setSuggestions([]);
    setComposerError('');
    setSessionError('');
    setLoadingSession('');
    setFailedSession(null);
    setDraft('');
    setMobileHistory(false);
    focusComposer();
  }

  async function openSession(s) {
    if (!s || sendingRef.current) return;
    if (s.session_id === sessionId && messages.length > 0) {
      setMobileHistory(false);
      return;
    }
    const seq = ++reqSeq.current;
    setLoadingSession(s.session_id);
    setSessionError('');
    setFailedSession(null);
    setComposerError('');
    setMobileHistory(false);
    try {
      const data = await apiGet(`/chat/sessions/${encodeURIComponent(s.session_id)}`);
      if (seq !== reqSeq.current) return;
      setSessionId(data.session_id || s.session_id);
      setSessionTitle(data.title || s.title || 'Conversation');
      setMessages(Array.isArray(data.messages) ? data.messages : []);
      setSuggestions([]);
    } catch (err) {
      if (seq !== reqSeq.current) return;
      setSessionError(err?.message || 'Could not open that conversation. It may have been deleted.');
      setFailedSession(s);
      if (err?.status === 404) reloadSessions();
    } finally {
      if (seq === reqSeq.current) setLoadingSession('');
    }
  }

  async function send(rawText) {
    if (sendingRef.current) return;
    const clean = String(rawText ?? '').trim();
    if (!clean) {
      setComposerError('Type a question about your crop, soil, weather or the market first.');
      focusComposer();
      return;
    }
    if (clean.length > MAX_CHARS) {
      setComposerError(`Keep your question under ${MAX_CHARS.toLocaleString('en-IN')} characters.`);
      return;
    }

    sendingRef.current = true;
    setSending(true);
    setComposerError('');
    setSessionError('');
    setMobileHistory(false);

    const tempId = `temp-${Date.now()}`;
    const nowIso = new Date().toISOString();
    setMessages((cur) => [...cur, { id: tempId, role: 'user', content: clean, created_at: nowIso }]);
    setDraft('');

    try {
      const body = { message: clean };
      if (sessionId) body.session_id = sessionId;
      const res = await apiPost('/chat/message', body);
      const replyAt = res.created_at || new Date().toISOString();
      setSessionId(res.session_id || sessionId);
      setMessages((cur) => [
        ...cur.map((m) => (m.id === tempId ? { ...m, id: res.user_message_id || m.id, created_at: replyAt } : m)),
        {
          id: res.message_id || `assistant-${Date.now()}`,
          role: 'assistant',
          content: res.reply || '',
          sources: Array.isArray(res.sources) ? res.sources : [],
          provider: res.provider,
          intent: res.intent,
          safety: res.safety,
          created_at: replyAt,
        },
      ]);
      setSuggestions(Array.isArray(res.suggested_questions) ? res.suggested_questions : []);
      reloadSessions();
    } catch (err) {
      const msg = err?.message || 'Could not get an answer right now. Please try again.';
      setMessages((cur) => cur.filter((m) => m.id !== tempId));
      setDraft(clean);
      setComposerError(msg);
      toast.error(msg, { title: 'Question not sent' });
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  function onSubmit(e) {
    e.preventDefault();
    send(draft);
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.isComposing) {
      e.preventDefault();
      send(draft);
    }
  }

  function onDraftChange(e) {
    setDraft(e.target.value.slice(0, MAX_CHARS));
    if (composerError) setComposerError('');
  }

  async function confirmDeleteSession() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await apiDelete(`/chat/sessions/${encodeURIComponent(deleteTarget.session_id)}`);
      toast.success(res?.message || 'Conversation deleted.', { title: 'History' });
      if (sessionId === deleteTarget.session_id) startNewChat();
      setDeleteTarget(null);
      reloadSessions();
    } catch (err) {
      toast.error(err?.message || 'Could not delete that conversation. Please try again.');
    } finally {
      setDeleting(false);
    }
  }

  async function clearAllHistory() {
    if (clearing) return;
    setClearing(true);
    try {
      const res = await apiDelete('/chat/sessions');
      toast.success(res?.message || 'Chat history cleared.', { title: 'History' });
      setClearOpen(false);
      startNewChat();
      reloadSessions();
    } catch (err) {
      toast.error(err?.message || 'Could not clear chat history. Please try again.');
    } finally {
      setClearing(false);
    }
  }

  const busy = sending || Boolean(loadingSession);

  const sessionListProps = {
    sessions,
    loading: sessionsLoading && !sessionsData,
    error: sessionsError && !sessionsData ? sessionsError : null,
    onRetry: reloadSessions,
    activeId: sessionId,
    onOpen: openSession,
    onDelete: (s) => setDeleteTarget(s),
    loadingId: loadingSession,
    busy,
    onClearAll: () => setClearOpen(true),
  };

  const showWelcome = !loadingSession && !sessionError && messages.length === 0;

  return (
    <div className="container-page space-y-6 py-7 sm:py-9">
      <PageHeader
        eyebrow="Agriculture-only assistant"
        icon={Bot}
        title="Ask about your farm — get grounded, cited answers"
        description="A context-aware assistant that searches the Smart Farmer crop guides, threat library and farming knowledge base, then grounds its reply in your farm and crops. It refuses pesticide product and dose questions and redirects non-farming topics."
        actions={(
          <>
            <Button size="sm" variant="outline" icon={BookOpen} to="/guide">Crop guides</Button>
            <Button size="sm" variant="outline" icon={Sparkles} to="/crop-selection">Crop selection</Button>
          </>
        )}
      />

      <div className="grid gap-5 lg:grid-cols-[290px_minmax(0,1fr)]">
        {/* Desktop conversation history */}
        <aside className="hidden lg:block">
          <Card tone="beige" className="flex max-h-[calc(100vh-210px)] min-h-[560px] flex-col gap-4 overflow-hidden lg:sticky lg:top-24">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-coffee-500" aria-hidden="true" />
                <h2 className="font-display text-sm font-semibold text-coffee">Conversation history</h2>
                {sessions.length > 0 && <Badge tone="white" size="sm">{sessions.length}</Badge>}
              </div>
              <Button size="xs" variant="outline" icon={Plus} onClick={startNewChat} disabled={sending}>
                New
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              <SessionList {...sessionListProps} />
            </div>
            {suggestData?.safety_note && (
              <p className="rounded-2xl border border-coffee-200/70 bg-white/70 px-3.5 py-3 text-[11.5px] leading-relaxed text-ink-soft">
                <span className="font-display font-semibold text-coffee">Safety: </span>
                {suggestData.safety_note}
              </p>
            )}
          </Card>
        </aside>

        {/* Chat panel */}
        <section className="min-w-0" aria-label="Farming assistant chat">
          <Card
            tone="white"
            padded={false}
            className="flex h-[calc(100vh-230px)] min-h-[580px] max-h-[840px] flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-coffee-200/70 bg-white px-4 py-3.5 sm:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-coffee text-cream-50 shadow-soft">
                  <Bot className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="font-display text-[15px] font-semibold text-coffee">Smart Farmer assistant</h2>
                  <p className="truncate text-[11.5px] text-ink-soft">
                    {sessionId ? (sessionTitle || 'Saved conversation') : 'New question · agriculture-only · cited sources'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="xs"
                  variant="ghost"
                  icon={History}
                  className="lg:hidden"
                  onClick={() => setMobileHistory((v) => !v)}
                  aria-expanded={mobileHistory}
                >
                  History{sessions.length ? ` (${sessions.length})` : ''}
                </Button>
                {sessionId && (
                  <Button size="xs" variant="outline" icon={Plus} onClick={startNewChat} disabled={sending}>
                    New chat
                  </Button>
                )}
              </div>
            </div>

            {/* Mobile history drawer */}
            {mobileHistory && (
              <div className="max-h-72 overflow-y-auto border-b border-coffee-200/70 bg-cream-50 p-4 lg:hidden">
                <SessionList {...sessionListProps} />
              </div>
            )}

            {/* Context strip */}
            {(context || provider) && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-coffee-100 bg-cream-50/60 px-4 py-2.5 sm:px-5">
                <span className="mr-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Context</span>
                {context?.active_crops?.length > 0 ? context.active_crops.map((c) => (
                  <Badge key={c.slug || c.name} tone="sand" size="sm" icon={Sprout}>
                    {c.name} · {c.stage} · {c.das} DAS
                  </Badge>
                )) : (
                  <Badge tone={context && !context.has_farm ? 'ochre' : 'white'} size="sm" icon={Info}>
                    {context && !context.has_farm ? 'No farm profile yet' : 'No active crop yet'}
                  </Badge>
                )}
                {context?.weather_loaded && (
                  <Badge tone="white" size="sm" icon={CloudSun}>
                    {context.weather_is_demo ? 'Weather: demo data' : 'Weather forecast loaded'}
                  </Badge>
                )}
                {provider && (
                  <Badge tone="neutral" size="sm" icon={Sparkles}>
                    {provider.llm_configured ? 'LLM phrasing over retrieved passages' : 'Retrieval engine · no LLM key'}
                  </Badge>
                )}
              </div>
            )}

            {/* Messages */}
            <div
              ref={listRef}
              className="min-h-0 flex-1 space-y-5 overflow-y-auto bg-cream-50/40 px-4 py-5 sm:px-6"
              aria-live="polite"
            >
              {loadingSession ? (
                <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2.5 text-center text-sm text-ink-soft" role="status">
                  <RefreshCw className="h-5 w-5 animate-spin text-coffee-500" aria-hidden="true" />
                  <p>Opening conversation…</p>
                </div>
              ) : sessionError ? (
                <div className="flex min-h-[240px] items-center justify-center">
                  <ErrorState
                    compact
                    title="Could not open that conversation"
                    message={sessionError}
                    onRetry={failedSession ? () => openSession(failedSession) : () => { setSessionError(''); setFailedSession(null); }}
                    retryLabel="Try again"
                  />
                </div>
              ) : showWelcome ? (
                <div className="mx-auto flex max-w-2xl flex-col items-center px-1 py-3 text-center sm:py-5">
                  <span className="flex h-14 w-14 items-center justify-center rounded-3xl border border-coffee-200 bg-white text-coffee shadow-soft">
                    <Sparkles className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 font-display text-xl font-semibold tracking-tight text-coffee sm:text-[22px]">
                    Ask about your crop, soil, weather or market
                  </h3>
                  <p className="mt-2 max-w-lg text-sm leading-relaxed text-ink-soft">
                    Every reply is grounded in the crop guides, threat library and your farm context, with the sources it used listed underneath. Pesticide products and chemical doses are always refused.
                  </p>

                  {!context?.has_farm && context && (
                    <p className="mt-3 text-xs leading-relaxed text-ink-soft">
                      Tip: <Link to="/farm-profile" className="font-medium text-coffee underline decoration-coffee-300 underline-offset-2">complete your farm profile</Link> so answers use your soil, water, location and crops.
                    </p>
                  )}
                  {cropFocus && (
                    <p className="mt-2 text-[11.5px] text-ink-muted">
                      Focusing suggested questions on <span className="font-medium text-coffee">{titleCase(cropFocus)}</span>
                      {marketFocus ? ` · ${titleCase(marketFocus)}` : ''}.
                    </p>
                  )}

                  {suggestLoading && !suggestData && (
                    <div className="mt-5 w-full text-left">
                      <LoadingState label="Preparing suggested questions…" rows={3} />
                    </div>
                  )}

                  {suggestError && (
                    <InfoNote
                      tone="warning"
                      title="Suggested questions could not load"
                      className="mt-5 w-full text-left"
                      action={<Button size="xs" variant="outline" icon={RefreshCw} onClick={reloadSuggestions}>Retry</Button>}
                    >
                      {suggestError.message || 'You can still type your question below.'}
                    </InfoNote>
                  )}

                  {!suggestLoading && displayedSuggestions.length > 0 && (
                    <div className="mt-6 w-full">
                      <p className="mb-2.5 text-center text-[10.5px] font-semibold uppercase tracking-[0.16em] text-ink-soft">
                        Suggested questions
                      </p>
                      <div className="flex flex-wrap justify-center gap-2">
                        {displayedSuggestions.map((q, i) => (
                          <button
                            key={`${q}-${i}`}
                            type="button"
                            onClick={() => send(q)}
                            disabled={sending}
                            className="rounded-2xl border border-coffee-200 bg-white px-3.5 py-2 text-left text-[12.5px] leading-snug text-coffee shadow-soft transition hover:-translate-y-0.5 hover:border-coffee-300 hover:bg-cream-50 disabled:opacity-50"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {suggestData?.provider && (
                    <div className="mt-6 w-full">
                      <InfoNote tone="note" title="How answers are generated" className="text-left">
                        {suggestData.provider.label}
                        {!suggestData.provider.llm_configured && suggestData.provider.fallback ? ` ${suggestData.provider.fallback}` : ''}
                      </InfoNote>
                    </div>
                  )}

                  {suggestData?.safety_note && (
                    <div className="mt-3 w-full text-left">
                      <Disclaimer title="Scope & safety">{suggestData.safety_note}</Disclaimer>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {messages.map((m, i) => (
                    <MessageBubble key={`${m.id ?? 'msg'}-${i}`} message={m} />
                  ))}
                  {sending && <TypingBubble />}
                </>
              )}
            </div>

            {/* Follow-up suggestions (only once a conversation has started) */}
            {!showWelcome && !loadingSession && !sessionError && displayedSuggestions.length > 0 && (
              <div className="border-t border-coffee-100 bg-white px-4 pt-3 sm:px-5">
                <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                  <span className="inline-flex shrink-0 items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-soft">
                    <Sparkles className="h-3 w-3" aria-hidden="true" /> Try asking
                  </span>
                  {displayedSuggestions.slice(0, 6).map((q, i) => (
                    <button
                      key={`${q}-${i}`}
                      type="button"
                      onClick={() => send(q)}
                      disabled={sending}
                      className="shrink-0 rounded-full border border-coffee-200 bg-cream-50 px-3 py-1.5 text-[12px] text-coffee transition hover:border-coffee-300 hover:bg-cream-100 disabled:opacity-50"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Composer */}
            <div className="border-t border-coffee-200/70 bg-white p-3.5 sm:p-4">
              {composerError && (
                <InfoNote tone="danger" title="Could not send that question" className="mb-3">
                  {composerError}
                </InfoNote>
              )}
              <form onSubmit={onSubmit} noValidate>
                <label htmlFor="chat-input" className="sr-only">Ask a farming question</label>
                <div className="rounded-2xl border border-coffee-200 bg-cream-50/60 p-2 transition focus-within:border-coffee-400 focus-within:ring-4 focus-within:ring-coffee-200/50">
                  <textarea
                    id="chat-input"
                    ref={taRef}
                    rows={2}
                    maxLength={MAX_CHARS}
                    value={draft}
                    onChange={onDraftChange}
                    onKeyDown={onKeyDown}
                    disabled={sending}
                    placeholder="Ask about your crop, soil, weather, pests, schemes or market prices…"
                    className="block max-h-36 min-h-[52px] w-full resize-none bg-transparent px-2 py-1.5 text-sm leading-relaxed text-ink outline-none placeholder:text-ink-muted/70 disabled:opacity-60"
                    aria-describedby="chat-counter chat-hint"
                  />
                  <div className="flex items-center justify-between gap-2 px-1 pt-1">
                    <span
                      id="chat-counter"
                      className={`text-[11px] tabular-nums ${draft.length >= MAX_CHARS ? 'font-medium text-clay-700' : 'text-ink-muted'}`}
                    >
                      {draft.length}/{MAX_CHARS} characters
                    </span>
                    <div className="flex items-center gap-2">
                      {sending && (
                        <span className="hidden items-center gap-1.5 text-[11.5px] text-ink-soft sm:inline-flex">
                          <AlertTriangle className="h-3.5 w-3.5 text-ochre-700" aria-hidden="true" />
                          Searching sources…
                        </span>
                      )}
                      <Button
                        type="submit"
                        size="sm"
                        icon={Send}
                        loading={sending}
                        disabled={sending || draft.trim().length === 0}
                      >
                        {sending ? 'Sending…' : 'Send'}
                      </Button>
                    </div>
                  </div>
                </div>
              </form>
              <p id="chat-hint" className="mt-2 px-1 text-[11px] leading-relaxed text-ink-muted">
                Press Enter to send · Shift + Enter for a new line. Farming and agriculture questions only; pesticide products, brands and chemical doses are refused. Guidance is not a substitute for a soil test, lab diagnosis or your KVK / agriculture officer.
              </p>
            </div>
          </Card>
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => { if (!deleting) setDeleteTarget(null); }}
        onConfirm={confirmDeleteSession}
        title="Delete this conversation?"
        message={deleteTarget
          ? `“${deleteTarget.title || 'Conversation'}” and its ${Number(deleteTarget.message_count) || 0} message${Number(deleteTarget.message_count) === 1 ? '' : 's'} will be removed from your history. This cannot be undone.`
          : ''}
        confirmLabel="Delete conversation"
        cancelLabel="Keep it"
        tone="danger"
        icon={Trash2}
        loading={deleting}
      />

      <ConfirmDialog
        open={clearOpen}
        onClose={() => { if (!clearing) setClearOpen(false); }}
        onConfirm={clearAllHistory}
        title="Clear all conversation history?"
        message={`This permanently deletes all ${sessions.length} saved conversation${sessions.length === 1 ? '' : 's'} and their messages. Your new questions will start a fresh history.`}
        confirmLabel="Clear all history"
        cancelLabel="Cancel"
        tone="danger"
        icon={Trash2}
        loading={clearing}
      />
    </div>
  );
}
