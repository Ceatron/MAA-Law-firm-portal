import {
  Advocate,
  Client,
  DeadlineItem,
  FeeNote,
  LegalMatter,
  PaymentRecord,
  TaskItem,
  TimeEntry,
} from '../types';
import {
  canUserViewAll,
  isDeadlineVisibleToUser,
  isMatterVisibleToUser,
  namesMatch,
} from './visibilityRules';

export type DateRangePreset =
  | 'this_month'
  | 'last_month'
  | 'this_quarter'
  | 'this_year'
  | 'custom';

export type ReportId =
  | 'fees_billed_vs_collected'
  | 'aged_receivables'
  | 'matter_status_overview'
  | 'upcoming_court_dates'
  | 'unbilled_time_wip';

export type UpcomingHorizonDays = 7 | 14 | 30;

export type AgingBucketKey = 'current' | '1_30' | '31_60' | '61_90' | '90_plus';

export const MATTER_STATUS_ACTIVE_PREFIX = '__active_prefix__';

export type AgingBucketFilter = 'all' | 'overdue' | AgingBucketKey;

export type UpcomingUrgencyFilter =
  | 'all'
  | 'overdue'
  | 'within_48h'
  | 'urgent'
  | 'upcoming_later';

export interface FeesBilledFilters {
  clientName?: string;
  invoiceStatus?: string;
  paymentMethod?: string;
}

export interface AgedReceivablesFilters {
  clientName?: string;
  bucket?: AgingBucketFilter;
  invoiceStatus?: string;
}

export interface MatterStatusFilters {
  status?: string;
  practiceArea?: string;
  priority?: string;
  clientName?: string;
}

export interface UpcomingCourtDatesFilters {
  urgency?: UpcomingUrgencyFilter;
  eventType?: string;
  priority?: string;
  clientName?: string;
}

export interface UnbilledTimeWipFilters {
  matterKey?: string;
  clientName?: string;
  activityType?: string;
}

export interface ResolvedDateRange {
  preset: DateRangePreset;
  start: Date;
  end: Date;
  startStr: string;
  endStr: string;
  label: string;
}

export interface ScopedReportData {
  canViewAll: boolean;
  matters: LegalMatter[];
  clients: Client[];
  tasks: TaskItem[];
  deadlines: DeadlineItem[];
  feeNotes: FeeNote[];
  payments: PaymentRecord[];
  timeEntries: TimeEntry[];
}

export interface MonthlyBillingRow {
  monthKey: string;
  label: string;
  billed: number;
  collected: number;
  difference: number;
}

export interface FeesBilledVsCollectedReport {
  months: MonthlyBillingRow[];
  totalBilled: number;
  totalCollected: number;
  collectionRate: number;
  outstanding: number;
  netDifference: number;
  invoiceCount: number;
  paymentCount: number;
  hasData: boolean;
}

export interface AgingBucketSummary {
  key: AgingBucketKey;
  label: string;
  amount: number;
  count: number;
  color: string;
}

export interface AgedInvoiceRow {
  id: string;
  invoiceNumber: string;
  clientName: string;
  matterRef: string;
  matterTitle: string;
  dateIssued: string;
  dueDate: string;
  dueDateISO: string;
  daysOverdue: number;
  bucket: AgingBucketKey;
  bucketLabel: string;
  totalKES: number;
  balanceKES: number;
}

export interface AgedClientGroup {
  clientKey: string;
  clientName: string;
  invoiceCount: number;
  totalBalance: number;
  maxDaysOverdue: number;
  bucketTotals: Record<AgingBucketKey, number>;
  invoices: AgedInvoiceRow[];
}

export interface AgedReceivablesReport {
  asOfDate: Date;
  asOfLabel: string;
  totalOutstanding: number;
  invoiceCount: number;
  clientCount: number;
  buckets: AgingBucketSummary[];
  clients: AgedClientGroup[];
  hasData: boolean;
}

export interface CategoryCountItem {
  key: string;
  label: string;
  count: number;
  color: string;
}

export interface MatterOverviewRow {
  id: string;
  referenceNumber: string;
  title: string;
  clientName: string;
  practiceArea: string;
  advocateName: string;
  status: string;
  priority: string;
  nextCourtDate: string;
  nextCourtDateISO: string;
  openedInPeriod: boolean;
}

export interface MatterStatusOverviewReport {
  totalMatters: number;
  totalActive: number;
  inCourt: number;
  newThisPeriod: number;
  closedOrArchivedThisPeriod: number;
  byStatus: CategoryCountItem[];
  byPracticeArea: CategoryCountItem[];
  byPriority: CategoryCountItem[];
  byAdvocate: CategoryCountItem[];
  rows: MatterOverviewRow[];
  hasData: boolean;
}

export interface UpcomingEventRow {
  id: string;
  source: 'matter' | 'deadline';
  dateISO: string;
  dateDisplay: string;
  timeDisplay: string;
  timestamp: number;
  daysFromToday: number;
  isOverdue: boolean;
  isDueWithin48Hours: boolean;
  type: string;
  isCourtDate: boolean;
  matterId: string;
  matterRef: string;
  matterTitle: string;
  clientName: string;
  advocateName: string;
  purpose: string;
  courtLocation: string;
  priority: string;
}

export interface UpcomingCourtDatesReport {
  horizonDays: UpcomingHorizonDays;
  total: number;
  overdueCount: number;
  dueWithin48HoursCount: number;
  courtDatesCount: number;
  chartBuckets: CategoryCountItem[];
  rows: UpcomingEventRow[];
  hasData: boolean;
}

export interface WipMatterRow {
  matterKey: string;
  matterId: string;
  matterRef: string;
  matterTitle: string;
  chartLabel: string;
  clientName: string;
  advocates: string[];
  advocateSummary: string;
  hours: number;
  valueKES: number;
  entryCount: number;
  oldestEntryDate: string;
  oldestEntryISO: string;
}

export interface WipAdvocateRow {
  advocateKey: string;
  advocateName: string;
  mattersCount: number;
  hours: number;
  valueKES: number;
  entryCount: number;
  oldestEntryDate: string;
  oldestEntryISO: string;
}

export interface WipMatterAdvocateRow {
  key: string;
  matterId: string;
  matterRef: string;
  matterTitle: string;
  advocateName: string;
  hours: number;
  valueKES: number;
  entryCount: number;
  oldestEntryDate: string;
  oldestEntryISO: string;
}

