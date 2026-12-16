/**
 * Chambers Central Data Storage & Synchronization Service
 * 
 * ARCHITECTURAL DIRECTIVE:
 * - Supabase Postgres is the primary firm-wide source of truth.
 * - LocalStorage is utilized solely as an instant-load offline cache and fallback layer.
 * - Every CRUD operation (Create, Read, Update, Delete) pushes mutations directly to
 *   Supabase via ChambersCloudService, guaranteeing that all firm staff see the latest state.
 * - Windows custom events ('chambers-matters-updated', 'chambers-tasks-updated', etc.)
 *   are dispatched on any local or realtime remote update so that React views re-render reactively.
 */

import {
  LegalMatter,
  Client,
  TaskItem,
  DeadlineItem,
  ActivityLog,
  NotificationItem,
  FeeNote,
  PaymentRecord,
  Quotation,
  DocumentItem,
  DocumentFolder,
  DocumentDraft,
  ClientOnboardingSubmission,
  TimeEntry,
  LeaveRequest,
  LeaveBalance,
  Advocate,
} from '../types';
import ChambersCloudService from '../services/chambersCloudService';
import { getStoredAuthSession } from './authStorage';
import { isSupabaseConfigured } from './supabaseClient';
import {
  loadChambersSettings,
  saveChambersSettingsCache,
} from './settingsStorage';

// Storage Keys
const STORAGE_KEYS = {
  MATTERS: 'muthoni_ahago_matters_v1',
  CLIENTS: 'muthoni_ahago_clients_v1',
  TASKS: 'muthoni_ahago_tasks_v1',
  DEADLINES: 'muthoni_ahago_deadlines_v1',
  ACTIVITIES: 'muthoni_ahago_activities_v1',
  NOTIFICATIONS: 'muthoni_ahago_notifications_v1',
  FEE_NOTES: 'muthoni_ahago_fee_notes_v1',
  PAYMENTS: 'muthoni_ahago_payments_v1',
  QUOTES: 'muthoni_ahago_quotes_v1',
  DOCUMENTS: 'muthoni_ahago_documents_v1',
  FOLDERS: 'muthoni_ahago_folders_v1',
  DRAFTS: 'muthoni_ahago_drafts_v1',
  ONBOARDINGS: 'muthoni_ahago_onboardings_v1',
  TIME_ENTRIES: 'muthoni_ahago_time_entries_v1',
  LEAVE_REQUESTS: 'muthoni_ahago_leave_requests_v1',
  LEAVE_BALANCES: 'muthoni_ahago_leave_balances_v1',
  DB_STATUS: 'muthoni_ahago_db_status_v1',
};

// Generic Safe Storage Helpers
function safeGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed !== undefined && parsed !== null ? parsed : fallback;
  } catch (err) {
    console.warn(`[Storage] Failed to read ${key} from localStorage:`, err);
    return fallback;
  }
}

function safeSet<T>(key: string, data: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (err) {
    console.warn(`[Storage] Failed to save ${key} to localStorage:`, err);
  }
}

// ============================================================================
// 1. MATTERS
// ============================================================================
export const isDummyMatter = (m: any): boolean =>
  !m ||
  typeof m !== 'object' ||
  m.id === 'mat-dummy-735' ||
  m.referenceNumber === 'MAA/CIV/2026/735';

export const isDummyTask = (t: any): boolean => {
  if (!t || typeof t !== 'object') return true;
  if (t.matterRef === 'MAA/CIV/2026/735') return true;
  const title = String(t.title || '');
  return (
    title.includes('Draft Replying Affidavit on Injunction Notice of Motion') ||
    title.includes('E-file Hearing Bundle on CTS and Serve Milimani Commercial Registry')
  );
};

export const isDummyActivity = (a: any): boolean =>
  !a ||
  typeof a !== 'object' ||
  a.matterRef === 'MAA/CIV/2026/735';

export const loadSavedMatters = (): LegalMatter[] => {
  const isValidMatter = (m: any): boolean => !isDummyMatter(m);

  const loaded = safeGet<LegalMatter[]>(STORAGE_KEYS.MATTERS, []);
  const filtered = (Array.isArray(loaded) ? loaded : []).filter(isValidMatter);
  if (filtered.length !== (Array.isArray(loaded) ? loaded.length : 0)) {
    safeSet(STORAGE_KEYS.MATTERS, filtered);
  }
  if (filtered.length > 0) {
    return filtered;
  }

  // Recover existing matters if stored under legacy/alternate storage keys
  const fallbackKeys = ['muthoni_ahago_matters_v3', 'muthoni_ahago_matters_v2', 'matters'];
  for (const key of fallbackKeys) {
    const legacy = safeGet<LegalMatter[]>(key, []);
    if (Array.isArray(legacy) && legacy.length > 0) {
      const recovered = legacy.filter(isValidMatter);
      if (recovered.length > 0) {
        safeSet(STORAGE_KEYS.MATTERS, recovered);
        return recovered;
      }
    }
  }

  return filtered;
};

export const saveStoredMattersCache = (matters: LegalMatter[], silent = false): void => {
  safeSet(STORAGE_KEYS.MATTERS, matters);
  if (!silent) {
    window.dispatchEvent(new CustomEvent('chambers-matters-updated', { detail: matters }));
  }
};

export const saveStoredMatters = async (matters: LegalMatter[]): Promise<void> => {
  saveStoredMattersCache(matters);
  // Asynchronously synchronize all modified matters to Supabase
  for (const matter of matters) {
    ChambersCloudService.upsertMatter(matter).catch((err) =>
      console.warn('[Storage] Background matter upsert failed:', err)
    );
  }
};

export const persistSingleMatter = async (matter: LegalMatter): Promise<void> => {
  // 1. Attempt cloud persistence when configured
  if (isSupabaseConfigured()) {
    const result = await ChambersCloudService.upsertMatter(matter);
    if (!result.success && !result.error?.message?.includes('not configured')) {
      console.error('[Storage] Cloud matter upsert failed:', result.error);
      throw new Error(result.error?.message || 'Database rejected matter record.');
    }
  }
  // 2. Update local cache & notify UI
  const current = loadSavedMatters();
  const idx = current.findIndex((m) => m.id === matter.id);
  const updated = idx >= 0 ? current.map((m) => (m.id === matter.id ? matter : m)) : [matter, ...current];
  saveStoredMattersCache(updated);
};

