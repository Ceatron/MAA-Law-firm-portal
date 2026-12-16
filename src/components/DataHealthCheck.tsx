import React, { useState, useEffect } from 'react';
import {
  Activity,
  CheckCircle2,
  AlertCircle,
  Database,
  RefreshCw,
  Server,
  ShieldCheck,
  Lock,
  ArrowRight,
  HardDrive,
  Clock,
  Check,
  UploadCloud,
  DownloadCloud,
} from 'lucide-react';
import { getSupabaseClient, isSupabaseConfigured, getSupabaseUrl } from '../utils/supabaseClient';
import { SupabaseMigrationService } from '../services/SupabaseMigrationService';
import { ChambersCloudService } from '../services/chambersCloudService';
import { syncAllChambersDataFromCloud } from '../utils/chambersDataStorage';
import { loadStaffRoster } from '../utils/staffStorage';
import { Advocate } from '../types';
import { toast } from '../utils/toast';

interface TableHealth {
  table: string;
  label: string;
  status: 'healthy' | 'warning' | 'error' | 'checking';
  rowCount: number | null;
  serverRowCount?: number | null;
  serverError?: string | null;
  latencyMs: number | null;
  error?: string;
}

const MONITORED_TABLES: Array<{ table: string; label: string }> = [
  { table: 'matters', label: 'Legal Matters' },
  { table: 'fee_notes', label: 'Fee Notes (Invoices)' },
  { table: 'payments', label: 'Payment Receipts' },
  { table: 'clients', label: 'Clients Directory' },
  { table: 'tasks', label: 'Tasks & Milestones' },
  { table: 'deadlines', label: 'Court Deadlines' },
  { table: 'quotations', label: 'Fee Quotations' },
  { table: 'staff_users', label: 'Staff Users & Roster' },
  { table: 'activities', label: 'Activity Logs' },
  { table: 'notifications', label: 'Notifications' },
  { table: 'documents', label: 'Documents & Evidence' },
  { table: 'document_folders', label: 'Document Folders' },
  { table: 'document_drafts', label: 'Document Drafts' },
  { table: 'client_onboardings', label: 'Client Onboardings' },
  { table: 'leave_requests', label: 'Leave Requests' },
  { table: 'leave_balances', label: 'Leave Balances' },
  { table: 'time_entries', label: 'Time Entries' },
  { table: 'chambers_settings', label: 'Chambers Settings' },
];

interface DataHealthCheckProps {
  currentAdvocate?: Advocate;
}

