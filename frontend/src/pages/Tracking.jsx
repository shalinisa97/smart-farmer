import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity, ArrowRight, BookOpen, CalendarDays, CalendarPlus, Camera, CheckCircle2, ChevronRight,
  Circle, ClipboardList, CloudSun, Droplets, FileText, FlaskConical, Gauge, History, Leaf, ListChecks,
  NotebookPen, Pencil, Plus, RefreshCw, Ruler, ShieldAlert, Sprout, SquarePen, Trash2, TriangleAlert,
  Wind,
} from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useToast } from '../context/ToastContext';
import { apiDelete, apiPatch, apiPost } from '../services/api';
import {
  dateShort, dateTime, num, riskTone, TASK_CATEGORY_OPTIONS, titleCase, todayISO,
} from '../utils/format';
import CropImage from '../components/app/CropImage';
import { GrowthChart, ChartLegend } from '../components/charts';
import {
  Alert, Badge, Button, Card, ConfirmDialog, Disclaimer, EmptyState, ErrorState, Field, InfoNote,
  Input, LoadingState, Modal, PageHeader, ProgressBar, ScoreRing, Segmented, Select, StatCard,
  Switch, Textarea,
} from '../components/ui';

const URGENCY_TONE = { overdue: 'clay', today: 'ochre', soon: 'ochre', upcoming: 'neutral', completed: 'moss' };

function dueLabel(task, today = todayISO()) {
  if (task.status === 'completed') return 'Completed';
  const due = task.due_date || '';
  if (due === today) return 'Due today';
  if (task.days_until_due == null) return dateShort(due);
  if (task.days_until_due < 0) return `${Math.abs(task.days_until_due)} day${Math.abs(task.days_until_due) === 1 ? '' : 's'} overdue`;
  if (task.days_until_due === 1) return 'Due tomorrow';
  return `Due in ${task.days_until_due} days`;
}