export const deleteStoredMatter = async (matterId: string): Promise<void> => {
  // 1. Attempt cloud delete when configured
  if (isSupabaseConfigured()) {
    const result = await ChambersCloudService.deleteMatter(matterId);
    if (!result.success && !result.error?.message?.includes('not configured')) {
      console.error('[Storage] Cloud matter delete failed:', result.error);
      throw new Error(result.error?.message || 'Database rejected matter deletion.');
    }
  }
  // 2. Update local cache & notify UI
  const current = loadSavedMatters().filter((m) => m.id !== matterId);
  saveStoredMattersCache(current);
};

// ============================================================================
// 2. CLIENTS
// ============================================================================
export const loadSavedClients = (): Client[] => {
  return safeGet<Client[]>(STORAGE_KEYS.CLIENTS, []);
};

export const saveStoredClientsCache = (clients: Client[], silent = false): void => {
  safeSet(STORAGE_KEYS.CLIENTS, clients);
  if (!silent) {
    window.dispatchEvent(new CustomEvent('chambers-clients-updated', { detail: clients }));
  }
};

export const saveStoredClients = async (clients: Client[]): Promise<void> => {
  saveStoredClientsCache(clients);
  for (const client of clients) {
    ChambersCloudService.upsertClient(client).catch((err) =>
      console.warn('[Storage] Background client upsert failed:', err)
    );
  }
};

export const persistSingleClient = async (client: Client): Promise<void> => {
  if (isSupabaseConfigured()) {
    const result = await ChambersCloudService.upsertClient(client);
    if (!result.success && !result.error?.message?.includes('not configured')) {
      console.error('[Storage] Cloud client upsert failed:', result.error);
      throw new Error(result.error?.message || 'Database rejected client record.');
    }
  }
  const current = loadSavedClients();
  const idx = current.findIndex((c) => c.id === client.id);
  const updated = idx >= 0 ? current.map((c) => (c.id === client.id ? client : c)) : [client, ...current];
  saveStoredClientsCache(updated);
};

export const deleteStoredClient = async (clientId: string): Promise<void> => {
  if (isSupabaseConfigured()) {
    const result = await ChambersCloudService.deleteClient(clientId);
    if (!result.success && !result.error?.message?.includes('not configured')) {
      console.error('[Storage] Cloud client delete failed:', result.error);
      throw new Error(result.error?.message || 'Database rejected client deletion.');
    }
  }
  const current = loadSavedClients().filter((c) => c.id !== clientId);
  saveStoredClientsCache(current);
};

// ============================================================================
// 3. TASKS
// ============================================================================
export const loadSavedTasks = (): TaskItem[] => {
  const loaded = safeGet<TaskItem[]>(STORAGE_KEYS.TASKS, []);
  const filtered = (loaded || []).filter((t) => !isDummyTask(t));
  if (filtered.length !== loaded.length) {
    safeSet(STORAGE_KEYS.TASKS, filtered);
  }
  return filtered;
};

export const saveStoredTasksCache = (tasks: TaskItem[], silent = false): void => {
  safeSet(STORAGE_KEYS.TASKS, tasks);
  if (!silent) {
    window.dispatchEvent(new CustomEvent('chambers-tasks-updated', { detail: tasks }));
  }
};

export const saveStoredTasks = async (tasks: TaskItem[]): Promise<void> => {
  saveStoredTasksCache(tasks);
  for (const task of tasks) {
    ChambersCloudService.upsertTask(task).catch((err) =>
      console.warn('[Storage] Background task upsert failed:', err)
    );
  }
};

export const persistSingleTask = async (task: TaskItem): Promise<void> => {
  if (isSupabaseConfigured()) {
    const result = await ChambersCloudService.upsertTask(task);
    if (!result.success && !result.error?.message?.includes('not configured')) {
      console.error('[Storage] Cloud task upsert failed:', result.error);
      throw new Error(result.error?.message || 'Database rejected task record.');
    }
  }
  const current = loadSavedTasks();
  const idx = current.findIndex((t) => t.id === task.id);
  const updated = idx >= 0 ? current.map((t) => (t.id === task.id ? task : t)) : [task, ...current];
  saveStoredTasksCache(updated);
};

export const deleteStoredTask = async (taskId: string): Promise<void> => {
  if (isSupabaseConfigured()) {
    const result = await ChambersCloudService.deleteTask(taskId);
    if (!result.success && !result.error?.message?.includes('not configured')) {
      console.error('[Storage] Cloud task delete failed:', result.error);
      throw new Error(result.error?.message || 'Database rejected task deletion.');
    }
  }
  const current = loadSavedTasks().filter((t) => t.id !== taskId);
  saveStoredTasksCache(current);
};

// ============================================================================
// 4. DEADLINES
// ============================================================================
export const loadSavedDeadlines = (): DeadlineItem[] => {
  return safeGet<DeadlineItem[]>(STORAGE_KEYS.DEADLINES, []);
};

export const saveStoredDeadlinesCache = (deadlines: DeadlineItem[], silent = false): void => {
  safeSet(STORAGE_KEYS.DEADLINES, deadlines);
  if (!silent) {
    window.dispatchEvent(new CustomEvent('chambers-deadlines-updated', { detail: deadlines }));
  }
};

export const saveStoredDeadlines = async (deadlines: DeadlineItem[]): Promise<void> => {
  saveStoredDeadlinesCache(deadlines);
  for (const dl of deadlines) {
    ChambersCloudService.upsertDeadline(dl).catch((err) =>
      console.warn('[Storage] Background deadline upsert failed:', err)
    );
  }
};

export const persistSingleDeadline = async (deadline: DeadlineItem): Promise<void> => {
  if (isSupabaseConfigured()) {
    const result = await ChambersCloudService.upsertDeadline(deadline);
    if (!result.success && !result.error?.message?.includes('not configured')) {
      console.error('[Storage] Cloud deadline upsert failed:', result.error);
      throw new Error(result.error?.message || 'Database rejected deadline record.');
    }
  }
  const current = loadSavedDeadlines();
  const idx = current.findIndex((d) => d.id === deadline.id);
  const updated = idx >= 0 ? current.map((d) => (d.id === deadline.id ? deadline : d)) : [deadline, ...current];
  saveStoredDeadlinesCache(updated);
};