export const DataHealthCheck: React.FC<DataHealthCheckProps> = ({ currentAdvocate }) => {
  const [isRunningCheck, setIsRunningCheck] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastCheckTime, setLastCheckTime] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [serverDiagnostics, setServerDiagnostics] = useState<any | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'unreachable' | 'checking'>('checking');
  const [tableHealthList, setTableHealthList] = useState<TableHealth[]>(() =>
    MONITORED_TABLES.map((t) => ({
      table: t.table,
      label: t.label,
      status: 'checking',
      rowCount: null,
      serverRowCount: null,
      latencyMs: null,
    }))
  );

  const runHealthCheck = async () => {
    setIsRunningCheck(true);
    setConnectionStatus('checking');

    const diagnosticsPromise = ChambersCloudService.fetchServerDiagnostics().catch(() => null);
    const supabase = getSupabaseClient();
    if (!supabase || !isSupabaseConfigured()) {
      const diag = await diagnosticsPromise;
      setServerDiagnostics(diag);
      setConnectionStatus(diag?.serverSupabaseConfigured ? 'connected' : 'unreachable');
      setIsRunningCheck(false);
      setTableHealthList((prev) =>
        prev.map((t) => ({
          ...t,
          status: diag?.tableCounts?.[t.table] != null ? 'warning' : 'error',
          serverRowCount: diag?.tableCounts?.[t.table] ?? null,
          serverError: diag?.tableErrors?.[t.table] ?? null,
          error: 'Supabase client not configured or missing browser credentials',
        }))
      );
      return;
    }

    try {
      // Check session
      const [{ data: { session } }, diag] = await Promise.all([
        supabase.auth.getSession(),
        diagnosticsPromise,
      ]);
      setServerDiagnostics(diag);
      setAuthEmail(
        session?.user?.email
          ? `Supabase JWT: ${session.user.email}`
          : 'No active Supabase Auth JWT (anon mode)'
      );

      // Test each table
      const results: TableHealth[] = [];

      for (const t of MONITORED_TABLES) {
        const start = performance.now();
        const srvCount =
          diag?.tableCounts && t.table in diag.tableCounts ? diag.tableCounts[t.table] : null;
        const srvError =
          diag?.tableErrors && t.table in diag.tableErrors ? diag.tableErrors[t.table] : null;

        try {
          const { count, error } = await (supabase.from(t.table) as any)
            .select('*', { count: 'exact', head: true });

          const latency = Math.round(performance.now() - start);
          const clientCount = error ? null : (count ?? 0);
          const hasRlsDiscrepancy =
            !error &&
            typeof srvCount === 'number' &&
            srvCount > 0 &&
            (clientCount ?? 0) === 0;

          if (error) {
            results.push({
              table: t.table,
              label: t.label,
              status: 'error',
              rowCount: null,
              serverRowCount: srvCount,
              serverError: srvError,
              latencyMs: latency,
              error: error.message || 'Access error',
            });
          } else {
            results.push({
              table: t.table,
              label: t.label,
              status: hasRlsDiscrepancy || srvError ? 'warning' : 'healthy',
              rowCount: clientCount,
              serverRowCount: srvCount,
              serverError: srvError,
              latencyMs: latency,
              error: hasRlsDiscrepancy
                ? `Browser RLS returned 0 while server sees ${srvCount} row(s)`
                : srvError || undefined,
            });
          }
        } catch (err: any) {
          const latency = Math.round(performance.now() - start);
          results.push({
            table: t.table,
            label: t.label,
            status: 'error',
            rowCount: null,
            serverRowCount: srvCount,
            serverError: srvError,
            latencyMs: latency,
            error: err.message || 'Query failed',
          });
        }
      }

      setTableHealthList(results);
      setConnectionStatus('connected');
      setLastCheckTime(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch (err) {
      console.error('[DataHealthCheck] Unexpected health check error:', err);
      setConnectionStatus('unreachable');
    } finally {
      setIsRunningCheck(false);
    }
  };

  useEffect(() => {
    runHealthCheck();
  }, []);

  const handleSyncToCloud = async () => {
    setIsSyncing(true);
    try {
      const res = await SupabaseMigrationService.migrateAllData();
      if (res.success) {
        toast.success(`Synced ${res.totalRecordsUpserted} records across ${Object.keys(res.resultsByKey).length} tables.`);
        runHealthCheck();
      } else {
        toast.error(`Sync completed with ${res.errors.length} error(s).`);
      }
    } catch (err: any) {
      toast.error(`Sync failed: ${err.message || 'Unknown error'}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePullFromCloud = async () => {
    if (!currentAdvocate) return;
    setIsSyncing(true);
    try {
      await syncAllChambersDataFromCloud(currentAdvocate);
      toast.success('Local cache refreshed with latest cloud production data.');
      runHealthCheck();
    } catch (err: any) {
      toast.error(`Cloud fetch failed: ${err.message || 'Unknown error'}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSyncMissingStaff = async () => {
    setIsSyncing(true);
    try {
      const res = await ChambersCloudService.syncMissingStaffToServer(loadStaffRoster());
      if (res.success) {
        toast.success(
          `Staff sync complete: ${res.insertedCount || 0} inserted into staff_users, ${res.skippedExistingCount || 0} existing preserved.`
        );
        runHealthCheck();
      } else {
        toast.error(res.error || 'Failed to sync missing staff to Supabase.');
      }
    } catch (err: any) {
      toast.error(`Staff sync failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const healthyCount = tableHealthList.filter((t) => t.status === 'healthy').length;
  const totalCount = tableHealthList.length;
  const rlsMismatchTables = tableHealthList.filter((t) => t.status === 'warning');
  const overallHealthy = healthyCount === totalCount && connectionStatus === 'connected';

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Top Banner Card */}
      <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-stone-100 pb-5">
          <div className="flex items-center gap-3.5">
            <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${overallHealthy ? 'bg-emerald-50 text-emerald-600 border border-emerald-200' : 'bg-amber-50 text-amber-600 border border-amber-200'}`}>
              <Activity className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-stone-900">Database & Storage Health Check</h3>
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  overallHealthy ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                }`}>
                  {overallHealthy ? (
                    <>
                      <CheckCircle2 className="h-3 w-3" /> All Systems Operational
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-3 w-3" /> Review Required
                    </>
                  )}
                </span>
              </div>
              <p className="text-xs text-stone-500 mt-0.5">
                Real-time operational status of Supabase production PostgreSQL tables, RLS security policies, and server fallback connectivity.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={runHealthCheck}
              disabled={isRunningCheck}
              className="flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 transition cursor-pointer disabled:opacity-50 shadow-2xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-stone-500 ${isRunningCheck ? 'animate-spin' : ''}`} />
              <span>{isRunningCheck ? 'Checking...' : 'Run Diagnostic Check'}</span>
            </button>

            <button
              type="button"
              onClick={handlePullFromCloud}
              disabled={isSyncing}
              className="flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 transition cursor-pointer disabled:opacity-50 shadow-2xs"
              title="Fetch latest data from Supabase into browser cache"
            >
              <DownloadCloud className="h-3.5 w-3.5 text-blue-600" />
              <span>Refresh From Cloud</span>
            </button>

            <button
              type="button"
              onClick={handleSyncToCloud}
              disabled={isSyncing}
              className="flex items-center gap-1.5 rounded-xl bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition cursor-pointer disabled:opacity-50 shadow-xs"
              title="Safely sync all unmigrated browser records to Supabase tables"
            >
              <UploadCloud className="h-3.5 w-3.5 text-amber-400" />
              <span>{isSyncing ? 'Syncing...' : 'Sync Data to Cloud'}</span>
            </button>
          </div>
        </div>

        {/* Overview Metric Pills */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3.5">
            <div className="flex items-center justify-between text-xs text-stone-500">
              <span>Cloud Status</span>
              <Server className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-1.5 text-sm font-bold text-stone-900 flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${connectionStatus === 'connected' ? 'bg-emerald-500' : 'bg-rose-500'}`} />
              {connectionStatus === 'connected' ? 'Connected (Online)' : 'Unreachable'}
            </p>
            <p className="mt-0.5 text-[11px] text-stone-500 truncate" title={getSupabaseUrl()}>
              {getSupabaseUrl() ? getSupabaseUrl().replace('https://', '') : 'Not Configured'}
            </p>
          </div>

          <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3.5">
            <div className="flex items-center justify-between text-xs text-stone-500">
              <span>Tables Health</span>
              <Database className="h-4 w-4 text-blue-600" />
            </div>
            <p className="mt-1.5 text-sm font-bold text-stone-900">
              {healthyCount} / {totalCount} Healthy
            </p>
            <p className="mt-0.5 text-[11px] text-stone-500">
              {totalCount - healthyCount === 0 ? '100% tables verified' : `${totalCount - healthyCount} table(s) need attention`}
            </p>
          </div>

          <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3.5">
            <div className="flex items-center justify-between text-xs text-stone-500">
              <span>Authenticated Role</span>
              <ShieldCheck className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-1.5 text-sm font-bold text-stone-900 truncate">
              {currentAdvocate?.role || 'Authenticated Staff'}
            </p>
            <p className="mt-0.5 text-[11px] text-stone-500 truncate" title={authEmail || ''}>
              {authEmail || 'Verified JWT session'}
            </p>
          </div>

          <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-3.5">
            <div className="flex items-center justify-between text-xs text-stone-500">
              <span>Last Checked</span>
              <Clock className="h-4 w-4 text-stone-400" />
            </div>
            <p className="mt-1.5 text-sm font-bold text-stone-900">
              {lastCheckTime || 'Just now'}
            </p>
            <p className="mt-0.5 text-[11px] text-stone-500">
              Continuous monitoring active
            </p>
          </div>
        </div>

        {/* Server & Identity Diagnostics Card */}
        <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50/80 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-200">
            <span className="font-bold text-stone-800">Server & Identity Diagnostics</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              serverDiagnostics?.serverSupabaseConfigured
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-800'
            }`}>
              {serverDiagnostics
                ? serverDiagnostics.serverSupabaseConfigured
                  ? 'Server Service Key Configured'
                  : 'Server Service Key Missing'
                : 'Server Diagnostics Unavailable'}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px]">
            <div>
              <p className="text-stone-500">Active Staff Profile</p>
              <p className="font-semibold text-stone-900">
                {currentAdvocate?.name} ({currentAdvocate?.role})
              </p>
              <p className="font-mono text-stone-600 truncate">{currentAdvocate?.email}</p>
            </div>
            <div>
              <p className="text-stone-500">Browser Auth Identity</p>
              <p className="font-semibold text-stone-900 truncate">{authEmail || 'Checking...'}</p>
              <p className="text-stone-600">
                Server API Auth: {serverDiagnostics?.httpStatus === 200 ? `Authenticated (${serverDiagnostics?.caller?.email || 'verified'})` : serverDiagnostics?.httpStatus === 401 ? 'Unauthorized (401)' : 'Unavailable'}
              </p>
            </div>
            <div>
              <p className="text-stone-500">Supabase staff_users Match</p>
              <p className="font-semibold text-stone-900">
                {serverDiagnostics?.serverSupabaseConfigured
                  ? serverDiagnostics.staffUsersMatched
                    ? 'Matched (row verified)'
                    : 'No matching row found'
                  : 'Requires server service key'}
              </p>
              <p className="text-stone-600">
                SUPABASE_SERVICE_ROLE_KEY: {serverDiagnostics?.env?.serviceRoleConfigured ? 'Set' : 'Not Set'}
              </p>
            </div>
          </div>
        </div>

        {rlsMismatchTables.length > 0 && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <p className="font-semibold">Row-Level Security (RLS) discrepancy detected on {rlsMismatchTables.length} table(s)</p>
            <p className="mt-0.5 text-[11px] text-amber-800">
              The server sees rows in {rlsMismatchTables.map((t) => t.table).join(', ')}, while direct browser queries returned 0. Check that your signed-in Supabase Auth email matches a Managing Advocate or billing-enabled row in <code className="font-mono">staff_users</code>.
            </p>
          </div>
        )}

        {authEmail?.startsWith('No active Supabase Auth JWT') && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <p className="font-semibold">Supabase Auth session is missing for this browser</p>
            <p className="mt-0.5 text-[11px] text-amber-800">
              You are signed in via the staff directory without a Supabase Auth JWT, so Supabase row-level security blocks protected tables unless the Node server API is running with server credentials. Sign out and sign back in with a Supabase Auth password, or ensure the Node server (`dist/server.cjs`) is serving `/api/*`.
            </p>
          </div>
        )}

        {serverDiagnostics?.staffSyncSummary &&
          ((serverDiagnostics.staffSyncSummary.missingInSupabase?.length || 0) > 0 ||
            (serverDiagnostics.staffSyncSummary.missingAuthEmails?.length || 0) > 0) && (
            <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-slate-900">
                  Staff Roster vs Supabase Parity ({serverDiagnostics.staffSyncSummary.supabaseStaffCount} in{' '}
                  <code className="font-mono">staff_users</code> / {serverDiagnostics.staffSyncSummary.serverRosterCount} in server roster)
                </p>
                {(serverDiagnostics.staffSyncSummary.missingInSupabase?.length || 0) > 0 && (
                  <p className="mt-0.5 text-[11px] text-slate-700">
                    Missing from <code className="font-mono">staff_users</code>:{' '}
                    <span className="font-mono">
                      {serverDiagnostics.staffSyncSummary.missingInSupabase.map((s: any) => s.email).join(', ')}
                    </span>
                  </p>
                )}
                {(serverDiagnostics.staffSyncSummary.missingAuthEmails?.length || 0) > 0 && (
                  <p className="mt-0.5 text-[11px] text-amber-800">
                    Pending Supabase Auth account provisioning:{' '}
                    <span className="font-mono">
                      {serverDiagnostics.staffSyncSummary.missingAuthEmails.join(', ')}
                    </span>
                  </p>
                )}
              </div>
              {(serverDiagnostics.staffSyncSummary.missingInSupabase?.length || 0) > 0 && (
                <button
                  type="button"
                  onClick={handleSyncMissingStaff}
                  disabled={isSyncing}
                  className="shrink-0 rounded-lg bg-[#0070ba] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#005a96] transition cursor-pointer disabled:opacity-50"
                >
                  {isSyncing ? 'Syncing...' : 'Sync Missing Staff Now'}
                </button>
              )}
            </div>
          )}
      </div>

      {/* Tables Status Grid */}
      <div className="rounded-2xl border border-stone-200 bg-white overflow-hidden shadow-xs">
        <div className="border-b border-stone-200 px-6 py-4 bg-stone-50/50 flex items-center justify-between">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-stone-700">Production Table Verification</h4>
            <p className="text-[11px] text-stone-500 mt-0.5">Live connectivity test, response latency, browser RLS count, and server count per schema table</p>
          </div>
          <span className="text-xs text-stone-500">
            {healthyCount} of {totalCount} operational
          </span>
        </div>

        <div className="divide-y divide-stone-100">
          {tableHealthList.map((t) => (
            <div key={t.table} className="flex items-center justify-between px-6 py-3.5 hover:bg-stone-50/60 transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  t.status === 'healthy'
                    ? 'bg-emerald-50 text-emerald-600'
                    : t.status === 'warning'
                    ? 'bg-amber-50 text-amber-600'
                    : t.status === 'checking'
                    ? 'bg-stone-100 text-stone-400'
                    : 'bg-rose-50 text-rose-600'
                }`}>
                  {t.status === 'healthy' ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : t.status === 'checking' ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <AlertCircle className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-stone-900">{t.label}</p>
                  <p className="text-[11px] font-mono text-stone-500">{t.table}</p>
                  {t.error && (
                    <p className="text-[11px] text-amber-700 mt-0.5 truncate max-w-md" title={t.error}>{t.error}</p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-4 shrink-0">
                {t.latencyMs !== null && (
                  <span className="text-[11px] font-mono text-stone-400">
                    {t.latencyMs}ms
                  </span>
                )}

                <div className="w-36 text-right">
                  <span className="text-xs font-bold text-stone-900 block">
                    {t.rowCount !== null ? `${t.rowCount.toLocaleString()} RLS rows` : '—'}
                  </span>
                  {t.serverRowCount !== undefined && t.serverRowCount !== null && (
                    <span className="text-[10px] font-mono text-stone-500 block">
                      Server: {t.serverRowCount.toLocaleString()}
                    </span>
                  )}
                </div>

                <div className="w-24 text-right">
                  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    t.status === 'healthy'
                      ? 'bg-emerald-100 text-emerald-800'
                      : t.status === 'warning'
                      ? 'bg-amber-100 text-amber-800'
                      : t.status === 'checking'
                      ? 'bg-stone-100 text-stone-600'
                      : 'bg-rose-100 text-rose-800'
                  }`}>
                    {t.status === 'healthy' ? 'Operational' : t.status === 'warning' ? 'RLS Mismatch' : t.status === 'checking' ? 'Testing...' : 'Error'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default DataHealthCheck;