/* --------------------------------------------------------------------------------------------- */
/* Task form modal (add manual task)                                                              */
/* --------------------------------------------------------------------------------------------- */
function TaskFormModal({ open, onClose, crops = [], defaultCropId, onCreated }) {
  const [form, setForm] = useState({ farmer_crop_id: '', title: '', description: '', category: 'general', due_date: todayISO() });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const fallback = defaultCropId || crops[0]?.id || '';
    setForm({ farmer_crop_id: fallback ? String(fallback) : '', title: '', description: '', category: 'general', due_date: todayISO() });
    setErrors({});
    setFormError('');
  }, [open, defaultCropId, crops]);

  function set(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
    setFormError('');
  }

  async function submit(ev) {
    ev.preventDefault();
    if (saving) return;
    const e = {};
    if (!form.farmer_crop_id) e.farmer_crop_id = 'Choose the crop this task belongs to.';
    if (!form.title.trim() || form.title.trim().length < 2) e.title = 'Enter a task title (at least 2 characters).';
    if (!form.due_date) e.due_date = 'Choose a due date.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    setFormError('');
    try {
      const res = await apiPost('/tracking/tasks', {
        farmer_crop_id: Number(form.farmer_crop_id),
        title: form.title.trim(),
        description: form.description.trim() || null,
        category: form.category,
        due_date: form.due_date,
      });
      onCreated?.(res.task, res.message);
      onClose?.();
    } catch (err) {
      setFormError(err?.message || 'Could not add that task. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      title="Add a task to your calendar"
      subtitle="Use this for farm jobs that aren't in the crop guide — repairs, market visits, labour arrangements and so on."
      icon={CalendarPlus}
      size="md"
      footer={(
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="task-form" size="sm" loading={saving}>Add task</Button>
        </>
      )}
    >
      <form id="task-form" onSubmit={submit} noValidate className="space-y-4">
        {formError && <Alert tone="danger" title="Could not add the task">{formError}</Alert>}

        <Field label="Crop" htmlFor="task-crop" error={errors.farmer_crop_id} required hint={crops.length ? undefined : 'Add a crop first in Smart Crop Selection.'}>
          <Select id="task-crop" value={form.farmer_crop_id} onChange={(e) => set('farmer_crop_id', e.target.value)} invalid={Boolean(errors.farmer_crop_id)} disabled={!crops.length}>
            {crops.length === 0 && <option value="">No crops saved yet</option>}
            {crops.map((c) => <option key={c.id} value={String(c.id)}>{c.name}{c.variety ? ` — ${c.variety}` : ''}</option>)}
          </Select>
        </Field>

        <Field label="Task title" htmlFor="task-title" error={errors.title} required>
          <Input id="task-title" value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Book labour for weeding" maxLength={200} invalid={Boolean(errors.title)} autoFocus />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="task-category">
            <Select id="task-category" value={form.category} onChange={(e) => set('category', e.target.value)}>
              {TASK_CATEGORY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </Field>
          <Field label="Due date" htmlFor="task-due" error={errors.due_date} required>
            <Input id="task-due" type="date" value={form.due_date} onChange={(e) => set('due_date', e.target.value)} invalid={Boolean(errors.due_date)} />
          </Field>
        </div>

        <Field label="Notes (optional)" htmlFor="task-desc" hint={`${form.description.length}/2000 characters`}>
          <Textarea id="task-desc" rows={3} value={form.description} onChange={(e) => set('description', e.target.value)} maxLength={2000} placeholder="Anything you want to remember about this job." />
        </Field>
      </form>
    </Modal>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Growth observation modal (create / edit)                                                       */
/* --------------------------------------------------------------------------------------------- */
function blankRecord(stage = '') {
  return {
    recorded_at: todayISO(), stage: stage || '', plant_height_cm: '', irrigation_done: false,
    fertilizer_applied: '', pest_observation: '', disease_symptoms: '', notes: '',
  };
}

function recordToForm(r) {
  return {
    recorded_at: r.recorded_at || todayISO(),
    stage: r.stage || '',
    plant_height_cm: r.plant_height_cm != null ? String(r.plant_height_cm) : '',
    irrigation_done: Boolean(r.irrigation_done),
    fertilizer_applied: r.fertilizer_applied || '',
    pest_observation: r.pest_observation || '',
    disease_symptoms: r.disease_symptoms || '',
    notes: r.notes || '',
  };
}

function RecordFormModal({ open, onClose, cropId, record, stageNames = [], defaultStage = '', onSaved }) {
  const [form, setForm] = useState(() => blankRecord(defaultStage));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const editing = Boolean(record?.id);

  useEffect(() => {
    if (!open) return;
    setForm(record ? recordToForm(record) : blankRecord(defaultStage));
    setErrors({});
    setFormError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record, defaultStage]);

  function set(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
    setFormError('');
  }

  async function submit(ev) {
    ev.preventDefault();
    if (saving) return;
    const e = {};
    if (!form.recorded_at) e.recorded_at = 'Choose the date you observed the crop.';
    else if (form.recorded_at > todayISO()) e.recorded_at = 'The observation date cannot be in the future.';
    let height = null;
    if (String(form.plant_height_cm).trim() !== '') {
      height = Number(form.plant_height_cm);
      if (!Number.isFinite(height) || height < 0) e.plant_height_cm = 'Enter a valid plant height in centimetres (0 or more).';
      else if (height > 2000) e.plant_height_cm = 'Plant height looks too large — please check the value.';
    }
    setErrors(e);
    if (Object.keys(e).length) return;

    const payload = {
      recorded_at: form.recorded_at,
      stage: form.stage || null,
      plant_height_cm: height,
      irrigation_done: Boolean(form.irrigation_done),
      fertilizer_applied: form.fertilizer_applied.trim() || null,
      pest_observation: form.pest_observation.trim() || null,
      disease_symptoms: form.disease_symptoms.trim() || null,
      notes: form.notes.trim() || null,
    };

    setSaving(true);
    setFormError('');
    try {
      const res = editing
        ? await apiPatch(`/tracking/records/${record.id}`, payload)
        : await apiPost(`/tracking/crops/${cropId}/records`, payload);
      onSaved?.(res.record, res.message);
      onClose?.();
    } catch (err) {
      setFormError(err?.message || 'Could not save that observation. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      title={editing ? 'Edit field observation' : 'Log a field observation'}
      subtitle="Record what you actually saw in the field. Regular observations improve your field-activity score and build a useful history for the season."
      icon={editing ? SquarePen : NotebookPen}
      size="lg"
      footer={(
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="record-form" size="sm" loading={saving}>{editing ? 'Save changes' : 'Save observation'}</Button>
        </>
      )}
    >
      <form id="record-form" onSubmit={submit} noValidate className="space-y-4">
        {formError && <Alert tone="danger" title="Could not save the observation">{formError}</Alert>}

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Observed on" htmlFor="rec-date" error={errors.recorded_at} required>
            <Input id="rec-date" type="date" max={todayISO()} value={form.recorded_at} onChange={(e) => set('recorded_at', e.target.value)} invalid={Boolean(errors.recorded_at)} />
          </Field>
          <Field label="Growth stage" htmlFor="rec-stage" hint="Pick the closest stage you see.">
            <Select id="rec-stage" value={form.stage} onChange={(e) => set('stage', e.target.value)} placeholder="Stage (optional)">
              {stageNames.map((n) => <option key={n} value={n}>{n}</option>)}
            </Select>
          </Field>
          <Field label="Plant height (cm)" htmlFor="rec-height" error={errors.plant_height_cm} hint="Average of a few plants.">
            <Input id="rec-height" type="number" min="0" max="2000" step="0.1" inputMode="decimal" value={form.plant_height_cm} onChange={(e) => set('plant_height_cm', e.target.value)} placeholder="e.g. 28" invalid={Boolean(errors.plant_height_cm)} />
          </Field>
        </div>

        <div className="rounded-2xl border border-coffee-200/70 bg-cream-50 p-4">
          <Switch
            checked={form.irrigation_done}
            onChange={(v) => set('irrigation_done', v)}
            label="Irrigation was given"
            description="Turn on if you irrigated this crop since the previous observation or on this date."
          />
        </div>

        <Field label="Fertiliser / nutrient applied (optional)" htmlFor="rec-fert" hint="Name what you applied — for example “Rhizobium seed treatment” or “DAP basal”. Smart Farmer does not recommend product doses.">
          <Input id="rec-fert" value={form.fertilizer_applied} onChange={(e) => set('fertilizer_applied', e.target.value)} maxLength={255} placeholder="e.g. Basal fertiliser as per soil test" />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Pest observation (optional)" htmlFor="rec-pest" hint={`${form.pest_observation.length}/2000`}>
            <Textarea id="rec-pest" rows={3} value={form.pest_observation} onChange={(e) => set('pest_observation', e.target.value)} maxLength={2000} placeholder="Insects, larvae, damaged pods or leaves, where and how many…" />
          </Field>
          <Field label="Disease symptoms (optional)" htmlFor="rec-disease" hint={`${form.disease_symptoms.length}/2000`}>
            <Textarea id="rec-disease" rows={3} value={form.disease_symptoms} onChange={(e) => set('disease_symptoms', e.target.value)} maxLength={2000} placeholder="Wilting, spots, yellowing, rot — which plant part and how widespread…" />
          </Field>
        </div>

        <Field label="Field notes (optional)" htmlFor="rec-notes" hint={`${form.notes.length}/2000`}>
          <Textarea id="rec-notes" rows={3} value={form.notes} onChange={(e) => set('notes', e.target.value)} maxLength={2000} placeholder="Weeding done, soil moisture, weather, anything else worth remembering." />
        </Field>

        <InfoNote tone="note" title="No diagnosis is made here">
          This is your own field record. For a photo-based check open <Link to="/threats?tab=photos" className="font-medium text-coffee underline decoration-coffee-300 underline-offset-2">Leaf &amp; plant photos</Link>, and confirm any suspected pest or disease with your KVK before treating.
        </InfoNote>
      </form>
    </Modal>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Shared task row                                                                                */
/* --------------------------------------------------------------------------------------------- */
function TaskRow({ task, busy, onToggle, onDelete, showCrop = false, highlight = false }) {
  const done = task.status === 'completed';
  const isOverdue = !done && task.urgency === 'overdue';
  return (
    <li className={`flex items-start gap-3 rounded-2xl border p-4 transition ${done ? 'border-moss/20 bg-moss-50/45' : isOverdue ? 'border-clay/25 bg-clay-50/45' : highlight ? 'border-coffee-300/80 bg-white shadow-soft' : 'border-coffee-200/70 bg-white/80'}`}>
      <button
        type="button"
        onClick={() => onToggle(task)}
        disabled={busy}
        aria-pressed={done}
        aria-label={done ? `Reopen task: ${task.title}` : `Mark task completed: ${task.title}`}
        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition disabled:opacity-50 ${done ? 'border-moss bg-moss text-white' : 'border-coffee-300 bg-white text-transparent hover:border-coffee-500 hover:text-coffee-300'}`}
      >
        {busy ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-coffee-300 border-t-coffee" aria-hidden="true" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
      </button>

      <div className="min-w-0 flex-1">
        <p className={`text-sm font-medium leading-snug ${done ? 'text-ink-soft line-through decoration-coffee-300' : 'text-coffee'}`}>{task.title}</p>
        {task.description && <p className="mt-1 text-xs leading-relaxed text-ink-soft">{task.description}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {showCrop && task.crop_name && <Badge tone="sand" size="sm" icon={Leaf}>{task.crop_name}</Badge>}
          <Badge tone="outline" size="sm">{titleCase(task.category || 'general')}</Badge>
          {task.stage && <Badge tone="neutral" size="sm">{task.stage}</Badge>}
          {!task.is_auto && <Badge tone="sand" size="sm">Added by you</Badge>}
          <span className={`inline-flex items-center gap-1 text-[11px] ${isOverdue ? 'font-medium text-clay-700' : 'text-ink-soft'}`}>
            <CalendarDays className="h-3 w-3" aria-hidden="true" />
            {dateShort(task.due_date)} · {dueLabel(task)}
          </span>
          {done && task.completed_at && <span className="text-[11px] text-ink-muted">· marked done {dateShort(task.completed_at, { year: false })}</span>}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {isOverdue && <Badge tone="clay" size="sm" dot className="hidden sm:inline-flex">Overdue</Badge>}
        {done && <Badge tone="moss" size="sm" className="hidden sm:inline-flex">Done</Badge>}
        <button
          type="button"
          onClick={() => onDelete(task)}
          aria-label={`Delete task: ${task.title}`}
          title="Delete task"
          className="rounded-full p-2 text-ink-muted transition hover:bg-clay-50 hover:text-clay-700"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Tracking list                                                                                  */
/* --------------------------------------------------------------------------------------------- */
export default function TrackingList() {
  const toast = useToast();
  const cropsApi = useApi('/crops/my');
  const tasksApi = useApi('/tracking/tasks');
  const [taskModal, setTaskModal] = useState(false);
  const [cropFilter, setCropFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [busyTask, setBusyTask] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const crops = useMemo(() => cropsApi.data?.crops || [], [cropsApi.data]);
  const tasks = useMemo(() => tasksApi.data?.tasks || [], [tasksApi.data]);
  const counts = tasksApi.data?.counts || {};

  function refreshAll() {
    tasksApi.reload();
    cropsApi.reload();
  }

  function refreshBoth() {
    setRefreshing(true);
    refreshAll();
    window.setTimeout(() => setRefreshing(false), 700);
  }

  async function toggleTask(task) {
    if (busyTask) return;
    setBusyTask(task.id);
    const completed = task.status !== 'completed';
    try {
      const res = await apiPost(`/tracking/tasks/${task.id}/toggle`, { completed });
      toast.success(res?.message || (completed ? 'Task marked as completed.' : 'Task reopened.'));
      refreshAll();
    } catch (err) {
      toast.error(err?.message || 'Could not update that task.');
    } finally {
      setBusyTask(null);
    }
  }

  async function confirmDelete() {
    if (!toDelete || deleting) return;
    setDeleting(true);
    try {
      await apiDelete(`/tracking/tasks/${toDelete.id}`);
      toast.success('Task deleted from your calendar.');
      setToDelete(null);
      refreshAll();
    } catch (err) {
      toast.error(err?.message || 'Could not delete that task.');
    } finally {
      setDeleting(false);
    }
  }

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (cropFilter && String(t.farmer_crop_id) !== String(cropFilter)) return false;
      if (statusFilter === 'pending') return t.status === 'pending';
      if (statusFilter === 'completed') return t.status === 'completed';
      if (statusFilter === 'overdue') return t.status === 'pending' && t.urgency === 'overdue';
      return true;
    }).sort((a, b) => {
      if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
      return String(a.due_date || '').localeCompare(String(b.due_date || ''));
    });
  }, [tasks, cropFilter, statusFilter]);

  const initialLoading = (cropsApi.loading && !cropsApi.data) || (tasksApi.loading && !tasksApi.data);
  const initialError = (cropsApi.error && !cropsApi.data) || (tasksApi.error && !tasksApi.data);

  if (initialLoading) {
    return (
      <div className="container-page py-7 sm:py-9">
        <LoadingState label="Opening your crop tracker…" rows={6} />
      </div>
    );
  }
  if (initialError) {
    return (
      <div className="container-page space-y-5 py-7 sm:py-9">
        <PageHeader eyebrow="Crop health & progress tracking" icon={Activity} title="Track the field, not just the calendar" />
        <ErrorState
          title="Could not load your crop tracker"
          message={(cropsApi.error || tasksApi.error)?.message || 'The server did not respond. Check that the backend is running and try again.'}
          onRetry={() => { cropsApi.reload(); tasksApi.reload(); }}
        />
      </div>
    );
  }

  const taskTabs = [
    { value: 'all', label: `All (${tasks.length})` },
    { value: 'pending', label: `Pending (${counts.pending ?? 0})` },
    { value: 'overdue', label: `Overdue (${counts.overdue ?? 0})` },
    { value: 'completed', label: `Completed (${counts.completed ?? 0})` },
  ];

  return (
    <div className="container-page space-y-6 py-7 sm:py-9">
      <PageHeader
        eyebrow="Crop health & progress tracking"
        icon={Activity}
        title="Track the field, not just the calendar"
        description="Log what you see in the field — plant height, irrigation, pests, disease symptoms — and tick off stage-wise tasks. Field-activity scores show whether your crop is getting the attention it needs."
        actions={(
          <>
            <Button variant="outline" icon={RefreshCw} onClick={refreshBoth} loading={refreshing}>Refresh</Button>
            <Button icon={Plus} onClick={() => setTaskModal(true)} disabled={crops.length === 0}>Add task</Button>
          </>
        )}
      />

      {/* Crops strip */}
      <section aria-labelledby="my-crops-heading">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="eyebrow">Your crops</p>
            <h2 id="my-crops-heading" className="mt-1 font-display text-2xl font-semibold tracking-tight text-coffee">Open a crop to log progress</h2>
          </div>
          <Button to="/crop-selection" variant="ghost" size="sm" icon={Sprout} iconRight={ArrowRight}>Add another crop</Button>
        </div>

        {crops.length === 0 ? (
          <EmptyState
            icon={Sprout}
            title="No crops saved yet"
            message="Pick a crop in Smart Crop Selection and add your sowing date. Smart Farmer will build a stage-wise calendar, growth tracker and field-activity score around it."
            action={<Button to="/crop-selection" icon={Sprout}>Choose a crop</Button>}
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {crops.map((c) => (
              <Card key={c.id} tone="beige" padded={false} hover className="flex flex-col overflow-hidden">
                <Link to={`/tracking/${c.id}`} className="flex items-center gap-4 p-4">
                  <div className="h-20 w-24 shrink-0 overflow-hidden rounded-2xl">
                    <CropImage src={c.image} alt={c.name} rounded="rounded-2xl" className="h-full w-full" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="moss" size="sm" dot>{titleCase(c.status || 'active')}</Badge>
                      <Badge tone="neutral" size="sm" icon={CalendarDays}>Day {c.days_after_sowing ?? '—'}</Badge>
                    </div>
                    <h3 className="mt-1.5 truncate font-display text-[16px] font-semibold text-coffee">{c.name}</h3>
                    <p className="mt-0.5 text-xs text-ink-soft">{c.stage || 'Stage not set'} · {num(c.area_acres, 2)} acres</p>
                    <div className="mt-2">
                      <ProgressBar value={c.stage_progress?.progress_pct ?? 0} tone="coffee" />
                    </div>
                  </div>
                </Link>
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-coffee-200/70 bg-white/50 px-4 py-3">
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    <span className="inline-flex items-center gap-1 text-ink-soft"><ListChecks className="h-3.5 w-3.5" aria-hidden="true" />{c.tasks?.pending ?? 0} pending</span>
                    {(c.tasks?.overdue ?? 0) > 0 && <span className="inline-flex items-center gap-1 font-medium text-clay-700"><TriangleAlert className="h-3.5 w-3.5" aria-hidden="true" />{c.tasks.overdue} overdue</span>}
                    <span className="text-ink-muted">· {c.harvest_window || 'harvest window —'}</span>
                  </div>
                  <Link to={`/tracking/${c.id}`} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-coffee px-3 py-1.5 text-[11.5px] font-medium text-cream-50 transition hover:bg-coffee-700">
                    Open <ChevronRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Task calendar */}
      <Card tone="white" padded={false} className="overflow-hidden">
        <div className="border-b border-coffee-200/70 bg-cream-50/70 p-5 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="eyebrow">Task calendar</p>
              <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-coffee">Everything due across your crops</h2>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-soft">
                Tasks come from each crop's cultivation guide, scheduled against its sowing date. Add your own jobs too — completed and manual tasks are kept when a calendar is refreshed.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { label: 'Pending', value: counts.pending ?? 0, tone: 'text-coffee' },
                { label: 'Overdue', value: counts.overdue ?? 0, tone: (counts.overdue ?? 0) > 0 ? 'text-clay-700' : 'text-coffee' },
                { label: 'Due soon', value: counts.due_soon ?? 0, tone: 'text-ochre-700' },
                { label: 'Completed', value: counts.completed ?? 0, tone: 'text-moss-700' },
              ].map((s) => (
                <div key={s.label} className="rounded-2xl border border-coffee-200/70 bg-white px-3.5 py-3">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-soft">{s.label}</p>
                  <p className={`stat-number mt-1 text-2xl ${s.tone}`}>{s.value}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <Segmented options={taskTabs} value={statusFilter} onChange={setStatusFilter} size="sm" />
            <div className="w-full sm:w-64">
              <label htmlFor="task-crop-filter" className="sr-only">Filter tasks by crop</label>
              <Select id="task-crop-filter" value={cropFilter} onChange={(e) => setCropFilter(e.target.value)} placeholder="All crops">
                {crops.map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
              </Select>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          {tasksApi.error && !tasksApi.data && (
            <ErrorState compact title="Could not load tasks" message={tasksApi.error.message || 'The server did not respond.'} onRetry={tasksApi.reload} />
          )}
          {tasks.length === 0 ? (
            <EmptyState
              compact
              icon={ListChecks}
              title="No tasks in your calendar yet"
              message="Tasks are generated automatically when you save a crop. You can also add your own task for any farm job."
              action={<Button size="sm" icon={Plus} onClick={() => setTaskModal(true)} disabled={crops.length === 0}>Add a task</Button>}
            />
          ) : filteredTasks.length === 0 ? (
            <EmptyState
              compact
              icon={ClipboardList}
              title="Nothing matches these filters"
              message="No tasks fit the selected crop and status. Try “All” or choose a different crop."
              action={<Button size="sm" variant="outline" onClick={() => { setStatusFilter('all'); setCropFilter(''); }}>Clear filters</Button>}
            />
          ) : (
            <ul className="space-y-2.5">
              {filteredTasks.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  busy={busyTask === t.id}
                  onToggle={toggleTask}
                  onDelete={setToDelete}
                  showCrop
                  highlight={t.status === 'pending' && t.urgency === 'overdue'}
                />
              ))}
            </ul>
          )}
          {tasksApi.loading && tasksApi.data && (
            <p className="mt-3 flex items-center gap-2 text-xs text-ink-soft"><RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />Refreshing tasks…</p>
          )}
        </div>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <InfoNote tone="note" icon={NotebookPen} title="Log observations, not just tasks">
          Plant height, irrigation and scouting notes build the growth chart and count towards your field-activity score. Open any crop above.
        </InfoNote>
        <InfoNote tone="note" icon={Gauge} title="Field-activity score">
          An indicator of how consistently you are completing due tasks and recording field observations — not a yield prediction.
        </InfoNote>
        <InfoNote tone="note" icon={ShieldAlert} title="Seeing something unusual?">
          Check the <Link to="/threats" className="font-medium text-coffee underline decoration-coffee-300 underline-offset-2">threat library</Link> for look-alike symptoms, and confirm with your KVK before treating.
        </InfoNote>
      </div>

      <Disclaimer title="Field records">
        Growth stages and task timings are general guidance for the crop and variety; actual crop development depends on weather, soil and management. Adjust field operations to what you observe and to local advice.
      </Disclaimer>

      <TaskFormModal
        open={taskModal}
        onClose={() => setTaskModal(false)}
        crops={crops}
        defaultCropId={cropFilter || undefined}
        onCreated={(task, message) => {
          toast.success(message || 'Task added to your calendar.');
          refreshAll();
        }}
      />

      <ConfirmDialog
        open={Boolean(toDelete)}
        onClose={() => { if (!deleting) setToDelete(null); }}
        onConfirm={confirmDelete}
        loading={deleting}
        title="Delete this task?"
        message={toDelete ? `“${toDelete.title}” will be removed from your crop calendar.${toDelete.is_auto ? ' Guide-generated tasks can be restored by refreshing the crop calendar from the crop’s tracking page.' : ' This cannot be undone.'}` : ''}
        confirmLabel="Delete task"
      />
    </div>
  );
}

/* --------------------------------------------------------------------------------------------- */
/* Tracking detail                                                                                */
/* --------------------------------------------------------------------------------------------- */
function ScoreTone(score) {
  if (score == null) return { hex: '#8A6448', tone: 'coffee' };
  if (score >= 75) return { hex: '#5F6C3F', tone: 'moss' };
  if (score >= 50) return { hex: '#A97B2B', tone: 'ochre' };
  return { hex: '#A1553A', tone: 'clay' };
}

function StageTracker({ stages = [], currentIndex = -1, daysAfterSowing = 0 }) {
  return (
    <ol className="relative space-y-0">
      {stages.map((s, i) => {
        const state = i < currentIndex ? 'done' : i === currentIndex ? 'current' : 'upcoming';
        const last = i === stages.length - 1;
        return (
          <li key={`${s.name}-${i}`} className="relative flex gap-3 pb-5 last:pb-0">
            {!last && <span className={`absolute left-[13px] top-7 h-[calc(100%-1.75rem)] w-px ${i < currentIndex ? 'bg-moss/50' : 'bg-coffee-200'}`} aria-hidden="true" />}
            <span className={`relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold ${state === 'done' ? 'border-moss bg-moss text-white' : state === 'current' ? 'border-coffee bg-coffee text-cream-50 ring-4 ring-coffee-200/60' : 'border-coffee-200 bg-cream-50 text-ink-soft'}`}>
              {state === 'done' ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : i + 1}
            </span>
            <div className="min-w-0 pt-0.5">
              <p className={`font-display text-[13.5px] font-medium leading-snug ${state === 'current' ? 'text-coffee' : state === 'done' ? 'text-coffee-600' : 'text-ink-soft'}`}>{s.name}</p>
              <p className="mt-0.5 text-[11px] text-ink-soft">
                {s.start_day < 0 ? `${Math.abs(s.start_day)}–${Math.abs(s.end_day)} days before sowing` : `Day ${s.start_day}–${s.end_day}`}
                {state === 'current' && <span className="ml-1.5 font-medium text-clay">· current stage</span>}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function TrackingDetail() {
  const { id } = useParams();
  const toast = useToast();
  const { data, loading, error, reload, setData } = useApi(`/tracking/crops/${id}`, { enabled: Boolean(id) });
  const [recordModal, setRecordModal] = useState({ open: false, record: null });
  const [taskModal, setTaskModal] = useState(false);
  const [busyTask, setBusyTask] = useState(null);
  const [toDeleteTask, setToDeleteTask] = useState(null);
  const [toDeleteRecord, setToDeleteRecord] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [taskFilter, setTaskFilter] = useState('pending');
  const [refreshing, setRefreshing] = useState(false);

  const records = data?.records || [];
  const tasks = data?.tasks || [];
  const stages = data?.growth_stages || [];
  const fa = data?.field_activity;
  const counts = data?.counts || {};
  const crop = data?.crop;

  function refresh() {
    setRefreshing(true);
    reload();
    window.setTimeout(() => setRefreshing(false), 700);
  }

  async function toggleTask(task) {
    if (busyTask) return;
    setBusyTask(task.id);
    const completed = task.status !== 'completed';
    try {
      const res = await apiPost(`/tracking/tasks/${task.id}/toggle`, { completed });
      toast.success(res?.message || (completed ? 'Task marked as completed.' : 'Task reopened.'));
      reload();
    } catch (err) {
      toast.error(err?.message || 'Could not update that task.');
    } finally {
      setBusyTask(null);
    }
  }

  async function syncCalendar() {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await apiPost(`/tracking/crops/${id}/sync-calendar`);
      toast.success(res?.message || 'Crop calendar refreshed.');
      reload();
    } catch (err) {
      toast.error(err?.message || 'Could not refresh the crop calendar.');
    } finally {
      setSyncing(false);
    }
  }

  async function confirmDelete() {
    if (deleting) return;
    const target = toDeleteTask || toDeleteRecord;
    if (!target) return;
    setDeleting(true);
    try {
      if (toDeleteTask) {
        await apiDelete(`/tracking/tasks/${toDeleteTask.id}`);
        toast.success('Task deleted from your calendar.');
      } else {
        await apiDelete(`/tracking/records/${toDeleteRecord.id}`);
        toast.success('Field observation deleted.');
      }
      setToDeleteTask(null);
      setToDeleteRecord(null);
      reload();
    } catch (err) {
      toast.error(err?.message || 'Could not delete that item.');
    } finally {
      setDeleting(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="container-page py-7 sm:py-9">
        <LoadingState label="Opening your crop progress…" rows={6} />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="container-page space-y-5 py-7 sm:py-9">
        <PageHeader eyebrow="Progress tracking" icon={Activity} title="We could not open that crop" backTo="/tracking" backLabel="Back to crop tracker" />
        <ErrorState
          title="Crop tracking not available"
          message={error.status === 404 ? 'That crop was not found in your account. It may have been removed.' : (error.message || 'The server did not respond.')}
          onRetry={reload}
        />
      </div>
    );
  }

  if (!data || !crop) return null;

  const stageNames = stages.map((s) => s.name);
  const currentStageName = data.stage?.name || data.stage_progress?.stage || '';
  const tone = ScoreTone(fa?.score);
  const pointRecords = records.filter((r) => r.plant_height_cm != null);
  const latestRecord = records[0];
  const heights = records.map((r) => r.plant_height_cm).filter((v) => v != null);
  const growthDelta = heights.length >= 2 ? heights[0] - heights[heights.length - 1] : null;

  const sortedTasks = [...tasks].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
    return String(a.due_date || '').localeCompare(String(b.due_date || ''));
  });
  const visibleTasks = sortedTasks.filter((t) => {
    if (taskFilter === 'pending') return t.status === 'pending';
    if (taskFilter === 'completed') return t.status === 'completed';
    return true;
  });
  const taskTabs = [
    { value: 'pending', label: `Pending (${counts.tasks_pending ?? 0})` },
    { value: 'completed', label: `Done (${counts.tasks_done ?? 0})` },
    { value: 'all', label: `All (${counts.tasks_total ?? tasks.length})` },
  ];

  return (
    <div className="container-page space-y-6 py-7 sm:py-9">
      <PageHeader
        eyebrow={`Progress tracking · ${crop.slug || 'crop'}`}
        icon={Activity}
        title={crop.name}
        description={crop.variety ? `${crop.variety} · ${num(crop.area_acres, 2)} acres sown on ${dateShort(crop.sowing_date)}` : `${num(crop.area_acres, 2)} acres sown on ${dateShort(crop.sowing_date)}`}
        backTo="/tracking"
        backLabel="All crops"
        actions={(
          <>
            <Button variant="outline" icon={RefreshCw} onClick={refresh} loading={refreshing}>Refresh</Button>
            <Button icon={NotebookPen} onClick={() => setRecordModal({ open: true, record: null })}>Log observation</Button>
          </>
        )}
      >
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge tone="coffee" icon={Leaf}>{data.stage?.name || 'Stage not set'}</Badge>
          <Badge tone="neutral" icon={CalendarDays}>Day {data.days_after_sowing ?? '—'} after sowing</Badge>
          {data.stage_progress?.days_to_harvest != null && <Badge tone="moss" icon={Sprout}>{data.stage_progress.days_to_harvest} days to estimated harvest</Badge>}
          {crop.harvest_window && <Badge tone="sand">Harvest window: {crop.harvest_window}</Badge>}
          {(counts.overdue ?? 0) > 0 && <Badge tone="clay" dot>{counts.overdue} overdue task{counts.overdue > 1 ? 's' : ''}</Badge>}
        </div>
      </PageHeader>

      {/* Stat strip */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Days after sowing" value={data.days_after_sowing ?? '—'} hint={`Sown ${dateShort(crop.sowing_date)} · ${crop.expected_duration_days ?? '—'} day crop`} icon={CalendarDays} tone="beige" />
        <StatCard
          label="Current stage"
          value={<span className="text-xl leading-tight sm:text-2xl">{data.stage?.name || '—'}</span>}
          hint={data.stage ? `Stage window: day ${data.stage.start_day}–${data.stage.end_day}` : 'Stage window not set'}
          icon={Sprout}
          tone="white"
        />
        <StatCard
          label="Field activity score"
          value={`${fa?.score ?? '—'}/100`}
          hint={fa ? `${fa.label} · ${num(fa.earned_points, 1)} of ${fa.max_points} points` : 'Not enough data yet'}
          icon={Gauge}
          tone={tone.tone === 'moss' ? 'moss' : tone.tone === 'clay' ? 'clay' : 'ochre'}
          badge={<Badge tone={tone.tone} size="sm" dot>{fa?.label || 'No score yet'}</Badge>}
        />
        <StatCard
          label="Observations logged"
          value={records.length}
          hint={latestRecord ? `Latest ${dateShort(latestRecord.recorded_at)}${latestRecord.plant_height_cm != null ? ` · ${num(latestRecord.plant_height_cm, 1)} cm` : ''}` : 'No field observations yet'}
          icon={NotebookPen}
          tone="beige"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        {/* LEFT */}
        <div className="min-w-0 space-y-6">
          {/* Growth chart + observations */}
          <Card tone="white" padded={false} className="overflow-hidden">
            <div className="border-b border-coffee-200/70 bg-cream-50/70 p-5 sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="eyebrow">Growth &amp; field observations</p>
                  <h2 className="mt-1 font-display text-xl font-semibold text-coffee">Plant height and what you recorded</h2>
                </div>
                <Button icon={Plus} size="sm" onClick={() => setRecordModal({ open: true, record: null })}>Add observation</Button>
              </div>

              {pointRecords.length >= 2 ? (
                <div className="mt-5 rounded-2xl border border-coffee-200/70 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <p className="font-display text-sm font-semibold text-coffee">Plant height over time</p>
                      <ChartLegend items={[{ label: 'Plant height (cm)', color: '#5F6C3F' }]} />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone="neutral" size="sm">Latest {num(heights[0], 1)} cm</Badge>
                      {growthDelta != null && (
                        <Badge tone={growthDelta >= 0 ? 'moss' : 'clay'} size="sm" dot>{growthDelta >= 0 ? '+' : '−'}{num(Math.abs(growthDelta), 1)} cm since first log</Badge>
                      )}
                    </div>
                  </div>
                  <GrowthChart series={data.growth_series || []} height={230} />
                </div>
              ) : (
                <div className="mt-5 rounded-2xl border border-dashed border-coffee-300/70 bg-white/60 p-4 text-xs leading-relaxed text-ink-soft">
                  Log plant height at least twice to see a growth curve here. Consistent measurements every 7–10 days tell you far more than a single reading.
                </div>
              )}
            </div>

            <div className="p-5 sm:p-6">
              {records.length === 0 ? (
                <EmptyState
                  compact
                  icon={NotebookPen}
                  title="No field observations yet"
                  message="Log your first observation — plant height, irrigation, anything you noticed. Regular notes build the field-activity score and a season history you can look back on."
                  action={<Button size="sm" icon={Plus} onClick={() => setRecordModal({ open: true, record: null })}>Log first observation</Button>}
                />
              ) : (
                <ol className="space-y-3">
                  {records.map((r, i) => (
                    <li key={r.id} className="rounded-2xl border border-coffee-200/70 bg-cream-50/60 p-4 sm:p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          <span className={`mt-0.5 flex h-9 w-9 shrink-0 flex-col items-center justify-center rounded-xl border text-[10px] font-semibold leading-none ${i === 0 ? 'border-coffee-300 bg-white text-coffee' : 'border-coffee-200 bg-white/70 text-ink-soft'}`}>
                            <span className="text-[13px] tabular-nums">{dateShort(r.recorded_at, { year: false }).split(' ')[0]}</span>
                            <span className="mt-0.5 uppercase tracking-wide">{dateShort(r.recorded_at, { year: false }).split(' ')[1]}</span>
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-display text-[14.5px] font-semibold text-coffee">{dateShort(r.recorded_at)}</p>
                              {i === 0 && <Badge tone="coffee" size="sm">Latest</Badge>}
                              {r.stage && <Badge tone="neutral" size="sm">{r.stage}</Badge>}
                              {r.irrigation_done && <Badge tone="moss" size="sm" icon={Droplets}>Irrigated</Badge>}
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-ink-soft">
                              {r.plant_height_cm != null && <span className="inline-flex items-center gap-1"><Ruler className="h-3.5 w-3.5" aria-hidden="true" />Plant height <span className="font-medium text-coffee">{num(r.plant_height_cm, 1)} cm</span></span>}
                              {r.fertilizer_applied && <span className="inline-flex items-center gap-1"><FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />{r.fertilizer_applied}</span>}
                              <span className="text-ink-muted">Logged {dateShort(r.created_at)}</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button type="button" onClick={() => setRecordModal({ open: true, record: r })} aria-label={`Edit observation from ${dateShort(r.recorded_at)}`} title="Edit observation" className="rounded-full p-2 text-ink-soft transition hover:bg-white hover:text-coffee">
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button type="button" onClick={() => setToDeleteRecord(r)} aria-label={`Delete observation from ${dateShort(r.recorded_at)}`} title="Delete observation" className="rounded-full p-2 text-ink-muted transition hover:bg-clay-50 hover:text-clay-700">
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {(r.pest_observation || r.disease_symptoms || r.notes) && (
                        <div className="mt-3.5 grid gap-2.5 sm:pl-12">
                          {r.pest_observation && (
                            <div className="rounded-xl border border-ochre/25 bg-ochre-50/60 px-3.5 py-2.5">
                              <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ochre-700">Pest observation</p>
                              <p className="mt-1 text-[13px] leading-relaxed text-ink">{r.pest_observation}</p>
                            </div>
                          )}
                          {r.disease_symptoms && (
                            <div className="rounded-xl border border-clay/20 bg-clay-50/60 px-3.5 py-2.5">
                              <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-clay-700">Disease symptoms</p>
                              <p className="mt-1 text-[13px] leading-relaxed text-ink">{r.disease_symptoms}</p>
                            </div>
                          )}
                          {r.notes && (
                            <div className="rounded-xl border border-coffee-200/70 bg-white/80 px-3.5 py-2.5">
                              <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Field notes</p>
                              <p className="mt-1 text-[13px] leading-relaxed text-ink">{r.notes}</p>
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              )}
              {records.length > 0 && (
                <p className="mt-4 text-xs leading-relaxed text-ink-soft">
                  Observations are your own field records. For help reading symptoms, compare them in the <Link to="/threats" className="font-medium text-coffee underline decoration-coffee-300 underline-offset-2">threat library</Link> or ask the <Link to="/chat" className="font-medium text-coffee underline decoration-coffee-300 underline-offset-2">farming assistant</Link>.
                </p>
              )}
            </div>
          </Card>

          {/* Tasks */}
          <Card tone="white" padded={false} className="overflow-hidden">
            <div className="border-b border-coffee-200/70 bg-cream-50/70 p-5 sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="eyebrow">Stage-wise tasks</p>
                  <h2 className="mt-1 font-display text-xl font-semibold text-coffee">Tasks for {crop.name}</h2>
                  <p className="mt-1 text-sm text-ink-soft">Generated from the cultivation guide for your sowing date, plus any tasks you add.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button icon={Plus} size="sm" onClick={() => setTaskModal(true)}>Add task</Button>
                  <Button variant="outline" size="sm" icon={RefreshCw} onClick={syncCalendar} loading={syncing}>Refresh from guide</Button>
                </div>
              </div>
              <div className="mt-4">
                <Segmented options={taskTabs} value={taskFilter} onChange={setTaskFilter} size="sm" />
              </div>
            </div>

            <div className="p-5 sm:p-6">
              {visibleTasks.length === 0 ? (
                <EmptyState
                  compact
                  icon={ListChecks}
                  title={taskFilter === 'completed' ? 'No completed tasks yet' : taskFilter === 'pending' ? 'Nothing pending — well done' : 'No tasks yet'}
                  message={taskFilter === 'completed'
                    ? 'Tick off a task as you finish it and it will appear here with the date it was completed.'
                    : taskFilter === 'pending'
                      ? 'Every task in your calendar is complete. Check the guide for upcoming stage work or refresh the calendar from the guide.'
                      : 'Add a task or refresh the calendar from the crop guide.'}
                  action={<Button size="sm" variant="outline" icon={RefreshCw} onClick={syncCalendar} loading={syncing}>Refresh from guide</Button>}
                />
              ) : (
                <ul className="space-y-2.5">
                  {visibleTasks.map((t) => (
                    <TaskRow
                      key={t.id}
                      task={t}
                      busy={busyTask === t.id}
                      onToggle={toggleTask}
                      onDelete={setToDeleteTask}
                      highlight={t.status === 'pending' && t.urgency === 'overdue'}
                    />
                  ))}
                </ul>
              )}
              <p className="mt-4 text-xs leading-relaxed text-ink-soft">
                Refreshing from the guide re-reads the crop's stage plan and adds any missing tasks for the current sowing date. Completed and manual tasks are kept.
              </p>
            </div>
          </Card>
        </div>

        {/* RIGHT */}
        <aside className="space-y-5 lg:sticky lg:top-24">
          <Card tone="beige">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Growth stages</p>
                <h2 className="mt-1 font-display text-lg font-semibold text-coffee">Where the crop is now</h2>
              </div>
              <Badge tone="coffee" size="sm">{Math.min(stages.length, Math.max(0, (data.stage_progress?.stage_index ?? 0) + 1))} of {stages.length || '—'}</Badge>
            </div>
            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-ink-soft">
                <span>Progress through {currentStageName || 'current stage'}</span>
                <span className="tabular-nums">{data.stage_progress?.progress_pct ?? 0}%</span>
              </div>
              <ProgressBar value={data.stage_progress?.progress_pct ?? 0} tone="coffee" />
              <p className="mt-1.5 text-[11px] text-ink-soft">
                {data.stage ? `Stage window: day ${data.stage.start_day}–${data.stage.end_day} after sowing · Today is day ${data.days_after_sowing}` : 'Stage window not set'}
              </p>
            </div>
            <div className="mt-5 border-t border-coffee-200/70 pt-5">
              {stages.length > 0
                ? <StageTracker stages={stages} currentIndex={data.stage_progress?.stage_index ?? -1} daysAfterSowing={data.days_after_sowing} />
                : <p className="text-sm text-ink-soft">No growth stages recorded for this crop.</p>}
            </div>
          </Card>

          <Card tone="beige">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Practice indicator</p>
                <h2 className="mt-1 font-display text-lg font-semibold text-coffee">Field activity score</h2>
              </div>
              <Badge tone={tone.tone} size="sm" dot>{fa?.label || 'No score'}</Badge>
            </div>

            <div className="mt-4 flex items-center gap-4">
              <ScoreRing value={fa?.score ?? 0} max={100} size={92} stroke={8} tone={tone.hex} label={fa?.score ?? '—'} sublabel="of 100" />
              <div className="min-w-0">
                <p className="font-display text-lg font-semibold leading-tight text-coffee">{fa?.label || 'No score yet'}</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                  {num(fa?.earned_points, 1)} of {fa?.max_points ?? 100} points earned. This is a practice-tracking indicator, <span className="font-medium text-coffee">not a yield prediction</span>.
                </p>
              </div>
            </div>

            <ul className="mt-5 space-y-3.5 border-t border-coffee-200/70 pt-4">
              {(fa?.components || []).map((c) => (
                <li key={c.key}>
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-coffee">{c.label}</span>
                    <span className="shrink-0 tabular-nums text-ink-soft">{num(c.earned_points, 1)} / {c.max_points}</span>
                  </div>
                  <ProgressBar value={c.earned_points} max={c.max_points} className="mt-1.5" tone={c.ratio >= 0.75 ? 'moss' : c.ratio >= 0.45 ? 'ochre' : 'clay'} />
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-soft">{c.detail}</p>
                </li>
              ))}
            </ul>

            {fa?.methodology && (
              <details className="mt-4 rounded-xl border border-coffee-200/70 bg-white/60 px-3.5 py-2.5 text-xs text-ink-soft">
                <summary className="cursor-pointer font-medium text-coffee">How this score is calculated</summary>
                <p className="mt-2 leading-relaxed">{fa.methodology}</p>
              </details>
            )}
          </Card>

          <Card tone="white">
            <p className="eyebrow">Next steps</p>
            <h2 className="mt-1 font-display text-lg font-semibold text-coffee">For this crop</h2>
            <div className="mt-3.5 grid gap-2">
              <Button to={`/guide/${crop.id}`} variant="outline" size="sm" icon={BookOpen} className="justify-start">Open cultivation guide</Button>
              <Button to={`/threats`} variant="outline" size="sm" icon={ShieldAlert} className="justify-start">Check crop threats</Button>
              <Button to="/weather" variant="outline" size="sm" icon={CloudSun} className="justify-start">Weather advisories</Button>
              <Button to={`/market?commodity=${encodeURIComponent(crop.commodity || '')}`} variant="outline" size="sm" icon={Leaf} className="justify-start">Watch market prices</Button>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-ink-soft">
              Stage names, windows and tasks follow the crop guide and are a planning aid. Judge field operations by what the crop and soil actually show.
            </p>
          </Card>
        </aside>
      </div>

      <RecordFormModal
        open={recordModal.open}
        onClose={() => setRecordModal({ open: false, record: null })}
        cropId={crop.id}
        record={recordModal.record}
        stageNames={stageNames}
        defaultStage={currentStageName}
        onSaved={(rec, message) => {
          toast.success(message || 'Field observation saved.');
          reload();
        }}
      />

      <TaskFormModal
        open={taskModal}
        onClose={() => setTaskModal(false)}
        crops={[crop]}
        defaultCropId={crop.id}
        onCreated={(task, message) => {
          toast.success(message || 'Task added to your calendar.');
          reload();
        }}
      />

      <ConfirmDialog
        open={Boolean(toDeleteTask || toDeleteRecord)}
        onClose={() => { if (!deleting) { setToDeleteTask(null); setToDeleteRecord(null); } }}
        onConfirm={confirmDelete}
        loading={deleting}
        title={toDeleteTask ? 'Delete this task?' : 'Delete this field observation?'}
        message={toDeleteTask
          ? `“${toDeleteTask.title}” will be removed from this crop's calendar.${toDeleteTask.is_auto ? ' Guide-generated tasks can be restored with “Refresh from guide”.' : ' This cannot be undone.'}`
          : `The observation from ${toDeleteRecord ? dateShort(toDeleteRecord.recorded_at) : ''} will be permanently removed from the growth history and field-activity score. This cannot be undone.`}
        confirmLabel={toDeleteTask ? 'Delete task' : 'Delete observation'}
      />
    </div>
  );
}