export const deleteStoredDeadline = async (deadlineId: string): Promise<void> => {
  if (isSupabaseConfigured()) {
    const result = await ChambersCloudService.deleteDeadline(deadlineId);
    if (!result.success && !result.error?.message?.includes('not configured')) {
      console.error('[Storage] Cloud deadline delete failed:', result.error);
      throw new Error(result.error?.message || 'Database rejected deadline deletion.');
    }
  }
  const current = loadSavedDeadlines().filter((d) => d.id !== deadlineId);
  saveStoredDeadlinesCache(current);
};

// ============================================================================
// 5. ACTIVITIES
// ============================================================================
export const loadSavedActivities = (): ActivityLog[] => {
  const loaded = safeGet<ActivityLog[]>(STORAGE_KEYS.ACTIVITIES, []);
  const filtered = (loaded || []).filter((a) => !isDummyActivity(a));
  if (filtered.length !== loaded.length) {
    safeSet(STORAGE_KEYS.ACTIVITIES, filtered);
  }
  return filtered;
};

export const saveStoredActivitiesCache = (activities: ActivityLog[], silent = false): void => {
  safeSet(STORAGE_KEYS.ACTIVITIES, activities);
  if (!silent) {
    window.dispatchEvent(new CustomEvent('chambers-activities-updated', { detail: activities }));
  }
};

export const saveStoredActivities = async (activities: ActivityLog[]): Promise<void> => {
  saveStoredActivitiesCache(activities);
};

export const persistSingleActivity = async (activity: ActivityLog): Promise<void> => {
  await ChambersCloudService.recordActivity(activity);
  const current = loadSavedActivities();
  const updated = [activity, ...current.filter((a) => a.id !== activity.id)].slice(0, 100);
  saveStoredActivitiesCache(updated);
};

export const deleteStoredActivity = async (activityId: string): Promise<void> => {
  await ChambersCloudService.deleteActivity(activityId);
  const current = loadSavedActivities().filter((a) => a.id !== activityId);
  saveStoredActivitiesCache(current);
};

// ============================================================================
// 6. NOTIFICATIONS
// ============================================================================
export const loadSavedNotifications = (): NotificationItem[] => {
  return safeGet<NotificationItem[]>(STORAGE_KEYS.NOTIFICATIONS, []);
};

export const saveStoredNotificationsCache = (notifications: NotificationItem[], silent = false): void => {
  safeSet(STORAGE_KEYS.NOTIFICATIONS, notifications);
  if (!silent) {
    window.dispatchEvent(new CustomEvent('chambers-notifications-updated', { detail: notifications }));
  }
};

export const saveStoredNotifications = async (notifications: NotificationItem[]): Promise<void> => {
  saveStoredNotificationsCache(notifications);
};

export const persistSingleNotification = async (notification: NotificationItem): Promise<void> => {
  await ChambersCloudService.upsertNotification(notification);
  const current = loadSavedNotifications();
  const idx = current.findIndex((n) => n.id === notification.id);
  const updated = idx >= 0 ? current.map((n) => (n.id === notification.id ? notification : n)) : [notification, ...current];
  saveStoredNotificationsCache(updated);
};

export const deleteStoredNotification = async (notificationId: string): Promise<void> => {
  await ChambersCloudService.deleteNotification(notificationId);
  const current = loadSavedNotifications().filter((n) => n.id !== notificationId);
  saveStoredNotificationsCache(current);
};

// ============================================================================
// 7. BILLING: FEE NOTES (INVOICES) & PAYMENTS INTEGRITY
// ============================================================================

export const isDummyFeeNote = (fn: any): boolean => {
  if (!fn || typeof fn !== 'object') return true;
  const id = String(fn.id || '').toLowerCase();
  const invNum = String(fn.invoiceNumber || '').trim().toUpperCase();
  const clientName = String(fn.clientName || fn.clientParticulars || '').toLowerCase();
  const subject = String(fn.subject || fn.matterTitle || fn.matterReference || '').toLowerCase();
  const payRef = String(fn.paymentRef || '').toUpperCase();

  if (['MPESA-SBK78231', 'TXN-APX99214', 'CHQ-EAG00192'].includes(payRef)) {
    return true;
  }

  const matchesSeedInvoiceIdentity =
    ['fn-1', 'fn-2', 'fn-3', 'inv-1', 'inv-2', 'inv-3'].includes(id) ||
    ['INV-000001', 'INV-000002', 'INV-000003'].includes(invNum);

  const matchesSeedContent =
    clientName.includes('stanbic') ||
    clientName.includes('apex properties') ||
    clientName.includes('east africa grain') ||
    clientName.includes('grain mills') ||
    subject.includes('commercial recovery') ||
    subject.includes('elc environmental') ||
    subject.includes('tax appeals');

  return matchesSeedInvoiceIdentity && matchesSeedContent;
};

export const isDummyPayment = (p: any): boolean => {
  if (!p || typeof p !== 'object') return true;
  const id = String(p.id || '').toLowerCase();
  const payRef = String(p.paymentReference || '').trim().toUpperCase();
  const rcpNum = String(p.receiptNumber || '').trim().toUpperCase();
  const invNum = String(p.invoiceNumber || '').trim().toUpperCase();
  const invId = String(p.invoiceId || '').toLowerCase();
  const client = String(p.clientName || '').toLowerCase();

  if (['MPESA-SBK78231', 'TXN-APX99214', 'CHQ-EAG00192'].includes(payRef)) {
    return true;
  }

  const matchesSeedPaymentIdentity =
    ['pay-1', 'pay-2', 'pay-3'].includes(id) ||
    ['fn-1', 'fn-2', 'fn-3', 'inv-1', 'inv-2', 'inv-3'].includes(invId) ||
    ['MAA-RCP-2026-001', 'MAA-RCP-2026-002', 'MAA-RCP-2026-003'].includes(rcpNum) ||
    ['INV-000001', 'INV-000002', 'INV-000003'].includes(invNum);

  const matchesSeedClient =
    client.includes('stanbic') ||
    client.includes('apex properties') ||
    client.includes('east africa grain') ||
    client.includes('grain mills');

  return matchesSeedPaymentIdentity && matchesSeedClient;
};

export const loadSavedFeeNotes = (): FeeNote[] => {
  const loaded = safeGet<FeeNote[]>(STORAGE_KEYS.FEE_NOTES, []);
  const filtered = (loaded || []).filter((fn) => !isDummyFeeNote(fn));
  if (filtered.length !== loaded.length) {
    safeSet(STORAGE_KEYS.FEE_NOTES, filtered);
  }
  return filtered;
};