export interface UnbilledTimeWipReport {
  totalHours: number;
  totalValueKES: number;
  mattersWithWipCount: number;
  entriesCount: number;
  byMatter: WipMatterRow[];
  top10Matters: WipMatterRow[];
  byAdvocate: WipAdvocateRow[];
  byMatterAndAdvocate: WipMatterAdvocateRow[];
  hasData: boolean;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const STATUS_COLORS: Record<string, string> = {
  'Active - In Court': '#0b1f2d',
  'Filing Pending': '#d97706',
  Interlocutory: '#0070ba',
  'Settlement Negotiation': '#0d9488',
  Completed: '#16a34a',
  Archived: '#64748b',
};

const STATUS_ORDER = [
  'Active - In Court',
  'Filing Pending',
  'Interlocutory',
  'Settlement Negotiation',
  'Completed',
  'Archived',
];

const PRIORITY_COLORS: Record<string, string> = {
  High: '#dc2626',
  Medium: '#d97706',
  Low: '#0d9488',
};

const PRIORITY_ORDER = ['High', 'Medium', 'Low'];

const PRACTICE_AREA_PALETTE = [
  '#0b1f2d',
  '#0070ba',
  '#d97706',
  '#0d9488',
  '#475569',
  '#2563eb',
  '#b45309',
  '#0f766e',
];

export const AGING_BUCKET_META: ReadonlyArray<{
  key: AgingBucketKey;
  label: string;
  color: string;
}> = [
  { key: 'current', label: 'Current', color: '#0d9488' },
  { key: '1_30', label: '1-30 days', color: '#0070ba' },
  { key: '31_60', label: '31-60 days', color: '#d97706' },
  { key: '61_90', label: '61-90 days', color: '#ea580c' },
  { key: '90_plus', label: '90+ days', color: '#dc2626' },
];

const AGING_LABEL_BY_KEY: Record<AgingBucketKey, string> = {
  current: 'Current',
  '1_30': '1-30 days',
  '31_60': '31-60 days',
  '61_90': '61-90 days',
  '90_plus': '90+ days',
};

const MAX_MONTH_BUCKETS = 60;

export function safeNum(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value === 'string') {
    const cleaned = value.replace(/,/g, '').trim();
    if (!cleaned) return 0;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function getField<T = unknown>(obj: unknown, camel: string, snake?: string): T | undefined {
  if (!obj || typeof obj !== 'object') return undefined;
  const record = obj as Record<string, unknown>;
  if (record[camel] !== undefined && record[camel] !== null) {
    return record[camel] as T;
  }
  if (snake && record[snake] !== undefined && record[snake] !== null) {
    return record[snake] as T;
  }
  return undefined;
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeKey(value: unknown): string {
  return normalizeText(value).toLowerCase().replace(/\s+/g, ' ');
}

function pad2(n: number): string {
  return String(Math.trunc(n)).padStart(2, '0');
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

export function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

export function diffCalendarDays(later: Date, earlier: Date): number {
  const laterUtc = Date.UTC(later.getFullYear(), later.getMonth(), later.getDate());
  const earlierUtc = Date.UTC(earlier.getFullYear(), earlier.getMonth(), earlier.getDate());
  return Math.round((laterUtc - earlierUtc) / 86_400_000);
}

export function parseReportDate(value?: string | Date | null): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? new Date(value.getTime()) : null;
  }
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === 'tbd' || lower === 'n/a' || lower === 'pending' || lower === 'none' || lower === '-') {
    return null;
  }

  // Pure YYYY-MM-DD: parse as local midnight to prevent UTC timezone shifts
  const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoDateOnly) {
    const year = Number(isoDateOnly[1]);
    const month = Number(isoDateOnly[2]);
    const day = Number(isoDateOnly[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const candidate = new Date(year, month - 1, day, 0, 0, 0, 0);
    if (
      candidate.getFullYear() === year &&
      candidate.getMonth() === month - 1 &&
      candidate.getDate() === day
    ) {
      return candidate;
    }
    return null;
  }

  // DD/MM/YYYY format occasionally entered in Kenya
  const slashDate = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (slashDate) {
    const first = Number(slashDate[1]);
    const second = Number(slashDate[2]);
    const year = Number(slashDate[3]);
    const day = first > 12 ? first : second > 12 ? second : first;
    const month = first > 12 ? second : second > 12 ? first : second;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const candidate = new Date(year, month - 1, day, 0, 0, 0, 0);
      if (candidate.getFullYear() === year && candidate.getMonth() === month - 1) {
        return candidate;
      }
    }
    return null;
  }

  const parsed = new Date(trimmed);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function parseTimeOnDate(baseDate: Date, timeStr?: string | null): { date: Date; hasTime: boolean } {
  const trimmed = normalizeText(timeStr);
  if (!trimmed) {
    return { date: startOfDay(baseDate), hasTime: false };
  }
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(trimmed);
  if (!match) {
    return { date: startOfDay(baseDate), hasTime: false };
  }
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[4]?.toLowerCase();
  if (meridiem === 'pm' && hours < 12) hours += 12;
  if (meridiem === 'am' && hours === 12) hours = 0;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return { date: startOfDay(baseDate), hasTime: false };
  }
  return {
    date: new Date(
      baseDate.getFullYear(),
      baseDate.getMonth(),
      baseDate.getDate(),
      hours,
      minutes,
      0,
      0
    ),
    hasTime: true,
  };
}

export function formatISODate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function formatDisplayDate(value?: string | Date | null): string {
  const parsed = parseReportDate(value);
  if (!parsed) return '-';
  return `${pad2(parsed.getDate())} ${MONTH_SHORT[parsed.getMonth()]} ${parsed.getFullYear()}`;
}

export function formatKES(amount: unknown): string {
  const n = safeNum(amount);
  const rounded = Math.round(n * 100) / 100;
  const hasCents = Math.abs(rounded % 1) > 0.004;
  const formatted = Math.abs(rounded).toLocaleString('en-KE', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  });
  return rounded < 0 ? `-KES ${formatted}` : `KES ${formatted}`;
}

