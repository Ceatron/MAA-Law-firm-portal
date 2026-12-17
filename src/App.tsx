import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { OverviewDashboard } from './components/OverviewDashboard';
import { NewMatterModal } from './components/NewMatterModal';
import { MatterDetailDrawer } from './components/MatterDetailDrawer';
import { SearchModal } from './components/SearchModal';
import { NotificationsPopover } from './components/NotificationsPopover';
import { TaskEmailNotificationModal } from './components/TaskEmailNotificationModal';
import { AdminBackupModal } from './components/AdminBackupModal';
import { Mail, CheckCircle2, X as CloseIcon, AlertCircle, AlertTriangle, Info } from 'lucide-react';
import { ToastItem, toast } from './utils/toast';
import {
  AssignmentEmailPayload,
  createMatterAssignmentNotification,
  createTaskAssignmentNotification,
  dispatchAssignmentEmail,
} from './utils/assignmentNotificationService';

import { MattersView } from './components/views/MattersView';
import { ClientsView } from './components/views/ClientsView';
import { TasksView } from './components/views/TasksView';
import { NoticeBoardView } from './components/views/NoticeBoardView';
import { HRMView } from './components/views/HRMView';
import { CalendarView } from './components/views/CalendarView';
import { BillingView } from './components/views/BillingView';
import { DocumentsView } from './components/views/DocumentsView';
import { TeamView } from './components/views/TeamView';
import { SettingsView } from './components/views/SettingsView';
import { ClientServicesView } from './components/views/ClientServicesView';
import { AuditTrailView } from './components/views/AuditTrailView';
import { ReportsView } from './components/views/ReportsView';

import { mockAdvocates } from './data/mockData';
import {
  LegalMatter,
  DeadlineItem,
  MatterStatus,
  Advocate,
  Client,
  TaskItem,
  FeeNote,
  PaymentRecord,
  TimeEntry,
} from './types';
import { LandingPage } from './components/LandingPage';
import { loadStaffRoster, isSysAdminUser, mergeRemoteStaffRoster } from './utils/staffStorage';
import {
  getStoredAuthSession,
  saveAuthSession,
  clearAuthSession,
} from './utils/authStorage';
import { clearInMemoryAuthToken, getInMemoryAuthToken, setInMemoryAuthToken } from './utils/authTokenMemory';
import {
  loadSavedMatters,
  saveStoredMattersCache,
  persistSingleMatter,
  deleteStoredMatter,
  loadSavedClients,
  saveStoredClientsCache,
  persistSingleClient,
  deleteStoredClient,
  loadSavedTasks,
  saveStoredTasksCache,
  persistSingleTask,
  deleteStoredTask,
  loadSavedDeadlines,
  saveStoredDeadlinesCache,
  persistSingleDeadline,
  deleteStoredDeadline,
  loadSavedActivities,
  saveStoredActivitiesCache,
  loadSavedNotifications,
  saveStoredNotificationsCache,
  loadSavedFeeNotes,
  loadSavedPayments,
  loadSavedTimeEntries,
  isDummyFeeNote,
  isDummyPayment,
  isDummyMatter,
  isDummyTask,
  isDummyActivity,
  initChambersDatabaseSync,
  syncAllChambersDataFromCloud,
} from './utils/chambersDataStorage';
import { isMatterVisibleToUser, isTaskVisibleToUser, canUserViewAll, canUserAssignAndAddMatters } from './utils/visibilityRules';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  hasRecoveryParamsInUrl,
  wasInitialPasswordRecoveryDetected,
  getEarlyPasswordRecoverySession,
  clearPasswordRecoveryUrlState,
} from './utils/supabaseClient';
import { ChambersCloudService } from './services/chambersCloudService';
import SupabaseMigrationService from './services/SupabaseMigrationService';