export const saveStoredFeeNotesCache = (feeNotes: FeeNote[]): void => {
  const cleaned = (feeNotes || []).filter((fn) => !isDummyFeeNote(fn));
  safeSet(STORAGE_KEYS.FEE_NOTES, cleaned);
  window.dispatchEvent(new CustomEvent('chambers-invoices-updated', { detail: cleaned }));
};

export const saveStoredFeeNotes = async (feeNotes: FeeNote[]): Promise<void> => {
  const cleaned = (feeNotes || []).filter((fn) => !isDummyFeeNote(fn));
  saveStoredFeeNotesCache(cleaned);
  for (const fn of cleaned) {
    ChambersCloudService.upsertFeeNote(fn).catch((err) =>
      console.warn('[Storage] Background feeNote upsert failed:', err)
    );
  }
};

export const persistSingleFeeNote = async (feeNote: FeeNote): Promise<void> => {
  if (isDummyFeeNote(feeNote)) return;
  if (feeNote.invoiceNumber) {
    recordUsedInvoiceNumber(feeNote.invoiceNumber);
  }
  // 1. Immediately persist to Supabase
  const result = await ChambersCloudService.upsertFeeNote(feeNote);
  if (!result.success) {
    console.error('[Storage] Cloud feeNote upsert failed:', result.error);
    throw new Error(result.error?.message || 'Database rejected Fee Note save.');
  }
  // 2. Update local cache & notify UI
  const current = loadSavedFeeNotes();
  const idx = current.findIndex(
    (fn) => fn.id === feeNote.id || (fn.invoiceNumber && fn.invoiceNumber === feeNote.invoiceNumber)
  );
  const updated = idx >= 0
    ? current.map((fn) => (fn.id === feeNote.id || fn.invoiceNumber === feeNote.invoiceNumber ? feeNote : fn))
    : [feeNote, ...current];
  saveStoredFeeNotesCache(updated);
};

export const deleteStoredFeeNote = async (feeNoteId: string): Promise<void> => {
  const result = await ChambersCloudService.deleteFeeNote(feeNoteId);
  if (!result.success) {
    console.error('[Storage] Cloud feeNote delete failed:', result.error);
    throw new Error(result.error?.message || 'Database rejected Fee Note deletion.');
  }
  const current = loadSavedFeeNotes().filter((fn) => fn.id !== feeNoteId);
  saveStoredFeeNotesCache(current);
};

/**
 * Computes the next sequential invoice number in the format INV-000001, INV-000002, etc.
 * Finds the highest sequence number from existing genuine fee notes and ensures consecutive progression.
 */
export const getNextSequentialInvoiceNumber = (existingInvoices?: FeeNote[]): string => {
  const allInvoices = existingInvoices && existingInvoices.length > 0 ? existingInvoices : loadSavedFeeNotes();
  const invoices = (allInvoices || []).filter((inv) => !isDummyFeeNote(inv));

  if (invoices.length === 0) {
    try {
      localStorage.removeItem('chambers_invoice_last_seq');
    } catch {}
    return 'INV-000001';
  }

  let maxSeq = 0;
  for (const inv of invoices) {
    if (!inv.invoiceNumber) continue;
    const match = inv.invoiceNumber.match(/(\d+)/);
    if (match) {
      const val = parseInt(match[1], 10);
      if (!isNaN(val) && val > maxSeq) {
        maxSeq = val;
      }
    }
  }

  try {
    const savedLast = parseInt(localStorage.getItem('chambers_invoice_last_seq') || '0', 10);
    if (!isNaN(savedLast) && savedLast > maxSeq && savedLast <= maxSeq + 1) {
      maxSeq = savedLast;
    }
  } catch {
    // Ignore storage exceptions
  }

  const nextSeq = maxSeq + 1;
  return `INV-${String(nextSeq).padStart(6, '0')}`;
};

/**
 * Records an invoice number into sequence history to guarantee consecutive numbering.
 */
export const recordUsedInvoiceNumber = (invNumber: string): void => {
  if (!invNumber) return;
  const match = invNumber.match(/(\d+)/);
  if (match) {
    const val = parseInt(match[1], 10);
    if (!isNaN(val)) {
      try {
        const cur = parseInt(localStorage.getItem('chambers_invoice_last_seq') || '0', 10);
        if (val > cur) {
          localStorage.setItem('chambers_invoice_last_seq', String(val));
        }
      } catch {
        // Ignore storage exceptions
      }
    }
  }
};

// ============================================================================
// 8. BILLING: PAYMENTS
// ============================================================================
export const loadSavedPayments = (): PaymentRecord[] => {
  const loaded = safeGet<PaymentRecord[]>(STORAGE_KEYS.PAYMENTS, []);
  const filtered = (loaded || []).filter((p) => !isDummyPayment(p));
  if (filtered.length !== loaded.length) {
    safeSet(STORAGE_KEYS.PAYMENTS, filtered);
  }
  return filtered;
};

export const saveStoredPaymentsCache = (payments: PaymentRecord[]): void => {
  const cleaned = (payments || []).filter((p) => !isDummyPayment(p));
  safeSet(STORAGE_KEYS.PAYMENTS, cleaned);
  window.dispatchEvent(new CustomEvent('chambers-payments-updated', { detail: cleaned }));
};

export const saveStoredPayments = async (payments: PaymentRecord[]): Promise<void> => {
  saveStoredPaymentsCache(payments);
  for (const pay of payments) {
    ChambersCloudService.upsertPayment(pay).catch((err) =>
      console.warn('[Storage] Background payment upsert failed:', err)
    );
  }
};

export const persistSinglePayment = async (payment: PaymentRecord): Promise<void> => {
  if (isDummyPayment(payment)) return;
  // 1. Immediately persist to Supabase
  const result = await ChambersCloudService.upsertPayment(payment);
  if (!result.success) {
    console.error('[Storage] Cloud payment upsert failed:', result.error);
    throw new Error(result.error?.message || 'Database rejected Payment record.');
  }
  // 2. Update local cache & notify UI
  const current = loadSavedPayments();
  const idx = current.findIndex((p) => p.id === payment.id || (p.receiptNumber && p.receiptNumber === payment.receiptNumber));
  const updated = idx >= 0 ? current.map((p) => (p.id === payment.id || p.receiptNumber === payment.receiptNumber ? payment : p)) : [payment, ...current];
  saveStoredPaymentsCache(updated);
};

