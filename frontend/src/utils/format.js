// Shared formatting helpers — Indian numbering, rupee amounts, dates and tone maps.

export function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

export function num(value, digits = 1, fallback = '—') {
  if (!isNum(value)) return fallback;
  return new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(value);
}

/** Rupee amount: whole rupees by default, paise when asked. */
export function inr(value, { decimals = 0, compact = false } = {}) {
  if (!isNum(value)) return '—';
  const abs = Math.abs(value);
  if (compact && abs >= 10000000) return `${value < 0 ? '−' : ''}₹${num(abs / 10000000, 2)} Cr`;
  if (compact && abs >= 100000) return `${value < 0 ? '−' : ''}₹${num(abs / 100000, 2)} L`;
  // Indian digit grouping without Intl currency symbol quirks
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: decimals,
    minimumFractionDigits: 0,
  }).format(Math.abs(value));
  return `${value < 0 ? '−' : ''}₹${formatted}`;
}

export function pct(value, digits = 1, signed = true) {
  if (!isNum(value)) return '—';
  const sign = signed && value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${num(Math.abs(value), digits)}%`;
}

export function signed(value, digits = 1) {
  if (!isNum(value)) return '—';
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${num(Math.abs(value), digits)}`;
}

export function titleCase(str = '') {
  return String(str)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Parse an ISO date/date-time into a local Date without UTC shifting date-only strings. */
export function parseDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  const s = String(value);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0));
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function dateShort(value, { year = true } = {}) {
  const d = parseDate(value);
  if (!d) return '—';
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year ? ` ${d.getFullYear()}` : ''}`;
}

export function dateWithDay(value) {
  const d = parseDate(value);
  if (!d) return '—';
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export function dateTime(value) {
  const d = parseDate(value);
  if (!d) return '—';
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${time}`;
}

export function timeShort(value) {
  const d = parseDate(value);
  if (!d) return '—';
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
}

export function relativeTime(value) {
  const d = parseDate(value);
  if (!d) return '—';
  const diff = Date.now() - d.getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const hrs = Math.round(min / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.round(hrs / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return dateShort(d);
}

/** Today's date in local time as YYYY-MM-DD (for date inputs / max attributes). */
export function todayISO() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function isoDaysAgo(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function daysUntil(dateStr) {
  const d = parseDate(dateStr);
  if (!d) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / 86400000);
}

/** Map a backend trend tone ('up' | 'down' | 'neutral') to badge tone. */
export function trendBadgeTone(tone) {
  if (tone === 'up') return 'moss';
  if (tone === 'down') return 'clay';
  return 'neutral';
}

/** Map risk labels ('High' | 'Medium' | 'Low' | 'Critical' | 'Moderate') to badge tone. */
export function riskTone(level) {
  const l = String(level || '').toLowerCase();
  if (l.includes('critical') || l.includes('high')) return 'clay';
  if (l.includes('medium') || l.includes('moderate')) return 'ochre';
  if (l.includes('low')) return 'moss';
  return 'neutral';
}

export function severityTone(sev) {
  const s = String(sev || '').toLowerCase();
  if (s === 'critical' || s === 'danger' || s === 'high') return 'clay';
  if (s === 'warning' || s === 'medium') return 'ochre';
  if (s === 'success' || s === 'low') return 'moss';
  return 'neutral';
}

export function labelOf(key, options = [], fallback = '') {
  const found = options.find((o) => o.key === key || o.value === key);
  return found ? found.label : fallback || titleCase(String(key || ''));
}

/** Split a plain-text guide section into paragraphs (keeps line breaks tidy). */
export function paragraphs(text) {
  if (!text) return [];
  return String(text)
    .split(/\n{2,}|\r\n\r\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);
}

export const SOIL_OPTIONS = [
  { value: 'loamy', label: 'Loamy' },
  { value: 'sandy_loam', label: 'Sandy loam' },
  { value: 'clay_loam', label: 'Clay loam' },
  { value: 'clay', label: 'Clay' },
  { value: 'sandy', label: 'Sandy' },
  { value: 'black', label: 'Black (regur)' },
  { value: 'red', label: 'Red' },
  { value: 'alluvial', label: 'Alluvial' },
  { value: 'silt', label: 'Silt' },
];

export const WATER_OPTIONS = [
  { value: 'abundant', label: 'Abundant (assured irrigation)' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'limited', label: 'Limited' },
  { value: 'rainfed', label: 'Rainfed only' },
];

export const IRRIGATION_OPTIONS = [
  { value: 'drip', label: 'Drip' },
  { value: 'sprinkler', label: 'Sprinkler' },
  { value: 'flood', label: 'Flood / canal' },
  { value: 'furrow', label: 'Furrow' },
  { value: 'rainfed', label: 'Rainfed (no irrigation)' },
];

export const SEASON_OPTIONS = [
  { key: 'kharif', label: 'Kharif (Monsoon)' },
  { key: 'rabi', label: 'Rabi (Winter)' },
  { key: 'zaid', label: 'Zaid / Summer' },
];

export const TASK_CATEGORY_OPTIONS = [
  { value: 'general', label: 'General' },
  { value: 'land_preparation', label: 'Land preparation' },
  { value: 'sowing', label: 'Sowing' },
  { value: 'irrigation', label: 'Irrigation' },
  { value: 'nutrient', label: 'Nutrient' },
  { value: 'weed', label: 'Weed' },
  { value: 'pest', label: 'Pest' },
  { value: 'weather', label: 'Weather' },
  { value: 'harvest', label: 'Harvest' },
  { value: 'marketing', label: 'Marketing' },
  { value: 'labour', label: 'Labour' },
];

export const EXPENSE_CATEGORY_OPTIONS = [
  'Seeds', 'Fertiliser', 'Pesticide-free inputs / bio-inputs', 'Labour', 'Irrigation', 'Land preparation',
  'Harvesting', 'Transport', 'Machinery', 'Other',
].map((c) => ({ value: c, label: c }));

export const ALERT_TYPE_OPTIONS = [
  { key: 'target_above', label: 'Price rises to or above a target' },
  { key: 'target_below', label: 'Price falls to or below a target' },
  { key: 'pct_increase', label: 'Single-day price increase of at least X%' },
  { key: 'pct_decrease', label: 'Single-day price decrease of at least X%' },
  { key: 'nearby_opportunity', label: 'A market offers at least X% above the average price' },
  { key: 'new_data', label: 'New price data arrives for this commodity' },
];