export default function App() {
  // Password recovery mode must be initialized synchronously before any auto-auth or dashboard mount
  const [isRecoveryMode, setIsRecoveryMode] = useState<boolean>(() =>
    wasInitialPasswordRecoveryDetected() || hasRecoveryParamsInUrl()
  );
  const isRecoveryModeRef = useRef<boolean>(isRecoveryMode);

  // Authentication State: Read from persistent session if previously signed in (never during recovery)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    if (wasInitialPasswordRecoveryDetected() || hasRecoveryParamsInUrl()) {
      return false;
    }
    const session = getStoredAuthSession();
    return Boolean(session?.isAuthenticated);
  });
  const [pendingRecovery, setPendingRecovery] = useState<{ email: string; accessToken: string } | null>(() => {
    const early = getEarlyPasswordRecoverySession();
    return early ? { ...early } : null;
  });
  const justLoggedInAtRef = useRef<number>(0);
  const explicitLogoutInProgressRef = useRef<boolean>(false);

  useEffect(() => {
    isRecoveryModeRef.current = isRecoveryMode;
  }, [isRecoveryMode]);

  const [activeTab, setActiveTab] = useState<string>('Overview');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState<boolean>(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('chambers_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });

  // Active User / Advocate Context State
  const [advocates, setAdvocates] = useState<Advocate[]>(() => loadStaffRoster());
  const [currentAdvocate, setCurrentAdvocate] = useState<Advocate>(() => {
    const session = getStoredAuthSession();
    if (session?.advocate) {
      const roster = loadStaffRoster();
      const fresh = roster.find(
        (a) => a.id === session.advocate.id || a.email.toLowerCase() === session.advocate.email?.toLowerCase()
      );
      if (fresh) return fresh;
      return session.advocate;
    }
    const list = loadStaffRoster();
    return list[0] || mockAdvocates[0];
  });

  const userRole =
    currentAdvocate.role ||
    (currentAdvocate.isSystemAdmin || currentAdvocate.isDeveloper
      ? 'System Admin'
      : currentAdvocate.title.toLowerCase().includes('managing')
      ? 'Managing Advocate'
      : currentAdvocate.title.toLowerCase().includes('consultant')
      ? 'Consultant Advocate'
      : currentAdvocate.title.toLowerCase().includes('manager')
      ? 'Office Manager'
      : currentAdvocate.title.toLowerCase().includes('clerk') ||
        currentAdvocate.title.toLowerCase().includes('assistant')
      ? 'Legal Support Clerk'
      : 'Advocate');

  const isSystemAdmin = isSysAdminUser(currentAdvocate);

  const isManagingAdvocate =
    isSystemAdmin ||
    currentAdvocate.role === 'Managing Advocate' ||
    currentAdvocate.id === 'adv-1' ||
    Boolean(currentAdvocate.title?.toLowerCase().includes('managing')) ||
    canUserViewAll(currentAdvocate);

  const canAssignMatters = canUserAssignAndAddMatters(currentAdvocate);

  const hasExplicitBillingRight =
    Boolean(currentAdvocate.permissions?.canEditBilling) ||
    Boolean(currentAdvocate.permissions?.canViewFinancialInsights);

  // Billing is visible only to SYS admin, Managing advocate, or any other person granted billing rights
  const canAccessBilling =
    isSystemAdmin ||
    isManagingAdvocate ||
    hasExplicitBillingRight;

  const canAccessInvoicing = canAccessBilling;

  // Executive revenue insights view
  const canAccessFinancialInsights =
    isSystemAdmin ||
    isManagingAdvocate ||
    Boolean(currentAdvocate.permissions?.canViewFinancialInsights);

  // Reports tab is visible only to SYS admin, Managing Advocate, or staff explicitly granted canViewReports
  const canAccessReports =
    isSystemAdmin ||
    isManagingAdvocate ||
    Boolean(currentAdvocate.permissions?.canViewReports);

  // Export CSV/PDF buttons require canExportReports (default on for System Admin / Managing Advocate unless revoked)
  const canExportReports =
    isSystemAdmin ||
    (currentAdvocate.role === 'Managing Advocate' &&
      currentAdvocate.permissions?.canExportReports !== false) ||
    Boolean(currentAdvocate.permissions?.canExportReports);

  // Fallback if current active tab is Billing or Reports without access
  useEffect(() => {
    if (activeTab === 'Billing' && !canAccessBilling) {
      setActiveTab('Overview');
    } else if (activeTab === 'Reports' && !canAccessReports) {
      setActiveTab('Overview');
    }
  }, [activeTab, canAccessBilling, canAccessReports]);

  // Sync staff roster state across application when updated
  useEffect(() => {
    const handleStaffUpdated = (e: CustomEvent<Advocate[]>) => {
      if (e.detail && Array.isArray(e.detail)) {
        setAdvocates(e.detail);
        setCurrentAdvocate((prev) => {
          const matched = e.detail.find(
            (a) => a.id === prev.id || a.email.toLowerCase() === prev.email?.toLowerCase()
          );
          return matched || prev;
        });
      }
    };
    window.addEventListener('chambers-staff-updated', handleStaffUpdated as EventListener);
    return () => {
      window.removeEventListener('chambers-staff-updated', handleStaffUpdated as EventListener);
    };
  }, []);

  // Supabase Auth session listener and auto-refresh
  useEffect(() => {
    let mounted = true;

    const isRecoveryActive = () =>
      isRecoveryModeRef.current || wasInitialPasswordRecoveryDetected() || hasRecoveryParamsInUrl();

    const enterRecoveryMode = (email?: string | null, accessToken?: string | null) => {
      isRecoveryModeRef.current = true;
      clearInMemoryAuthToken();
      clearAuthSession();
      if (!mounted) return;
      setIsRecoveryMode(true);
      setIsAuthenticated(false);
      if (email || accessToken) {
        setPendingRecovery((prev) => ({
          email: email || prev?.email || '',
          accessToken: accessToken || prev?.accessToken || '',
        }));
      }
    };

    if (isRecoveryActive()) {
      const early = getEarlyPasswordRecoverySession();
      enterRecoveryMode(early?.email, early?.accessToken);
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    const completeSupabaseAutoAuth = async (email: string, accessToken?: string | null, fromSignInEvent = false) => {
      if (!mounted) return;
      if (fromSignInEvent && (window as any).__CHAMBERS_LOGIN_IN_PROGRESS__) {
        return;
      }
      if (isRecoveryActive()) {
        enterRecoveryMode(email, accessToken);
        return;
      }

      let serverResult: Awaited<ReturnType<typeof ChambersCloudService.establishServerSession>> = null;
      if (!getInMemoryAuthToken()) {
        serverResult = await ChambersCloudService.establishServerSession(accessToken || null);
      }
      if (!mounted) return;
      if (fromSignInEvent && (window as any).__CHAMBERS_LOGIN_IN_PROGRESS__) {
        return;
      }
      if (isRecoveryActive()) {
        enterRecoveryMode(email, accessToken);
        return;
      }

      // Never mount the Dashboard if the server is reachable yet refused to issue a session token
      const serverReachable =
        serverResult !== null || (ChambersCloudService.hasConfirmedServerApi() && !ChambersCloudService.isServerOffline());
      if (serverReachable && !getInMemoryAuthToken()) {
        if (!fromSignInEvent) {
          clearAuthSession();
          setIsAuthenticated(false);
        }
        return;
      }

      const staffRoster = loadStaffRoster();
      const matched =
        (serverResult?.advocate as Advocate | undefined) ||
        staffRoster.find((a) => a.email.toLowerCase() === email.toLowerCase());
      if (matched) {
        justLoggedInAtRef.current = Date.now();
        setCurrentAdvocate(matched);
        setIsAuthenticated(true);
        saveAuthSession(matched, true);
      }
    };

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      if (isRecoveryActive()) {
        enterRecoveryMode(session?.user?.email, session?.access_token);
        return;
      }
      if (session?.user?.email) {
        void completeSupabaseAutoAuth(session.user.email, session.access_token, false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;

      if (event === 'PASSWORD_RECOVERY') {
        enterRecoveryMode(session?.user?.email, session?.access_token);
        return;
      }

      if (isRecoveryActive()) {
        if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          enterRecoveryMode(session?.user?.email, session?.access_token);
        } else if (event === 'SIGNED_OUT') {
          clearInMemoryAuthToken();
          setIsAuthenticated(false);
        }
        return;
      }

      if (event === 'SIGNED_IN' && session?.user?.email) {
        await completeSupabaseAutoAuth(session.user.email, session.access_token, true);
      } else if (event === 'SIGNED_OUT') {
        // Ignore transient sign-outs triggered while switching users, right after login, or while an active server session exists
        if (
          (window as any).__CHAMBERS_AUTH_SWITCHING__ ||
          explicitLogoutInProgressRef.current ||
          (justLoggedInAtRef.current > 0 && Date.now() - justLoggedInAtRef.current < 30_000) ||
          Boolean(getInMemoryAuthToken())
        ) {
          return;
        }
        const activeServerSession = await ChambersCloudService.establishServerSession().catch(() => null);
        if (activeServerSession?.authenticated) {
          return;
        }
        clearInMemoryAuthToken();
        clearAuthSession();
        setIsAuthenticated(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Sync remote staff roster & live server session on mount/auth change so roles/emails/permissions stay current
  useEffect(() => {
    if (isRecoveryMode) return;
    let active = true;
    const refreshCurrentAdvocateFromRoster = (roster: Advocate[], serverAdvocate?: Advocate | null) => {
      if (!active || isRecoveryModeRef.current) return;
      setCurrentAdvocate((prev) => {
        const targetEmail = (serverAdvocate?.email || prev?.email || '').trim().toLowerCase();
        const found =
          (targetEmail && roster.find((a) => a.email.toLowerCase() === targetEmail)) ||
          (prev?.id && roster.find((a) => a.id === prev.id)) ||
          serverAdvocate ||
          null;
        if (!found) return prev;
        const next = serverAdvocate
          ? {
              ...found,
              ...serverAdvocate,
              permissions: {
                ...(found.permissions || {}),
                ...(serverAdvocate.permissions || {}),
              },
            }
          : found;
        const sameRole = next.role === prev.role && next.isSystemAdmin === prev.isSystemAdmin;
        const samePerms = JSON.stringify(next.permissions || {}) === JSON.stringify(prev.permissions || {});
        if (sameRole && samePerms && next.id === prev.id && next.email === prev.email) {
          return prev;
        }
        saveAuthSession(next, true);
        return next;
      });
    };

    const syncStaff = async () => {
      let serverAdvocate: Advocate | null = null;
      try {
        const sessionData = await ChambersCloudService.establishServerSession();
        if (!active || isRecoveryModeRef.current) return;
        if (sessionData?.authenticated) {
          if (typeof sessionData.token === 'string' && sessionData.token.trim()) {
            setInMemoryAuthToken(sessionData.token);
            ChambersCloudService.resetServerApiCooldown();
          }
          if (sessionData.advocate) {
            serverAdvocate = sessionData.advocate as Advocate;
          }
        } else if (
          active &&
          sessionData !== null &&
          !sessionData.authenticated &&
          !getInMemoryAuthToken() &&
          justLoggedInAtRef.current === 0
        ) {
          const supabaseClient = getSupabaseClient();
          const sbWrap = supabaseClient ? await supabaseClient.auth.getSession().catch(() => null) : null;
          if (!sbWrap?.data?.session?.access_token) {
            clearAuthSession();
            setIsAuthenticated(false);
          }
        }
      } catch {
        // Ignore network errors
      }

      try {
        const res = await fetch('/api/staff/roster', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (active && Array.isArray(data?.staff) && data.staff.length > 0) {
            const merged = mergeRemoteStaffRoster(data.staff);
            refreshCurrentAdvocateFromRoster(merged, serverAdvocate);
          }
        }
      } catch {
        // Ignore network errors
      }
      try {
        const cloudStaff = await ChambersCloudService.fetchStaffUsers();
        if (active && Array.isArray(cloudStaff) && cloudStaff.length > 0) {
          const merged = mergeRemoteStaffRoster(cloudStaff);
          refreshCurrentAdvocateFromRoster(merged, serverAdvocate);
        } else if (serverAdvocate) {
          refreshCurrentAdvocateFromRoster(loadStaffRoster(), serverAdvocate);
        }
      } catch {
        if (serverAdvocate) {
          refreshCurrentAdvocateFromRoster(loadStaffRoster(), serverAdvocate);
        }
      }
    };
    syncStaff();
    return () => {
      active = false;
    };
  }, [isAuthenticated, isRecoveryMode]);

  const handleRecoveryCleared = useCallback((options?: { skipSignOut?: boolean }) => {
    const wasRecovery =
      isRecoveryModeRef.current ||
      wasInitialPasswordRecoveryDetected() ||
      hasRecoveryParamsInUrl();
    clearPasswordRecoveryUrlState();
    isRecoveryModeRef.current = false;
    setIsRecoveryMode(false);
    setPendingRecovery(null);

    if (wasRecovery) {
      clearInMemoryAuthToken();
      clearAuthSession();
      setIsAuthenticated(false);
      if (!options?.skipSignOut) {
        (window as any).__CHAMBERS_AUTH_SWITCHING__ = true;
        const supabase = getSupabaseClient();
        Promise.allSettled([
          supabase ? supabase.auth.signOut({ scope: 'local' }) : Promise.resolve(),
          fetch('/api/auth/logout', {
            method: 'POST',
            credentials: 'include',
            cache: 'no-store',
          }).catch(() => {}),
        ]).finally(() => {
          setTimeout(() => {
            (window as any).__CHAMBERS_AUTH_SWITCHING__ = false;
          }, 800);
        });
      }
    }
  }, []);

  // Auth Handlers
  const handleLogin = (advocate: Advocate) => {
    const serverReachable = ChambersCloudService.hasConfirmedServerApi() && !ChambersCloudService.isServerOffline();
    if (serverReachable && !getInMemoryAuthToken()) {
      toast.error('Login did not establish an active server session token. Please sign in again.');
      return;
    }
    clearPasswordRecoveryUrlState();
    isRecoveryModeRef.current = false;
    setIsRecoveryMode(false);
    setPendingRecovery(null);
    justLoggedInAtRef.current = Date.now();
    ChambersCloudService.resetServerApiCooldown();
    setCurrentAdvocate(advocate);
    setIsAuthenticated(true);
    saveAuthSession(advocate, true);
  };

  const handleLogout = async () => {
    explicitLogoutInProgressRef.current = true;
    try {
      const supabase = getSupabaseClient();
      if (supabase) {
        try {
          await supabase.auth.signOut();
        } catch (err) {
          console.warn('[App] Supabase signOut notice:', err);
        }
      }
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
      }).catch(() => {});
      clearInMemoryAuthToken();
      clearAuthSession();
      justLoggedInAtRef.current = 0;
      setIsAuthenticated(false);
    } finally {
      setTimeout(() => {
        explicitLogoutInProgressRef.current = false;
      }, 1000);
    }
  };

  const handleReconnectSession = async () => {
    try {
      const recon = await ChambersCloudService.reconnectSession();
      const snapshot = await syncAllChambersDataFromCloud(currentAdvocate);
      const tableErrors = snapshot.snapshotMeta?.tableErrors || {};

      if (
        Array.isArray(snapshot.matters) &&
        (snapshot.matters.length > 0 ||
          (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.matters))
      ) {
        setMatters(snapshot.matters);
      }
      if (
        Array.isArray(snapshot.clients) &&
        (snapshot.clients.length > 0 ||
          (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.clients))
      ) {
        setClients(snapshot.clients);
      }
      if (
        Array.isArray(snapshot.tasks) &&
        (snapshot.tasks.length > 0 ||
          (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.tasks))
      ) {
        setTasks(snapshot.tasks);
      }
      if (
        Array.isArray(snapshot.deadlines) &&
        (snapshot.deadlines.length > 0 ||
          (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.deadlines))
      ) {
        setDeadlines(snapshot.deadlines);
      }
      if (
        Array.isArray(snapshot.activities) &&
        (snapshot.activities.length > 0 ||
          (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.activities))
      ) {
        setActivities(snapshot.activities);
      }
      if (
        Array.isArray(snapshot.notifications) &&
        (snapshot.notifications.length > 0 ||
          (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.notifications))
      ) {
        setNotifications(snapshot.notifications);
      }
      if (
        Array.isArray(snapshot.feeNotes) &&
        (snapshot.feeNotes.length > 0 ||
          (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.fee_notes))
      ) {
        setFeeNotes(snapshot.feeNotes);
      }
      if (
        Array.isArray(snapshot.payments) &&
        (snapshot.payments.length > 0 ||
          (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.payments))
      ) {
        setPayments(snapshot.payments);
      }
      if (
        Array.isArray(snapshot.timeEntries) &&
        (snapshot.timeEntries.length > 0 ||
          (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.time_entries))
      ) {
        setTimeEntries(snapshot.timeEntries);
      }

      if (!snapshot.authRequired && !snapshot.serverUnconfigured) {
        setCloudSyncIssue(null);
        toast.success('Server session reconnected and firm records synced.');
        return;
      }

      if (snapshot.authRequired) {
        if (recon.sessionSecretConfigured === false) {
          toast.warning(
            'SESSION_SECRET (or SUPABASE_SERVICE_ROLE_KEY) is not set on Vercel, so session tokens cannot verify across serverless invocations.'
          );
          return;
        }
        const detail = snapshot.authError || recon.error;
        toast.warning(
          detail ||
            'Your browser has no active session token. Please use "Sign out" in the sidebar and sign back in.'
        );
      }
    } catch {
      toast.error('Unable to reach the server to reconnect your session.');
    }
  };

  const handleSwitchAdvocate = (advocate: Advocate) => {
    setCurrentAdvocate(advocate);
    saveAuthSession(advocate, true);
  };

  // Core Datasets State loaded from persistent storage (excluding exact legacy dummy test records)
  const [matters, setMatters] = useState<LegalMatter[]>(() =>
    loadSavedMatters().filter((m) => !isDummyMatter(m))
  );
  const [clients, setClients] = useState<Client[]>(() => loadSavedClients());
  const [tasks, setTasks] = useState<TaskItem[]>(() =>
    loadSavedTasks().filter((t) => !isDummyTask(t))
  );
  const [deadlines, setDeadlines] = useState<DeadlineItem[]>(() => loadSavedDeadlines());
  const [activities, setActivities] = useState(() =>
    loadSavedActivities().filter((a) => !isDummyActivity(a))
  );
  const [notifications, setNotifications] = useState(() => loadSavedNotifications());
  const [feeNotes, setFeeNotes] = useState<FeeNote[]>(() => loadSavedFeeNotes());
  const [payments, setPayments] = useState<PaymentRecord[]>(() => loadSavedPayments());
  const [timeEntries, setTimeEntries] = useState<TimeEntry[]>(() => loadSavedTimeEntries());

  // Proactively purge exact legacy dummy records from browser storage without touching real records
  useEffect(() => {
    try {
      ['muthoni_ahago_tasks_v1', 'muthoni_ahago_tasks_v2'].forEach((key) => {
        const raw = localStorage.getItem(key);
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              const cleaned = parsed.filter((t: any) => !isDummyTask(t));
              if (cleaned.length !== parsed.length) {
                localStorage.setItem(key, JSON.stringify(cleaned));
              }
            }
          } catch {}
        }
      });

      const rawMatters = localStorage.getItem('muthoni_ahago_matters_v3');
      if (rawMatters) {
        try {
          const parsed = JSON.parse(rawMatters);
          if (Array.isArray(parsed)) {
            const cleaned = parsed.filter((m: any) => !isDummyMatter(m));
            if (cleaned.length !== parsed.length) {
              localStorage.setItem('muthoni_ahago_matters_v3', JSON.stringify(cleaned));
            }
          }
        } catch {}
      }

      const rawActivities = localStorage.getItem('muthoni_ahago_activities_v1');
      if (rawActivities) {
        try {
          const parsed = JSON.parse(rawActivities);
          if (Array.isArray(parsed)) {
            const cleaned = parsed.filter((a: any) => !isDummyActivity(a));
            if (cleaned.length !== parsed.length) {
              localStorage.setItem('muthoni_ahago_activities_v1', JSON.stringify(cleaned));
            }
          }
        } catch {}
      }

      // Purge dummy fee notes & dummy payments
      const rawFeeNotes = localStorage.getItem('muthoni_ahago_fee_notes_v1');
      if (rawFeeNotes) {
        try {
          const parsed = JSON.parse(rawFeeNotes);
          if (Array.isArray(parsed)) {
            const cleaned = parsed.filter((fn: any) => !isDummyFeeNote(fn));
            if (cleaned.length !== parsed.length) {
              localStorage.setItem('muthoni_ahago_fee_notes_v1', JSON.stringify(cleaned));
              setFeeNotes(cleaned);
            }
            if (cleaned.length === 0) {
              localStorage.removeItem('chambers_invoice_last_seq');
            }
          }
        } catch {}
      }

      const rawPayments = localStorage.getItem('muthoni_ahago_payments_v1');
      if (rawPayments) {
        try {
          const parsed = JSON.parse(rawPayments);
          if (Array.isArray(parsed)) {
            const cleaned = parsed.filter((p: any) => !isDummyPayment(p));
            if (cleaned.length !== parsed.length) {
              localStorage.setItem('muthoni_ahago_payments_v1', JSON.stringify(cleaned));
              setPayments(cleaned);
            }
          }
        } catch {}
      }
    } catch {}
  }, []);

  // Automatically keep localStorage cache synced quietly when datasets change
  useEffect(() => {
    saveStoredMattersCache(matters, true);
  }, [matters]);

  useEffect(() => {
    saveStoredClientsCache(clients, true);
  }, [clients]);

  useEffect(() => {
    saveStoredTasksCache(tasks, true);
  }, [tasks]);

  useEffect(() => {
    saveStoredDeadlinesCache(deadlines, true);
  }, [deadlines]);

  useEffect(() => {
    saveStoredActivitiesCache(activities, true);
  }, [activities]);

  useEffect(() => {
    saveStoredNotificationsCache(notifications, true);
  }, [notifications]);

  const hasShownConfigWarningRef = useRef(false);
  const [cloudSyncIssue, setCloudSyncIssue] = useState<{
    authRequired?: boolean;
    serverUnconfigured?: boolean;
    mattersNotice?: string | null;
    feeNotesNotice?: string | null;
  } | null>(null);
  const [openSettingsSection, setOpenSettingsSection] = useState<'hub' | 'data-health'>('hub');
  const [isLoadingCloudData, setIsLoadingCloudData] = useState<boolean>(false);

  // Central Chambers Direct Cloud Data Initialization with Role-Scoping
  useEffect(() => {
    if (!isAuthenticated || isRecoveryMode) {
      setIsLoadingCloudData(false);
      return;
    }
    let isCancelled = false;

    const loadCloudData = async () => {
      setIsLoadingCloudData(true);
      // Auto-migrate local storage data on first boot if not already migrated
      if (isSupabaseConfigured()) {
        SupabaseMigrationService.autoMigrateOnFirstBoot().catch((err) =>
          console.warn('[App] First boot migration check notice:', err)
        );
      }

      try {
        let snapshot = await syncAllChambersDataFromCloud(currentAdvocate);

        if (isCancelled) return;

        const supabase = getSupabaseClient();
        const sessionCheck = supabase ? await supabase.auth.getSession().catch(() => null) : null;
        const supabaseAccessToken = sessionCheck?.data?.session?.access_token || null;
        const hasSupabaseSession = Boolean(supabaseAccessToken);
        const jwtEmail = sessionCheck?.data?.session?.user?.email || null;

        // If snapshot reported authRequired, try recovering the server session once via cookie or Supabase JWT before giving up
        let recoveredSessionStatus: {
          authenticated?: boolean;
          code?: string | null;
          error?: string | null;
          sessionSecretConfigured?: boolean;
          supabaseConfigured?: boolean;
        } | null = null;
        if (snapshot.authRequired) {
          recoveredSessionStatus = await ChambersCloudService.establishServerSession(supabaseAccessToken);
          if (isCancelled) return;
          if (recoveredSessionStatus?.authenticated) {
            ChambersCloudService.resetServerApiCooldown();
            snapshot = await syncAllChambersDataFromCloud(currentAdvocate);
            if (isCancelled) return;
          }
        }

        const tableErrors = snapshot.snapshotMeta?.tableErrors || {};

        if (snapshot.authRequired) {
          const isRecentLogin =
            justLoggedInAtRef.current > 0 && Date.now() - justLoggedInAtRef.current < 120_000;
          const missingPersistentSecret = recoveredSessionStatus?.sessionSecretConfigured === false;
          const hasAnyClientAuth = hasSupabaseSession || Boolean(getInMemoryAuthToken());

          // Only force-logout on an expired boot session when the server signing key is properly configured
          // and the user did NOT just sign in on this page. Never trap the user in a login->logout loop.
          if (!isRecentLogin && !hasAnyClientAuth && !missingPersistentSecret && justLoggedInAtRef.current === 0) {
            await handleLogout();
            toast.warning(
              'Your chambers session expired. Please sign in again to load firm records.',
              'Session Expired'
            );
            return;
          }

          const serverReason = snapshot.authError || recoveredSessionStatus?.error;
          setCloudSyncIssue({
            authRequired: true,
            mattersNotice: missingPersistentSecret
              ? 'Server session verification failed across serverless invocations because SESSION_SECRET (or SUPABASE_SERVICE_ROLE_KEY) is not set in Vercel Environment Variables.'
              : serverReason ||
                'Server session token was not accepted while loading protected matters & fee notes. Open Database Health Check in Settings or sign out and sign back in.',
          });
        } else if (snapshot.serverUnconfigured) {
          if (!isSupabaseConfigured() && !hasShownConfigWarningRef.current) {
            hasShownConfigWarningRef.current = true;
            toast.warning(
              'Database connection environment variables are not configured on this server. Firm records cannot sync until Supabase credentials are set.',
              'Database Not Configured'
            );
          }

          const browserAuthNote = !hasSupabaseSession
            ? 'No active Supabase Auth session was found in this browser'
            : `Signed-in Supabase account (${jwtEmail || currentAdvocate.email}) returned 0 accessible matters under browser RLS`;

          setCloudSyncIssue({
            serverUnconfigured: true,
            mattersNotice:
              (snapshot.matters?.length || 0) === 0
                ? `Server fallback is missing SUPABASE_SERVICE_ROLE_KEY and ${browserAuthNote}. Run Database Health Check in Settings or sign out and sign in again.`
                : null,
          });
        } else {
          const rawMattersCount = snapshot.snapshotMeta?.rawCounts?.matters;
          let mattersNotice: string | null = null;
          if (tableErrors.matters) {
            mattersNotice = `Unable to read matters table from database (${tableErrors.matters}). Open Database Health Check in Settings for details.`;
          } else if (
            (snapshot.matters?.length || 0) === 0 &&
            typeof rawMattersCount === 'number' &&
            rawMattersCount > 0
          ) {
            mattersNotice = `The database contains ${rawMattersCount} matters, but none matched the active user scope (${snapshot.snapshotMeta?.callerEmail || currentAdvocate.email}, role: ${snapshot.snapshotMeta?.callerRole || currentAdvocate.role}).`;
          } else if (
            (snapshot.matters?.length || 0) === 0 &&
            !hasSupabaseSession &&
            isSupabaseConfigured()
          ) {
            mattersNotice =
              'Browser Supabase Auth session is inactive. Open Database Health Check in Settings or sign out and sign back in.';
          }

          setCloudSyncIssue(mattersNotice ? { mattersNotice } : null);
        }

        if (
          Array.isArray(snapshot.matters) &&
          (snapshot.matters.length > 0 ||
            (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.matters))
        ) {
          setMatters(snapshot.matters);
        }
        if (
          Array.isArray(snapshot.clients) &&
          (snapshot.clients.length > 0 ||
            (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.clients))
        ) {
          setClients(snapshot.clients);
        }
        if (
          Array.isArray(snapshot.tasks) &&
          (snapshot.tasks.length > 0 ||
            (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.tasks))
        ) {
          setTasks(snapshot.tasks);
        }
        if (
          Array.isArray(snapshot.deadlines) &&
          (snapshot.deadlines.length > 0 ||
            (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.deadlines))
        ) {
          setDeadlines(snapshot.deadlines);
        }
        if (
          Array.isArray(snapshot.activities) &&
          (snapshot.activities.length > 0 ||
            (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.activities))
        ) {
          setActivities(snapshot.activities);
        }
        if (
          Array.isArray(snapshot.notifications) &&
          (snapshot.notifications.length > 0 ||
            (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.notifications))
        ) {
          setNotifications(snapshot.notifications);
        }
        if (
          Array.isArray(snapshot.feeNotes) &&
          (snapshot.feeNotes.length > 0 ||
            (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.fee_notes))
        ) {
          setFeeNotes(snapshot.feeNotes);
        }
        if (
          Array.isArray(snapshot.payments) &&
          (snapshot.payments.length > 0 ||
            (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.payments))
        ) {
          setPayments(snapshot.payments);
        }
        if (
          Array.isArray(snapshot.timeEntries) &&
          (snapshot.timeEntries.length > 0 ||
            (!snapshot.authRequired && !snapshot.serverUnconfigured && !tableErrors.time_entries))
        ) {
          setTimeEntries(snapshot.timeEntries);
        }
      } catch (err) {
        console.warn('[App] Direct cloud data fetch error, maintaining cached store:', err);
      } finally {
        if (!isCancelled) {
          setIsLoadingCloudData(false);
        }
      }
    };

    loadCloudData();

    return () => {
      isCancelled = true;
    };
  }, [isAuthenticated, isRecoveryMode, currentAdvocate.id, currentAdvocate.role, JSON.stringify(currentAdvocate.permissions || {})]);

  // Active Supabase Realtime Subscriptions via ChambersCloudService
  useEffect(() => {
    if (!isAuthenticated || isRecoveryMode) return;
    const unsubscribe = ChambersCloudService.subscribeToRealtimeChanges();
    return () => {
      unsubscribe();
    };
  }, [isAuthenticated, isRecoveryMode]);

  // Central Chambers Database Live Synchronization
  useEffect(() => {
    const cleanup = initChambersDatabaseSync();

    const handleRemoteMatters = (e: any) => {
      if (Array.isArray(e.detail)) setMatters(e.detail);
    };
    const handleRemoteTasks = (e: any) => {
      if (Array.isArray(e.detail)) setTasks(e.detail);
    };
    const handleRemoteClients = (e: any) => {
      if (Array.isArray(e.detail)) setClients(e.detail);
    };
    const handleRemoteDeadlines = (e: any) => {
      if (Array.isArray(e.detail)) setDeadlines(e.detail);
    };
    const handleRemoteActivities = (e: any) => {
      if (Array.isArray(e.detail)) setActivities(e.detail);
    };
    const handleRemoteNotifications = (e: any) => {
      if (Array.isArray(e.detail)) setNotifications(e.detail);
    };
    const handleRemoteFeeNotes = (e: any) => {
      if (Array.isArray(e.detail)) setFeeNotes(e.detail);
    };
    const handleRemotePayments = (e: any) => {
      if (Array.isArray(e.detail)) setPayments(e.detail);
    };
    const handleRemoteTimeEntries = (e: any) => {
      if (Array.isArray(e.detail)) setTimeEntries(e.detail);
    };

    window.addEventListener('chambers-matters-updated', handleRemoteMatters);
    window.addEventListener('chambers-tasks-updated', handleRemoteTasks);
    window.addEventListener('chambers-clients-updated', handleRemoteClients);
    window.addEventListener('chambers-deadlines-updated', handleRemoteDeadlines);
    window.addEventListener('chambers-activities-updated', handleRemoteActivities);
    window.addEventListener('chambers-notifications-updated', handleRemoteNotifications);
    window.addEventListener('chambers-invoices-updated', handleRemoteFeeNotes);
    window.addEventListener('chambers-payments-updated', handleRemotePayments);
    window.addEventListener('chambers-time-entries-updated', handleRemoteTimeEntries);

    return () => {
      cleanup();
      window.removeEventListener('chambers-matters-updated', handleRemoteMatters);
      window.removeEventListener('chambers-tasks-updated', handleRemoteTasks);
      window.removeEventListener('chambers-clients-updated', handleRemoteClients);
      window.removeEventListener('chambers-deadlines-updated', handleRemoteDeadlines);
      window.removeEventListener('chambers-activities-updated', handleRemoteActivities);
      window.removeEventListener('chambers-notifications-updated', handleRemoteNotifications);
      window.removeEventListener('chambers-invoices-updated', handleRemoteFeeNotes);
      window.removeEventListener('chambers-payments-updated', handleRemotePayments);
      window.removeEventListener('chambers-time-entries-updated', handleRemoteTimeEntries);
    };
  }, []);

  // Dialog & Drawer Controls
  const [selectedMatter, setSelectedMatter] = useState<LegalMatter | null>(null);
  const [isNewMatterOpen, setIsNewMatterOpen] = useState<boolean>(false);
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState<boolean>(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState<boolean>(false);
  const [backupSuccessToast, setBackupSuccessToast] = useState<string | null>(null);

  // Automated Email Notification Preview Modal & Live Toast
  const [selectedEmailPayload, setSelectedEmailPayload] = useState<AssignmentEmailPayload | null>(null);
  const [isEmailModalOpen, setIsEmailModalOpen] = useState<boolean>(false);
  const [emailToast, setEmailToast] = useState<{
    id: string;
    message: string;
    payload: AssignmentEmailPayload;
  } | null>(null);

  // Listen for automated email dispatch events across all components
  useEffect(() => {
    const handleEmailDispatched = (e: CustomEvent<{ payload: AssignmentEmailPayload }>) => {
      if (e?.detail?.payload) {
        const payload: AssignmentEmailPayload = e.detail.payload;
        const msg =
          payload.type === 'matter_assignment'
            ? `Case matter ${payload.matterRef || ''} assigned to ${payload.toName}. Email dispatched to ${payload.toEmail}.`
            : `Workload task assigned to ${payload.toName}. Email dispatched to ${payload.toEmail}.`;
        setEmailToast({
          id: `toast-${Date.now()}`,
          message: msg,
          payload,
        });
      }
    };

    window.addEventListener('chambers-email-dispatched', handleEmailDispatched as EventListener);
    return () => {
      window.removeEventListener('chambers-email-dispatched', handleEmailDispatched as EventListener);
    };
  }, []);

  // Auto-dismiss email toast after 8 seconds
  useEffect(() => {
    if (!emailToast) return;
    const timer = setTimeout(() => {
      setEmailToast(null);
    }, 8000);
    return () => clearTimeout(timer);
  }, [emailToast]);

  // Auto-dismiss backup success toast after 8 seconds
  useEffect(() => {
    if (!backupSuccessToast) return;
    const timer = setTimeout(() => {
      setBackupSuccessToast(null);
    }, 8000);
    return () => clearTimeout(timer);
  }, [backupSuccessToast]);

  // Global Chambers Application Toast Stack
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const handleToast = (e: CustomEvent<ToastItem>) => {
      if (e?.detail) {
        const item = e.detail;
        setToasts((prev) => [item, ...prev].slice(0, 5));
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== item.id));
        }, item.duration || 5000);
      }
    };

    window.addEventListener('chambers-app-toast', handleToast as EventListener);
    return () => {
      window.removeEventListener('chambers-app-toast', handleToast as EventListener);
    };
  }, []);

  // Scoped active matters for counts & badges
  const scopedActiveMatters = isManagingAdvocate
    ? matters.filter((m) => m.status !== 'Archived')
    : matters.filter(
        (m) => m.status !== 'Archived' && isMatterVisibleToUser(m, currentAdvocate, tasks)
      );

  // Handlers with Direct Cloud Persistence
  const handleAddMatter = async (newMatter: LegalMatter) => {
    try {
      await persistSingleMatter(newMatter);
      setMatters((prev) => [newMatter, ...prev.filter((m) => m.id !== newMatter.id)]);
      toast.success(`Matter ${newMatter.referenceNumber} created and saved to cloud.`);

      // In-App Notification and email to assigned advocate
      try {
        const inAppNotif = createMatterAssignmentNotification(
          newMatter,
          currentAdvocate.name,
          advocates,
          false
        );
        setNotifications((prev) => [inAppNotif, ...prev]);

        if (inAppNotif.emailPayload) {
          dispatchAssignmentEmail(inAppNotif.emailPayload).catch((err) => {
            console.warn('[App] Matter assignment email dispatch notice:', err);
          });
        }
      } catch (err) {
        console.warn('Failed to record matter assignment notification:', err);
      }

      // Log Activity locally and directly to Supabase cloud
      const newActivity = {
        id: `act-${Date.now()}`,
        type: 'Court Event' as const,
        title: 'New Matter Registered in Firm Workspace',
        description: `${newMatter.referenceNumber}: ${newMatter.title} assigned to ${newMatter.responsibleAdvocateName}`,
        timestamp: new Date().toISOString(),
        user: currentAdvocate.name,
        matterId: newMatter.id,
        matterRef: newMatter.referenceNumber,
      };
      setActivities((prev) => [newActivity, ...prev]);
      ChambersCloudService.recordActivity(newActivity);
    } catch (err: any) {
      console.error('[App] Failed to save matter:', err);
      toast.error(`Failed to save matter: ${err.message || 'Database rejected save'}`);
      throw err;
    }
  };

  const handleUpdateMatter = async (updatedMatter: LegalMatter) => {
    const prevMatter = matters.find((m) => m.id === updatedMatter.id);
    const isReassigned =
      prevMatter &&
      (prevMatter.responsibleAdvocateId !== updatedMatter.responsibleAdvocateId ||
        prevMatter.responsibleAdvocateName !== updatedMatter.responsibleAdvocateName);

    try {
      await persistSingleMatter(updatedMatter);
      setMatters((prev) =>
        prev.map((m) => (m.id === updatedMatter.id ? updatedMatter : m))
      );
      if (selectedMatter && selectedMatter.id === updatedMatter.id) {
        setSelectedMatter(updatedMatter);
      }
      toast.success(`Matter ${updatedMatter.referenceNumber} updated.`);

      // If assigned advocate changed, dispatch in-app and email reassignment notification
      if (isReassigned) {
        try {
          const inAppNotif = createMatterAssignmentNotification(
            updatedMatter,
            currentAdvocate.name,
            advocates,
            true
          );
          setNotifications((prev) => [inAppNotif, ...prev]);

          if (inAppNotif.emailPayload) {
            dispatchAssignmentEmail(inAppNotif.emailPayload).catch((err) => {
              console.warn('[App] Matter reassignment email dispatch notice:', err);
            });
          }
        } catch (err) {
          console.warn('Failed to record matter reassignment notification:', err);
        }
      }

      // Log Activity locally and to Cloud
      const updateActivity = {
        id: `act-${Date.now()}`,
        type: 'Status Change' as const,
        title: isReassigned ? 'Matter Counsel Reassigned' : 'Matter Record Updated',
        description: isReassigned
          ? `${updatedMatter.referenceNumber} reassigned to ${updatedMatter.responsibleAdvocateName} by ${currentAdvocate.name}`
          : `${updatedMatter.referenceNumber}: ${updatedMatter.title} (${updatedMatter.status}) updated by ${currentAdvocate.name}`,
        timestamp: new Date().toISOString(),
        user: currentAdvocate.name,
        matterId: updatedMatter.id,
        matterRef: updatedMatter.referenceNumber,
      };
      setActivities((prev) => [updateActivity, ...prev]);
      ChambersCloudService.recordActivity(updateActivity);
    } catch (err: any) {
      console.error('[App] Failed to update matter:', err);
      toast.error(`Failed to update matter: ${err.message || 'Database rejected save'}`);
      throw err;
    }
  };

  const handleDeleteMatter = async (matterId: string) => {
    const isSysAdmin = isSysAdminUser(currentAdvocate);
    const canDelete =
      isSysAdmin ||
      isManagingAdvocate ||
      currentAdvocate.role === 'Managing Advocate' ||
      currentAdvocate.id === 'adv-1';

    if (!canDelete) {
      toast.error('Unauthorized: Only System Admin and Managing Advocate can delete a matter.');
      return;
    }

    const matterToDelete = matters.find((m) => m.id === matterId);

    try {
      await deleteStoredMatter(matterId);
      setMatters((prev) => prev.filter((m) => m.id !== matterId));
      if (selectedMatter && selectedMatter.id === matterId) {
        setSelectedMatter(null);
      }
      toast.success(`Matter ${matterToDelete?.referenceNumber || matterId} deleted.`);

      // Log Activity
      const deleteActivity = {
        id: `act-${Date.now()}`,
        type: 'Status Change' as const,
        title: 'Matter Record Deleted',
        description: `${matterToDelete?.referenceNumber || matterId}: ${matterToDelete?.title || 'Matter'} deleted by ${currentAdvocate.name}`,
        timestamp: new Date().toISOString(),
        user: currentAdvocate.name,
        matterId,
        matterRef: matterToDelete?.referenceNumber || '',
      };
      setActivities((prev) => [deleteActivity, ...prev]);
      ChambersCloudService.recordActivity(deleteActivity);
    } catch (err: any) {
      console.error('[App] Failed to delete matter:', err);
      toast.error(`Failed to delete matter: ${err.message || 'Database rejected delete'}`);
    }
  };

  const handleAddTask = async (newTask: TaskItem) => {
    try {
      await persistSingleTask(newTask);
      setTasks((prev) => [newTask, ...prev.filter((t) => t.id !== newTask.id)]);
      toast.success(`Task "${newTask.title}" saved.`);

      // In-App Notification to assigned advocate
      try {
        const targetMatter = matters.find(
          (m) => m.id === newTask.matterId || m.referenceNumber === newTask.matterRef
        );
        const inAppNotif = createTaskAssignmentNotification(
          newTask,
          advocates,
          targetMatter,
          currentAdvocate.name
        );
        setNotifications((prev) => [inAppNotif, ...prev]);
      } catch (err) {
        console.warn('Failed to record task assignment notification:', err);
      }
    } catch (err: any) {
      console.error('[App] Failed to save task:', err);
      toast.error(`Failed to save task: ${err.message || 'Database rejected save'}`);
      throw err;
    }
  };

  const handleUpdateTasks = (updater: TaskItem[] | ((prev: TaskItem[]) => TaskItem[])) => {
    const prev = tasks;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    setTasks(next);

    const nextIds = new Set(next.map((t) => t.id));
    const prevById = new Map(prev.map((t) => [t.id, t]));
    prev.forEach((t) => {
      if (!nextIds.has(t.id)) {
        deleteStoredTask(t.id).catch((err) => console.error('[App] Failed to delete task:', err));
      }
    });
    next.forEach((t) => {
      const old = prevById.get(t.id);
      if (!old || old !== t) {
        persistSingleTask(t).catch((err) => console.error('[App] Failed to persist task:', err));
      }
    });
  };

  const handleAddClient = async (newClient: Client) => {
    try {
      await persistSingleClient(newClient);
      setClients((prev) => [newClient, ...prev.filter((c) => c.id !== newClient.id)]);
      toast.success(`Client "${newClient.name}" saved.`);
    } catch (err: any) {
      console.error('[App] Failed to save client:', err);
      toast.error(`Failed to save client: ${err.message || 'Database rejected save'}`);
      throw err;
    }
  };

  const handleUpdateClients = (updater: Client[] | ((prev: Client[]) => Client[])) => {
    const prev = clients;
    const next = typeof updater === 'function' ? updater(prev) : updater;
    setClients(next);

    const nextIds = new Set(next.map((c) => c.id));
    const prevById = new Map(prev.map((c) => [c.id, c]));
    prev.forEach((c) => {
      if (!nextIds.has(c.id)) {
        deleteStoredClient(c.id).catch((err) => {
          console.error('[App] Failed to delete client:', err);
          toast.error(`Failed to delete client from cloud: ${err.message || 'Database error'}`);
        });
      }
    });
    next.forEach((c) => {
      const old = prevById.get(c.id);
      if (!old || old !== c) {
        persistSingleClient(c).catch((err) => {
          console.error('[App] Failed to persist client:', err);
          toast.error(`Failed to save client to cloud: ${err.message || 'Database error'}`);
        });
      }
    });
  };

  const handleUpdateMatterStatus = async (id: string, newStatus: MatterStatus) => {
    const target = matters.find((m) => m.id === id);
    if (!target) return;
    const updated = { ...target, status: newStatus };
    try {
      await persistSingleMatter(updated);
      setMatters((prev) => prev.map((m) => (m.id === id ? updated : m)));
      if (selectedMatter && selectedMatter.id === id) {
        setSelectedMatter(updated);
      }
      toast.success(`Matter status updated to ${newStatus}.`);
    } catch (err: any) {
      toast.error(`Failed to update status: ${err.message || 'Database error'}`);
    }
  };

  const handleUpdateMatterTags = async (id: string, newTags: string[]) => {
    const target = matters.find((m) => m.id === id);
    if (!target) return;
    const updated = { ...target, tags: newTags };
    try {
      await persistSingleMatter(updated);
      setMatters((prev) => prev.map((m) => (m.id === id ? updated : m)));
      if (selectedMatter && selectedMatter.id === id) {
        setSelectedMatter(updated);
      }
      toast.success('Matter tags updated.');
    } catch (err: any) {
      toast.error(`Failed to update tags: ${err.message || 'Database error'}`);
    }
  };

  const handleToggleDeadline = async (id: string) => {
    const target = deadlines.find((d) => d.id === id);
    if (!target) return;
    const updated = { ...target, completed: !target.completed };
    try {
      await persistSingleDeadline(updated);
      setDeadlines((prev) => prev.map((d) => (d.id === id ? updated : d)));
      toast.success(updated.completed ? 'Deadline marked completed.' : 'Deadline marked pending.');
    } catch (err: any) {
      toast.error(`Failed to update deadline: ${err.message || 'Database error'}`);
    }
  };

  const handleAddDeadline = async (newDl: DeadlineItem) => {
    try {
      await persistSingleDeadline(newDl);
      setDeadlines((prev) => [newDl, ...prev.filter((d) => d.id !== newDl.id)]);
      toast.success(`Deadline "${newDl.title}" registered.`);
    } catch (err: any) {
      console.error('[App] Failed to save deadline:', err);
      toast.error(`Failed to save deadline: ${err.message || 'Database rejected save'}`);
      throw err;
    }
  };

  const handleMarkNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    ChambersCloudService.markAllNotificationsRead(currentAdvocate.email);
  };

  const scopedTasksForCount = (isManagingAdvocate
    ? tasks
    : tasks.filter((t) => isTaskVisibleToUser(t, currentAdvocate, matters))
  ).filter((t) => !isDummyTask(t));
  const pendingTasksCount = scopedTasksForCount.filter((t) => {
    const s = (t.status || '').toLowerCase();
    return s !== 'completed' && s !== 'closed';
  }).length;
  const unreadNotifCount = notifications.filter((n) => !n.read).length;

  const renderToastContainer = () => (
    <div className="fixed top-5 right-5 z-[9999] flex flex-col gap-2 pointer-events-none max-w-sm w-full">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border shadow-xl backdrop-blur-md transition-all duration-200 animate-in slide-in-from-top-2 ${
            t.type === 'error'
              ? 'bg-rose-950/95 border-rose-500/40 text-rose-100 shadow-rose-950/40'
              : t.type === 'warning'
              ? 'bg-amber-950/95 border-amber-500/40 text-amber-100 shadow-amber-950/40'
              : t.type === 'info'
              ? 'bg-sky-950/95 border-sky-500/40 text-sky-100 shadow-sky-950/40'
              : 'bg-emerald-950/95 border-emerald-500/40 text-emerald-100 shadow-emerald-950/40'
          }`}
          role="alert"
        >
          <div className="shrink-0 mt-0.5">
            {t.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-400" />
            ) : t.type === 'warning' ? (
              <AlertTriangle className="w-4 h-4 text-amber-400" />
            ) : t.type === 'info' ? (
              <Info className="w-4 h-4 text-sky-400" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            )}
          </div>
          <div className="flex-1 text-xs leading-relaxed font-medium">
            {t.message}
          </div>
          <button
            type="button"
            onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
            className="shrink-0 p-1 rounded-md text-white/50 hover:text-white hover:bg-white/10 transition cursor-pointer"
            aria-label="Dismiss toast"
          >
            <CloseIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );

  if (isRecoveryMode || !isAuthenticated) {
    return (
      <>
        <LandingPage
          onLogin={handleLogin}
          advocates={advocates}
          isRecoveryMode={isRecoveryMode}
          recoverySession={pendingRecovery}
          onRecoveryCleared={handleRecoveryCleared}
        />
        {renderToastContainer()}
      </>
    );
  }

  return (
    <div className="flex h-screen bg-[#f4f6f8] text-[#1c2d3d] font-sans overflow-hidden">
      {/* Navigation Sidebar */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        mobileOpen={mobileSidebarOpen}
        setMobileOpen={setMobileSidebarOpen}
        onOpenNewMatter={() => setIsNewMatterOpen(true)}
        onLogout={handleLogout}
        mattersCount={scopedActiveMatters.length}
        clientsCount={clients.length}
        openTasksCount={pendingTasksCount}
        isCollapsed={isSidebarCollapsed}
        setIsCollapsed={setIsSidebarCollapsed}
        canAccessBilling={canAccessBilling}
        canAccessReports={canAccessReports}
      />

      {/* Main Workspace Area */}
      <div className="flex flex-1 flex-col overflow-y-auto">
        {/* Top Header with Role Switcher */}
        <Header
          onOpenSearch={() => setIsSearchOpen(true)}
          onOpenNotifications={() => setIsNotificationsOpen(true)}
          setMobileOpen={setMobileSidebarOpen}
          unreadCount={unreadNotifCount}
          currentAdvocate={currentAdvocate}
          onSelectAdvocate={handleSwitchAdvocate}
          onLogout={handleLogout}
          onOpenBackupModal={() => setIsBackupModalOpen(true)}
        />

        {/* Dynamic Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6">
          {activeTab === 'Overview' && (
            <OverviewDashboard
              onNavigateTab={(tab) => {
                if (tab !== 'Settings') setOpenSettingsSection('hub');
                setActiveTab(tab);
              }}
              matters={matters}
              deadlines={deadlines}
              clients={clients}
              activities={activities}
              tasks={tasks}
              feeNotes={feeNotes}
              currentAdvocate={currentAdvocate}
              isManagingAdvocate={isManagingAdvocate}
              canAccessBilling={canAccessBilling}
              onOpenNewMatter={canAssignMatters ? () => setIsNewMatterOpen(true) : undefined}
              onToggleDeadline={handleToggleDeadline}
              onSelectMatter={(m) => setSelectedMatter(m)}
              cloudSyncNotice={cloudSyncIssue?.mattersNotice}
              onOpenHealthCheck={() => {
                setOpenSettingsSection('data-health');
                setActiveTab('Settings');
              }}
              onReconnectSession={cloudSyncIssue?.authRequired ? handleReconnectSession : undefined}
            />
          )}

          {activeTab === 'Matters' && (
            <MattersView
              matters={matters}
              clients={clients}
              tasks={tasks}
              onSelectMatter={(m) => setSelectedMatter(m)}
              onOpenNewMatter={canAssignMatters ? () => setIsNewMatterOpen(true) : undefined}
              onUpdateMatter={handleUpdateMatter}
              onUpdateMatterTags={handleUpdateMatterTags}
              currentAdvocate={currentAdvocate}
              isManagingAdvocate={isManagingAdvocate}
              allAdvocates={advocates}
              onDeleteMatter={handleDeleteMatter}
              cloudSyncNotice={cloudSyncIssue?.mattersNotice}
              onOpenHealthCheck={() => {
                setOpenSettingsSection('data-health');
                setActiveTab('Settings');
              }}
              onReconnectSession={cloudSyncIssue?.authRequired ? handleReconnectSession : undefined}
            />
          )}

          {activeTab === 'NoticeBoard' && (
            <NoticeBoardView
              currentAdvocate={currentAdvocate}
              isManagingAdvocate={isManagingAdvocate}
            />
          )}

          {activeTab === 'Clients' && (
            <ClientsView
              clients={clients}
              onUpdateClients={handleUpdateClients}
              matters={matters}
              onOpenNewMatter={canAssignMatters ? () => setIsNewMatterOpen(true) : undefined}
              currentAdvocate={currentAdvocate}
            />
          )}

          {activeTab === 'ClientServices' && (
            <ClientServicesView
              currentAdvocate={currentAdvocate}
              isManagingAdvocate={isManagingAdvocate}
              advocates={advocates}
              clients={clients}
              matters={matters}
              onAddClient={handleAddClient}
              onAddMatter={handleAddMatter}
              onAddTask={handleAddTask}
            />
          )}

          {activeTab === 'Tasks' && (
            <TasksView
              currentAdvocate={currentAdvocate}
              isManagingAdvocate={isManagingAdvocate}
              tasks={tasks}
              onUpdateTasks={handleUpdateTasks}
              matters={matters}
              clients={clients}
              onOpenNewMatter={canAssignMatters ? () => setIsNewMatterOpen(true) : undefined}
              onSelectMatter={(m) => setSelectedMatter(m)}
              onAddNotification={(newNotif) => setNotifications((prev) => [newNotif, ...prev])}
            />
          )}

          {activeTab === 'HRM' && <HRMView currentAdvocate={currentAdvocate} />}

          {activeTab === 'Calendar' && (
            <CalendarView
              deadlines={deadlines}
              matters={matters}
              currentAdvocate={currentAdvocate}
              onAddDeadline={handleAddDeadline}
            />
          )}

          {activeTab === 'Billing' && canAccessBilling && (
            <BillingView
              clients={clients}
              matters={matters}
              onAddClient={handleAddClient}
              currentAdvocate={currentAdvocate}
              isManagingAdvocate={isManagingAdvocate}
              canAccessFinancialInsights={canAccessFinancialInsights}
              canAccessInvoicing={canAccessInvoicing}
              onNavigateTab={setActiveTab}
            />
          )}

          {activeTab === 'Documents' && <DocumentsView />}

          {activeTab === 'Team' && (
            <TeamView
              currentAdvocate={currentAdvocate}
              isManagingAdvocate={isManagingAdvocate}
              advocates={advocates}
              onUpdateAdvocates={setAdvocates}
            />
          )}

          {activeTab === 'Reports' && canAccessReports && (
            <ReportsView
              matters={matters}
              clients={clients}
              tasks={tasks}
              deadlines={deadlines}
              feeNotes={feeNotes}
              payments={payments}
              timeEntries={timeEntries}
              advocates={advocates}
              currentAdvocate={currentAdvocate}
              isManagingAdvocate={isManagingAdvocate}
              canAccessBilling={canAccessBilling}
              canExportReports={canExportReports}
              isLoading={isLoadingCloudData}
            />
          )}

          {activeTab === 'AuditTrail' && (
            <AuditTrailView
              activities={activities}
              matters={matters}
              currentAdvocate={currentAdvocate}
              isManagingAdvocate={isManagingAdvocate}
              onSelectMatter={(m) => setSelectedMatter(m)}
            />
          )}

          {activeTab === 'Settings' && (
            <SettingsView
              currentAdvocate={currentAdvocate}
              isSystemAdmin={isSystemAdmin}
              onOpenBackupModal={() => setIsBackupModalOpen(true)}
              initialSubTab={openSettingsSection}
            />
          )}
        </main>
      </div>

      {/* Slide-over Modals & Drawers */}
      <NewMatterModal
        isOpen={isNewMatterOpen}
        onClose={() => setIsNewMatterOpen(false)}
        onAddMatter={handleAddMatter}
        clients={clients}
        matters={matters}
        onAddClient={handleAddClient}
        currentAdvocate={currentAdvocate}
        advocates={advocates}
      />

      <MatterDetailDrawer
        matter={selectedMatter}
        onClose={() => setSelectedMatter(null)}
        onUpdateStatus={handleUpdateMatterStatus}
        onUpdateTags={handleUpdateMatterTags}
        onUpdateMatter={handleUpdateMatter}
        clients={clients}
        advocates={advocates}
        tasks={tasks}
        onUpdateTasks={setTasks}
        currentAdvocate={currentAdvocate}
        isManagingAdvocate={isManagingAdvocate}
        onDeleteMatter={handleDeleteMatter}
      />

      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onSelectMatter={(m) => setSelectedMatter(m)}
      />

      <NotificationsPopover
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        notifications={notifications}
        onMarkAllRead={handleMarkNotificationsRead}
        onViewEmail={(payload) => {
          setSelectedEmailPayload(payload);
          setIsEmailModalOpen(true);
        }}
      />

      {/* Automated Email Preview Modal (Matters & Tasks) */}
      <TaskEmailNotificationModal
        isOpen={isEmailModalOpen}
        onClose={() => {
          setIsEmailModalOpen(false);
          setSelectedEmailPayload(null);
        }}
        emailPayload={selectedEmailPayload}
      />

      {/* Floating Automated Email Dispatched Toast Banner */}
      {emailToast && (
        <aside
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-3 rounded-2xl border border-slate-700/80 bg-slate-900/95 p-4 text-white shadow-2xl backdrop-blur-md animate-in slide-in-from-bottom-5 duration-200"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300">
            <Mail className="h-5 w-5" />
          </div>
          <div className="flex-1 space-y-1 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-slate-100">Automated Email Dispatched</span>
              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] text-emerald-300 border border-emerald-500/30">
                Delivered
              </span>
            </div>
            <p className="line-clamp-2 text-slate-300 text-[11px] leading-relaxed">
              {emailToast.message}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSelectedEmailPayload(emailToast.payload);
                setIsEmailModalOpen(true);
                setEmailToast(null);
              }}
              className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-300 transition cursor-pointer shadow-xs"
            >
              View Email
            </button>
            <button
              type="button"
              onClick={() => setEmailToast(null)}
              className="text-slate-400 hover:text-white cursor-pointer p-0.5"
              aria-label="Close notification"
            >
              <CloseIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        </aside>
      )}

      {/* Toast Notification Container */}
      {renderToastContainer()}

      {/* Admin-Only Data Backup Modal */}
      <AdminBackupModal
        isOpen={isBackupModalOpen}
        onClose={() => setIsBackupModalOpen(false)}
        currentAdvocate={currentAdvocate}
      />
    </div>
  );
}