export const deleteStoredPayment = async (paymentId: string): Promise<void> => {
  const result = await ChambersCloudService.deletePayment(paymentId);
  if (!result.success) {
    console.error('[Storage] Cloud payment delete failed:', result.error);
    throw new Error(result.error?.message || 'Database rejected Payment deletion.');
  }
  const current = loadSavedPayments().filter((p) => p.id !== paymentId);
  saveStoredPaymentsCache(current);
};

// ============================================================================
// 9. BILLING: QUOTATIONS
// ============================================================================
export const loadSavedQuotes = (): Quotation[] => {
  return safeGet<Quotation[]>(STORAGE_KEYS.QUOTES, []);
};

export const saveStoredQuotesCache = (quotes: Quotation[]): void => {
  safeSet(STORAGE_KEYS.QUOTES, quotes);
  window.dispatchEvent(new CustomEvent('chambers-quotes-updated', { detail: quotes }));
};

export const saveStoredQuotes = async (quotes: Quotation[]): Promise<void> => {
  saveStoredQuotesCache(quotes);
  for (const q of quotes) {
    ChambersCloudService.upsertQuote(q).catch((err) =>
      console.warn('[Storage] Background quote upsert failed:', err)
    );
  }
};

export const persistSingleQuote = async (quote: Quotation): Promise<void> => {
  const result = await ChambersCloudService.upsertQuote(quote);
  if (!result.success) {
    console.error('[Storage] Cloud quote upsert failed:', result.error);
    throw new Error(result.error?.message || 'Database rejected quotation record.');
  }
  const current = loadSavedQuotes();
  const idx = current.findIndex((q) => q.id === quote.id);
  const updated = idx >= 0 ? current.map((q) => (q.id === quote.id ? quote : q)) : [quote, ...current];
  saveStoredQuotesCache(updated);
};

export const deleteStoredQuote = async (quoteId: string): Promise<void> => {
  const result = await ChambersCloudService.deleteQuote(quoteId);
  if (!result.success) {
    console.error('[Storage] Cloud quote delete failed:', result.error);
    throw new Error(result.error?.message || 'Database rejected quotation deletion.');
  }
  const current = loadSavedQuotes().filter((q) => q.id !== quoteId);
  saveStoredQuotesCache(current);
};

// ============================================================================
// 10. DOCUMENTS & FOLDERS & DRAFTS
// ============================================================================
export const loadSavedDocumentItems = (): DocumentItem[] => {
  return safeGet<DocumentItem[]>(STORAGE_KEYS.DOCUMENTS, []);
};

export const saveStoredDocumentItemsCache = (docs: DocumentItem[]): void => {
  safeSet(STORAGE_KEYS.DOCUMENTS, docs);
  window.dispatchEvent(new CustomEvent('chambers-documents-updated', { detail: docs }));
};

export const saveStoredDocumentItems = async (docs: DocumentItem[]): Promise<void> => {
  saveStoredDocumentItemsCache(docs);
  for (const d of docs) {
    ChambersCloudService.upsertDocument(d).catch((err) =>
      console.warn('[Storage] Background document upsert failed:', err)
    );
  }
};

export const persistSingleDocumentItem = async (doc: DocumentItem): Promise<void> => {
  await ChambersCloudService.upsertDocument(doc);
  const current = loadSavedDocumentItems();
  const idx = current.findIndex((d) => d.id === doc.id);
  const updated = idx >= 0 ? current.map((d) => (d.id === doc.id ? doc : d)) : [doc, ...current];
  saveStoredDocumentItemsCache(updated);
};

export const deleteStoredDocumentItem = async (docId: string): Promise<void> => {
  await ChambersCloudService.deleteDocument(docId);
  const current = loadSavedDocumentItems().filter((d) => d.id !== docId);
  saveStoredDocumentItemsCache(current);
};

export const loadSavedDocumentFolders = (): DocumentFolder[] => {
  return safeGet<DocumentFolder[]>(STORAGE_KEYS.FOLDERS, []);
};

export const saveStoredDocumentFoldersCache = (folders: DocumentFolder[]): void => {
  safeSet(STORAGE_KEYS.FOLDERS, folders);
  window.dispatchEvent(new CustomEvent('chambers-folders-updated', { detail: folders }));
};

export const saveStoredDocumentFolders = async (folders: DocumentFolder[]): Promise<void> => {
  saveStoredDocumentFoldersCache(folders);
  for (const f of folders) {
    ChambersCloudService.upsertFolder(f).catch((err) =>
      console.warn('[Storage] Background folder upsert failed:', err)
    );
  }
};

export const persistSingleDocumentFolder = async (folder: DocumentFolder): Promise<void> => {
  await ChambersCloudService.upsertFolder(folder);
  const current = loadSavedDocumentFolders();
  const idx = current.findIndex((f) => f.id === folder.id);
  const updated = idx >= 0 ? current.map((f) => (f.id === folder.id ? folder : f)) : [folder, ...current];
  saveStoredDocumentFoldersCache(updated);
};

export const deleteStoredDocumentFolder = async (folderId: string): Promise<void> => {
  await ChambersCloudService.deleteFolder(folderId);
  const current = loadSavedDocumentFolders().filter((f) => f.id !== folderId);
  saveStoredDocumentFoldersCache(current);
};

export const loadSavedDocumentDrafts = (): DocumentDraft[] => {
  return safeGet<DocumentDraft[]>(STORAGE_KEYS.DRAFTS, []);
};

export const saveStoredDocumentDraftsCache = (drafts: DocumentDraft[]): void => {
  safeSet(STORAGE_KEYS.DRAFTS, drafts);
  window.dispatchEvent(new CustomEvent('chambers-drafts-updated', { detail: drafts }));
};

export const saveStoredDocumentDrafts = async (drafts: DocumentDraft[]): Promise<void> => {
  saveStoredDocumentDraftsCache(drafts);
  for (const d of drafts) {
    ChambersCloudService.upsertDraft(d).catch((err) =>
      console.warn('[Storage] Background draft upsert failed:', err)
    );
  }
};

export const persistSingleDocumentDraft = async (draft: DocumentDraft): Promise<void> => {
  await ChambersCloudService.upsertDraft(draft);
  const current = loadSavedDocumentDrafts();
  const idx = current.findIndex((d) => d.id === draft.id);
  const updated = idx >= 0 ? current.map((d) => (d.id === draft.id ? draft : d)) : [draft, ...current];
  saveStoredDocumentDraftsCache(updated);
};