export function formatCompactKES(amount: unknown): string {
  const n = safeNum(amount);
  const abs = Math.abs(n);
  const prefix = n < 0 ? '-KES ' : 'KES ';
  if (abs >= 1_000_000_000) {
    return `${prefix}${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  }
  if (abs >= 1_000_000) {
    return `${prefix}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (abs >= 1_000) {
    return `${prefix}${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1).replace(/\.0$/, '')}k`;
  }
  return `${prefix}${Math.round(abs).toLocaleString('en-KE')}`;
}

export function formatHours(hours: unknown): string {
  const n = safeNum(hours);
  return `${n.toLocaleString('en-KE', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  })} hrs`;
}

export function formatPercent(percent: unknown): string {
  const n = safeNum(percent);
  return `${n.toLocaleString('en-KE', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  })}%`;
}

export function resolveDateRange(
  preset: DateRangePreset,
  customStart?: string,
  customEnd?: string,
  now: Date = new Date()
): ResolvedDateRange {
  const year = now.getFullYear();
  const month = now.getMonth();

  let start: Date;
  let end: Date;

  switch (preset) {
    case 'this_month':
      start = startOfDay(new Date(year, month, 1));
      end = endOfDay(new Date(year, month + 1, 0));
      break;
    case 'last_month':
      start = startOfDay(new Date(year, month - 1, 1));
      end = endOfDay(new Date(year, month, 0));
      break;
    case 'this_quarter': {
      const quarterStartMonth = Math.floor(month / 3) * 3;
      start = startOfDay(new Date(year, quarterStartMonth, 1));
      end = endOfDay(new Date(year, quarterStartMonth + 3, 0));
      break;
    }
    case 'custom': {
      const parsedStart = parseReportDate(customStart);
      const parsedEnd = parseReportDate(customEnd);
      const fallbackStart = new Date(year, month, 1);
      const fallbackEnd = new Date(year, month + 1, 0);
      const rawStart = parsedStart ?? parsedEnd ?? fallbackStart;
      const rawEnd = parsedEnd ?? parsedStart ?? fallbackEnd;
      if (rawStart.getTime() <= rawEnd.getTime()) {
        start = startOfDay(rawStart);
        end = endOfDay(rawEnd);
      } else {
        start = startOfDay(rawEnd);
        end = endOfDay(rawStart);
      }
      break;
    }
    case 'this_year':
    default:
      start = startOfDay(new Date(year, 0, 1));
      end = endOfDay(new Date(year, 11, 31));
      break;
  }

  return {
    preset,
    start,
    end,
    startStr: formatISODate(start),
    endStr: formatISODate(end),
    label: `${formatDisplayDate(start)} - ${formatDisplayDate(end)}`,
  };
}

function isDateWithinRange(date: Date, start: Date, end: Date): boolean {
  const ts = date.getTime();
  return ts >= start.getTime() && ts <= end.getTime();
}

export function isVoidedPayment(payment: PaymentRecord): boolean {
  const rawStatus = normalizeKey(getField<string>(payment, 'status', 'status'));
  if (
    rawStatus === 'void' ||
    rawStatus === 'voided' ||
    rawStatus === 'cancelled' ||
    rawStatus === 'canceled'
  ) {
    return true;
  }
  return Boolean(getField<boolean>(payment, 'isVoid', 'is_void'));
}

export function isCancelledOrVoidedFeeNote(note: FeeNote): boolean {
  const rawStatus = normalizeKey(getField<string>(note, 'status', 'status'));
  if (
    rawStatus === 'cancelled' ||
    rawStatus === 'canceled' ||
    rawStatus === 'void' ||
    rawStatus === 'voided'
  ) {
    return true;
  }
  return Boolean(
    getField<boolean>(note, 'isVoid', 'is_void') ||
      getField<boolean>(note, 'isCancelled', 'is_cancelled')
  );
}

function isPaidFeeNote(note: FeeNote): boolean {
  return normalizeKey(getField<string>(note, 'status', 'status')) === 'paid';
}

function isClosedOrArchivedMatter(matter: LegalMatter): boolean {
  const status = normalizeKey(matter.status);
  return status === 'completed' || status === 'archived';
}

function getFeeNoteTotal(note: FeeNote): number {
  const total = getField<unknown>(note, 'totalKES', 'total_kes');
  if (total !== undefined) return Math.max(0, safeNum(total));
  return Math.max(0, safeNum(getField<unknown>(note, 'amountKES', 'amount_kes')));
}

function getFeeNoteBalance(note: FeeNote): number {
  const explicitBalance = getField<unknown>(note, 'balanceKES', 'balance_kes');
  if (explicitBalance !== undefined && explicitBalance !== '') {
    return Math.max(0, safeNum(explicitBalance));
  }
  const total = getFeeNoteTotal(note);
  const paid = safeNum(getField<unknown>(note, 'amountPaidKES', 'amount_paid_kes'));
  return Math.max(0, total - paid);
}

interface MatterLookupIndex {
  byId: Map<string, LegalMatter>;
  byRef: Map<string, LegalMatter>;
  byTitle: Map<string, LegalMatter>;
}

function buildMatterIndex(matters: ReadonlyArray<LegalMatter>): MatterLookupIndex {
  const byId = new Map<string, LegalMatter>();
  const byRef = new Map<string, LegalMatter>();
  const byTitle = new Map<string, LegalMatter>();
  for (const m of matters) {
    if (!m) continue;
    if (m.id) byId.set(m.id, m);
    const refKey = normalizeKey(m.referenceNumber);
    if (refKey && !byRef.has(refKey)) byRef.set(refKey, m);
    const titleKey = normalizeKey(m.title);
    if (titleKey && !byTitle.has(titleKey)) byTitle.set(titleKey, m);
  }
  return { byId, byRef, byTitle };
}

function findMatterForRef(
  index: MatterLookupIndex,
  ref: { matterId?: string; matterRef?: string; matterTitle?: string }
): LegalMatter | undefined {
  if (ref.matterId) {
    const byId = index.byId.get(ref.matterId);
    if (byId) return byId;
  }
  const refKey = normalizeKey(ref.matterRef);
  if (refKey) {
    const byRef = index.byRef.get(refKey);
    if (byRef) return byRef;
  }
  const titleKey = normalizeKey(ref.matterTitle);
  if (titleKey) {
    const byTitle = index.byTitle.get(titleKey);
    if (byTitle) return byTitle;
  }
  return undefined;
}

function matterMatchesAdvocate(
  matter: LegalMatter | undefined,
  selectedAdvocate?: Advocate | null
): boolean {
  if (!selectedAdvocate) return true;
  if (!matter) return false;
  if (matter.responsibleAdvocateId && matter.responsibleAdvocateId === selectedAdvocate.id) {
    return true;
  }
  return namesMatch(matter.responsibleAdvocateName, selectedAdvocate.name);
}

export function scopeReportData(params: {
  matters: ReadonlyArray<LegalMatter>;
  clients: ReadonlyArray<Client>;
  tasks: ReadonlyArray<TaskItem>;
  deadlines: ReadonlyArray<DeadlineItem>;
  feeNotes: ReadonlyArray<FeeNote>;
  payments: ReadonlyArray<PaymentRecord>;
  timeEntries: ReadonlyArray<TimeEntry>;
  currentAdvocate?: Advocate | null;
}): ScopedReportData {
  const matters = Array.isArray(params.matters) ? params.matters : [];
  const clients = Array.isArray(params.clients) ? params.clients : [];
  const tasks = Array.isArray(params.tasks) ? params.tasks : [];
  const deadlines = Array.isArray(params.deadlines) ? params.deadlines : [];
  const feeNotes = Array.isArray(params.feeNotes) ? params.feeNotes : [];
  const payments = Array.isArray(params.payments) ? params.payments : [];
  const timeEntries = Array.isArray(params.timeEntries) ? params.timeEntries : [];
  const adv = params.currentAdvocate ?? null;

  const canViewAll = canUserViewAll(adv);
  if (canViewAll) {
    return {
      canViewAll: true,
      matters: [...matters],
      clients: [...clients],
      tasks: [...tasks],
      deadlines: [...deadlines],
      feeNotes: [...feeNotes],
      payments: [...payments],
      timeEntries: [...timeEntries],
    };
  }

  if (!adv) {
    return {
      canViewAll: false,
      matters: [],
      clients: [],
      tasks: [],
      deadlines: [],
      feeNotes: [],
      payments: [],
      timeEntries: [],
    };
  }

  const taskList = [...tasks];
  const visibleMatters = matters.filter((m) => isMatterVisibleToUser(m, adv, taskList));
  const visibleMatterIds = new Set(visibleMatters.map((m) => m.id).filter(Boolean));
  const visibleMatterIndex = buildMatterIndex(visibleMatters);

  const visibleDeadlines = deadlines.filter((d) => {
    if (isDeadlineVisibleToUser(d, adv)) return true;
    if (d.matterId && visibleMatterIds.has(d.matterId)) return true;
    return Boolean(
      findMatterForRef(visibleMatterIndex, {
        matterId: d.matterId,
        matterRef: d.matterRef,
        matterTitle: d.matterTitle,
      })
    );
  });

  const visibleFeeNotes = feeNotes.filter((fn) =>
    Boolean(
      findMatterForRef(visibleMatterIndex, {
        matterId: getField<string>(fn, 'matterId', 'matter_id'),
        matterRef: getField<string>(fn, 'matterRef', 'matter_ref'),
        matterTitle: getField<string>(fn, 'matterTitle', 'matter_title'),
      })
    )
  );

  const visibleFeeNoteIds = new Set(visibleFeeNotes.map((fn) => fn.id).filter(Boolean));
  const visibleInvoiceNums = new Set(
    visibleFeeNotes
      .map((fn) => normalizeKey(getField<string>(fn, 'invoiceNumber', 'invoice_number')))
      .filter(Boolean)
  );

  const visiblePayments = payments.filter((p) => {
    const invId = getField<string>(p, 'invoiceId', 'invoice_id');
    if (invId && visibleFeeNoteIds.has(invId)) return true;
    const invNum = normalizeKey(getField<string>(p, 'invoiceNumber', 'invoice_number'));
    if (invNum && visibleInvoiceNums.has(invNum)) return true;
    return Boolean(
      findMatterForRef(visibleMatterIndex, {
        matterId: getField<string>(p, 'matterId', 'matter_id'),
        matterRef: getField<string>(p, 'matterRef', 'matter_ref'),
        matterTitle: getField<string>(p, 'matterTitle', 'matter_title'),
      })
    );
  });

  const visibleTimeEntries = timeEntries.filter((te) => {
    if (namesMatch(getField<string>(te, 'advocateName', 'advocate_name'), adv.name)) {
      return true;
    }
    return Boolean(
      findMatterForRef(visibleMatterIndex, {
        matterId: getField<string>(te, 'matterId', 'matter_id'),
        matterRef: getField<string>(te, 'matterRef', 'matter_ref'),
      })
    );
  });

  const visibleClientIds = new Set(visibleMatters.map((m) => m.clientId).filter(Boolean));
  const visibleClientNames = new Set(
    visibleMatters.map((m) => normalizeKey(m.clientName)).filter(Boolean)
  );
  const visibleClients = clients.filter(
    (c) => visibleClientIds.has(c.id) || visibleClientNames.has(normalizeKey(c.name))
  );

  return {
    canViewAll: false,
    matters: visibleMatters,
    clients: visibleClients,
    tasks: taskList.filter((t) => visibleMatterIds.has(t.matterId)),
    deadlines: visibleDeadlines,
    feeNotes: visibleFeeNotes,
    payments: visiblePayments,
    timeEntries: visibleTimeEntries,
  };
}

function enumerateMonthBuckets(start: Date, end: Date): Array<{ monthKey: string; label: string }> {
  const buckets: Array<{ monthKey: string; label: string }> = [];
  const startYear = start.getFullYear();
  const startMonth = start.getMonth();
  const endYear = end.getFullYear();
  const endMonth = end.getMonth();

  const totalMonths = (endYear - startYear) * 12 + (endMonth - startMonth) + 1;
  const count = Math.max(1, Math.min(totalMonths, MAX_MONTH_BUCKETS));
  const sameYear = startYear === endYear;

  for (let i = 0; i < count; i += 1) {
    const cursor = new Date(startYear, startMonth + i, 1);
    const key = `${cursor.getFullYear()}-${pad2(cursor.getMonth() + 1)}`;
    const label = sameYear
      ? MONTH_SHORT[cursor.getMonth()]
      : `${MONTH_SHORT[cursor.getMonth()]} ${cursor.getFullYear()}`;
    buckets.push({ monthKey: key, label });
  }
  return buckets;
}

function isActiveFilter(value?: string): value is string {
  return Boolean(value && value !== 'all');
}

function matchesTextFilter(candidate: unknown, filter?: string): boolean {
  if (!isActiveFilter(filter)) return true;
  return normalizeKey(candidate) === normalizeKey(filter);
}

export function matchesMatterStatusFilter(status: unknown, filter?: string): boolean {
  if (!isActiveFilter(filter)) return true;
  const key = normalizeKey(status);
  if (filter === MATTER_STATUS_ACTIVE_PREFIX) {
    return key === 'active' || key === 'active -' || key.startsWith('active -');
  }
  return key === normalizeKey(filter);
}

export function calculateFeesBilledVsCollected(params: {
  feeNotes: ReadonlyArray<FeeNote>;
  payments: ReadonlyArray<PaymentRecord>;
  matters: ReadonlyArray<LegalMatter>;
  range: ResolvedDateRange;
  selectedAdvocate?: Advocate | null;
  filters?: FeesBilledFilters;
}): FeesBilledVsCollectedReport {
  const { feeNotes, payments, matters, range, selectedAdvocate, filters } = params;
  const matterIndex = buildMatterIndex(matters);

  const feeNoteById = new Map<string, FeeNote>();
  const feeNoteByNumber = new Map<string, FeeNote>();
  for (const fn of feeNotes) {
    if (!fn) continue;
    if (fn.id) feeNoteById.set(fn.id, fn);
    const numKey = normalizeKey(getField<string>(fn, 'invoiceNumber', 'invoice_number'));
    if (numKey && !feeNoteByNumber.has(numKey)) feeNoteByNumber.set(numKey, fn);
  }

  const monthDefs = enumerateMonthBuckets(range.start, range.end);
  const bucketMap = new Map<string, { label: string; billed: number; collected: number }>();
  for (const def of monthDefs) {
    bucketMap.set(def.monthKey, { label: def.label, billed: 0, collected: 0 });
  }

  let totalBilled = 0;
  let totalCollected = 0;
  let invoiceCount = 0;
  let paymentCount = 0;

  for (const fn of feeNotes) {
    if (!fn || isCancelledOrVoidedFeeNote(fn)) continue;
    const linked = findMatterForRef(matterIndex, {
      matterId: getField<string>(fn, 'matterId', 'matter_id'),
      matterRef: getField<string>(fn, 'matterRef', 'matter_ref'),
      matterTitle: getField<string>(fn, 'matterTitle', 'matter_title'),
    });
    if (selectedAdvocate && !matterMatchesAdvocate(linked, selectedAdvocate)) continue;

    const fnClientName =
      normalizeText(getField<string>(fn, 'clientName', 'client_name')) ||
      normalizeText(linked?.clientName);
    if (!matchesTextFilter(fnClientName, filters?.clientName)) continue;
    if (!matchesTextFilter(getField<string>(fn, 'status', 'status'), filters?.invoiceStatus)) continue;

    const issued = parseReportDate(getField<string>(fn, 'dateIssued', 'date_issued'));
    if (!issued || !isDateWithinRange(issued, range.start, range.end)) continue;

    const amount = getFeeNoteTotal(fn);
    const monthKey = `${issued.getFullYear()}-${pad2(issued.getMonth() + 1)}`;
    const bucket = bucketMap.get(monthKey);
    if (bucket) {
      bucket.billed += amount;
    }
    totalBilled += amount;
    invoiceCount += 1;
  }

  for (const p of payments) {
    if (!p || isVoidedPayment(p)) continue;

    if (!matchesTextFilter(getField<string>(p, 'paymentMethod', 'payment_method'), filters?.paymentMethod)) {
      continue;
    }

    const invId = getField<string>(p, 'invoiceId', 'invoice_id');
    const invNum = normalizeKey(getField<string>(p, 'invoiceNumber', 'invoice_number'));
    const linkedInvoice = (invId ? feeNoteById.get(invId) : undefined) ?? feeNoteByNumber.get(invNum);
    const linkedMatter = linkedInvoice
      ? findMatterForRef(matterIndex, {
          matterId: getField<string>(linkedInvoice, 'matterId', 'matter_id'),
          matterRef: getField<string>(linkedInvoice, 'matterRef', 'matter_ref'),
          matterTitle: getField<string>(linkedInvoice, 'matterTitle', 'matter_title'),
        })
      : findMatterForRef(matterIndex, {
          matterId: getField<string>(p, 'matterId', 'matter_id'),
          matterRef: getField<string>(p, 'matterRef', 'matter_ref'),
          matterTitle: getField<string>(p, 'matterTitle', 'matter_title'),
        });

    if (selectedAdvocate && !matterMatchesAdvocate(linkedMatter, selectedAdvocate)) continue;

    const pClientName =
      normalizeText(getField<string>(p, 'clientName', 'client_name')) ||
      normalizeText(linkedInvoice?.clientName) ||
      normalizeText(linkedMatter?.clientName);
    if (!matchesTextFilter(pClientName, filters?.clientName)) continue;

    if (isActiveFilter(filters?.invoiceStatus)) {
      if (!linkedInvoice || isCancelledOrVoidedFeeNote(linkedInvoice)) continue;
      if (!matchesTextFilter(getField<string>(linkedInvoice, 'status', 'status'), filters.invoiceStatus)) {
        continue;
      }
    }

    const payDate = parseReportDate(getField<string>(p, 'paymentDate', 'payment_date'));
    if (!payDate || !isDateWithinRange(payDate, range.start, range.end)) continue;

    const amount = Math.max(0, safeNum(getField<unknown>(p, 'amountKES', 'amount_kes')));
    const monthKey = `${payDate.getFullYear()}-${pad2(payDate.getMonth() + 1)}`;
    const bucket = bucketMap.get(monthKey);
    if (bucket) {
      bucket.collected += amount;
    }
    totalCollected += amount;
    paymentCount += 1;
  }

  const months: MonthlyBillingRow[] = monthDefs.map((def) => {
    const entry = bucketMap.get(def.monthKey) ?? { label: def.label, billed: 0, collected: 0 };
    return {
      monthKey: def.monthKey,
      label: entry.label,
      billed: entry.billed,
      collected: entry.collected,
      difference: entry.billed - entry.collected,
    };
  });

  const collectionRate = totalBilled > 0 ? (totalCollected / totalBilled) * 100 : 0;
  const netDifference = totalBilled - totalCollected;
  const outstanding = Math.max(0, netDifference);

  return {
    months,
    totalBilled,
    totalCollected,
    collectionRate,
    outstanding,
    netDifference,
    invoiceCount,
    paymentCount,
    hasData: invoiceCount > 0 || paymentCount > 0,
  };
}

function classifyAgingBucket(daysOverdue: number): AgingBucketKey {
  if (daysOverdue <= 0) return 'current';
  if (daysOverdue <= 30) return '1_30';
  if (daysOverdue <= 60) return '31_60';
  if (daysOverdue <= 90) return '61_90';
  return '90_plus';
}

function createEmptyBucketTotals(): Record<AgingBucketKey, number> {
  return {
    current: 0,
    '1_30': 0,
    '31_60': 0,
    '61_90': 0,
    '90_plus': 0,
  };
}

export function calculateAgedReceivables(params: {
  feeNotes: ReadonlyArray<FeeNote>;
  matters: ReadonlyArray<LegalMatter>;
  range: ResolvedDateRange;
  selectedAdvocate?: Advocate | null;
  now?: Date;
  filters?: AgedReceivablesFilters;
}): AgedReceivablesReport {
  const { feeNotes, matters, range, selectedAdvocate, filters } = params;
  const today = startOfDay(params.now ?? new Date());
  const rangeEndDay = startOfDay(range.end);
  const asOfDate = rangeEndDay.getTime() < today.getTime() ? rangeEndDay : today;
  const matterIndex = buildMatterIndex(matters);

  const bucketAmounts = createEmptyBucketTotals();
  const bucketCounts = createEmptyBucketTotals();
  const clientGroups = new Map<string, AgedClientGroup>();
  let totalOutstanding = 0;
  let invoiceCount = 0;

  for (const fn of feeNotes) {
    if (!fn || isCancelledOrVoidedFeeNote(fn) || isPaidFeeNote(fn)) continue;
    if (!matchesTextFilter(getField<string>(fn, 'status', 'status'), filters?.invoiceStatus)) continue;

    const balance = getFeeNoteBalance(fn);
    if (balance <= 0.004) continue;

    const linkedMatter = findMatterForRef(matterIndex, {
      matterId: getField<string>(fn, 'matterId', 'matter_id'),
      matterRef: getField<string>(fn, 'matterRef', 'matter_ref'),
      matterTitle: getField<string>(fn, 'matterTitle', 'matter_title'),
    });

    if (selectedAdvocate && !matterMatchesAdvocate(linkedMatter, selectedAdvocate)) {
      continue;
    }

    const issuedDate = parseReportDate(getField<string>(fn, 'dateIssued', 'date_issued'));
    if (issuedDate && startOfDay(issuedDate).getTime() > range.end.getTime()) {
      continue;
    }

    const dueDate = parseReportDate(getField<string>(fn, 'dueDate', 'due_date')) ?? issuedDate;
    const rawDaysOverdue = dueDate ? diffCalendarDays(asOfDate, startOfDay(dueDate)) : 0;
    const daysOverdue = Math.max(0, rawDaysOverdue);
    const bucket = classifyAgingBucket(rawDaysOverdue);

    if (isActiveFilter(filters?.bucket)) {
      if (filters.bucket === 'overdue') {
        if (bucket === 'current') continue;
      } else if (bucket !== filters.bucket) {
        continue;
      }
    }

    const clientId = normalizeText(getField<string>(fn, 'clientId', 'client_id')) || linkedMatter?.clientId || '';
    const clientName =
      normalizeText(getField<string>(fn, 'clientName', 'client_name')) ||
      normalizeText(linkedMatter?.clientName) ||
      'Unassigned Client';
    if (!matchesTextFilter(clientName, filters?.clientName)) continue;
    const clientKey = clientId ? `id:${clientId}` : `name:${normalizeKey(clientName)}`;

    const invoiceRow: AgedInvoiceRow = {
      id: fn.id || `${clientKey}-${invoiceCount}`,
      invoiceNumber:
        normalizeText(getField<string>(fn, 'invoiceNumber', 'invoice_number')) || '-',
      clientName,
      matterRef:
        normalizeText(getField<string>(fn, 'matterRef', 'matter_ref')) ||
        normalizeText(linkedMatter?.referenceNumber) ||
        '-',
      matterTitle:
        normalizeText(getField<string>(fn, 'matterTitle', 'matter_title')) ||
        normalizeText(linkedMatter?.title) ||
        'General Matter',
      dateIssued: formatDisplayDate(issuedDate),
      dueDate: formatDisplayDate(dueDate),
      dueDateISO: dueDate ? formatISODate(dueDate) : '',
      daysOverdue,
      bucket,
      bucketLabel: AGING_LABEL_BY_KEY[bucket],
      totalKES: getFeeNoteTotal(fn),
      balanceKES: balance,
    };

    let group = clientGroups.get(clientKey);
    if (!group) {
      group = {
        clientKey,
        clientName,
        invoiceCount: 0,
        totalBalance: 0,
        maxDaysOverdue: 0,
        bucketTotals: createEmptyBucketTotals(),
        invoices: [],
      };
      clientGroups.set(clientKey, group);
    }

    group.invoiceCount += 1;
    group.totalBalance += balance;
    group.maxDaysOverdue = Math.max(group.maxDaysOverdue, daysOverdue);
    group.bucketTotals[bucket] += balance;
    group.invoices.push(invoiceRow);

    bucketAmounts[bucket] += balance;
    bucketCounts[bucket] += 1;
    totalOutstanding += balance;
    invoiceCount += 1;
  }

  const clients = Array.from(clientGroups.values())
    .map((group) => ({
      ...group,
      invoices: [...group.invoices].sort(
        (a, b) => b.daysOverdue - a.daysOverdue || b.balanceKES - a.balanceKES
      ),
    }))
    .sort((a, b) => b.totalBalance - a.totalBalance || b.maxDaysOverdue - a.maxDaysOverdue);

  const buckets: AgingBucketSummary[] = AGING_BUCKET_META.map((meta) => ({
    key: meta.key,
    label: meta.label,
    amount: bucketAmounts[meta.key],
    count: bucketCounts[meta.key],
    color: meta.color,
  }));

  return {
    asOfDate,
    asOfLabel: formatDisplayDate(asOfDate),
    totalOutstanding,
    invoiceCount,
    clientCount: clients.length,
    buckets,
    clients,
    hasData: invoiceCount > 0,
  };
}

export function calculateMatterStatusOverview(params: {
  matters: ReadonlyArray<LegalMatter>;
  clients: ReadonlyArray<Client>;
  range: ResolvedDateRange;
  selectedAdvocate?: Advocate | null;
  filters?: MatterStatusFilters;
}): MatterStatusOverviewReport {
  const { matters, clients, range, selectedAdvocate, filters } = params;
  const clientById = new Map<string, Client>();
  for (const c of clients) {
    if (c?.id) clientById.set(c.id, c);
  }

  const statusCounts = new Map<string, number>();
  const practiceCounts = new Map<string, number>();
  const priorityCounts = new Map<string, number>();
  const advocateCounts = new Map<string, { label: string; count: number }>();

  let totalActive = 0;
  let inCourt = 0;
  let newThisPeriod = 0;
  let closedOrArchivedThisPeriod = 0;
  const rows: MatterOverviewRow[] = [];

  for (const m of matters) {
    if (!m) continue;
    if (!matterMatchesAdvocate(m, selectedAdvocate)) continue;

    const openedDate =
      parseReportDate(getField<string>(m, 'lodgedDate', 'lodged_date')) ??
      parseReportDate(getField<string>(m, 'createdDate', 'created_date'));

    // Exclude matters opened after the end of the chosen date range
    if (openedDate && startOfDay(openedDate).getTime() > range.end.getTime()) {
      continue;
    }

    const status = normalizeText(m.status) || 'Unspecified';
    const practiceArea = normalizeText(m.practiceArea) || 'Other';
    const priority = normalizeText(m.priority) || 'Medium';
    const advocateName = normalizeText(m.responsibleAdvocateName) || 'Unassigned';
    const clientName =
      normalizeText(m.clientName) ||
      normalizeText(clientById.get(m.clientId)?.name) ||
      '-';

    if (!matchesMatterStatusFilter(status, filters?.status)) continue;
    if (!matchesTextFilter(practiceArea, filters?.practiceArea)) continue;
    if (!matchesTextFilter(priority, filters?.priority)) continue;
    if (!matchesTextFilter(clientName, filters?.clientName)) continue;

    const closed = isClosedOrArchivedMatter(m);
    if (!closed) totalActive += 1;
    if (status === 'Active - In Court') inCourt += 1;

    const openedInPeriod = Boolean(openedDate && isDateWithinRange(openedDate, range.start, range.end));
    if (openedInPeriod) newThisPeriod += 1;

    if (closed) {
      const closedDate =
        parseReportDate(getField<string>(m, 'archivedAt', 'archived_at')) ?? openedDate;
      if (closedDate && isDateWithinRange(closedDate, range.start, range.end)) {
        closedOrArchivedThisPeriod += 1;
      }
    }

    statusCounts.set(status, (statusCounts.get(status) ?? 0) + 1);
    practiceCounts.set(practiceArea, (practiceCounts.get(practiceArea) ?? 0) + 1);
    priorityCounts.set(priority, (priorityCounts.get(priority) ?? 0) + 1);

    const advKey = normalizeKey(advocateName);
    const prevAdv = advocateCounts.get(advKey);
    if (prevAdv) {
      prevAdv.count += 1;
    } else {
      advocateCounts.set(advKey, { label: advocateName, count: 1 });
    }

    const nextCourtParsed = parseReportDate(
      getField<string>(m, 'nextCourtDate', 'next_court_date') ??
        getField<string>(m, 'nextDeadlineDate', 'next_deadline_date')
    );

    rows.push({
      id: m.id,
      referenceNumber: normalizeText(m.referenceNumber) || '-',
      title: normalizeText(m.title) || 'Untitled Matter',
      clientName,
      practiceArea,
      advocateName,
      status,
      priority,
      nextCourtDate: formatDisplayDate(nextCourtParsed),
      nextCourtDateISO: nextCourtParsed ? formatISODate(nextCourtParsed) : '',
      openedInPeriod,
    });
  }

  const byStatus: CategoryCountItem[] = Array.from(statusCounts.entries())
    .sort(([a], [b]) => {
      const ia = STATUS_ORDER.indexOf(a);
      const ib = STATUS_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    })
    .map(([label, count]) => ({
      key: normalizeKey(label),
      label,
      count,
      color: STATUS_COLORS[label] ?? '#475569',
    }));

  const byPracticeArea: CategoryCountItem[] = Array.from(practiceCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([label, count], idx) => ({
      key: normalizeKey(label),
      label,
      count,
      color: PRACTICE_AREA_PALETTE[idx % PRACTICE_AREA_PALETTE.length],
    }));

  const byPriority: CategoryCountItem[] = Array.from(priorityCounts.entries())
    .sort(([a], [b]) => {
      const ia = PRIORITY_ORDER.indexOf(a);
      const ib = PRIORITY_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    })
    .map(([label, count]) => ({
      key: normalizeKey(label),
      label,
      count,
      color: PRIORITY_COLORS[label] ?? '#64748b',
    }));

  const byAdvocate: CategoryCountItem[] = Array.from(advocateCounts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .map((item, idx) => ({
      key: normalizeKey(item.label),
      label: item.label,
      count: item.count,
      color: PRACTICE_AREA_PALETTE[idx % PRACTICE_AREA_PALETTE.length],
    }));

  rows.sort((a, b) => {
    const aClosed = a.status === 'Completed' || a.status === 'Archived' ? 1 : 0;
    const bClosed = b.status === 'Completed' || b.status === 'Archived' ? 1 : 0;
    if (aClosed !== bClosed) return aClosed - bClosed;
    if (a.nextCourtDateISO && b.nextCourtDateISO) {
      return a.nextCourtDateISO.localeCompare(b.nextCourtDateISO);
    }
    if (a.nextCourtDateISO) return -1;
    if (b.nextCourtDateISO) return 1;
    return a.referenceNumber.localeCompare(b.referenceNumber);
  });

  return {
    totalMatters: rows.length,
    totalActive,
    inCourt,
    newThisPeriod,
    closedOrArchivedThisPeriod,
    byStatus,
    byPracticeArea,
    byPriority,
    byAdvocate,
    rows,
    hasData: rows.length > 0,
  };
}

function isCourtCategory(label: string): boolean {
  const lower = normalizeKey(label);
  return (
    lower.includes('court') ||
    lower.includes('hearing') ||
    lower.includes('mention') ||
    lower.includes('ruling') ||
    lower.includes('judgment') ||
    lower.includes('judgement') ||
    lower.includes('conference') ||
    lower.includes('directions')
  );
}

export function calculateUpcomingCourtDates(params: {
  matters: ReadonlyArray<LegalMatter>;
  deadlines: ReadonlyArray<DeadlineItem>;
  clients: ReadonlyArray<Client>;
  horizonDays: UpcomingHorizonDays;
  selectedAdvocate?: Advocate | null;
  now?: Date;
  filters?: UpcomingCourtDatesFilters;
}): UpcomingCourtDatesReport {
  const { matters, deadlines, clients, horizonDays, selectedAdvocate, filters } = params;
  const nowDate = params.now ?? new Date();
  const todayStart = startOfDay(nowDate);
  const horizonEnd = endOfDay(
    new Date(todayStart.getFullYear(), todayStart.getMonth(), todayStart.getDate() + horizonDays)
  );
  const cutoff48hMs = nowDate.getTime() + 48 * 60 * 60 * 1000;

  const matterIndex = buildMatterIndex(matters);
  const clientById = new Map<string, Client>();
  for (const c of clients) {
    if (c?.id) clientById.set(c.id, c);
  }

  const deduped = new Map<string, UpcomingEventRow>();

  const registerEvent = (row: UpcomingEventRow) => {
    const matterIdentity = normalizeKey(row.matterId || row.matterRef || row.matterTitle);
    const key = `${matterIdentity}|${row.dateISO}|${normalizeKey(row.purpose)}`;
    const existing = deduped.get(key);
    if (!existing) {
      deduped.set(key, row);
      return;
    }
    // Prefer deadline record when both exist on the same date & purpose because it includes time/location
    if (existing.source === 'matter' && row.source === 'deadline') {
      deduped.set(key, {
        ...row,
        clientName: row.clientName !== '-' ? row.clientName : existing.clientName,
        matterRef: row.matterRef !== '-' ? row.matterRef : existing.matterRef,
      });
    }
  };

  for (const m of matters) {
    if (!m || isClosedOrArchivedMatter(m)) continue;
    if (!matterMatchesAdvocate(m, selectedAdvocate)) continue;

    const rawCourtDate = getField<string>(m, 'nextCourtDate', 'next_court_date');
    const rawDeadlineDate = getField<string>(m, 'nextDeadlineDate', 'next_deadline_date');
    const parsedDate = parseReportDate(rawCourtDate) ?? parseReportDate(rawDeadlineDate);
    if (!parsedDate) continue;

    const eventDay = startOfDay(parsedDate);
    if (eventDay.getTime() > horizonEnd.getTime()) continue;

    const daysFromToday = diffCalendarDays(eventDay, todayStart);
    const isOverdue = daysFromToday < 0;
    const isDueWithin48Hours = !isOverdue && daysFromToday <= 2;
    const isExplicitCourtDate = Boolean(parseReportDate(rawCourtDate));
    const purpose =
      normalizeText(getField<string>(m, 'courtDatePurpose', 'court_date_purpose')) ||
      normalizeText(getField<string>(m, 'nextDeadlineDescription', 'next_deadline_description')) ||
      'Scheduled Court Date';
    const type = isExplicitCourtDate ? 'Court Date' : 'Matter Deadline';

    registerEvent({
      id: `matter-${m.id}-${formatISODate(eventDay)}`,
      source: 'matter',
      dateISO: formatISODate(eventDay),
      dateDisplay: formatDisplayDate(eventDay),
      timeDisplay: '-',
      timestamp: eventDay.getTime(),
      daysFromToday,
      isOverdue,
      isDueWithin48Hours,
      type,
      isCourtDate: isExplicitCourtDate || isCourtCategory(purpose),
      matterId: m.id || '',
      matterRef: normalizeText(m.referenceNumber) || '-',
      matterTitle: normalizeText(m.title) || 'Untitled Matter',
      clientName:
        normalizeText(m.clientName) || normalizeText(clientById.get(m.clientId)?.name) || '-',
      advocateName: normalizeText(m.responsibleAdvocateName) || 'Unassigned',
      purpose,
      courtLocation: normalizeText(m.courtRegistry) || '-',
      priority: normalizeText(m.priority) || 'Medium',
    });
  }

  for (const d of deadlines) {
    if (!d || d.completed) continue;

    const parsedDate = parseReportDate(getField<string>(d, 'dueDate', 'due_date'));
    if (!parsedDate) continue;

    const eventDay = startOfDay(parsedDate);
    if (eventDay.getTime() > horizonEnd.getTime()) continue;

    const parentMatter = findMatterForRef(matterIndex, {
      matterId: d.matterId,
      matterRef: d.matterRef,
      matterTitle: d.matterTitle,
    });

    const advocateName =
      normalizeText(getField<string>(d, 'advocateName', 'advocate_name')) ||
      normalizeText(parentMatter?.responsibleAdvocateName) ||
      'Unassigned';

    if (selectedAdvocate) {
      const matchesDeadlineAdv = namesMatch(advocateName, selectedAdvocate.name);
      const matchesParentMatter = matterMatchesAdvocate(parentMatter, selectedAdvocate);
      if (!matchesDeadlineAdv && !matchesParentMatter) continue;
    }

    const { date: timedDate, hasTime } = parseTimeOnDate(eventDay, d.time);
    const daysFromToday = diffCalendarDays(eventDay, todayStart);
    const isOverdue = hasTime ? timedDate.getTime() < nowDate.getTime() : daysFromToday < 0;
    const isDueWithin48Hours =
      !isOverdue && (hasTime ? timedDate.getTime() <= cutoff48hMs : daysFromToday <= 2);

    const category = normalizeText(d.category) || 'Deadline';
    const purpose = normalizeText(d.title) || category;

    registerEvent({
      id: `deadline-${d.id}`,
      source: 'deadline',
      dateISO: formatISODate(eventDay),
      dateDisplay: formatDisplayDate(eventDay),
      timeDisplay: normalizeText(d.time) || '-',
      timestamp: timedDate.getTime(),
      daysFromToday,
      isOverdue,
      isDueWithin48Hours,
      type: category,
      isCourtDate: isCourtCategory(category) || isCourtCategory(purpose),
      matterId: d.matterId || parentMatter?.id || '',
      matterRef:
        normalizeText(d.matterRef) || normalizeText(parentMatter?.referenceNumber) || '-',
      matterTitle:
        normalizeText(d.matterTitle) || normalizeText(parentMatter?.title) || 'General Deadline',
      clientName:
        normalizeText(parentMatter?.clientName) ||
        (parentMatter?.clientId ? normalizeText(clientById.get(parentMatter.clientId)?.name) : '') ||
        '-',
      advocateName,
      purpose,
      courtLocation: normalizeText(d.courtLocation) || normalizeText(parentMatter?.courtRegistry) || '-',
      priority: normalizeText(d.priority) || 'Medium',
    });
  }

  const rows = Array.from(deduped.values())
    .filter((row) => {
      if (isActiveFilter(filters?.urgency)) {
        if (filters.urgency === 'overdue' && !row.isOverdue) return false;
        if (filters.urgency === 'within_48h' && !row.isDueWithin48Hours) return false;
        if (filters.urgency === 'urgent' && !row.isOverdue && !row.isDueWithin48Hours) return false;
        if (filters.urgency === 'upcoming_later' && (row.isOverdue || row.isDueWithin48Hours)) {
          return false;
        }
      }
      if (!matchesTextFilter(row.type, filters?.eventType)) return false;
      if (!matchesTextFilter(row.priority, filters?.priority)) return false;
      if (!matchesTextFilter(row.clientName, filters?.clientName)) return false;
      return true;
    })
    .sort((a, b) => a.timestamp - b.timestamp || a.matterTitle.localeCompare(b.matterTitle));

  let overdueCount = 0;
  let dueWithin48HoursCount = 0;
  let courtDatesCount = 0;

  let days3To7 = 0;
  let days8To14 = 0;
  let days15To21 = 0;
  let days22To30 = 0;

  for (const row of rows) {
    if (row.isOverdue) {
      overdueCount += 1;
    } else if (row.isDueWithin48Hours) {
      dueWithin48HoursCount += 1;
    } else if (row.daysFromToday <= 7) {
      days3To7 += 1;
    } else if (row.daysFromToday <= 14) {
      days8To14 += 1;
    } else if (row.daysFromToday <= 21) {
      days15To21 += 1;
    } else {
      days22To30 += 1;
    }
    if (row.isCourtDate) courtDatesCount += 1;
  }

  const chartBuckets: CategoryCountItem[] = [
    { key: 'overdue', label: 'Overdue', count: overdueCount, color: '#dc2626' },
    { key: '48h', label: 'Within 48h', count: dueWithin48HoursCount, color: '#ef4444' },
    { key: '3_7', label: 'Days 3-7', count: days3To7, color: '#d97706' },
  ];
  if (horizonDays >= 14) {
    chartBuckets.push({ key: '8_14', label: 'Days 8-14', count: days8To14, color: '#0070ba' });
  }
  if (horizonDays >= 30) {
    chartBuckets.push({ key: '15_21', label: 'Days 15-21', count: days15To21, color: '#0d9488' });
    chartBuckets.push({ key: '22_30', label: 'Days 22-30', count: days22To30, color: '#0b1f2d' });
  }

  return {
    horizonDays,
    total: rows.length,
    overdueCount,
    dueWithin48HoursCount,
    courtDatesCount,
    chartBuckets,
    rows,
    hasData: rows.length > 0,
  };
}

function truncateLabel(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(1, maxLen - 1)).trimEnd()}...`;
}

export function calculateUnbilledTimeWip(params: {
  timeEntries: ReadonlyArray<TimeEntry>;
  matters: ReadonlyArray<LegalMatter>;
  range: ResolvedDateRange;
  selectedAdvocate?: Advocate | null;
  filters?: UnbilledTimeWipFilters;
}): UnbilledTimeWipReport {
  const { timeEntries, matters, range, selectedAdvocate, filters } = params;
  const matterIndex = buildMatterIndex(matters);

  interface MutableMatterAgg {
    matterKey: string;
    matterId: string;
    matterRef: string;
    matterTitle: string;
    clientName: string;
    advocateSet: Set<string>;
    hours: number;
    valueKES: number;
    entryCount: number;
    oldestISO: string;
  }

  interface MutableAdvAgg {
    advocateKey: string;
    advocateName: string;
    matterKeys: Set<string>;
    hours: number;
    valueKES: number;
    entryCount: number;
    oldestISO: string;
  }

  interface MutablePairAgg {
    key: string;
    matterId: string;
    matterRef: string;
    matterTitle: string;
    advocateName: string;
    hours: number;
    valueKES: number;
    entryCount: number;
    oldestISO: string;
  }

  const matterMap = new Map<string, MutableMatterAgg>();
  const advocateMap = new Map<string, MutableAdvAgg>();
  const pairMap = new Map<string, MutablePairAgg>();

  let totalHours = 0;
  let totalValueKES = 0;
  let entriesCount = 0;

  const earlierISO = (current: string, candidate: string): string => {
    if (!candidate) return current;
    if (!current) return candidate;
    return candidate < current ? candidate : current;
  };

  for (const te of timeEntries) {
    if (!te) continue;
    const billable = Boolean(getField<boolean>(te, 'billable', 'billable'));
    const billed = Boolean(getField<boolean>(te, 'billed', 'billed'));
    if (!billable || billed) continue;

    const entryDate = parseReportDate(getField<string>(te, 'date', 'entry_date'));
    if (entryDate && !isDateWithinRange(entryDate, range.start, range.end)) {
      continue;
    }

    const rawMatterId = normalizeText(getField<string>(te, 'matterId', 'matter_id'));
    const rawMatterRef = normalizeText(getField<string>(te, 'matterRef', 'matter_ref'));
    const linkedMatter = findMatterForRef(matterIndex, {
      matterId: rawMatterId,
      matterRef: rawMatterRef,
    });

    const advocateName =
      normalizeText(getField<string>(te, 'advocateName', 'advocate_name')) ||
      normalizeText(linkedMatter?.responsibleAdvocateName) ||
      'Unassigned';

    if (selectedAdvocate) {
      if (!namesMatch(advocateName, selectedAdvocate.name)) continue;
    }

    const durationMinutes = Math.max(
      0,
      safeNum(getField<unknown>(te, 'durationMinutes', 'duration_minutes'))
    );
    const hours = durationMinutes / 60;
    const hourlyRate = Math.max(
      0,
      safeNum(getField<unknown>(te, 'hourlyRateKES', 'hourly_rate_kes'))
    );
    const explicitTotal = Math.max(
      0,
      safeNum(getField<unknown>(te, 'totalFeeKES', 'total_fee_kes'))
    );
    const valueKES = explicitTotal > 0 ? explicitTotal : hours * hourlyRate;

    const matterRef = rawMatterRef || normalizeText(linkedMatter?.referenceNumber) || '-';
    const matterTitle =
      normalizeText(linkedMatter?.title) ||
      (matterRef !== '-' ? matterRef : 'Unassigned Matter');
    const matterId = rawMatterId || linkedMatter?.id || '';
    const matterKey = matterId
      ? `id:${matterId}`
      : matterRef !== '-'
      ? `ref:${normalizeKey(matterRef)}`
      : `title:${normalizeKey(matterTitle)}`;
    const clientName = normalizeText(linkedMatter?.clientName) || '-';
    const activityType = normalizeText(getField<string>(te, 'activityType', 'activity_type'));

    if (isActiveFilter(filters?.matterKey) && matterKey !== filters.matterKey) continue;
    if (!matchesTextFilter(clientName, filters?.clientName)) continue;
    if (!matchesTextFilter(activityType, filters?.activityType)) continue;

    const entryISO = entryDate ? formatISODate(entryDate) : '';

    let mAgg = matterMap.get(matterKey);
    if (!mAgg) {
      mAgg = {
        matterKey,
        matterId,
        matterRef,
        matterTitle,
        clientName,
        advocateSet: new Set<string>(),
        hours: 0,
        valueKES: 0,
        entryCount: 0,
        oldestISO: '',
      };
      matterMap.set(matterKey, mAgg);
    }
    mAgg.advocateSet.add(advocateName);
    mAgg.hours += hours;
    mAgg.valueKES += valueKES;
    mAgg.entryCount += 1;
    mAgg.oldestISO = earlierISO(mAgg.oldestISO, entryISO);

    const advKey = normalizeKey(advocateName);
    let aAgg = advocateMap.get(advKey);
    if (!aAgg) {
      aAgg = {
        advocateKey: advKey,
        advocateName,
        matterKeys: new Set<string>(),
        hours: 0,
        valueKES: 0,
        entryCount: 0,
        oldestISO: '',
      };
      advocateMap.set(advKey, aAgg);
    }
    aAgg.matterKeys.add(matterKey);
    aAgg.hours += hours;
    aAgg.valueKES += valueKES;
    aAgg.entryCount += 1;
    aAgg.oldestISO = earlierISO(aAgg.oldestISO, entryISO);

    const pairKey = `${matterKey}::${advKey}`;
    let pAgg = pairMap.get(pairKey);
    if (!pAgg) {
      pAgg = {
        key: pairKey,
        matterId,
        matterRef,
        matterTitle,
        advocateName,
        hours: 0,
        valueKES: 0,
        entryCount: 0,
        oldestISO: '',
      };
      pairMap.set(pairKey, pAgg);
    }
    pAgg.hours += hours;
    pAgg.valueKES += valueKES;
    pAgg.entryCount += 1;
    pAgg.oldestISO = earlierISO(pAgg.oldestISO, entryISO);

    totalHours += hours;
    totalValueKES += valueKES;
    entriesCount += 1;
  }

  const byMatter: WipMatterRow[] = Array.from(matterMap.values())
    .map((m) => {
      const advocates = Array.from(m.advocateSet).sort((a, b) => a.localeCompare(b));
      const baseChartName = m.matterRef !== '-' ? m.matterRef : m.matterTitle;
      return {
        matterKey: m.matterKey,
        matterId: m.matterId,
        matterRef: m.matterRef,
        matterTitle: m.matterTitle,
        chartLabel: truncateLabel(baseChartName, 22),
        clientName: m.clientName,
        advocates,
        advocateSummary:
          advocates.length <= 2
            ? advocates.join(', ')
            : `${advocates[0]} +${advocates.length - 1} more`,
        hours: m.hours,
        valueKES: m.valueKES,
        entryCount: m.entryCount,
        oldestEntryDate: formatDisplayDate(m.oldestISO),
        oldestEntryISO: m.oldestISO,
      };
    })
    .sort((a, b) => b.valueKES - a.valueKES || b.hours - a.hours);

  const byAdvocate: WipAdvocateRow[] = Array.from(advocateMap.values())
    .map((a) => ({
      advocateKey: a.advocateKey,
      advocateName: a.advocateName,
      mattersCount: a.matterKeys.size,
      hours: a.hours,
      valueKES: a.valueKES,
      entryCount: a.entryCount,
      oldestEntryDate: formatDisplayDate(a.oldestISO),
      oldestEntryISO: a.oldestISO,
    }))
    .sort((a, b) => b.valueKES - a.valueKES || b.hours - a.hours);

  const byMatterAndAdvocate: WipMatterAdvocateRow[] = Array.from(pairMap.values())
    .map((p) => ({
      key: p.key,
      matterId: p.matterId,
      matterRef: p.matterRef,
      matterTitle: p.matterTitle,
      advocateName: p.advocateName,
      hours: p.hours,
      valueKES: p.valueKES,
      entryCount: p.entryCount,
      oldestEntryDate: formatDisplayDate(p.oldestISO),
      oldestEntryISO: p.oldestISO,
    }))
    .sort((a, b) => b.valueKES - a.valueKES || b.hours - a.hours);

  return {
    totalHours,
    totalValueKES,
    mattersWithWipCount: byMatter.length,
    entriesCount,
    byMatter,
    top10Matters: byMatter.slice(0, 10),
    byAdvocate,
    byMatterAndAdvocate,
    hasData: entriesCount > 0,
  };
}
