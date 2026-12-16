import React, { useState, useEffect } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  ShieldCheck,
  Send,
  Copy,
  Check,
  ArrowRight,
  SlidersHorizontal,
  PenLine,
} from 'lucide-react';
import { Advocate } from '../types';
import { loadChambersSettings } from '../utils/settingsStorage';
import {
  loadStaffRoster,
  mergeRemoteStaffRoster,
  findStaffByIdentifier,
  normalizeEmailValue,
  isValidEmailFormat,
  verifyStaffPasswordOrOtp,
  requestPasswordResetByEmail,
  updateStaffPasswordDirectly,
  PasswordResetEmailPayload,
} from '../utils/staffStorage';
import { recordLoginAttempt } from '../utils/authAuditStorage';
import {
  getSupabaseClient,
  getInitialPasswordRecoveryError,
  clearPasswordRecoveryUrlState,
} from '../utils/supabaseClient';
import { ChambersCloudService } from '../services/chambersCloudService';
import { clearInMemoryAuthToken, getInMemoryAuthToken, setInMemoryAuthToken } from '../utils/authTokenMemory';

interface LandingPageProps {
  onLogin: (advocate: Advocate) => void;
  advocates?: Advocate[];
  isRecoveryMode?: boolean;
  recoverySession?: { email: string; accessToken: string } | null;
  onRecoveryCleared?: (options?: { skipSignOut?: boolean }) => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onLogin,
  advocates: initialAdvocates,
  isRecoveryMode = false,
  recoverySession,
  onRecoveryCleared,
}) => {
  const settings = loadChambersSettings();
  
  // Use latest live staff roster from storage (ensures password updates and remote staff are instant)
  const [staffList, setStaffList] = useState<Advocate[]>(() => {
    const loaded = loadStaffRoster();
    return loaded && loaded.length > 0 ? loaded : initialAdvocates || [];
  });

  // Sync latest staff roster metadata from central server & Supabase on mount
  useEffect(() => {
    let active = true;
    const syncRemoteRoster = async () => {
      try {
        const res = await fetch('/api/staff/roster');
        if (res.ok) {
          const data = await res.json();
          if (active && Array.isArray(data?.staff) && data.staff.length > 0) {
            const merged = mergeRemoteStaffRoster(data.staff);
            setStaffList(merged);
          }
        }
      } catch {
        // Ignore network errors and continue with local roster
      }

      try {
        const cloudStaff = await ChambersCloudService.fetchStaffUsers();
        if (active && Array.isArray(cloudStaff) && cloudStaff.length > 0) {
          const merged = mergeRemoteStaffRoster(cloudStaff);
          setStaffList(merged);
        }
      } catch {
        // Ignore if unauthenticated or offline
      }
    };

    syncRemoteRoster();

    const handleRosterUpdated = (e: Event) => {
      const detail = (e as CustomEvent<Advocate[]>).detail;
      if (active && Array.isArray(detail)) {
        setStaffList(detail);
      }
    };
    window.addEventListener('chambers-staff-updated', handleRosterUpdated);
    return () => {
      active = false;
      window.removeEventListener('chambers-staff-updated', handleRosterUpdated);
    };
  }, []);

  const isSupabaseRecovery = Boolean(isRecoveryMode || recoverySession);
  const [recoveryLinkError, setRecoveryLinkError] = useState<string | null>(() =>
    getInitialPasswordRecoveryError()
  );

  // Views: 'credentials' | 'reset_password'
  const [viewMode, setViewMode] = useState<'credentials' | 'reset_password'>(() =>
    isRecoveryMode || Boolean(recoverySession) || Boolean(getInitialPasswordRecoveryError())
      ? 'reset_password'
      : 'credentials'
  );

  // Sign In Form State
  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Password Reset Form State (Email-Only Workflow)
  const [resetEmail, setResetEmail] = useState(() => recoverySession?.email || '');
  const [resetErrorMessage, setResetErrorMessage] = useState<string | null>(() =>
    !isRecoveryMode && !recoverySession ? getInitialPasswordRecoveryError() : null
  );
  const [isResetting, setIsResetting] = useState(false);
  const [dispatchedResetPayload, setDispatchedResetPayload] = useState<PasswordResetEmailPayload | null>(null);
  const [serverResetChallenge, setServerResetChallenge] = useState<string | null>(null);
  const [resetOtpCode, setResetOtpCode] = useState('');
  const [resetLinkSentTo, setResetLinkSentTo] = useState<string | null>(null);
  const [copiedPassword, setCopiedPassword] = useState(false);

  // Retain vs Change Choice State
  const [resetChoiceMode, setResetChoiceMode] = useState<'overview' | 'customize'>(() =>
    isRecoveryMode || Boolean(recoverySession) ? 'customize' : 'overview'
  );
  const [customNewPassword, setCustomNewPassword] = useState('');
  const [customConfirmPassword, setCustomConfirmPassword] = useState('');
  const [showCustomNewPassword, setShowCustomNewPassword] = useState(false);
  const [showCustomConfirmPassword, setShowCustomConfirmPassword] = useState(false);
  const [customPasswordError, setCustomPasswordError] = useState<string | null>(null);
  const [isCustomSaving, setIsCustomSaving] = useState(false);

  useEffect(() => {
    if (isRecoveryMode || recoverySession) {
      setViewMode('reset_password');
      if (recoverySession?.email) {
        setResetEmail(recoverySession.email);
      }
      setResetChoiceMode('customize');
      setResetLinkSentTo(null);
      setDispatchedResetPayload(null);
      setServerResetChallenge(null);
      setErrorMessage(null);
      setSuccessMessage(null);
      if (recoverySession?.accessToken) {
        setRecoveryLinkError(null);
      }
    }
  }, [isRecoveryMode, recoverySession?.email, recoverySession?.accessToken]);

  const handleRequestNewResetLink = () => {
    setRecoveryLinkError(null);
    setCustomPasswordError(null);
    setCustomNewPassword('');
    setCustomConfirmPassword('');
    setResetChoiceMode('overview');
    setServerResetChallenge(null);
    setDispatchedResetPayload(null);
    setResetLinkSentTo(null);
    setResetErrorMessage(null);
    setViewMode('reset_password');
    onRecoveryCleared?.();
  };

  // Helper for password strength calculation
  const getStrength = (pass: string) => {
    if (!pass) return { score: 0, label: 'None', color: 'bg-stone-200' };
    let score = 0;
    if (pass.length >= 6) score += 1;
    if (pass.length >= 10) score += 1;
    if (/[A-Z]/.test(pass)) score += 1;
    if (/[0-9]/.test(pass)) score += 1;
    if (/[^A-Za-z0-9]/.test(pass)) score += 1;

    if (score <= 2) return { score: 1, label: 'Weak', color: 'bg-rose-500' };
    if (score <= 3) return { score: 2, label: 'Fair', color: 'bg-amber-500' };
    if (score <= 4) return { score: 3, label: 'Good', color: 'bg-blue-500' };
    return { score: 4, label: 'Strong', color: 'bg-emerald-500' };
  };

  const customStrength = getStrength(customNewPassword);

  // Find advocate by identifier in staffList
  const findAdvocate = (identifier: string): Advocate | undefined => {
    return findStaffByIdentifier(staffList, identifier);
  };

  // Handle Login submission with Server + Supabase Auth + Roster Fallback
  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const identifier = usernameOrEmail.trim();
    const trimmedPassword = password.trim();
    if (!identifier) {
      setErrorMessage('Please enter your work email or username.');
      return;
    }

    if (!trimmedPassword) {
      setErrorMessage('Password is required. Please enter your password to sign in.');
      return;
    }

    setIsLoading(true);
    clearInMemoryAuthToken();
    (window as any).__CHAMBERS_LOGIN_IN_PROGRESS__ = true;

    const reportAuthFailure = (msg: string, matchedAdv?: Advocate | null) => {
      clearInMemoryAuthToken();
      recordLoginAttempt({
        identifier,
        advocate: matchedAdv ?? findAdvocate(identifier) ?? null,
        status: 'FAILED',
        failureReason: msg,
        loginMethod: 'Password Credentials',
      });
      setErrorMessage(msg);
    };

    try {
      // Refresh roster from server if needed so newly created users are recognized across devices
      let currentRoster = loadStaffRoster();
      let matched = findStaffByIdentifier(currentRoster, identifier);

      if (!matched) {
        try {
          const rosterRes = await fetch('/api/staff/roster');
          if (rosterRes.ok) {
            const rosterJson = await rosterRes.json();
            if (Array.isArray(rosterJson?.staff) && rosterJson.staff.length > 0) {
              currentRoster = mergeRemoteStaffRoster(rosterJson.staff);
              setStaffList(currentRoster);
              matched = findStaffByIdentifier(currentRoster, identifier);
            }
          }
        } catch {
          // ignore network errors
        }
      }

      if (matched && (matched.status === 'Suspended' || matched.status === 'Inactive')) {
        reportAuthFailure(
          `Your account is currently ${matched.status}. Please contact the Managing Advocate or System Admin.`,
          matched
        );
        return;
      }

      // Resolve a strictly valid email when possible without fabricating invalid emails with spaces
      let targetEmail = '';
      if (matched?.email) {
        targetEmail = normalizeEmailValue(matched.email);
      } else if (identifier.includes('@')) {
        const cleanedEmail = normalizeEmailValue(identifier).replace(/\s+/g, '');
        if (!isValidEmailFormat(cleanedEmail)) {
          reportAuthFailure('Please enter a valid work email address (e.g. name@muthoniahagolaw.co.ke).', matched);
          return;
        }
        targetEmail = cleanedEmail;
      } else {
        const cleanHandle = identifier.toLowerCase();
        if (!/^[a-z0-9._+-]+$/.test(cleanHandle)) {
          reportAuthFailure(
            `No staff account found for "${identifier}". Please enter your registered work email address.`,
            matched
          );
          return;
        }
        targetEmail = `${cleanHandle}@muthoniahagolaw.co.ke`;
      }

      const supabase = getSupabaseClient();
      let authSuccessful = false;
      let hasServerToken = false;
      let serverReachable = true;
      let serverAuthError: string | null = null;
      let serverConfirmedWrongPassword = false;
      let serverAuthSyncedSupabase = false;
      let authUserEmail = targetEmail;
      let serverVerifiedAdvocate: Advocate | undefined;

      // 1. Try server-verified authentication first (scrypt-hashed persistence + HttpOnly cookie)
      try {
        const loginRes = await fetch('/api/auth/login', {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: matched ? matched.email : targetEmail,
            password: trimmedPassword,
          }),
        });
        if (loginRes.status === 404) {
          serverReachable = false;
        } else if (loginRes.ok) {
          const loginData = await loginRes.json();
          const issuedToken = typeof loginData?.token === 'string' ? loginData.token.trim() : '';
          if (loginData?.success && loginData?.advocate && issuedToken) {
            ChambersCloudService.resetServerApiCooldown();
            setInMemoryAuthToken(issuedToken);
            hasServerToken = true;
            serverVerifiedAdvocate = loginData.advocate as Advocate;
            serverAuthSyncedSupabase = Boolean(loginData.supabaseAuthSynced);
            authUserEmail = normalizeEmailValue(loginData.advocate.email || targetEmail);
            authSuccessful = true;
          } else {
            serverAuthError = loginData?.error || 'Server login did not issue a valid session token.';
          }
        } else if (loginRes.status === 403) {
          const errData = await loginRes.json().catch(() => null);
          reportAuthFailure(
            errData?.error || 'Your account is currently disabled. Please contact the Managing Advocate or System Admin.',
            matched
          );
          return;
        } else if (loginRes.status === 401) {
          const errData = await loginRes.json().catch(() => null);
          serverAuthError = errData?.error || null;
          if (errData?.code === 'INVALID_PASSWORD') {
            serverConfirmedWrongPassword = true;
          }
        } else {
          const errData = await loginRes.json().catch(() => null);
          serverAuthError = errData?.error || `Authentication endpoint returned HTTP ${loginRes.status}.`;
        }
      } catch {
        serverReachable = false;
      }

      // 2. Supabase Auth (establish JWT session & exchange at /api/auth/session if needed)
      if (supabase) {
        let hasActiveSupabaseSession = false;
        let existingSupabaseAccessToken: string | null = null;
        let hasDifferentSupabaseSession = false;
        try {
          const { data: sessionWrap } = await supabase.auth.getSession();
          const currentSessionEmail = normalizeEmailValue(sessionWrap?.session?.user?.email || '');
          if (currentSessionEmail && currentSessionEmail === normalizeEmailValue(authUserEmail)) {
            hasActiveSupabaseSession = true;
            existingSupabaseAccessToken = sessionWrap?.session?.access_token || null;
          } else if (currentSessionEmail) {
            hasDifferentSupabaseSession = true;
          }
        } catch {
          hasActiveSupabaseSession = false;
        }

        if (hasDifferentSupabaseSession) {
          (window as any).__CHAMBERS_AUTH_SWITCHING__ = true;
          try {
            await supabase.auth.signOut({ scope: 'local' });
          } catch {
            // Ignore signOut failures before switching Supabase session
          } finally {
            setTimeout(() => {
              (window as any).__CHAMBERS_AUTH_SWITCHING__ = false;
            }, 1000);
          }
        }

        const rosterCheck = verifyStaffPasswordOrOtp(matched, trimmedPassword);

        // Attempt Supabase password sign-in whenever:
        // - not already authenticated for this user in Supabase, AND
        // - caller has a valid email or matched staff record (so a Supabase Auth password can override a stale seed hash)
        const shouldAttemptSupabasePassword =
          !hasActiveSupabaseSession &&
          (serverAuthSyncedSupabase ||
            authSuccessful ||
            Boolean(matched) ||
            identifier.includes('@'));

        if (shouldAttemptSupabasePassword) {
          let signInData: any = null;
          let signInError: any = null;
          try {
            const res = await supabase.auth.signInWithPassword({
              email: authUserEmail,
              password: trimmedPassword,
            });
            signInData = res.data;
            signInError = res.error;
          } catch (sbErr: any) {
            signInError = sbErr;
          }

          if (!signInError && signInData?.user) {
            serverConfirmedWrongPassword = false;
            authUserEmail = normalizeEmailValue(signInData.user.email || authUserEmail);
            const sbAccessToken = signInData?.session?.access_token || null;
            if (!hasServerToken && sbAccessToken) {
              const established = await ChambersCloudService.establishServerSession(sbAccessToken);
              const issuedFromSession =
                established?.authenticated && typeof established?.token === 'string'
                  ? established.token.trim()
                  : '';
              if (issuedFromSession) {
                setInMemoryAuthToken(issuedFromSession);
                hasServerToken = true;
                authSuccessful = true;
                if (!serverVerifiedAdvocate && established?.advocate) {
                  serverVerifiedAdvocate = established.advocate as Advocate;
                }
              } else if (established && !established.authenticated) {
                serverAuthError = established.error || serverAuthError;
              }
            } else if (hasServerToken || !serverReachable) {
              authSuccessful = true;
            }
            if (!serverReachable) {
              authSuccessful = true;
            }
          } else if (!authSuccessful) {
            if (!serverReachable && matched && rosterCheck.valid) {
              authSuccessful = true;
            } else if (matched && rosterCheck.valid && !serverConfirmedWrongPassword) {
              try {
                const { data: signUpData } = await supabase.auth.signUp({
                  email: authUserEmail,
                  password: trimmedPassword,
                });
                const signUpToken = signUpData?.session?.access_token || null;
                if (!hasServerToken && signUpToken) {
                  const established = await ChambersCloudService.establishServerSession(signUpToken);
                  const issuedFromSignUp =
                    established?.authenticated && typeof established?.token === 'string'
                      ? established.token.trim()
                      : '';
                  if (issuedFromSignUp) {
                    setInMemoryAuthToken(issuedFromSignUp);
                    hasServerToken = true;
                    authSuccessful = true;
                  } else if (established && !established.authenticated) {
                    serverAuthError = established.error || serverAuthError;
                  }
                }
              } catch {
                // Ignore Supabase Auth email/confirmation restrictions
              }
              if (!serverReachable) {
                authSuccessful = true;
              }
            } else if (matched) {
              reportAuthFailure(
                serverAuthError || 'Incorrect password. Please verify your password or click "Forgot password?".',
                matched
              );
              return;
            } else {
              const rawMsg = (signInError?.message || '').toLowerCase();
              if (rawMsg.includes('invalid login credentials') || rawMsg.includes('user not found')) {
                reportAuthFailure(
                  `No staff account found for "${identifier}". Please check your work email or contact your administrator.`,
                  matched
                );
                return;
              }
              if (rawMsg.includes('invalid') && rawMsg.includes('email')) {
                reportAuthFailure(
                  `No registered staff account found for "${identifier}". Please enter your full work email address.`,
                  matched
                );
                return;
              }
              reportAuthFailure(signInError?.message || serverAuthError || 'Unable to sign in. Please verify your email and password.', matched);
              return;
            }
          }
        } else {
          if (hasActiveSupabaseSession && !hasServerToken && existingSupabaseAccessToken) {
            const established = await ChambersCloudService.establishServerSession(existingSupabaseAccessToken);
            const issuedFromExisting =
              established?.authenticated && typeof established?.token === 'string'
                ? established.token.trim()
                : '';
            if (issuedFromExisting) {
              setInMemoryAuthToken(issuedFromExisting);
              hasServerToken = true;
              authSuccessful = true;
              if (!serverVerifiedAdvocate && established?.advocate) {
                serverVerifiedAdvocate = established.advocate as Advocate;
              }
            } else if (established && !established.authenticated) {
              serverAuthError = established.error || serverAuthError;
            }
          }
          if (!authSuccessful) {
            if (!serverReachable && matched && rosterCheck.valid && !serverConfirmedWrongPassword) {
              authSuccessful = true;
            } else if (matched) {
              reportAuthFailure(
                serverAuthError || 'Incorrect password. Please verify your password or click "Forgot password?".',
                matched
              );
              return;
            } else {
              reportAuthFailure(
                `No staff account found for "${identifier}". Please check your work email or contact your administrator.`,
                matched
              );
              return;
            }
          }
        }
      } else if (!authSuccessful) {
        // Local roster verification fallback only when server endpoint is offline/unavailable
        const rosterCheck = verifyStaffPasswordOrOtp(matched, trimmedPassword);
        if (!serverReachable && matched && rosterCheck.valid && !serverConfirmedWrongPassword) {
          authSuccessful = true;
        } else if (matched) {
          reportAuthFailure(
            serverAuthError || 'Incorrect password. Please verify your password or click "Forgot password?".',
            matched
          );
          return;
        } else {
          reportAuthFailure(
            serverAuthError || `No staff account found for "${identifier}". Please check your work email or contact your administrator.`,
            matched
          );
          return;
        }
      }

      if (authSuccessful || serverReachable) {
        if (serverReachable && (!hasServerToken || !getInMemoryAuthToken())) {
          const established = await ChambersCloudService.establishServerSession(getInMemoryAuthToken());
          const issuedRecovered =
            established?.authenticated && typeof established?.token === 'string'
              ? established.token.trim()
              : '';
          if (issuedRecovered) {
            setInMemoryAuthToken(issuedRecovered);
            hasServerToken = true;
            authSuccessful = true;
            if (!serverVerifiedAdvocate && established?.advocate) {
              serverVerifiedAdvocate = established.advocate as Advocate;
            }
          } else if (established && !established.authenticated) {
            serverAuthError = established.error || serverAuthError;
          }
        }

        if (serverReachable && (!hasServerToken || !getInMemoryAuthToken())) {
          reportAuthFailure(
            serverAuthError ||
              'Authentication did not produce an active server session token. Please check your credentials or server logs.',
            matched
          );
          return;
        }

        if (!authSuccessful) {
          reportAuthFailure(
            serverAuthError || 'Unable to verify credentials. Please try again.',
            matched
          );
          return;
        }

        ChambersCloudService.resetServerApiCooldown();

        let finalAdvocate = serverVerifiedAdvocate || matched;

        if (supabase) {
          try {
            const { data: sessionCheck } = await supabase.auth.getSession();
            if (sessionCheck?.session?.user) {
              const { data: staffRecord } = await (supabase as any)
                .from('staff_users')
                .select('*')
                .ilike('email', authUserEmail)
                .maybeSingle();

              if (staffRecord) {
                finalAdvocate = {
                  id: staffRecord.id,
                  name: staffRecord.name,
                  title: staffRecord.title,
                  lskRollNo: staffRecord.lsk_roll_no || '',
                  avatar: staffRecord.avatar || '/avatars/african_lawyer.jpg',
                  email: normalizeEmailValue(staffRecord.email),
                  phone: staffRecord.phone || '+254 700 000 000',
                  practiceArea: staffRecord.practice_area || 'Commercial Law',
                  activeCasesCount: 0,
                  billableHoursThisMonth: 0,
                  billingRatePerHour: 0,
                  role: staffRecord.role as any,
                  status: (staffRecord.status as any) || 'Active',
                  joinedDate: staffRecord.created_at?.split('T')[0] || '2024-01-01',
                  isSystemAdmin: staffRecord.is_system_admin,
                  isDeveloper: staffRecord.is_developer,
                  permissions: staffRecord.permissions || finalAdvocate?.permissions,
                };
              }
            }
          } catch (fetchErr) {
            console.warn('[LandingPage] Could not query staff_users:', fetchErr);
          }
        }

        if (!finalAdvocate) {
          reportAuthFailure(
            `Authenticated, but no staff account profile found for "${authUserEmail}". Please contact your administrator.`,
            null
          );
          return;
        }

        // Sync verified profile & password to local roster so offline/subsequent checks stay current
        finalAdvocate = {
          ...finalAdvocate,
          email: normalizeEmailValue(finalAdvocate.email || authUserEmail),
          password: trimmedPassword,
        };
        mergeRemoteStaffRoster([finalAdvocate]);
        updateStaffPasswordDirectly(finalAdvocate.email, trimmedPassword);

        // Record successful login audit log
        recordLoginAttempt({
          identifier,
          advocate: finalAdvocate,
          status: 'SUCCESS',
          loginMethod: 'Password Credentials',
        });

        onLogin(finalAdvocate);
      }
    } catch (err: any) {
      console.warn('[LandingPage] Sign-in interrupted:', err?.message || err);
      const msg = err?.message || 'Invalid email or password. Please verify and try again.';
      reportAuthFailure(msg, findAdvocate(identifier) || null);
    } finally {
      (window as any).__CHAMBERS_LOGIN_IN_PROGRESS__ = false;
      setIsLoading(false);
    }
  };

  // Handle Password Reset submission: sends verified server OTP code or Supabase recovery email link
  const handlePasswordResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetErrorMessage(null);
    setDispatchedResetPayload(null);
    setServerResetChallenge(null);
    setResetLinkSentTo(null);
    setResetOtpCode('');

    const email = normalizeEmailValue(resetEmail);
    if (!email || !isValidEmailFormat(email)) {
      setResetErrorMessage('Please enter your registered work email address.');
      return;
    }

    setIsResetting(true);

    try {
      let serverReachable = true;
      let emailGatewayError: string | null = null;

      try {
        const res = await fetch('/api/auth/request-reset', {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });

        const data = await res.json().catch(() => null);

        if (res.status === 404 && !data?.code) {
          serverReachable = false;
        } else if (res.ok && data?.success && data?.resetChallenge) {
          setResetEmail(data.recipientEmail || email);
          setServerResetChallenge(data.resetChallenge);
          setResetChoiceMode('customize');
          setCustomNewPassword('');
          setCustomConfirmPassword('');
          setCustomPasswordError(null);
          return;
        } else if (res.status === 404 && data?.code === 'STAFF_NOT_FOUND') {
          setResetErrorMessage(data.error || `No active staff account registered for "${email}".`);
          return;
        } else {
          emailGatewayError = data?.error || null;
        }
      } catch {
        serverReachable = false;
      }

      // If transactional email gateway is not configured on the server, try Supabase Auth recovery email link
      const supabase = getSupabaseClient();
      if (supabase) {
        const { error: sbResetErr } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin,
        });
        if (!sbResetErr) {
          setResetLinkSentTo(email);
          return;
        }
        emailGatewayError = sbResetErr.message || emailGatewayError;
      }

      // Offline / preview fallback without backend API or Supabase
      if (!serverReachable && !supabase) {
        const result = requestPasswordResetByEmail(email);
        if (!result.success || !result.staff || !result.emailPayload) {
          setResetErrorMessage(result.message || 'Unable to find any active staff account with this email address.');
          return;
        }
        setStaffList(loadStaffRoster());
        setDispatchedResetPayload(result.emailPayload);
        return;
      }

      setResetErrorMessage(
        emailGatewayError ||
          'Automatic password reset email is not available right now. Please ask a Managing Advocate or System Admin to issue a one-time passcode in Team & Access.'
      );
    } finally {
      setIsResetting(false);
    }
  };

  const handleCopyPassword = (pass: string) => {
    navigator.clipboard.writeText(pass);
    setCopiedPassword(true);
    setTimeout(() => setCopiedPassword(false), 2500);
  };

  const handleProceedToSignInWithReset = async () => {
    if (!dispatchedResetPayload) {
      setErrorMessage(null);
      setViewMode('credentials');
      return;
    }

    const email = dispatchedResetPayload.recipientEmail;
    const tempPass = dispatchedResetPayload.newPassword;
    setIsCustomSaving(true);
    (window as any).__CHAMBERS_LOGIN_IN_PROGRESS__ = true;

    try {
      let serverReachable = true;
      try {
        const loginRes = await fetch('/api/auth/login', {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: email, password: tempPass }),
        });
        if (loginRes.status === 404) {
          serverReachable = false;
        } else if (loginRes.ok) {
          const loginData = await loginRes.json();
          const issuedToken = typeof loginData?.token === 'string' ? loginData.token.trim() : '';
          if (loginData?.success && loginData?.advocate && issuedToken) {
            ChambersCloudService.resetServerApiCooldown();
            setInMemoryAuthToken(issuedToken);
            onLogin(loginData.advocate as Advocate);
            return;
          }
        }
      } catch {
        serverReachable = false;
      }

      if (serverReachable) {
        setResetErrorMessage(
          'This preview password could not verify against the live server. Please sign in with a server-issued password or ask your Managing Advocate for a temporary OTP.'
        );
        return;
      }

      const matched = findAdvocate(email);
      if (matched) {
        onLogin(matched);
        return;
      }
      setUsernameOrEmail(email);
      setPassword(tempPass);
      setViewMode('credentials');
      setDispatchedResetPayload(null);
    } finally {
      (window as any).__CHAMBERS_LOGIN_IN_PROGRESS__ = false;
      setIsCustomSaving(false);
    }
  };

  const handleCustomPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomPasswordError(null);

    const cleanPassword = customNewPassword.trim();
    if (!cleanPassword || cleanPassword.length < 6) {
      setCustomPasswordError('Password must be at least 6 characters in length.');
      return;
    }

    if (customNewPassword !== customConfirmPassword) {
      setCustomPasswordError('New password and confirmation password do not match.');
      return;
    }

    const activeResetEmail = normalizeEmailValue(recoverySession?.email || resetEmail || dispatchedResetPayload?.recipientEmail || '');

    if (!isSupabaseRecovery && serverResetChallenge && !resetOtpCode.trim()) {
      setCustomPasswordError('Please enter the 6-digit verification code sent to your email.');
      return;
    }

    setIsCustomSaving(true);
    (window as any).__CHAMBERS_LOGIN_IN_PROGRESS__ = true;

    try {
      const supabase = getSupabaseClient();

      // 1A. Supabase email recovery link flow (PASSWORD_RECOVERY / type=recovery)
      if (isSupabaseRecovery && !serverResetChallenge) {
        if (!supabase) {
          setCustomPasswordError(
            'Authentication service is currently unavailable. Please refresh the page or contact your administrator.'
          );
          return;
        }

        const { data: sessionWrap, error: sessionErr } = await supabase.auth.getSession();
        const activeSession = sessionWrap?.session || null;
        if (sessionErr || (!activeSession?.access_token && !recoverySession?.accessToken)) {
          setCustomPasswordError(
            'Your password recovery link has expired or is invalid. Please request a new reset email.'
          );
          return;
        }

        const { data: updatedData, error: updateErr } = await supabase.auth.updateUser({
          password: cleanPassword,
        });

        if (updateErr) {
          const msg = (updateErr.message || '').toLowerCase();
          if (msg.includes('session missing') || msg.includes('expired') || msg.includes('invalid jwt')) {
            setCustomPasswordError(
              'Your password recovery link has expired or is invalid. Please request a new reset email.'
            );
          } else {
            setCustomPasswordError(updateErr.message || 'Unable to update your password. Please try again.');
          }
          return;
        }

        const { data: refreshedWrap } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
        const bearerToken =
          refreshedWrap?.session?.access_token ||
          activeSession?.access_token ||
          recoverySession?.accessToken ||
          '';
        const verifiedEmail = normalizeEmailValue(
          updatedData?.user?.email ||
            refreshedWrap?.session?.user?.email ||
            activeSession?.user?.email ||
            activeResetEmail
        );

        let syncNotice = '';
        if (bearerToken) {
          try {
            const syncRes = await fetch('/api/auth/complete-reset', {
              method: 'POST',
              credentials: 'include',
              cache: 'no-store',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${bearerToken}`,
              },
              body: JSON.stringify({ newPassword: cleanPassword }),
            });
            const syncData = await syncRes.json().catch(() => null);
            if (syncRes.ok && syncData?.success && syncData?.advocate) {
              const verifiedAdvocate: Advocate = {
                ...(syncData.advocate as Advocate),
                email: normalizeEmailValue(syncData.advocate.email || verifiedEmail),
              };
              mergeRemoteStaffRoster([verifiedAdvocate]);
              if (verifiedAdvocate.email) {
                updateStaffPasswordDirectly(verifiedAdvocate.email, cleanPassword);
              }
            } else if (syncRes.status === 404 && syncData?.code === 'STAFF_NOT_FOUND') {
              syncNotice =
                ' However, no matching chambers staff profile was found for this email. Contact your administrator if you cannot sign in.';
            }
          } catch {
            // Non-fatal: Supabase Auth password was already updated; normal sign-in verifies via Supabase Auth
          }
        }

        if (verifiedEmail) {
          updateStaffPasswordDirectly(verifiedEmail, cleanPassword);
        }

        // End the temporary recovery session so the user signs in cleanly with the new password
        (window as any).__CHAMBERS_AUTH_SWITCHING__ = true;
        try {
          const { error: signOutErr } = await supabase.auth.signOut();
          if (signOutErr) {
            await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
          }
        } catch {
          await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        } finally {
          setTimeout(() => {
            (window as any).__CHAMBERS_AUTH_SWITCHING__ = false;
          }, 800);
        }

        await fetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
        }).catch(() => {});

        clearInMemoryAuthToken();
        clearPasswordRecoveryUrlState();
        onRecoveryCleared?.({ skipSignOut: true });

        setRecoveryLinkError(null);
        setCustomNewPassword('');
        setCustomConfirmPassword('');
        setCustomPasswordError(null);
        setResetChoiceMode('overview');
        setServerResetChallenge(null);
        setDispatchedResetPayload(null);
        setResetLinkSentTo(null);
        setErrorMessage(null);
        if (verifiedEmail) {
          setUsernameOrEmail(verifiedEmail);
        }
        setPassword('');
        setSuccessMessage(
          `Your password has been updated. Please sign in with your new password.${syncNotice}`
        );
        setViewMode('credentials');
        return;
      }

      // 1B. Server-verified reset via HMAC-signed Email OTP Challenge
      if (serverResetChallenge) {
        const res = await fetch('/api/auth/complete-reset', {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: activeResetEmail,
            code: resetOtpCode.trim(),
            newPassword: cleanPassword,
            resetChallenge: serverResetChallenge,
          }),
        });

        const data = await res.json().catch(() => null);
        const issuedToken = typeof data?.token === 'string' ? data.token.trim() : '';

        if (!res.ok || !data?.success || !data?.advocate || !issuedToken) {
          setCustomPasswordError(
            data?.error || `Unable to complete password reset (HTTP ${res.status}). Please try again.`
          );
          return;
        }

        ChambersCloudService.resetServerApiCooldown();
        setInMemoryAuthToken(issuedToken);

        const verifiedAdvocate: Advocate = {
          ...(data.advocate as Advocate),
          email: normalizeEmailValue(data.advocate.email || activeResetEmail),
          password: cleanPassword,
        };
        mergeRemoteStaffRoster([verifiedAdvocate]);
        updateStaffPasswordDirectly(verifiedAdvocate.email, cleanPassword);

        // Also establish Supabase client SDK session for Realtime / RLS
        if (supabase) {
          try {
            await supabase.auth.signInWithPassword({
              email: verifiedAdvocate.email,
              password: cleanPassword,
            });
          } catch {
            // Non-fatal: server HMAC session token is already established
          }
        }

        clearPasswordRecoveryUrlState();
        onRecoveryCleared?.({ skipSignOut: true });

        recordLoginAttempt({
          identifier: verifiedAdvocate.email,
          advocate: verifiedAdvocate,
          status: 'SUCCESS',
          loginMethod: 'Password Reset',
          failureReason: 'Verified server password reset & sign-in',
        });

        onLogin(verifiedAdvocate);
        return;
      }

      // 2. Offline-only fallback when no backend API exists
      if (dispatchedResetPayload) {
        const res = updateStaffPasswordDirectly(activeResetEmail, cleanPassword);
        if (!res.success || !res.staff) {
          setCustomPasswordError(res.message || 'Failed to update custom password. Please try again.');
          return;
        }
        const serverOnline = ChambersCloudService.hasConfirmedServerApi() && !ChambersCloudService.isServerOffline();
        if (serverOnline) {
          setCustomPasswordError(
            'Live server requires an email verification link or Admin-issued passcode before resetting passwords. Return to Sign In or request a recovery email.'
          );
          return;
        }
        setStaffList(loadStaffRoster());
        onLogin(res.staff);
        return;
      }

      setCustomPasswordError('Your password reset session has expired. Please request a new reset email.');
    } catch (err: any) {
      setCustomPasswordError(err?.message || 'Failed to save custom password.');
    } finally {
      (window as any).__CHAMBERS_LOGIN_IN_PROGRESS__ = false;
      setIsCustomSaving(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#F7F5F0] flex items-center justify-center p-4 sm:p-6 md:p-8 font-sans selection:bg-amber-200 selection:text-slate-900">
      {/* Centered Auth Card Container */}
      <div className="w-full max-w-[500px] bg-transparent py-4 px-2 sm:px-4">
        
        {/* Top Header Row */}
        <div className="flex items-center justify-between pb-4">
          <div>
            <h2 className="text-[15px] sm:text-base font-semibold text-[#0B2540] tracking-normal">
              {settings.firmName || 'Muthoni Ahago Advocates'}
            </h2>
            <p className="text-[10px] sm:text-[11px] font-medium tracking-widest text-[#8A98A8] uppercase mt-0.5">
              LEGAL PRACTICE MANAGEMENT PORTAL
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {viewMode !== 'credentials' && (
              <button
                type="button"
                id="btn-nav-signin"
                onClick={() => {
                  setViewMode('credentials');
                  setDispatchedResetPayload(null);
                  setServerResetChallenge(null);
                  setResetLinkSentTo(null);
                  setResetChoiceMode('overview');
                  setResetErrorMessage(null);
                  setCustomPasswordError(null);
                  setCustomNewPassword('');
                  setCustomConfirmPassword('');
                  setRecoveryLinkError(null);
                  setErrorMessage(null);
                  onRecoveryCleared?.();
                }}
                className="text-xs font-medium text-[#2C4560] bg-[#EAEFF4]/90 hover:bg-[#DEE6ED] border border-[#D3DEE8] px-3 py-1.5 rounded-xl transition cursor-pointer shadow-2xs flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>

        {/* Subtle Horizontal Divider */}
        <div className="w-full border-b border-[#E5E0D5] mb-6 sm:mb-8" />

        {/* Main Content Area */}
        <div>

          {/* ========================================================================= */}
          {/* VIEW 1: CREDENTIALS SIGN IN (PASSWORD REQUIRED) */}
          {/* ========================================================================= */}
          {viewMode === 'credentials' && (
            <div>
              {/* Heading */}
              <div className="mb-6">
                <h1 className="text-3xl sm:text-[34px] font-bold text-[#0B2540] tracking-tight">
                  Welcome back
                </h1>
                <p className="text-xs sm:text-sm text-[#5B6D80] mt-1.5 leading-relaxed">
                  Sign in with your work email and password to access firm workspace.
                </p>
              </div>

              {/* Error Alert */}
              {errorMessage && (
                <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2 animate-fadeIn">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Success Alert */}
              {successMessage && (
                <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2 animate-fadeIn">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{successMessage}</span>
                </div>
              )}

              <form onSubmit={handleCredentialsSubmit} className="space-y-4">
                {/* Username / Email Input */}
                <div>
                  <label className="block text-xs text-[#526377] font-medium mb-1.5">
                    Work Email or Username
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      id="input-login-email"
                      value={usernameOrEmail}
                      onChange={(e) => setUsernameOrEmail(e.target.value)}
                      placeholder="Enter your official email"
                      required
                      className="w-full rounded-2xl bg-[#FCFBFA] px-4 py-3 text-xs sm:text-sm text-[#0B2540] placeholder:text-[#9AA8B6] border border-[#DBD5C9] shadow-2xs focus:bg-white focus:border-[#0B2540] focus:ring-1 focus:ring-[#0B2540] focus:outline-none transition"
                    />
                  </div>
                </div>

                {/* Password Input (Strictly Required) */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs text-[#526377] font-medium">
                      Password <span className="text-rose-500">*</span>
                    </label>
                    <button
                      type="button"
                      id="btn-forgot-password"
                      onClick={() => {
                        setResetEmail('');
                        setResetErrorMessage(null);
                        setDispatchedResetPayload(null);
                        setServerResetChallenge(null);
                        setResetLinkSentTo(null);
                        setResetChoiceMode('overview');
                        setErrorMessage(null);
                        setSuccessMessage(null);
                        setViewMode('reset_password');
                      }}
                      className="text-xs font-semibold text-[#0070ba] hover:text-[#005a96] hover:underline cursor-pointer transition"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      id="input-login-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your account password"
                      required
                      autoComplete="current-password"
                      className="w-full rounded-2xl bg-[#FCFBFA] px-4 py-3 pr-11 text-xs sm:text-sm text-[#0B2540] placeholder:text-[#9AA8B6] border border-[#DBD5C9] shadow-2xs focus:bg-white focus:border-[#0B2540] focus:ring-1 focus:ring-[#0B2540] focus:outline-none transition"
                    />
                    <button
                      type="button"
                      id="btn-toggle-password-visibility"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#95A5B5] hover:text-[#526377] transition cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Submit Button */}
                <button
                  type="submit"
                  id="btn-submit-login"
                  disabled={isLoading}
                  className="w-full mt-2 rounded-xl bg-[#0B2840] hover:bg-[#071E30] active:bg-[#051624] text-white font-semibold py-3.5 px-6 text-sm shadow-xs transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                >
                  {isLoading ? (
                    <div className="flex items-center gap-2">
                      <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Authenticating credentials...</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Lock className="w-4 h-4" />
                      <span>Sign In</span>
                    </div>
                  )}
                </button>
              </form>
            </div>
          )}

          {/* ========================================================================= */}
          {/* VIEW 2: PASSWORD RESET WORKFLOW (EMAIL-ONLY) */}
          {/* ========================================================================= */}
          {viewMode === 'reset_password' && (
            <div>
              {resetLinkSentTo ? (
                <div className="space-y-4 animate-fadeIn">
                  <div className="text-center pb-2">
                    <div className="w-12 h-12 rounded-full bg-emerald-100 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto mb-3">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <h2 className="text-xl sm:text-2xl font-bold text-[#0B2540]">
                      Check Your Work Email
                    </h2>
                    <p className="text-xs sm:text-sm text-[#5B6D80] mt-1.5 leading-relaxed">
                      We sent a password recovery link to{' '}
                      <span className="font-semibold text-slate-900">{resetLinkSentTo}</span>. Open that email and click the link to set your custom password and sign in.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setResetLinkSentTo(null);
                      setViewMode('credentials');
                      setErrorMessage(null);
                    }}
                    className="w-full rounded-xl bg-[#0B2840] hover:bg-[#071E30] text-white font-semibold py-3.5 px-6 text-sm shadow-xs transition cursor-pointer"
                  >
                    Return to Sign In
                  </button>
                </div>
              ) : !dispatchedResetPayload && !serverResetChallenge && !isSupabaseRecovery ? (
                <>
                  <div className="mb-6">
                    <div className="flex items-center gap-2 text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1 rounded-xl text-xs font-semibold w-fit mb-3">
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Account Security</span>
                    </div>
                    <h1 className="text-2xl sm:text-[28px] font-bold text-[#0B2540] tracking-tight">
                      Reset Portal Password
                    </h1>
                    <p className="text-xs sm:text-sm text-[#5B6D80] mt-1.5 leading-relaxed">
                      Enter your registered work email address. A verification code or recovery link will be sent to your inbox.
                    </p>
                  </div>

                  {/* Reset Error Alert */}
                  {resetErrorMessage && (
                    <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2 animate-fadeIn">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span>{resetErrorMessage}</span>
                    </div>
                  )}

                  <form onSubmit={handlePasswordResetSubmit} className="space-y-4">
                    {/* Work Email Address Only */}
                    <div>
                      <label className="block text-xs text-[#526377] font-medium mb-1.5">
                        Registered Work Email <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <input
                          type="email"
                          id="input-reset-email"
                          value={resetEmail}
                          onChange={(e) => setResetEmail(e.target.value)}
                          placeholder="e.g. advocate@muthoniahagolaw.co.ke"
                          required
                          autoFocus
                          className="w-full rounded-2xl bg-[#FCFBFA] px-4 py-3 text-xs sm:text-sm text-[#0B2540] placeholder:text-[#9AA8B6] border border-[#DBD5C9] shadow-2xs focus:bg-white focus:border-[#0B2540] focus:ring-1 focus:ring-[#0B2540] focus:outline-none transition"
                        />
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="pt-2 space-y-2.5">
                      <button
                        type="submit"
                        id="btn-submit-password-reset"
                        disabled={isResetting}
                        className="w-full rounded-xl bg-[#0B2840] hover:bg-[#071E30] active:bg-[#051624] text-white font-semibold py-3.5 px-6 text-sm shadow-xs transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                      >
                        {isResetting ? (
                          <div className="flex items-center gap-2">
                            <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            <span>Sending Reset Verification...</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <Send className="w-4 h-4" />
                            <span>Send Recovery Email</span>
                          </div>
                        )}
                      </button>

                      <button
                        type="button"
                        id="btn-cancel-reset"
                        onClick={() => {
                          setViewMode('credentials');
                          setResetErrorMessage(null);
                          setRecoveryLinkError(null);
                          onRecoveryCleared?.();
                        }}
                        className="w-full py-2.5 text-xs font-semibold text-[#526377] hover:text-[#0B2540] transition cursor-pointer"
                      >
                        Cancel and return to Sign In
                      </button>
                    </div>
                  </form>
                </>
              ) : resetChoiceMode === 'customize' || Boolean(serverResetChallenge) || isSupabaseRecovery ? (
                /* Customize / Set New Password Form View */
                <div className="space-y-4 animate-fadeIn">
                  <div className="text-center pb-1">
                    <div className="w-12 h-12 rounded-full bg-amber-100 border border-amber-200 text-amber-800 flex items-center justify-center mx-auto mb-2.5">
                      <KeyRound className="w-6 h-6" />
                    </div>
                    <h2 className="text-xl sm:text-2xl font-bold text-[#0B2540]">
                      {isSupabaseRecovery && !serverResetChallenge ? 'Set New Password' : 'Set Your Custom Password'}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#5B6D80] mt-1 leading-relaxed">
                      {serverResetChallenge && !isSupabaseRecovery ? (
                        <>
                          Enter the 6-digit verification code sent to{' '}
                          <span className="font-semibold text-slate-900">
                            {dispatchedResetPayload?.recipientEmail || resetEmail}
                          </span>{' '}
                          and choose your new password.
                        </>
                      ) : isSupabaseRecovery ? (
                        recoverySession?.email || resetEmail ? (
                          <>
                            Enter a new password for{' '}
                            <span className="font-semibold text-slate-900">
                              {recoverySession?.email || resetEmail}
                            </span>
                            .
                          </>
                        ) : (
                          'Enter and confirm a new password for your account.'
                        )
                      ) : (
                        <>
                          Set a new custom password for{' '}
                          <span className="font-semibold text-slate-900">
                            {dispatchedResetPayload?.recipientEmail || resetEmail}
                          </span>
                          .
                        </>
                      )}
                    </p>
                  </div>

                  {isSupabaseRecovery && recoveryLinkError && !recoverySession?.accessToken ? (
                    <div className="space-y-4 pt-1">
                      <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-800 border border-rose-200 animate-fadeIn">
                        <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                        <span>{recoveryLinkError}</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleRequestNewResetLink}
                        className="w-full rounded-xl bg-[#0B2840] hover:bg-[#071E30] text-white font-semibold py-3.5 px-6 text-sm shadow-xs transition flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                        <span>Request a New Reset Link</span>
                      </button>
                    </div>
                  ) : (
                    <>
                      {customPasswordError && (
                        <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-xs font-medium text-rose-800 border border-rose-200 animate-fadeIn">
                          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                          <span>{customPasswordError}</span>
                        </div>
                      )}

                      <form onSubmit={handleCustomPasswordSubmit} className="space-y-3.5 pt-1">
                        {serverResetChallenge && !isSupabaseRecovery && (
                      <div>
                        <label className="block text-xs font-semibold text-stone-700 mb-1">
                          6-Digit Email Verification Code <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          id="input-reset-otp-code"
                          inputMode="numeric"
                          value={resetOtpCode}
                          onChange={(e) => setResetOtpCode(e.target.value)}
                          placeholder="Enter 6-digit code from your email"
                          required
                          autoFocus
                          className="w-full rounded-xl border border-stone-300 bg-[#FCFBFA] px-3.5 py-2.5 text-xs font-mono tracking-widest text-stone-900 focus:border-[#0B2840] focus:ring-2 focus:ring-blue-100 focus:outline-none"
                        />
                      </div>
                    )}

                    {/* New Password */}
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">
                        {isSupabaseRecovery && !serverResetChallenge ? 'New Password' : 'New Custom Password'}{' '}
                        <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <input
                          type={showCustomNewPassword ? 'text' : 'password'}
                          id="input-custom-new-password"
                          value={customNewPassword}
                          onChange={(e) => setCustomNewPassword(e.target.value)}
                          placeholder="Enter new password (min. 6 characters)"
                          required
                          minLength={6}
                          autoComplete="new-password"
                          autoFocus={!serverResetChallenge || isSupabaseRecovery}
                          className="w-full rounded-xl border border-stone-300 bg-[#FCFBFA] px-3.5 py-2.5 text-xs text-stone-900 focus:border-[#0B2840] focus:ring-2 focus:ring-blue-100 focus:outline-none pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCustomNewPassword(!showCustomNewPassword)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 p-1 cursor-pointer"
                        >
                          {showCustomNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>

                      {/* Strength Indicator */}
                      {customNewPassword && (
                        <div className="mt-1.5 flex items-center gap-2">
                          <div className="flex-1 h-1.5 bg-stone-100 rounded-full overflow-hidden flex gap-1">
                            {[1, 2, 3, 4].map((step) => (
                              <div
                                key={step}
                                className={`h-full flex-1 transition-all duration-300 ${
                                  step <= customStrength.score ? customStrength.color : 'bg-stone-200'
                                }`}
                              />
                            ))}
                          </div>
                          <span className="text-[10px] font-bold text-stone-600 w-12 text-right">
                            {customStrength.label}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Confirm Password */}
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">
                        {isSupabaseRecovery && !serverResetChallenge ? 'Confirm Password' : 'Confirm New Password'}{' '}
                        <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <input
                          type={showCustomConfirmPassword ? 'text' : 'password'}
                          id="input-custom-confirm-password"
                          value={customConfirmPassword}
                          onChange={(e) => setCustomConfirmPassword(e.target.value)}
                          placeholder="Re-enter your new password"
                          required
                          autoComplete="new-password"
                          className={`w-full rounded-xl border px-3.5 py-2.5 text-xs text-stone-900 focus:outline-none pr-10 ${
                            customConfirmPassword && customConfirmPassword !== customNewPassword
                              ? 'border-rose-300 bg-rose-50/30 focus:border-rose-500'
                              : 'border-stone-300 bg-[#FCFBFA] focus:border-[#0B2840] focus:ring-2 focus:ring-blue-100'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowCustomConfirmPassword(!showCustomConfirmPassword)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 p-1 cursor-pointer"
                        >
                          {showCustomConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      {customConfirmPassword && customConfirmPassword === customNewPassword && (
                        <p className="mt-1 text-[11px] text-emerald-600 flex items-center gap-1 font-medium">
                          <CheckCircle2 className="h-3 w-3" /> Passwords match
                        </p>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="pt-2 space-y-2">
                      <button
                        type="submit"
                        id="btn-save-custom-password-signin"
                        disabled={isCustomSaving}
                        className="w-full rounded-xl bg-[#0B2840] hover:bg-[#071E30] active:bg-[#051624] text-white font-semibold py-3.5 px-6 text-sm shadow-xs transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                      >
                        {isCustomSaving ? (
                          <div className="flex items-center gap-2">
                            <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            <span>
                              {isSupabaseRecovery && !serverResetChallenge
                                ? 'Updating Password...'
                                : 'Saving & Signing In...'}
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <Lock className="w-4 h-4" />
                            <span>
                              {isSupabaseRecovery && !serverResetChallenge
                                ? 'Set New Password'
                                : 'Save Custom Password & Sign In'}
                            </span>
                          </div>
                        )}
                      </button>

                      {isSupabaseRecovery && !serverResetChallenge && customPasswordError && (
                        <button
                          type="button"
                          onClick={handleRequestNewResetLink}
                          className="w-full rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold py-2.5 px-5 text-xs transition cursor-pointer"
                        >
                          Request a New Reset Link
                        </button>
                      )}

                      <button
                        type="button"
                        id="btn-cancel-custom-password"
                        onClick={() => {
                          if (dispatchedResetPayload) {
                            setResetChoiceMode('overview');
                            setCustomPasswordError(null);
                          } else {
                            setViewMode('credentials');
                            setServerResetChallenge(null);
                            setResetChoiceMode('overview');
                            setCustomPasswordError(null);
                            setCustomNewPassword('');
                            setCustomConfirmPassword('');
                            setRecoveryLinkError(null);
                            onRecoveryCleared?.();
                          }
                        }}
                        className="w-full py-2.5 text-xs font-semibold text-[#526377] hover:text-[#0B2540] transition cursor-pointer"
                      >
                        {dispatchedResetPayload ? '\u2190 Keep sent password instead' : '\u2190 Back to Sign In'}
                      </button>
                    </div>
                  </form>
                    </>
                  )}
                </div>
              ) : dispatchedResetPayload ? (
                /* Success Dispatched Card View with Retain vs Change Options (offline-only fallback) */
                <div className="space-y-4 animate-fadeIn">
                  <div className="text-center pb-2">
                    <div className="w-12 h-12 rounded-full bg-emerald-100 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto mb-3">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <h2 className="text-xl sm:text-2xl font-bold text-[#0B2540]">
                      New Password Dispatched
                    </h2>
                    <p className="text-xs sm:text-sm text-[#5B6D80] mt-1 leading-relaxed">
                      A new secure login password has been generated and sent to{' '}
                      <span className="font-semibold text-slate-900">{dispatchedResetPayload.recipientEmail}</span>.
                    </p>
                  </div>

                  {/* Dispatched Email Preview Card */}
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3 shadow-xs">
                    <div className="flex items-center justify-between border-b border-emerald-200/60 pb-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                        <Mail className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Dispatched Email Summary</span>
                      </div>
                      <span className="text-[11px] text-emerald-700 font-mono">
                        {dispatchedResetPayload.sentAt}
                      </span>
                    </div>

                    <div className="text-xs space-y-1 text-slate-700">
                      <div>
                        <span className="font-semibold text-slate-900">To: </span>
                        {dispatchedResetPayload.recipientName} &lt;{dispatchedResetPayload.recipientEmail}&gt;
                      </div>
                      <div>
                        <span className="font-semibold text-slate-900">Subject: </span>
                        {dispatchedResetPayload.subject}
                      </div>
                    </div>

                    {/* New Password Display Box */}
                    <div className="p-3 bg-white rounded-xl border border-emerald-200 shadow-2xs flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Your New Password
                        </div>
                        <div className="font-mono text-sm sm:text-base font-bold text-[#0B2540] tracking-wide">
                          {dispatchedResetPayload.newPassword}
                        </div>
                      </div>
                      <button
                        type="button"
                        id="btn-copy-dispatched-password"
                        onClick={() => handleCopyPassword(dispatchedResetPayload.newPassword)}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer border border-slate-200"
                      >
                        {copiedPassword ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-700 font-semibold">Copied!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-slate-600" />
                            <span>Copy Password</span>
                          </>
                        )}
                      </button>
                    </div>

                    <p className="text-[11px] text-slate-600 leading-normal">
                      Please check your email inbox for these credentials. You can retain this password or change it to your own custom password.
                    </p>
                  </div>

                  {/* Retain vs Change Choices */}
                  <div className="pt-2 space-y-2.5">
                    {/* Primary Option: Retain this password */}
                    <button
                      type="button"
                      id="btn-retain-password-signin"
                      onClick={handleProceedToSignInWithReset}
                      className="w-full rounded-xl bg-[#0B2840] hover:bg-[#071E30] active:bg-[#051624] text-white font-semibold py-3.5 px-6 text-sm shadow-xs transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span>Retain this Password & Sign In</span>
                      <ArrowRight className="w-4 h-4 ml-auto" />
                    </button>

                    {/* Secondary Option: Change to custom password */}
                    <button
                      type="button"
                      id="btn-change-custom-password"
                      onClick={() => {
                        setResetChoiceMode('customize');
                        setCustomNewPassword('');
                        setCustomConfirmPassword('');
                        setCustomPasswordError(null);
                      }}
                      className="w-full rounded-xl bg-white hover:bg-slate-50 active:bg-slate-100 border border-slate-300 text-slate-800 font-semibold py-3 px-5 text-xs sm:text-sm shadow-2xs transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <KeyRound className="w-4 h-4 text-amber-600" />
                      <span>Change to My Own Password</span>
                    </button>

                    <button
                      type="button"
                      id="btn-reset-another"
                      onClick={() => {
                        setDispatchedResetPayload(null);
                        setResetEmail('');
                        setResetErrorMessage(null);
                        setResetChoiceMode('overview');
                      }}
                      className="w-full py-2 text-xs font-semibold text-[#526377] hover:text-[#0B2540] transition cursor-pointer"
                    >
                      Send reset to a different email
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          )}

        </div>

        {/* Footer Security Notice */}
        <div className="mt-8 text-center">
          <p className="text-[11px] text-[#8C9DAE] flex items-center justify-center gap-1.5">
            <Lock className="w-3 h-3" />
            <span>Encrypted Law Practice Portal &bull; Muthoni Ahago Advocates</span>
          </p>
        </div>

      </div>
    </div>
  );
};