export const deleteStoredDocumentDraft = async (draftId: string): Promise<void> => {
  await ChambersCloudService.deleteDraft(draftId);
  const current = loadSavedDocumentDrafts().filter((d) => d.id !== draftId);
  saveStoredDocumentDraftsCache(current);
};

// ============================================================================
// 11. CLIENT ONBOARDINGS
// ============================================================================
export const loadSavedOnboardings = (): ClientOnboardingSubmission[] => {
  return safeGet<ClientOnboardingSubmission[]>(STORAGE_KEYS.ONBOARDINGS, []);
};

export const saveStoredOnboardingsCache = (onboardings: ClientOnboardingSubmission[]): void => {
  safeSet(STORAGE_KEYS.ONBOARDINGS, onboardings);
  window.dispatchEvent(new CustomEvent('chambers-onboardings-updated', { detail: onboardings }));
};

export const saveStoredOnboardings = async (onboardings: ClientOnboardingSubmission[]): Promise<void> => {
  saveStoredOnboardingsCache(onboardings);
  for (const o of onboardings) {
    ChambersCloudService.upsertOnboarding(o).catch((err) =>
      console.warn('[Storage] Background onboarding upsert failed:', err)
    );
  }
};

export const persistSingleOnboarding = async (submission: ClientOnboardingSubmission): Promise<void> => {
  await ChambersCloudService.upsertOnboarding(submission);
  const current = loadSavedOnboardings();
  const idx = current.findIndex((o) => o.id === submission.id);
  const updated = idx >= 0 ? current.map((o) => (o.id === submission.id ? submission : o)) : [submission, ...current];
  saveStoredOnboardingsCache(updated);
};

export const deleteStoredOnboarding = async (onboardingId: string): Promise<void> => {
  await ChambersCloudService.deleteOnboarding(onboardingId);
  const current = loadSavedOnboardings().filter((o) => o.id !== onboardingId);
  saveStoredOnboardingsCache(current);
};

// ============================================================================
// 12. TIME ENTRIES
// ============================================================================
export const loadSavedTimeEntries = (): TimeEntry[] => {
  return safeGet<TimeEntry[]>(STORAGE_KEYS.TIME_ENTRIES, []);
};

export const saveStoredTimeEntriesCache = (entries: TimeEntry[]): void => {
  safeSet(STORAGE_KEYS.TIME_ENTRIES, entries);
  window.dispatchEvent(new CustomEvent('chambers-time-entries-updated', { detail: entries }));
};

export const saveStoredTimeEntries = async (entries: TimeEntry[]): Promise<void> => {
  saveStoredTimeEntriesCache(entries);
  for (const te of entries) {
    ChambersCloudService.upsertTimeEntry(te).catch((err) =>
      console.warn('[Storage] Background time entry upsert failed:', err)
    );
  }
};

export const persistSingleTimeEntry = async (entry: TimeEntry): Promise<void> => {
  await ChambersCloudService.upsertTimeEntry(entry);
  const current = loadSavedTimeEntries();
  const idx = current.findIndex((te) => te.id === entry.id);
  const updated = idx >= 0 ? current.map((te) => (te.id === entry.id ? entry : te)) : [entry, ...current];
  saveStoredTimeEntriesCache(updated);
};

export const deleteStoredTimeEntry = async (entryId: string): Promise<void> => {
  await ChambersCloudService.deleteTimeEntry(entryId);
  const current = loadSavedTimeEntries().filter((te) => te.id !== entryId);
  saveStoredTimeEntriesCache(current);
};

// ============================================================================
// 13. HRM: LEAVE REQUESTS & BALANCES
// ============================================================================
export type StoredLeaveRequest = LeaveRequest;
export type StoredLeaveBalance = LeaveBalance;

export const loadSavedLeaveRequests = (): StoredLeaveRequest[] => {
  return safeGet<StoredLeaveRequest[]>(STORAGE_KEYS.LEAVE_REQUESTS, []);
};

export const saveStoredLeaveRequestsCache = (requests: StoredLeaveRequest[]): void => {
  safeSet(STORAGE_KEYS.LEAVE_REQUESTS, requests);
  window.dispatchEvent(new CustomEvent('chambers-leave-requests-updated', { detail: requests }));
};

export const saveStoredLeaveRequests = async (requests: StoredLeaveRequest[]): Promise<void> => {
  saveStoredLeaveRequestsCache(requests);
  for (const lr of requests) {
    ChambersCloudService.upsertLeaveRequest(lr).catch((err) =>
      console.warn('[Storage] Background leave request upsert failed:', err)
    );
  }
};

export const persistSingleLeaveRequest = async (request: StoredLeaveRequest): Promise<void> => {
  await ChambersCloudService.upsertLeaveRequest(request);
  const current = loadSavedLeaveRequests();
  const idx = current.findIndex((lr) => lr.id === request.id);
  const updated = idx >= 0 ? current.map((lr) => (lr.id === request.id ? request : lr)) : [request, ...current];
  saveStoredLeaveRequestsCache(updated);
};

export const deleteStoredLeaveRequest = async (requestId: string): Promise<void> => {
  await ChambersCloudService.deleteLeaveRequest(requestId);
  const current = loadSavedLeaveRequests().filter((lr) => lr.id !== requestId);
  saveStoredLeaveRequestsCache(current);
};

export const loadSavedLeaveBalances = (fallback?: StoredLeaveBalance[]): StoredLeaveBalance[] => {
  return safeGet<StoredLeaveBalance[]>(STORAGE_KEYS.LEAVE_BALANCES, fallback || []);
};

export const saveStoredLeaveBalancesCache = (balances: StoredLeaveBalance[]): void => {
  safeSet(STORAGE_KEYS.LEAVE_BALANCES, balances);
  window.dispatchEvent(new CustomEvent('chambers-leave-balances-updated', { detail: balances }));
};

export const saveStoredLeaveBalances = async (balances: StoredLeaveBalance[]): Promise<void> => {
  saveStoredLeaveBalancesCache(balances);
  for (const lb of balances) {
    ChambersCloudService.upsertLeaveBalance(lb).catch((err) =>
      console.warn('[Storage] Background leave balance upsert failed:', err)
    );
  }
};

export const persistSingleLeaveBalance = async (balance: StoredLeaveBalance): Promise<void> => {
  await ChambersCloudService.upsertLeaveBalance(balance);
  const current = loadSavedLeaveBalances();
  const exists = current.some((b) => b.staffName === balance.staffName && b.role === balance.role);
  const updated = exists
    ? current.map((b) => (b.staffName === balance.staffName && b.role === balance.role ? balance : b))
    : [...current, balance];
  saveStoredLeaveBalancesCache(updated);
};

// ============================================================================
// 14. CENTRAL CLOUD SYNCHRONIZATION RUNNER
// ============================================================================
/**
 * Hydrates all collections directly from Supabase, updating regional caches.
 */
export async function syncAllChambersDataFromCloud(user: Advocate): Promise<{
  matters: LegalMatter[];
  tasks: TaskItem[];
  clients: Client[];
  deadlines: DeadlineItem[];
  activities: ActivityLog[];
  notifications: NotificationItem[];
  feeNotes: FeeNote[];
  payments: PaymentRecord[];
  quotes: Quotation[];
  documents: DocumentItem[];
  folders: DocumentFolder[];
  drafts: DocumentDraft[];
  onboardings: ClientOnboardingSubmission[];
  timeEntries: TimeEntry[];
  leaveRequests: LeaveRequest[];
  leaveBalances: LeaveBalance[];
  authRequired?: boolean;
  authError?: string | null;
  authCode?: string | null;
  serverUnconfigured?: boolean;
  snapshotMeta?: {
    callerId?: string;
    callerEmail?: string;
    callerRole?: string;
    canViewAll?: boolean;
    canBilling?: boolean;
    rawCounts?: Record<string, number | null>;
    tableErrors?: Record<string, string>;
  };
}> {
  let [
    matters,
    tasks,
    clients,
    deadlines,
    activities,
    notifications,
    feeNotes,
    payments,
    quotes,
    documents,
    folders,
    drafts,
    onboardings,
    timeEntries,
    leaveRequests,
    leaveBalances,
    snapshot,
  ] = await Promise.all([
    ChambersCloudService.fetchMatters(user),
    ChambersCloudService.fetchTasks(user),
    ChambersCloudService.fetchClients(),
    ChambersCloudService.fetchDeadlines(user),
    ChambersCloudService.fetchActivities(),
    ChambersCloudService.fetchNotifications(user.email),
    ChambersCloudService.fetchFeeNotes(),
    ChambersCloudService.fetchPayments(),
    ChambersCloudService.fetchQuotes(),
    ChambersCloudService.fetchDocuments(),
    ChambersCloudService.fetchFolders(),
    ChambersCloudService.fetchDrafts(),
    ChambersCloudService.fetchOnboardings(),
    ChambersCloudService.fetchTimeEntries(),
    ChambersCloudService.fetchLeaveRequests(),
    ChambersCloudService.fetchLeaveBalances(),
    ChambersCloudService.fetchWorkspaceSnapshotFromServer(),
  ]);

  // Union helper so partial client-side RLS subsets never hide records returned by the authenticated server snapshot
  const mergeById = <T extends Record<string, any>>(
    clientList: T[] | null | undefined,
    serverList: T[] | null | undefined,
    keyField: string = 'id'
  ): T[] | null => {
    if (serverList == null && clientList == null) return null;
    if (serverList == null) return clientList || null;
    if (clientList == null || clientList.length === 0) return serverList;
    if (serverList.length === 0) return clientList;

    const map = new Map<string, T>();
    for (const item of clientList) {
      if (!item) continue;
      const key = String(item[keyField] ?? '');
      if (key) map.set(key, item);
    }
    for (const item of serverList) {
      if (!item) continue;
      const key = String(item[keyField] ?? '');
      if (key) map.set(key, item);
    }
    return Array.from(map.values());
  };

  let authRequired = false;
  let serverUnconfigured = false;

  if (snapshot?.authRequired) {
    authRequired = true;
  } else if (snapshot?.serverUnconfigured) {
    serverUnconfigured = true;
  } else if (snapshot) {
    matters = mergeById(matters, snapshot.matters);
    tasks = mergeById(tasks, snapshot.tasks);
    clients = mergeById(clients, snapshot.clients);
    deadlines = mergeById(deadlines, snapshot.deadlines);
    activities = mergeById(activities, snapshot.activities);
    notifications = mergeById(notifications, snapshot.notifications);
    feeNotes = mergeById(feeNotes, snapshot.feeNotes);
    payments = mergeById(payments, snapshot.payments);
    quotes = mergeById(quotes, snapshot.quotes);
    documents = mergeById(documents, snapshot.documents);
    folders = mergeById(folders, snapshot.folders);
    drafts = mergeById(drafts, snapshot.drafts);
    onboardings = mergeById(onboardings, snapshot.onboardings);
    timeEntries = mergeById(timeEntries, snapshot.timeEntries);
    leaveRequests = mergeById(leaveRequests, snapshot.leaveRequests);
    leaveBalances = mergeById(leaveBalances, snapshot.leaveBalances, 'staffName');
    if (snapshot.chambersSettings) {
      saveChambersSettingsCache(snapshot.chambersSettings);
    }
  }

  const tableErrors = snapshot?.meta?.tableErrors || {};

  // Only overwrite existing localStorage cache if the cloud/server returned valid data (or if cache is empty).
  // Never wipe populated local cache with [] if auth failed, server wasn't reachable, or table query errored.
  const canUpdateCache = <T>(
    incoming: T[] | null | undefined,
    existing: T[],
    tableKey?: string
  ): incoming is T[] => {
    if (incoming == null) return false;
    if (
      incoming.length === 0 &&
      existing.length > 0 &&
      (authRequired || serverUnconfigured || (tableKey && Boolean(tableErrors[tableKey])))
    ) {
      return false;
    }
    return true;
  };

  if (canUpdateCache(matters, loadSavedMatters(), 'matters')) saveStoredMattersCache(matters);
  if (canUpdateCache(tasks, loadSavedTasks(), 'tasks')) saveStoredTasksCache(tasks);
  if (canUpdateCache(clients, loadSavedClients(), 'clients')) saveStoredClientsCache(clients);
  if (canUpdateCache(deadlines, loadSavedDeadlines(), 'deadlines')) saveStoredDeadlinesCache(deadlines);
  if (canUpdateCache(activities, loadSavedActivities(), 'activities')) saveStoredActivitiesCache(activities);
  if (canUpdateCache(notifications, loadSavedNotifications(), 'notifications')) saveStoredNotificationsCache(notifications);
  if (canUpdateCache(feeNotes, loadSavedFeeNotes(), 'fee_notes')) saveStoredFeeNotesCache(feeNotes);
  if (canUpdateCache(payments, loadSavedPayments(), 'payments')) saveStoredPaymentsCache(payments);
  if (canUpdateCache(quotes, loadSavedQuotes(), 'quotations')) saveStoredQuotesCache(quotes);
  if (canUpdateCache(documents, loadSavedDocumentItems(), 'documents')) saveStoredDocumentItemsCache(documents);
  if (canUpdateCache(folders, loadSavedDocumentFolders(), 'document_folders')) saveStoredDocumentFoldersCache(folders);
  if (canUpdateCache(drafts, loadSavedDocumentDrafts(), 'document_drafts')) saveStoredDocumentDraftsCache(drafts);
  if (canUpdateCache(onboardings, loadSavedOnboardings(), 'client_onboardings')) saveStoredOnboardingsCache(onboardings);
  if (canUpdateCache(timeEntries, loadSavedTimeEntries(), 'time_entries')) saveStoredTimeEntriesCache(timeEntries);
  if (canUpdateCache(leaveRequests, loadSavedLeaveRequests(), 'leave_requests')) saveStoredLeaveRequestsCache(leaveRequests);
  if (canUpdateCache(leaveBalances, loadSavedLeaveBalances(), 'leave_balances')) saveStoredLeaveBalancesCache(leaveBalances);

  return {
    matters: matters != null ? matters : loadSavedMatters(),
    tasks: tasks != null ? tasks : loadSavedTasks(),
    clients: clients != null ? clients : loadSavedClients(),
    deadlines: deadlines != null ? deadlines : loadSavedDeadlines(),
    activities: activities != null ? activities : loadSavedActivities(),
    notifications: notifications != null ? notifications : loadSavedNotifications(),
    feeNotes: feeNotes != null ? feeNotes : loadSavedFeeNotes(),
    payments: payments != null ? payments : loadSavedPayments(),
    quotes: quotes != null ? quotes : loadSavedQuotes(),
    documents: documents != null ? documents : loadSavedDocumentItems(),
    folders: folders != null ? folders : loadSavedDocumentFolders(),
    drafts: drafts != null ? drafts : loadSavedDocumentDrafts(),
    onboardings: onboardings != null ? onboardings : loadSavedOnboardings(),
    timeEntries: timeEntries != null ? timeEntries : loadSavedTimeEntries(),
    leaveRequests: leaveRequests != null ? leaveRequests : loadSavedLeaveRequests(),
    leaveBalances: leaveBalances != null ? leaveBalances : loadSavedLeaveBalances(),
    authRequired,
    authError: snapshot?.authError || null,
    authCode: snapshot?.authCode || null,
    serverUnconfigured,
    snapshotMeta: snapshot?.meta,
  };
}

/**
 * Synchronizes and hydrates local cache from the central server database.
 * Merges records to guarantee that all fee notes, payments, matters, and clients are visible.
 */
export async function hydrateFromCentralDatabase(user?: Advocate): Promise<void> {
  const activeUser = user || getStoredAuthSession()?.advocate;
  if (!activeUser) return;

  try {
    let [cloudFeeNotes, cloudPayments, cloudMatters, cloudClients, snapshot] = await Promise.all([
      ChambersCloudService.fetchFeeNotes().catch(() => null),
      ChambersCloudService.fetchPayments().catch(() => null),
      ChambersCloudService.fetchMatters(activeUser).catch(() => null),
      ChambersCloudService.fetchClients().catch(() => null),
      ChambersCloudService.fetchWorkspaceSnapshotFromServer().catch(() => null),
    ]);

    const mergeById = <T extends Record<string, any>>(
      clientList: T[] | null | undefined,
      serverList: T[] | null | undefined
    ): T[] | null => {
      if (serverList == null && clientList == null) return null;
      if (serverList == null) return clientList || null;
      if (clientList == null || clientList.length === 0) return serverList;
      if (serverList.length === 0) return clientList;
      const map = new Map<string, T>();
      for (const item of clientList) if (item?.id) map.set(String(item.id), item);
      for (const item of serverList) if (item?.id) map.set(String(item.id), item);
      return Array.from(map.values());
    };

    if (snapshot && !snapshot.authRequired && !snapshot.serverUnconfigured) {
      cloudFeeNotes = mergeById(cloudFeeNotes, snapshot.feeNotes);
      cloudPayments = mergeById(cloudPayments, snapshot.payments);
      cloudMatters = mergeById(cloudMatters, snapshot.matters);
      cloudClients = mergeById(cloudClients, snapshot.clients);
    }

    if (cloudFeeNotes && Array.isArray(cloudFeeNotes)) {
      const validRemoteFeeNotes = cloudFeeNotes.filter((fn: any) => !isDummyFeeNote(fn));
      validRemoteFeeNotes.sort((a, b) => {
        const seqA = parseInt(a.invoiceNumber?.replace(/\D/g, '') || '0', 10);
        const seqB = parseInt(b.invoiceNumber?.replace(/\D/g, '') || '0', 10);
        return seqA - seqB;
      });
      saveStoredFeeNotesCache(validRemoteFeeNotes);
      if (validRemoteFeeNotes.length === 0) {
        try {
          localStorage.removeItem('chambers_invoice_last_seq');
        } catch {}
      } else {
        validRemoteFeeNotes.forEach((fn) => {
          if (fn.invoiceNumber) recordUsedInvoiceNumber(fn.invoiceNumber);
        });
      }
    }

    if (cloudPayments && Array.isArray(cloudPayments)) {
      const validRemotePayments = cloudPayments.filter((p: any) => !isDummyPayment(p));
      saveStoredPaymentsCache(validRemotePayments);
    }

    if (cloudMatters && Array.isArray(cloudMatters)) {
      const validRemoteMatters = cloudMatters.filter((m: any) => !isDummyMatter(m));
      saveStoredMattersCache(validRemoteMatters);
    }

    if (cloudClients && Array.isArray(cloudClients)) {
      saveStoredClientsCache(cloudClients);
    }
  } catch (err) {
    console.warn('[Storage] Hydration from Supabase failed:', err);
  }
}

export function initChambersDatabaseSync(): () => void {
  // Synchronization is driven by authenticated user context via syncAllChambersDataFromCloud
  return () => {};
}
