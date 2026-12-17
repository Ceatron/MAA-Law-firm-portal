import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Express, Request, Response, NextFunction } from 'express';
import { getPublicAuthSupabase, getServerAuthVerificationClient, getServerSupabase } from './supabaseServer.js';
import { buildFirmBrandedHtml, isEmailSendingEnabled, sendEmail } from './emailService.js';

const REPO_DATA_DIR = path.join(process.cwd(), 'data');
const DATA_DIR = process.env.VERCEL ? path.join(os.tmpdir(), 'chambers_data') : REPO_DATA_DIR;
const STAFF_DB_FILE = path.join(DATA_DIR, 'chambers_staff.json');
const REPO_STAFF_DB_FILE = path.join(REPO_DATA_DIR, 'chambers_staff.json');

const FALLBACK_SECRET_FILE = path.join(DATA_DIR, '.session_secret');
let cachedFallbackSecret: string | Buffer | null = null;
let inMemoryStaffStore: ServerStaffRecord[] | null = null;
let warnedMissingPersistentSecret = false;

function hasPersistentSigningSecret(): boolean {
  return Boolean(
    (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim()) ||
      (process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY.trim())
  );
}

// Session signing key: read from env, derive deterministically from service key across Cloud/Vercel instances,
// or persist locally in data/.session_secret across dev restarts.
function getSigningSecret(): string | Buffer {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim()) {
    return process.env.SESSION_SECRET.trim();
  }
  if (cachedFallbackSecret) {
    return cachedFallbackSecret;
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceKey && serviceKey.trim()) {
    cachedFallbackSecret = crypto
      .createHmac('sha256', 'chambers-session-key-v1')
      .update(serviceKey.trim())
      .digest();
    return cachedFallbackSecret;
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(FALLBACK_SECRET_FILE)) {
      const stored = fs.readFileSync(FALLBACK_SECRET_FILE, 'utf-8').trim();
      if (stored) {
        cachedFallbackSecret = stored;
        return cachedFallbackSecret;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(FALLBACK_SECRET_FILE, generated, 'utf-8');
    cachedFallbackSecret = generated;
    if (process.env.VERCEL && !warnedMissingPersistentSecret) {
      warnedMissingPersistentSecret = true;
      console.warn(
        '[Staff Auth] Neither SESSION_SECRET nor SUPABASE_SERVICE_ROLE_KEY is set on Vercel. Sessions may not verify across cold serverless invocations.'
      );
    }
    return cachedFallbackSecret;
  } catch {
    cachedFallbackSecret = crypto.randomBytes(32);
    if (process.env.VERCEL && !warnedMissingPersistentSecret) {
      warnedMissingPersistentSecret = true;
      console.warn(
        '[Staff Auth] Neither SESSION_SECRET nor SUPABASE_SERVICE_ROLE_KEY is set on Vercel. Sessions may not verify across cold serverless invocations.'
      );
    }
    return cachedFallbackSecret;
  }
}

export interface ServerStaffRecord {
  id: string;
  name: string;
  title: string;
  lskRollNo: string;
  avatar: string;
  email: string;
  phone: string;
  practiceArea: string;
  activeCasesCount: number;
  billableHoursThisMonth: number;
  billingRatePerHour: number;
  role: string;
  status: string;
  joinedDate: string;
  isSystemAdmin?: boolean;
  isDeveloper?: boolean;
  permissions?: Record<string, any>;
  passwordHash?: string;
  activeOtp?: {
    codeHash: string;
    expiresAt: string;
  };
}

function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifySecretHash(secret: string, storedHash?: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(secret, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

const DEFAULT_STAFF_SEEDS: Array<Omit<ServerStaffRecord, 'passwordHash'> & { initialPassword: string }> = [
  {
    id: 'dev-admin',
    name: 'Eric',
    title: 'Sys Admin & Technical Lead',
    lskRollNo: '',
    avatar: '/avatars/african_lawyer.jpg',
    email: 'eahago@gmail.com',
    phone: '+254 700 000 000',
    practiceArea: 'Commercial Law',
    activeCasesCount: 0,
    billableHoursThisMonth: 0,
    billingRatePerHour: 0,
    role: 'System Admin',
    status: 'Active',
    joinedDate: '2020-01-01',
    isSystemAdmin: true,
    isDeveloper: true,
    permissions: {
      canViewAllMatters: true,
      canManageStaff: true,
      canEditBilling: true,
      canViewFinancialInsights: true,
      canAccessTrustAudit: true,
      canViewReports: true,
      canExportReports: true,
    },
    initialPassword: 'password123',
  },
  {
    id: 'adv-1',
    name: 'Adv. Costa Kimathi',
    title: 'Managing Advocate & Senior Partner',
    lskRollNo: 'P.105/18492/18',
    avatar: '/avatars/african_senior_partner_female.jpg',
    email: 'muthoni@muthoniahagolaw.co.ke',
    phone: '+254 722 410 890',
    practiceArea: 'Civil Litigation',
    activeCasesCount: 0,
    billableHoursThisMonth: 0,
    billingRatePerHour: 0,
    role: 'Managing Advocate',
    status: 'Active',
    joinedDate: '2020-03-01',
    isSystemAdmin: false,
    permissions: {
      canViewAllMatters: true,
      canManageStaff: true,
      canEditBilling: true,
      canViewFinancialInsights: true,
      canAccessTrustAudit: true,
      canViewReports: true,
      canExportReports: true,
    },
    initialPassword: 'password123',
  },
  {
    id: 'adv-allan',
    name: 'Allan Khasabuli',
    title: 'Consultant Advocate (Public Policy, Energy & Tax Advisory)',
    lskRollNo: 'P.105/15904/14',
    avatar: '/avatars/african_consultant.jpg',
    email: 'allan@muthoniahagolaw.co.ke',
    phone: '+254 733 812 770',
    practiceArea: 'Constitutional & Tax',
    activeCasesCount: 0,
    billableHoursThisMonth: 0,
    billingRatePerHour: 0,
    role: 'Consultant Advocate',
    status: 'Active',
    joinedDate: '2021-06-01',
    permissions: {
      canViewAllMatters: false,
      canManageStaff: false,
      canEditBilling: false,
      canViewFinancialInsights: false,
      canAccessTrustAudit: false,
      canViewReports: false,
      canExportReports: true,
    },
    initialPassword: 'password123',
  },
  {
    id: 'adv-moraa',
    name: 'Wendy Moraa',
    title: 'Advocate (Commercial & Conveyancing Transactions)',
    lskRollNo: 'P.105/23114/23',
    avatar: '/avatars/african_female_lawyer.jpg',
    email: 'wendy@muthoniahagolaw.co.ke',
    phone: '+254 718 440 293',
    practiceArea: 'Conveyancing Law',
    activeCasesCount: 0,
    billableHoursThisMonth: 0,
    billingRatePerHour: 0,
    role: 'Advocate',
    status: 'Active',
    joinedDate: '2023-08-15',
    permissions: {
      canViewAllMatters: false,
      canManageStaff: false,
      canEditBilling: false,
      canViewFinancialInsights: false,
      canAccessTrustAudit: false,
      canViewReports: false,
      canExportReports: true,
    },
    initialPassword: 'password123',
  },
  {
    id: 'staff-clerk-1',
    name: 'Enrique Irungu',
    title: 'Senior Court Registry & Legal Support Clerk',
    lskRollNo: 'CLK/CTS/2025',
    avatar: '/avatars/african_clerk.jpg',
    email: 'irungu@muthoniahagolaw.co.ke',
    phone: '+254 723 552 119',
    practiceArea: 'Civil Litigation',
    activeCasesCount: 0,
    billableHoursThisMonth: 0,
    billingRatePerHour: 0,
    role: 'Legal Support Clerk',
    status: 'Active',
    joinedDate: '2025-01-10',
    permissions: {
      canViewAllMatters: false,
      canManageStaff: false,
      canEditBilling: false,
      canViewFinancialInsights: false,
      canAccessTrustAudit: false,
      canViewReports: false,
      canExportReports: false,
    },
    initialPassword: 'password123',
  },
  {
    id: 'staff-om-1',
    name: 'Phylis Adhiambo',
    title: 'Office Manager & Head of Chambers Operations',
    lskRollNo: 'OPS/MGR/2024',
    avatar: '/avatars/african_operations_mgr.jpg',
    email: 'phylis@muthoniahagolaw.co.ke',
    phone: '+254 722 314 908',
    practiceArea: 'Commercial Law',
    activeCasesCount: 0,
    billableHoursThisMonth: 0,
    billingRatePerHour: 0,
    role: 'Office Manager',
    status: 'Active',
    joinedDate: '2024-02-01',
    permissions: {
      canViewAllMatters: true,
      canManageStaff: false,
      canEditBilling: true,
      canViewFinancialInsights: false,
      canAccessTrustAudit: false,
      canViewReports: false,
      canExportReports: true,
    },
    initialPassword: 'password123',
  },
];

function buildDefaultStaff(): ServerStaffRecord[] {
  return DEFAULT_STAFF_SEEDS.map(({ initialPassword, ...rest }) => ({
    ...rest,
    passwordHash: hashSecret(initialPassword),
  }));
}

function loadServerStaffStore(): ServerStaffRecord[] {
  if (inMemoryStaffStore && inMemoryStaffStore.length > 0) {
    return inMemoryStaffStore;
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const candidateFile = fs.existsSync(STAFF_DB_FILE)
      ? STAFF_DB_FILE
      : fs.existsSync(REPO_STAFF_DB_FILE)
      ? REPO_STAFF_DB_FILE
      : null;
    if (candidateFile) {
      const raw = fs.readFileSync(candidateFile, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        inMemoryStaffStore = parsed;
        return parsed;
      }
    }
  } catch (err) {
    console.warn('[Server Staff] Failed reading staff store, initializing:', err);
  }
  const initial = buildDefaultStaff();
  inMemoryStaffStore = initial;
  saveServerStaffStore(initial);
  return initial;
}

function saveServerStaffStore(staffList: ServerStaffRecord[]): void {
  inMemoryStaffStore = staffList;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${STAFF_DB_FILE}.tmp.${Date.now()}`;
    fs.writeFileSync(tmpFile, JSON.stringify(staffList, null, 2), 'utf-8');
    fs.renameSync(tmpFile, STAFF_DB_FILE);
  } catch (err) {
    console.warn('[Server Staff] Non-fatal: could not persist staff store to disk:', err);
  }
}

const KNOWN_BOOLEAN_PERMISSION_KEYS = new Set([
  'canViewAllMatters',
  'canManageStaff',
  'canEditBilling',
  'canViewFinancialInsights',
  'canAccessTrustAudit',
  'canViewReports',
  'canExportReports',
]);

function mergeStaffPermissions(
  base?: Record<string, any> | null,
  incoming?: Record<string, any> | null
): Record<string, any> {
  const result: Record<string, any> = {};
  for (const source of [base, incoming]) {
    if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
    for (const [key, val] of Object.entries(source)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      if (KNOWN_BOOLEAN_PERMISSION_KEYS.has(key)) {
        if (val !== undefined) result[key] = Boolean(val);
      } else {
        result[key] = val;
      }
    }
  }
  return result;
}

function sanitizeStaffProfile(staff: ServerStaffRecord) {
  const { passwordHash, activeOtp, ...safe } = staff;
  return safe;
}

function normalizeEmail(email?: string): string {
  return (email || '').trim().toLowerCase();
}

function findServerStaffByIdentifier(roster: ServerStaffRecord[], identifier: string): ServerStaffRecord | undefined {
  const clean = identifier.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!clean) return undefined;

  if (['dev', 'admin', 'developer', 'sysadmin', 'eahago', 'eric'].includes(clean)) {
    const dev = roster.find((a) => a.id === 'dev-admin' || a.isDeveloper || a.isSystemAdmin);
    if (dev) return dev;
  }

  const exactEmail = roster.find((a) => normalizeEmail(a.email) === clean);
  if (exactEmail) return exactEmail;

  const exactId = roster.find((a) => (a.id || '').trim().toLowerCase() === clean);
  if (exactId) return exactId;

  const stripHonorific = (val: string) =>
    val.toLowerCase().replace(/\./g, '').replace(/^adv\s+/, '').replace(/\s+/g, ' ').trim();
  const cleanStripped = stripHonorific(clean);

  const exactName = roster.find((a) => {
    const rawName = (a.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    return rawName === clean || stripHonorific(rawName) === cleanStripped;
  });
  if (exactName) return exactName;

  if (!clean.includes('@')) {
    const localMatches = roster.filter((a) => normalizeEmail(a.email).split('@')[0] === clean);
    if (localMatches.length === 1) return localMatches[0];
  }

  if (!clean.includes('@') && cleanStripped.length >= 3) {
    const tokenMatches = roster.filter((a) => {
      const words = stripHonorific(a.name || '').split(' ').filter(Boolean);
      return words.some((w) => w === cleanStripped || (cleanStripped.length >= 4 && w.startsWith(cleanStripped)));
    });
    if (tokenMatches.length === 1) return tokenMatches[0];
  }

  return undefined;
}

interface SessionPayload {
  sub: string;
  email: string;
  role: string;
  exp: number;
}

function signSessionToken(staff: ServerStaffRecord): string {
  const payload: SessionPayload = {
    sub: staff.id,
    email: normalizeEmail(staff.email),
    role: staff.role || 'Advocate',
    exp: Date.now() + 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

interface ResetChallengePayload {
  kind: 'password_reset_otp';
  email: string;
  codeHash: string;
  exp: number;
}

function signResetChallenge(email: string, codeHash: string): string {
  const payload: ResetChallengePayload = {
    kind: 'password_reset_otp',
    email: normalizeEmail(email),
    codeHash,
    exp: Date.now() + 15 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(`reset:${encoded}`).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyResetChallenge(token: string): ResetChallengePayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(`reset:${encoded}`).digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf-8');
    const expectedBuf = Buffer.from(expectedSig, 'utf-8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as ResetChallengePayload;
    if (payload.kind !== 'password_reset_otp' || !payload.email || !payload.codeHash || !payload.exp) {
      return null;
    }
    if (payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function verifySessionTokenDetailed(token: string): {
  payload: SessionPayload | null;
  failureCode: string | null;
  failureReason: string | null;
} {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) {
      return {
        payload: null,
        failureCode: 'HMAC_MALFORMED',
        failureReason: 'Session token did not match signed payload.signature format.',
      };
    }
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf-8');
    const expectedBuf = Buffer.from(expectedSig, 'utf-8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return {
        payload: null,
        failureCode: 'HMAC_SIGNATURE_MISMATCH',
        failureReason: hasPersistentSigningSecret()
          ? 'Session token HMAC signature did not match the server signing key.'
          : 'Session token HMAC signature mismatch: SESSION_SECRET and SUPABASE_SERVICE_ROLE_KEY are missing on Vercel.',
      };
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
    if (!payload.sub || !payload.exp) {
      return {
        payload: null,
        failureCode: 'HMAC_MALFORMED',
        failureReason: 'Session token payload is missing required subject or expiry fields.',
      };
    }
    if (payload.exp < Date.now()) {
      return {
        payload: null,
        failureCode: 'HMAC_EXPIRED',
        failureReason: 'Signed session token has expired. Please sign in again.',
      };
    }
    return { payload, failureCode: null, failureReason: null };
  } catch {
    return {
      payload: null,
      failureCode: 'HMAC_MALFORMED',
      failureReason: 'Session token could not be decoded.',
    };
  }
}

function verifySessionToken(token: string): SessionPayload | null {
  return verifySessionTokenDetailed(token).payload;
}

function parseCookieValue(req: Request, cookieName: string): string | null {
  const rawCookie = req.headers.cookie;
  if (!rawCookie || typeof rawCookie !== 'string') return null;
  const pairs = rawCookie.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    if (key === cookieName) {
      const rawVal = pair.slice(idx + 1).trim();
      let decoded = rawVal;
      try {
        decoded = decodeURIComponent(rawVal);
      } catch {
        decoded = rawVal;
      }
      const trimmed = decoded.trim();
      if (!trimmed || trimmed === 'null' || trimmed === 'undefined') {
        return null;
      }
      return trimmed;
    }
  }
  return null;
}

function noStoreAuthHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Vary', 'Cookie, Authorization');
}

function getCookieSecurityContext(req: Request): { isHttps: boolean; isCrossSiteContext: boolean } {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  const isHttps = Boolean(req.secure || forwardedProto.includes('https') || process.env.VERCEL);
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  const isCrossSiteContext = secFetchSite === 'cross-site';

  return { isHttps, isCrossSiteContext };
}

function setSessionCookie(res: Response, req: Request, token: string): void {
  const { isHttps, isCrossSiteContext } = getCookieSecurityContext(req);
  const useSameSiteNone = isHttps && isCrossSiteContext;
  const attrs = [
    `chambers_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'Max-Age=86400',
    useSameSiteNone ? 'SameSite=None' : 'SameSite=Lax',
    ...(isHttps ? ['Secure'] : []),
    ...(useSameSiteNone ? ['Partitioned'] : []),
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(res: Response, req: Request): void {
  const { isHttps } = getCookieSecurityContext(req);
  if (isHttps) {
    res.setHeader('Set-Cookie', [
      'chambers_session=; Path=/; HttpOnly; Max-Age=0; SameSite=Lax; Secure',
      'chambers_session=; Path=/; HttpOnly; Max-Age=0; SameSite=None; Secure; Partitioned',
    ]);
    return;
  }
  res.setHeader('Set-Cookie', 'chambers_session=; Path=/; HttpOnly; Max-Age=0; SameSite=Lax');
}

function isSameOriginAllowed(req: Request): boolean {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) return true;
  const originHeader = req.headers.origin;
  if (!originHeader || typeof originHeader !== 'string') return true;
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!expectedHost) return true;
  try {
    const parsedOriginHost = new URL(originHeader).host.toLowerCase();
    return parsedOriginHost === expectedHost;
  } catch {
    return false;
  }
}

function mapSupabaseStaffRow(staffRow: any, fallback?: Partial<ServerStaffRecord> | null): ServerStaffRecord {
  const email = normalizeEmail(staffRow?.email || fallback?.email || '');
  const role = staffRow?.role || fallback?.role || 'Advocate';
  return {
    id: String(staffRow?.id || fallback?.id || email),
    name: staffRow?.name || fallback?.name || email || 'Staff Member',
    title: staffRow?.title || fallback?.title || role,
    lskRollNo: staffRow?.lsk_roll_no || fallback?.lskRollNo || '',
    avatar: staffRow?.avatar || fallback?.avatar || '/avatars/african_lawyer.jpg',
    email,
    phone: staffRow?.phone || fallback?.phone || '',
    practiceArea: staffRow?.practice_area || fallback?.practiceArea || 'Commercial Law',
    activeCasesCount: Number(staffRow?.active_cases_count ?? fallback?.activeCasesCount ?? 0),
    billableHoursThisMonth: Number(staffRow?.billable_hours_this_month ?? fallback?.billableHoursThisMonth ?? 0),
    billingRatePerHour: Number(staffRow?.billing_rate_per_hour ?? fallback?.billingRatePerHour ?? 0),
    role,
    status: staffRow?.status || fallback?.status || 'Active',
    joinedDate: staffRow?.joined_date || fallback?.joinedDate || '2024-01-01',
    isDeveloper: Boolean(staffRow?.is_developer ?? fallback?.isDeveloper),
    isSystemAdmin: Boolean(staffRow?.is_system_admin ?? fallback?.isSystemAdmin),
    permissions: mergeStaffPermissions(fallback?.permissions, staffRow?.permissions),
    passwordHash: fallback?.passwordHash || '',
    activeOtp: fallback?.activeOtp,
  };
}

interface AuthResolutionResult {
  caller: ServerStaffRecord | null;
  tokenSource: 'bearer' | 'cookie' | 'none';
  tokenKind: 'hmac' | 'jwt' | 'malformed' | 'none';
  failureCode: string | null;
  failureReason: string | null;
}

function extractRequestAuthToken(req: Request): {
  token: string;
  tokenSource: 'bearer' | 'cookie' | 'none';
} {
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const rawBearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const bearerToken = rawBearer && rawBearer !== 'null' && rawBearer !== 'undefined' ? rawBearer : '';
  if (bearerToken) {
    return { token: bearerToken, tokenSource: 'bearer' };
  }
  const cookieToken = parseCookieValue(req, 'chambers_session') || '';
  if (cookieToken) {
    return { token: cookieToken, tokenSource: 'cookie' };
  }
  return { token: '', tokenSource: 'none' };
}

function logAuth401Diagnostic(req: Request, route: string, authResult: AuthResolutionResult): void {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  console.error(
    '[Chambers Auth 401]',
    JSON.stringify({
      route,
      method: req.method,
      host,
      hasCookieHeader: Boolean(req.headers.cookie),
      hasChambersCookie: Boolean(parseCookieValue(req, 'chambers_session')),
      hasAuthHeader: Boolean(req.headers.authorization),
      tokenSource: authResult.tokenSource,
      tokenKind: authResult.tokenKind,
      failureCode: authResult.failureCode,
      failureReason: authResult.failureReason,
      sessionSecretConfigured: hasPersistentSigningSecret(),
      supabaseConfigured: Boolean(getServerSupabase()),
      authVerifierConfigured: Boolean(getServerSupabase() || getServerAuthVerificationClient()),
    })
  );
}

async function resolveAuthenticatedStaffWithDiagnostics(req: Request): Promise<AuthResolutionResult> {
  const { token, tokenSource } = extractRequestAuthToken(req);
  if (!token) {
    return {
      caller: null,
      tokenSource: 'none',
      tokenKind: 'none',
      failureCode: 'NO_TOKEN_IN_REQUEST',
      failureReason: 'No chambers_session cookie or Authorization Bearer token was sent to the server.',
    };
  }

  const partsCount = token.split('.').length;
  const roster = loadServerStaffStore();
  const supabase = getServerSupabase();
  const authVerifier = supabase || getServerAuthVerificationClient();

  // 1. Check server-signed HMAC session token (2-part payload.signature)
  if (partsCount === 2) {
    const verification = verifySessionTokenDetailed(token);
    const verified = verification.payload;
    if (!verified) {
      return {
        caller: null,
        tokenSource,
        tokenKind: 'hmac',
        failureCode: verification.failureCode || 'HMAC_INVALID',
        failureReason: verification.failureReason || 'Server session token failed verification.',
      };
    }

    const cleanVerifiedEmail = normalizeEmail(verified.email);
    const localMatch =
      roster.find(
        (s) => s.id === verified.sub || (cleanVerifiedEmail && normalizeEmail(s.email) === cleanVerifiedEmail)
      ) || null;

    if (supabase && (cleanVerifiedEmail || verified.sub)) {
      try {
        const orClauses = [
          verified.sub ? `id.eq.${verified.sub}` : '',
          cleanVerifiedEmail ? `email.ilike.${cleanVerifiedEmail}` : '',
        ].filter(Boolean);
        if (orClauses.length > 0) {
          const { data: staffRows } = await supabase
            .from('staff_users')
            .select('*')
            .or(orClauses.join(','))
            .limit(5);
          if (Array.isArray(staffRows) && staffRows.length > 0) {
            const exactEmailRow = staffRows.find((r) => normalizeEmail(r.email) === cleanVerifiedEmail);
            const staffRow = exactEmailRow || staffRows[0];
            return {
              caller: mapSupabaseStaffRow(
                staffRow,
                localMatch || { id: verified.sub, email: verified.email, role: verified.role }
              ),
              tokenSource,
              tokenKind: 'hmac',
              failureCode: null,
              failureReason: null,
            };
          }
        }
      } catch {
        // Ignore lookup failure and fall back to localMatch or verified token identity
      }
    }

    if (localMatch) {
      return {
        caller: localMatch,
        tokenSource,
        tokenKind: 'hmac',
        failureCode: null,
        failureReason: null,
      };
    }

    // Never discard a cryptographically valid HMAC token on a cold serverless store or transient DB lookup miss
    if (cleanVerifiedEmail) {
      const roleLower = (verified.role || '').toLowerCase();
      return {
        caller: {
          id: verified.sub,
          name: cleanVerifiedEmail.split('@')[0],
          title: verified.role || 'Advocate',
          lskRollNo: '',
          avatar: '/avatars/african_lawyer.jpg',
          email: cleanVerifiedEmail,
          phone: '',
          practiceArea: 'Commercial Law',
          activeCasesCount: 0,
          billableHoursThisMonth: 0,
          billingRatePerHour: 0,
          role: verified.role || 'Advocate',
          status: 'Active',
          joinedDate: new Date().toISOString().split('T')[0],
          isDeveloper: verified.sub === 'dev-admin',
          isSystemAdmin:
            verified.sub === 'dev-admin' || roleLower === 'system admin' || roleLower === 'system administrator',
          permissions: {},
          passwordHash: '',
        },
        tokenSource,
        tokenKind: 'hmac',
        failureCode: null,
        failureReason: null,
      };
    }

    return {
      caller: null,
      tokenSource,
      tokenKind: 'hmac',
      failureCode: 'HMAC_NO_EMAIL',
      failureReason: 'Signed session token did not contain a valid advocate email.',
    };
  }

  // 2. Fallback: verify Supabase JWT (3-part header.payload.signature) using service-role or public anon auth client
  if (partsCount === 3) {
    if (!authVerifier) {
      return {
        caller: null,
        tokenSource,
        tokenKind: 'jwt',
        failureCode: 'SUPABASE_CLIENT_UNCONFIGURED',
        failureReason:
          'Server cannot verify Supabase Auth JWT because SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / VITE_SUPABASE_ANON_KEY are missing.',
      };
    }

    try {
      const { data, error } = await authVerifier.auth.getUser(token);
      if (error || !data?.user?.email) {
        return {
          caller: null,
          tokenSource,
          tokenKind: 'jwt',
          failureCode: 'SUPABASE_JWT_REJECTED',
          failureReason: error?.message || 'Supabase Auth rejected the supplied access token.',
        };
      }

      const userEmail = normalizeEmail(data.user.email);
      const userId = String(data.user.id || '').trim();
      const rosterMatch =
        roster.find((s) => normalizeEmail(s.email) === userEmail) ||
        (userId ? roster.find((s) => s.id === userId) : undefined) ||
        null;

      if (supabase) {
        try {
          const orClauses = [
            userEmail ? `email.ilike.${userEmail}` : '',
            userId ? `id.eq.${userId}` : '',
          ].filter(Boolean);
          const { data: staffRows } = await supabase
            .from('staff_users')
            .select('*')
            .or(orClauses.join(','))
            .limit(5);
          if (Array.isArray(staffRows) && staffRows.length > 0) {
            const exactEmailRow = staffRows.find((r) => normalizeEmail(r.email) === userEmail);
            const staffRow = exactEmailRow || staffRows[0];
            return {
              caller: mapSupabaseStaffRow(staffRow, rosterMatch || { id: userId || userEmail, email: userEmail }),
              tokenSource,
              tokenKind: 'jwt',
              failureCode: null,
              failureReason: null,
            };
          }
        } catch {
          // Fall back to roster match or authenticated Supabase user metadata below
        }
      }

      if (rosterMatch) {
        return {
          caller: rosterMatch,
          tokenSource,
          tokenKind: 'jwt',
          failureCode: null,
          failureReason: null,
        };
      }

      const metaRole =
        (data.user.app_metadata as any)?.role ||
        (data.user.user_metadata as any)?.role ||
        'Advocate';
      const metaName =
        (data.user.user_metadata as any)?.full_name ||
        (data.user.user_metadata as any)?.name ||
        userEmail.split('@')[0];

      return {
        caller: {
          id: String(data.user.id),
          name: String(metaName),
          title: String(metaRole),
          lskRollNo: '',
          avatar: '/avatars/african_lawyer.jpg',
          email: userEmail,
          phone: '',
          practiceArea: 'Commercial Law',
          activeCasesCount: 0,
          billableHoursThisMonth: 0,
          billingRatePerHour: 0,
          role: String(metaRole),
          status: 'Active',
          joinedDate: (data.user.created_at || new Date().toISOString()).split('T')[0],
          isDeveloper: false,
          isSystemAdmin: String(metaRole) === 'System Admin',
          permissions: {},
          passwordHash: '',
        },
        tokenSource,
        tokenKind: 'jwt',
        failureCode: null,
        failureReason: null,
      };
    } catch (err: any) {
      return {
        caller: null,
        tokenSource,
        tokenKind: 'jwt',
        failureCode: 'SUPABASE_JWT_ERROR',
        failureReason: err?.message || 'Unexpected error verifying Supabase Auth token.',
      };
    }
  }

  return {
    caller: null,
    tokenSource,
    tokenKind: 'malformed',
    failureCode: 'MALFORMED_TOKEN',
    failureReason: 'Session token format is invalid.',
  };
}

async function resolveAuthenticatedStaff(req: Request): Promise<ServerStaffRecord | null> {
  const { caller } = await resolveAuthenticatedStaffWithDiagnostics(req);
  return caller;
}

function canManageStaff(caller: ServerStaffRecord | null): boolean {
  if (!caller) return false;
  return Boolean(
    caller.id === 'dev-admin' ||
      caller.isDeveloper ||
      caller.isSystemAdmin ||
      caller.role === 'System Admin' ||
      caller.role === 'Managing Advocate' ||
      caller.permissions?.canManageStaff
  );
}

interface StaffSupabaseSyncResult {
  synced: boolean;
  action: 'inserted' | 'updated' | 'skipped_existing' | 'unconfigured' | 'error';
  error?: string;
}

async function syncStaffToSupabase(
  record: ServerStaffRecord,
  options?: { insertOnlyIfMissing?: boolean }
): Promise<StaffSupabaseSyncResult> {
  const supabase = getServerSupabase();
  if (!supabase) return { synced: false, action: 'unconfigured', error: 'Server Supabase client is not configured.' };
  const cleanEmail = normalizeEmail(record.email);
  const cleanId = String(record.id || '').trim();
  if (!cleanId || !cleanEmail) {
    return { synced: false, action: 'error', error: 'Staff record must include both id and email.' };
  }

  try {
    const { data: existingById, error: byIdErr } = await supabase
      .from('staff_users')
      .select('id, email')
      .eq('id', cleanId)
      .maybeSingle();

    if (byIdErr) {
      console.warn('[Server Staff] staff_users lookup by id failed:', byIdErr.message);
    }

    const { data: existingByEmail, error: byEmailErr } = await supabase
      .from('staff_users')
      .select('id, email')
      .ilike('email', cleanEmail)
      .maybeSingle();

    if (byEmailErr) {
      console.warn('[Server Staff] staff_users lookup by email failed:', byEmailErr.message);
    }

    const existing = existingById || existingByEmail;
    if (existing && options?.insertOnlyIfMissing) {
      return { synced: true, action: 'skipped_existing' };
    }

    const targetId = String(existing?.id || cleanId);
    const payload = {
      id: targetId,
      name: record.name,
      title: record.title,
      lsk_roll_no: record.lskRollNo || null,
      avatar: record.avatar || null,
      email: cleanEmail,
      phone: record.phone || null,
      practice_area: record.practiceArea || null,
      active_cases_count: record.activeCasesCount ?? 0,
      billable_hours_this_month: record.billableHoursThisMonth ?? 0,
      billing_rate_per_hour: record.billingRatePerHour ?? 0,
      role: record.role || 'Advocate',
      status: record.status || 'Active',
      joined_date: record.joinedDate || null,
      is_developer: Boolean(record.isDeveloper),
      is_system_admin: Boolean(record.isSystemAdmin),
      permissions: record.permissions || {},
      updated_at: new Date().toISOString(),
    };

    if (existing) {
      const { error: updateErr } = await supabase
        .from('staff_users')
        .update(payload)
        .eq('id', targetId);
      if (updateErr) {
        console.warn('[Server Staff] staff_users update failed:', updateErr.message);
        return { synced: false, action: 'error', error: updateErr.message };
      }
      return { synced: true, action: 'updated' };
    }

    const { error: insertErr } = await supabase
      .from('staff_users')
      .insert(payload);
    if (insertErr) {
      console.warn('[Server Staff] staff_users insert failed:', insertErr.message);
      return { synced: false, action: 'error', error: insertErr.message };
    }
    return { synced: true, action: 'inserted' };
  } catch (err: any) {
    console.warn('[Server Staff] Supabase staff_users sync skipped:', err?.message || err);
    return { synced: false, action: 'error', error: err?.message || 'Unexpected Supabase sync error' };
  }
}

async function listAllSupabaseAuthEmails(
  supabase: NonNullable<ReturnType<typeof getServerSupabase>>
): Promise<Map<string, string>> {
  const emailToUid = new Map<string, string>();
  try {
    for (let page = 1; page <= 10; page++) {
      const { data: listData, error: listErr } = await supabase.auth.admin.listUsers({
        page,
        perPage: 200,
      });
      if (listErr) break;
      const users = ((listData as any)?.users || []) as Array<{ id: string; email?: string }>;
      for (const u of users) {
        const clean = normalizeEmail(u.email);
        if (clean && u.id) emailToUid.set(clean, String(u.id));
      }
      if (users.length < 200) break;
    }
  } catch {
    // ignore listUsers failures
  }
  return emailToUid;
}

async function syncSupabaseAuthAccount(email: string, plainPassword: string): Promise<boolean> {
  const supabase = getServerSupabase();
  if (!supabase || !email || !plainPassword || plainPassword.trim().length < 6) {
    return false;
  }
  const cleanEmail = normalizeEmail(email);
  const cleanPass = plainPassword.trim();
  try {
    const { data: created, error: createErr } = await supabase.auth.admin.createUser({
      email: cleanEmail,
      password: cleanPass,
      email_confirm: true,
    });
    if (!createErr && created?.user) {
      return true;
    }
    // User already exists in Supabase Auth: locate and sync password so client JWT sign-in succeeds cleanly
    const emailToUid = await listAllSupabaseAuthEmails(supabase);
    const existingId = emailToUid.get(cleanEmail);
    if (!existingId) return false;
    const { error: updateErr } = await supabase.auth.admin.updateUserById(existingId, {
      password: cleanPass,
      email_confirm: true,
    });
    return !updateErr;
  } catch {
    return false;
  }
}

async function recordServerLoginAudit(params: {
  req: Request;
  identifier: string;
  staff?: ServerStaffRecord | null;
  status: 'SUCCESS' | 'FAILED';
  failureReason?: string;
  loginMethod?: string;
}): Promise<void> {
  const supabase = getServerSupabase();
  if (!supabase) return;
  try {
    const forwarded = String(params.req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const ipAddress = forwarded || params.req.ip || '102.219.208.45';
    const ua = String(params.req.headers['user-agent'] || 'Web Client').slice(0, 180);
    await supabase.from('login_audit_logs').insert({
      id: `log-auth-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      timestamp: new Date().toISOString(),
      identifier: params.identifier.trim(),
      user_name: params.staff ? params.staff.name : 'Unregistered Account',
      user_email: params.staff ? normalizeEmail(params.staff.email) : params.identifier.trim(),
      user_role: params.staff?.role || params.staff?.title || null,
      status: params.status,
      failure_reason: params.failureReason || null,
      ip_address: ipAddress,
      location: 'Nairobi, Kenya',
      device_info: ua,
      login_method: params.loginMethod || 'Password Credentials',
      updated_at: new Date().toISOString(),
    });
  } catch {
    // Non-blocking audit insert
  }
}

export function registerStaffAuthRoutes(app: Express): void {
  // Public directory profile metadata only (strictly stripped of password hashes & OTPs)
  app.get('/api/staff/roster', async (_req: Request, res: Response) => {
    noStoreAuthHeaders(res);
    try {
      const roster = loadServerStaffStore();
      const supabase = getServerSupabase();

      if (supabase) {
        try {
          const { data } = await supabase.from('staff_users').select('*');
          if (Array.isArray(data) && data.length > 0) {
            const byId = new Map(roster.map((r) => [r.id, r]));
            const byEmail = new Map(roster.map((r) => [normalizeEmail(r.email), r]));
            let changed = false;
            for (const row of data) {
              const email = normalizeEmail(row.email);
              if (!row.id || !email) continue;
              const existing = byId.get(row.id) || byEmail.get(email);
              if (!existing) {
                const created = mapSupabaseStaffRow(row, {
                  passwordHash: hashSecret('TemporaryPass2026!'),
                });
                roster.push(created);
                byId.set(created.id, created);
                byEmail.set(email, created);
                changed = true;
              } else {
                const updatedRole = row.role || existing.role;
                const updatedPerms = mergeStaffPermissions(existing.permissions, row.permissions);
                if (
                  updatedRole !== existing.role ||
                  Boolean(row.is_system_admin) !== Boolean(existing.isSystemAdmin) ||
                  JSON.stringify(updatedPerms) !== JSON.stringify(existing.permissions || {}) ||
                  (row.name && row.name !== existing.name)
                ) {
                  existing.name = row.name || existing.name;
                  existing.title = row.title || existing.title;
                  existing.role = updatedRole;
                  existing.status = row.status || existing.status;
                  existing.isDeveloper = Boolean(row.is_developer ?? existing.isDeveloper);
                  existing.isSystemAdmin = Boolean(row.is_system_admin ?? existing.isSystemAdmin);
                  existing.permissions = updatedPerms;
                  changed = true;
                }
              }
            }
            if (changed) saveServerStaffStore(roster);
          }
        } catch {
          // ignore remote read errors
        }
      }

      return res.json({
        success: true,
        staff: roster.map(sanitizeStaffProfile),
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load staff roster.' });
    }
  });

  // Server-verified password / OTP login (with cold-start Supabase staff_users & Supabase Auth lookup)
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    noStoreAuthHeaders(res);
    try {
      const { identifier, password } = req.body || {};
      if (typeof identifier !== 'string' || !identifier.trim()) {
        return res.status(400).json({ success: false, error: 'Email or username is required.' });
      }
      if (typeof password !== 'string' || !password.trim()) {
        return res.status(400).json({ success: false, error: 'Password is required.' });
      }

      const roster = loadServerStaffStore();
      const supabase = getServerSupabase();
      let matched = findServerStaffByIdentifier(roster, identifier);

      // On cold Vercel serverless instances, newly created staff only live in Supabase staff_users
      if (!matched && supabase) {
        try {
          const { data: remoteRows } = await supabase.from('staff_users').select('*');
          if (Array.isArray(remoteRows) && remoteRows.length > 0) {
            const byId = new Map(roster.map((r) => [r.id, r]));
            const byEmail = new Map(roster.map((r) => [normalizeEmail(r.email), r]));
            let mergedAny = false;
            for (const row of remoteRows) {
              const rowEmail = normalizeEmail(row.email);
              if (!row.id || !rowEmail) continue;
              const existing = byId.get(String(row.id)) || byEmail.get(rowEmail);
              if (!existing) {
                const mapped = mapSupabaseStaffRow(row, {
                  passwordHash: hashSecret('TemporaryPass2026!'),
                });
                roster.push(mapped);
                byId.set(mapped.id, mapped);
                byEmail.set(rowEmail, mapped);
                mergedAny = true;
              }
            }
            if (mergedAny) {
              saveServerStaffStore(roster);
              matched = findServerStaffByIdentifier(roster, identifier);
            }
          }
        } catch {
          // Continue with available roster
        }
      }

      if (matched && (matched.status === 'Suspended' || matched.status === 'Inactive')) {
        void recordServerLoginAudit({
          req,
          identifier,
          staff: matched,
          status: 'FAILED',
          failureReason: `Account status is ${matched.status}`,
        });
        return res.status(403).json({
          success: false,
          code: 'ACCOUNT_DISABLED',
          error: `Your account is currently ${matched.status}. Please contact the Managing Advocate or System Admin.`,
        });
      }

      const candidate = password.trim();
      let passwordMatches = Boolean(matched && verifySecretHash(candidate, matched.passwordHash));
      let otpMatches = false;
      let verifiedViaSupabaseAuth = false;

      if (matched && !passwordMatches && matched.activeOtp?.codeHash && matched.activeOtp?.expiresAt) {
        const notExpired = new Date(matched.activeOtp.expiresAt).getTime() >= Date.now();
        if (notExpired && verifySecretHash(candidate, matched.activeOtp.codeHash)) {
          otpMatches = true;
          matched.activeOtp = undefined;
          saveServerStaffStore(roster);
        }
      }

      // If local passwordHash did not match (e.g. cold Lambda or password changed in Supabase Auth), verify against Supabase Auth
      if (!passwordMatches && !otpMatches) {
        const publicAuth = getServerAuthVerificationClient();
        const candidateEmail = matched
          ? normalizeEmail(matched.email)
          : normalizeEmail(identifier).includes('@')
          ? normalizeEmail(identifier)
          : `${identifier.trim().toLowerCase()}@muthoniahagolaw.co.ke`;

        if (publicAuth && candidateEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidateEmail)) {
          try {
            const { data: sbAuthData, error: sbAuthErr } = await publicAuth.auth.signInWithPassword({
              email: candidateEmail,
              password: candidate,
            });
            if (!sbAuthErr && sbAuthData?.user?.email) {
              verifiedViaSupabaseAuth = true;
              passwordMatches = true;
              const verifiedEmail = normalizeEmail(sbAuthData.user.email);
              if (!matched) {
                const metaRole =
                  (sbAuthData.user.app_metadata as any)?.role ||
                  (sbAuthData.user.user_metadata as any)?.role ||
                  'Advocate';
                const metaName =
                  (sbAuthData.user.user_metadata as any)?.full_name ||
                  (sbAuthData.user.user_metadata as any)?.name ||
                  verifiedEmail.split('@')[0];
                matched = {
                  id: String(sbAuthData.user.id),
                  name: String(metaName),
                  title: String(metaRole),
                  lskRollNo: '',
                  avatar: '/avatars/african_lawyer.jpg',
                  email: verifiedEmail,
                  phone: '+254 700 000 000',
                  practiceArea: 'Commercial Law',
                  activeCasesCount: 0,
                  billableHoursThisMonth: 0,
                  billingRatePerHour: 0,
                  role: String(metaRole),
                  status: 'Active',
                  joinedDate: (sbAuthData.user.created_at || new Date().toISOString()).split('T')[0],
                  isSystemAdmin: String(metaRole) === 'System Admin',
                  isDeveloper: false,
                  permissions: {},
                  passwordHash: hashSecret(candidate),
                };
                roster.push(matched);
                saveServerStaffStore(roster);
              } else {
                matched.passwordHash = hashSecret(candidate);
                saveServerStaffStore(roster);
              }
            }
          } catch {
            // Fall through to standard rejection below
          }
        }
      }

      if (!matched) {
        void recordServerLoginAudit({
          req,
          identifier,
          staff: null,
          status: 'FAILED',
          failureReason: 'No matching staff account found',
        });
        return res.status(401).json({
          success: false,
          code: 'STAFF_NOT_FOUND',
          error: 'No staff account matches that email or username.',
        });
      }

      if (!passwordMatches && !otpMatches) {
        void recordServerLoginAudit({
          req,
          identifier,
          staff: matched,
          status: 'FAILED',
          failureReason: 'Incorrect password',
        });
        return res.status(401).json({
          success: false,
          code: 'INVALID_PASSWORD',
          error: 'Incorrect password. Please verify your password or use "Forgot password?".',
        });
      }

      const token = signSessionToken(matched);
      setSessionCookie(res, req, token);
      const supabaseConfigured = Boolean(supabase);
      const supabaseAuthSynced = verifiedViaSupabaseAuth
        ? true
        : supabaseConfigured
        ? await syncSupabaseAuthAccount(matched.email, candidate)
        : false;
      void recordServerLoginAudit({
        req,
        identifier,
        staff: matched,
        status: 'SUCCESS',
      });

      return res.json({
        success: true,
        token,
        sessionSecretConfigured: hasPersistentSigningSecret(),
        supabaseConfigured,
        supabaseAuthSynced,
        advocate: sanitizeStaffProfile(matched),
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Authentication failed.' });
    }
  });

  app.get('/api/auth/session', async (req: Request, res: Response) => {
    noStoreAuthHeaders(res);
    try {
      const authResult = await resolveAuthenticatedStaffWithDiagnostics(req);
      const caller = authResult.caller;
      let refreshedToken: string | null = null;
      if (caller) {
        refreshedToken = signSessionToken(caller);
        setSessionCookie(res, req, refreshedToken);
      } else if (authResult.tokenSource !== 'none') {
        logAuth401Diagnostic(req, '/api/auth/session', authResult);
      }
      return res.json({
        success: true,
        authenticated: Boolean(caller),
        token: refreshedToken,
        advocate: caller ? sanitizeStaffProfile(caller) : null,
        code: caller ? null : authResult.failureCode,
        error: caller ? null : authResult.failureReason,
        supabaseConfigured: Boolean(getServerSupabase()),
        sessionSecretConfigured: hasPersistentSigningSecret(),
      });
    } catch (err: any) {
      return res.json({
        success: true,
        authenticated: false,
        token: null,
        advocate: null,
        code: 'SESSION_CHECK_ERROR',
        error: err?.message || 'Unable to verify active session.',
        supabaseConfigured: Boolean(getServerSupabase()),
        sessionSecretConfigured: hasPersistentSigningSecret(),
      });
    }
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    noStoreAuthHeaders(res);
    if (!isSameOriginAllowed(req)) {
      return res.status(403).json({ success: false, error: 'Cross-origin request rejected.' });
    }
    clearSessionCookie(res, req);
    return res.json({ success: true });
  });

  // Admin / Managing Advocate creates or updates a staff member
  app.post('/api/staff/upsert', async (req: Request, res: Response) => {
    try {
      if (!isSameOriginAllowed(req)) {
        return res.status(403).json({ success: false, error: 'Cross-origin request rejected.' });
      }
      const caller = await resolveAuthenticatedStaff(req);
      if (!canManageStaff(caller)) {
        return res.status(403).json({ success: false, error: 'Admin authorization required to manage staff.' });
      }

      const { staff, password, otp, otpExpiresAt } = req.body || {};
      if (!staff || typeof staff !== 'object' || !staff.id || !staff.email) {
        return res.status(400).json({ success: false, error: 'Valid staff record with id and email is required.' });
      }

      const cleanEmail = normalizeEmail(staff.email);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ success: false, error: 'Please provide a valid email address.' });
      }

      const roster = loadServerStaffStore();
      const idx = roster.findIndex((s) => s.id === staff.id);
      const existing = idx >= 0 ? roster[idx] : undefined;

      const updatedRecord: ServerStaffRecord = {
        id: String(staff.id),
        name: String(staff.name || existing?.name || '').trim(),
        title: String(staff.title || existing?.title || 'Advocate').trim(),
        lskRollNo: String(staff.lskRollNo ?? existing?.lskRollNo ?? ''),
        avatar: String(staff.avatar || existing?.avatar || '/avatars/african_lawyer.jpg'),
        email: cleanEmail,
        phone: String(staff.phone || existing?.phone || '+254 700 000 000'),
        practiceArea: String(staff.practiceArea || existing?.practiceArea || 'Commercial Law'),
        activeCasesCount: Number(staff.activeCasesCount ?? existing?.activeCasesCount ?? 0),
        billableHoursThisMonth: Number(staff.billableHoursThisMonth ?? existing?.billableHoursThisMonth ?? 0),
        billingRatePerHour: Number(staff.billingRatePerHour ?? existing?.billingRatePerHour ?? 0),
        role: String(staff.role || existing?.role || 'Advocate'),
        status: String(staff.status || existing?.status || 'Active'),
        joinedDate: String(staff.joinedDate || existing?.joinedDate || new Date().toISOString().split('T')[0]),
        isSystemAdmin: Boolean(staff.isSystemAdmin ?? existing?.isSystemAdmin),
        isDeveloper: Boolean(staff.isDeveloper ?? existing?.isDeveloper),
        permissions: mergeStaffPermissions(existing?.permissions, staff.permissions),
        passwordHash:
          typeof password === 'string' && password.trim()
            ? hashSecret(password.trim())
            : existing?.passwordHash || hashSecret('TemporaryPass2026!'),
        activeOtp:
          typeof otp === 'string' && otp.trim() && otpExpiresAt
            ? { codeHash: hashSecret(otp.trim()), expiresAt: String(otpExpiresAt) }
            : existing?.activeOtp,
      };

      if (idx >= 0) {
        roster[idx] = updatedRecord;
      } else {
        roster.unshift(updatedRecord);
      }

      saveServerStaffStore(roster);
      const staffSyncRes = await syncStaffToSupabase(updatedRecord);
      let supabaseAuthSynced = false;
      if (typeof password === 'string' && password.trim().length >= 6) {
        supabaseAuthSynced = await syncSupabaseAuthAccount(updatedRecord.email, password.trim());
      }

      return res.json({
        success: true,
        staff: sanitizeStaffProfile(updatedRecord),
        supabaseSynced: staffSyncRes.synced,
        supabaseSyncAction: staffSyncRes.action,
        supabaseSyncError: staffSyncRes.error,
        supabaseAuthSynced,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to save staff member.' });
    }
  });

  // Additive-only sync: inserts any missing staff from server/local roster into Supabase staff_users
  // without overwriting existing Supabase rows or disrupting active sessions.
  app.post('/api/staff/sync-missing', async (req: Request, res: Response) => {
    try {
      if (!isSameOriginAllowed(req)) {
        return res.status(403).json({ success: false, error: 'Cross-origin request rejected.' });
      }
      const caller = await resolveAuthenticatedStaff(req);
      if (!canManageStaff(caller)) {
        return res.status(403).json({ success: false, error: 'Admin authorization required to sync staff.' });
      }

      const supabase = getServerSupabase();
      if (!supabase) {
        return res.status(503).json({
          success: false,
          configured: false,
          error: 'Server Supabase connection is not configured.',
        });
      }

      const roster = loadServerStaffStore();
      const incomingList = Array.isArray(req.body?.staffList) ? req.body.staffList : [];
      const passwordByEmail = new Map<string, string>();
      let serverStoreUpdated = false;

      for (const raw of incomingList) {
        if (!raw || typeof raw !== 'object') continue;
        const cleanEmail = normalizeEmail(raw.email);
        if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) continue;
        if (typeof raw.password === 'string' && raw.password.trim().length >= 6) {
          passwordByEmail.set(cleanEmail, raw.password.trim());
        }

        const existsInServer = roster.some(
          (s) => (raw.id && s.id === String(raw.id)) || normalizeEmail(s.email) === cleanEmail
        );
        if (!existsInServer) {
          const id = String(raw.id || `staff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
          const newEntry: ServerStaffRecord = {
            id,
            name: String(raw.name || cleanEmail.split('@')[0]).trim(),
            title: String(raw.title || raw.role || 'Advocate').trim(),
            lskRollNo: String(raw.lskRollNo || ''),
            avatar: String(raw.avatar || '/avatars/african_lawyer.jpg'),
            email: cleanEmail,
            phone: String(raw.phone || '+254 700 000 000'),
            practiceArea: String(raw.practiceArea || 'Commercial Law'),
            activeCasesCount: Number(raw.activeCasesCount || 0),
            billableHoursThisMonth: Number(raw.billableHoursThisMonth || 0),
            billingRatePerHour: Number(raw.billingRatePerHour || 0),
            role: String(raw.role || 'Advocate'),
            status: String(raw.status || 'Active'),
            joinedDate: String(raw.joinedDate || new Date().toISOString().split('T')[0]),
            isDeveloper: Boolean(raw.isDeveloper),
            isSystemAdmin: Boolean(raw.isSystemAdmin),
            permissions: raw.permissions && typeof raw.permissions === 'object' ? raw.permissions : {},
            passwordHash:
              typeof raw.password === 'string' && raw.password.trim().length >= 6
                ? hashSecret(raw.password.trim())
                : hashSecret('TemporaryPass2026!'),
          };
          roster.push(newEntry);
          serverStoreUpdated = true;
        }
      }

      if (serverStoreUpdated) {
        saveServerStaffStore(roster);
      }

      const existingAuthEmails = await listAllSupabaseAuthEmails(supabase);

      let insertedCount = 0;
      let skippedExistingCount = 0;
      let failedCount = 0;
      let authCreatedCount = 0;
      const missingAuthEmails: string[] = [];
      const results: Array<{
        id: string;
        email: string;
        name: string;
        action: string;
        authStatus: 'existing' | 'provisioned' | 'needs_login_or_password';
        error?: string;
      }> = [];

      for (const member of roster) {
        const cleanEmail = normalizeEmail(member.email);
        if (!cleanEmail) continue;

        const syncRes = await syncStaffToSupabase(member, { insertOnlyIfMissing: true });
        if (syncRes.action === 'inserted') insertedCount++;
        else if (syncRes.action === 'skipped_existing') skippedExistingCount++;
        else if (!syncRes.synced) failedCount++;

        let authStatus: 'existing' | 'provisioned' | 'needs_login_or_password' = existingAuthEmails.has(cleanEmail)
          ? 'existing'
          : 'needs_login_or_password';

        if (authStatus !== 'existing') {
          const candidatePassword = passwordByEmail.get(cleanEmail);
          if (candidatePassword) {
            const ok = await syncSupabaseAuthAccount(cleanEmail, candidatePassword);
            if (ok) {
              authStatus = 'provisioned';
              authCreatedCount++;
              existingAuthEmails.set(cleanEmail, 'provisioned');
            } else {
              missingAuthEmails.push(cleanEmail);
            }
          } else {
            missingAuthEmails.push(cleanEmail);
          }
        }

        results.push({
          id: member.id,
          email: cleanEmail,
          name: member.name,
          action: syncRes.action,
          authStatus,
          error: syncRes.error,
        });
      }

      return res.json({
        success: failedCount === 0,
        totalChecked: results.length,
        insertedCount,
        skippedExistingCount,
        failedCount,
        authCreatedCount,
        missingAuthEmails,
        results,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to sync missing staff.' });
    }
  });

  // Admin / Managing Advocate deletes a staff member
  app.delete('/api/staff/:id', async (req: Request, res: Response) => {
    try {
      if (!isSameOriginAllowed(req)) {
        return res.status(403).json({ success: false, error: 'Cross-origin request rejected.' });
      }
      const caller = await resolveAuthenticatedStaff(req);
      if (!canManageStaff(caller)) {
        return res.status(403).json({ success: false, error: 'Admin authorization required.' });
      }

      const targetId = String(req.params.id || '').trim();
      if (!targetId || targetId === 'dev-admin') {
        return res.status(400).json({ success: false, error: 'Cannot delete primary system admin account.' });
      }

      const roster = loadServerStaffStore();
      const filtered = roster.filter((s) => s.id !== targetId);
      saveServerStaffStore(filtered);

      const supabase = getServerSupabase();
      if (supabase) {
        try {
          await supabase.from('staff_users').delete().eq('id', targetId);
        } catch {
          // ignore
        }
      }

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to remove staff member.' });
    }
  });

  // Authenticated user changes their own password
  app.post('/api/auth/change-password', async (req: Request, res: Response) => {
    try {
      if (!isSameOriginAllowed(req)) {
        return res.status(403).json({ success: false, error: 'Cross-origin request rejected.' });
      }
      const authResult = await resolveAuthenticatedStaffWithDiagnostics(req);
      const caller = authResult.caller;
      if (!caller) {
        logAuth401Diagnostic(req, '/api/auth/change-password', authResult);
        return res.status(401).json({
          success: false,
          authenticated: false,
          code: authResult.failureCode,
          error: authResult.failureReason || 'Authentication required.',
        });
      }

      const { currentPassword, newPassword } = req.body || {};
      if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.trim().length < 6) {
        return res.status(400).json({ success: false, error: 'New password must be at least 6 characters.' });
      }

      const roster = loadServerStaffStore();
      const target = roster.find((s) => s.id === caller.id);
      if (!target || !verifySecretHash(currentPassword.trim(), target.passwordHash)) {
        return res.status(403).json({ success: false, error: 'Current password is incorrect.' });
      }

      target.passwordHash = hashSecret(newPassword.trim());
      target.activeOtp = undefined;
      saveServerStaffStore(roster);
      await syncSupabaseAuthAccount(target.email, newPassword.trim());

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to update password.' });
    }
  });

  // Request a server-dispatched 6-digit password reset code via transactional email (Resend / SMTP)
  app.post('/api/auth/request-reset', async (req: Request, res: Response) => {
    noStoreAuthHeaders(res);
    try {
      const { email } = req.body || {};
      const cleanEmail = typeof email === 'string' ? normalizeEmail(email) : '';
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ success: false, error: 'Please enter a valid work email address.' });
      }

      const roster = loadServerStaffStore();
      let matched = findServerStaffByIdentifier(roster, cleanEmail);
      const supabase = getServerSupabase();
      if (!matched && supabase) {
        try {
          const { data: staffRows } = await supabase
            .from('staff_users')
            .select('*')
            .ilike('email', cleanEmail)
            .limit(1);
          if (Array.isArray(staffRows) && staffRows.length > 0) {
            matched = mapSupabaseStaffRow(staffRows[0]);
            roster.push(matched);
            saveServerStaffStore(roster);
          }
        } catch {
          // Ignore lookup miss
        }
      }

      if (!matched) {
        return res.status(404).json({
          success: false,
          code: 'STAFF_NOT_FOUND',
          error: `No active staff account registered for "${cleanEmail}".`,
        });
      }

      if (!isEmailSendingEnabled()) {
        return res.status(503).json({
          success: false,
          emailConfigured: false,
          code: 'EMAIL_SERVICE_UNCONFIGURED',
          error: 'Transactional email gateway is not configured on this server.',
        });
      }

      const otpCode = String(crypto.randomInt(100000, 999999));
      const resetChallenge = signResetChallenge(matched.email, hashSecret(otpCode));

      const bodyText = `Dear ${matched.name},\n\nWe received a request to reset your Muthoni Ahago Advocates portal password.\n\nYour 6-digit verification code is: ${otpCode}\n\nThis code expires in 15 minutes. Enter this code along with your new custom password on the portal screen to sign in.\n\nIf you did not request this reset, please notify the System Administrator immediately.\n\nMuthoni Ahago Advocates`;
      const html = buildFirmBrandedHtml({
        headline: 'Password Reset Verification Code',
        subheadline: 'Muthoni & Ahago Advocates Chambers Portal',
        salutation: `Dear ${matched.name},`,
        leadParagraph:
          'We received a request to reset your portal password. Enter the 6-digit verification code below together with your new custom password to sign in.',
        detailsTable: [
          { label: 'Work Email', value: matched.email },
          { label: 'Verification Code', value: otpCode, isCode: true },
          { label: 'Validity', value: '15 minutes' },
        ],
        notes: 'If you did not request this password reset, please notify the System Administrator immediately.',
      });

      const emailRes = await sendEmail({
        to: matched.email,
        toName: matched.name,
        subject: 'Password Reset Verification Code — Muthoni Ahago Advocates',
        text: bodyText,
        html,
        type: 'password_reset_otp',
      });

      if (!emailRes.success) {
        return res.status(502).json({
          success: false,
          emailConfigured: true,
          code: 'EMAIL_DELIVERY_FAILED',
          error: emailRes.error || 'Could not deliver the verification code email.',
        });
      }

      return res.json({
        success: true,
        emailConfigured: true,
        recipientEmail: matched.email,
        resetChallenge,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to initiate password reset.' });
    }
  });

  // Complete password reset using either a verified Supabase recovery JWT (Bearer) OR a signed email OTP challenge
  app.post('/api/auth/complete-reset', async (req: Request, res: Response) => {
    noStoreAuthHeaders(res);
    try {
      if (!isSameOriginAllowed(req)) {
        return res.status(403).json({ success: false, error: 'Cross-origin request rejected.' });
      }

      const { email, code, newPassword, resetChallenge } = req.body || {};
      const cleanNewPassword = typeof newPassword === 'string' ? newPassword.trim() : '';
      if (cleanNewPassword.length < 6) {
        return res.status(400).json({ success: false, error: 'Password must be at least 6 characters in length.' });
      }

      const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
      const rawBearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      let verifiedEmail = '';

      if (rawBearer && rawBearer !== 'null' && rawBearer !== 'undefined') {
        const authVerifier = getServerSupabase() || getServerAuthVerificationClient();
        if (!authVerifier) {
          return res.status(503).json({
            success: false,
            code: 'SUPABASE_CLIENT_UNCONFIGURED',
            error: 'Server cannot verify recovery token because Supabase env vars are missing.',
          });
        }
        const { data, error } = await authVerifier.auth.getUser(rawBearer);
        if (error || !data?.user?.email) {
          return res.status(401).json({
            success: false,
            code: 'INVALID_RECOVERY_TOKEN',
            error: error?.message || 'Recovery session expired or invalid. Request a new password reset link.',
          });
        }
        verifiedEmail = normalizeEmail(data.user.email);
      } else {
        const cleanEmail = typeof email === 'string' ? normalizeEmail(email) : '';
        const cleanCode = typeof code === 'string' ? code.trim() : '';
        const challengeToken = typeof resetChallenge === 'string' ? resetChallenge.trim() : '';
        if (!cleanEmail || !cleanCode || !challengeToken) {
          return res.status(400).json({
            success: false,
            error: 'Email, 6-digit verification code, and reset challenge are required.',
          });
        }
        const verifiedChallenge = verifyResetChallenge(challengeToken);
        if (!verifiedChallenge || normalizeEmail(verifiedChallenge.email) !== cleanEmail) {
          return res.status(401).json({
            success: false,
            code: 'INVALID_RESET_CHALLENGE',
            error: 'Verification challenge expired or invalid. Please request a new reset code.',
          });
        }
        if (!verifySecretHash(cleanCode, verifiedChallenge.codeHash)) {
          return res.status(401).json({
            success: false,
            code: 'INVALID_OTP_CODE',
            error: 'Incorrect verification code. Please check your email and try again.',
          });
        }
        verifiedEmail = cleanEmail;
      }

      const roster = loadServerStaffStore();
      let target = findServerStaffByIdentifier(roster, verifiedEmail);
      const supabase = getServerSupabase();
      if (!target && supabase) {
        try {
          const { data: staffRows } = await supabase
            .from('staff_users')
            .select('*')
            .ilike('email', verifiedEmail)
            .limit(1);
          if (Array.isArray(staffRows) && staffRows.length > 0) {
            target = mapSupabaseStaffRow(staffRows[0]);
            roster.push(target);
          }
        } catch {
          // Ignore lookup miss
        }
      }

      if (!target) {
        return res.status(404).json({
          success: false,
          code: 'STAFF_NOT_FOUND',
          error: `No active staff profile found for "${verifiedEmail}".`,
        });
      }

      target.passwordHash = hashSecret(cleanNewPassword);
      target.activeOtp = undefined;
      saveServerStaffStore(roster);

      const supabaseAuthSynced = supabase ? await syncSupabaseAuthAccount(target.email, cleanNewPassword) : false;
      const token = signSessionToken(target);
      setSessionCookie(res, req, token);

      void recordServerLoginAudit({
        req,
        identifier: target.email,
        staff: target,
        status: 'SUCCESS',
      });

      return res.json({
        success: true,
        token,
        supabaseAuthSynced,
        advocate: sanitizeStaffProfile(target),
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to complete password reset.' });
    }
  });

  // ============================================================================
  // AUTHENTICATED CHAMBERS DATA FALLBACK ROUTES (WHEN SUPABASE AUTH JWT IS ABSENT)
  // ============================================================================
  const cleanServerName = (name?: string | null): string => {
    if (!name || typeof name !== 'string') return '';
    return name
      .replace(/^(Adv\.?|Advocate|Dr\.?|Mr\.?|Mrs\.?|Ms\.?|Miss|Senior\s+Counsel|SC|Hon\.?)\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  };

  const serverNamesMatch = (a?: string | null, b?: string | null): boolean => {
    const ca = cleanServerName(a);
    const cb = cleanServerName(b);
    if (!ca || !cb) return false;
    return ca === cb || ca.includes(cb) || cb.includes(ca);
  };

  const canServerViewAllMatters = (caller: ServerStaffRecord): boolean => {
    const roleLower = (caller.role || '').toLowerCase();
    const titleLower = (caller.title || '').toLowerCase();
    return Boolean(
      caller.id === 'dev-admin' ||
      caller.id === 'adv-1' ||
      caller.isDeveloper ||
      caller.isSystemAdmin ||
      roleLower === 'system admin' ||
      roleLower === 'system administrator' ||
      roleLower === 'managing advocate' ||
      roleLower === 'managing partner' ||
      titleLower.includes('managing') ||
      titleLower.includes('system admin') ||
      caller.permissions?.canViewAllMatters
    );
  };

  const canServerDeleteMatters = (caller: ServerStaffRecord): boolean => {
    const roleLower = (caller.role || '').toLowerCase();
    const titleLower = (caller.title || '').toLowerCase();
    return Boolean(
      caller.id === 'dev-admin' ||
      caller.id === 'adv-1' ||
      caller.isDeveloper ||
      caller.isSystemAdmin ||
      roleLower === 'system admin' ||
      roleLower === 'system administrator' ||
      roleLower === 'managing advocate' ||
      roleLower === 'managing partner' ||
      titleLower.includes('managing')
    );
  };

  const mapServerMatterRow = (row: any) => ({
    id: String(row.id),
    referenceNumber: row.reference_number || row.referenceNumber || row.id,
    title: row.title || 'Untitled Matter',
    clientName: row.client_name || row.clientName || '',
    clientId: row.client_id || row.clientId || '',
    practiceArea: row.practice_area || row.matter_type || row.practiceArea || 'Civil Litigation',
    courtRegistry: row.court_registry || row.court_station || undefined,
    courtCaseNumber: row.court_case_number || undefined,
    ctsFilingId: row.cts_filing_id || undefined,
    responsibleAdvocateId: row.responsible_advocate_id || '',
    responsibleAdvocateName: row.responsible_advocate_name || row.responsible_advocate || '',
    status: row.status || 'Active - In Court',
    nextDeadlineDate: row.next_deadline_date || '',
    nextDeadlineDescription: row.next_deadline_description || '',
    nextCourtDate: row.next_court_date || row.next_deadline_date || '',
    courtDatePurpose: row.court_date_purpose || undefined,
    estimatedFeeKES: Number(row.estimated_fee_kes || 0),
    feeToBeDiscussedLater: Boolean(row.fee_to_be_discussed_later),
    feeNotes: row.fee_notes || '',
    billedKES: Number(row.billed_kes || 0),
    paidKES: Number(row.paid_kes || 0),
    createdDate: row.created_date || row.date_opened || row.created_at || new Date().toISOString(),
    lodgedDate: row.lodged_date || undefined,
    description: row.description || '',
    priority: row.priority || 'Medium',
    documentsCount: Number(row.documents_count || 0),
    opposingParty: row.opposing_party || '',
    conflictCheckStatus: row.conflict_check_status || 'Cleared',
    conflictCertificateRef: row.conflict_certificate_ref || '',
    tags: Array.isArray(row.tags) ? row.tags : [],
    archivedAt: row.archived_at || undefined,
    archivedBy: row.archived_by || undefined,
    archiveReason: row.archive_reason || undefined,
    createdByAdvocateId: row.created_by_advocate_id || undefined,
    createdByName: row.created_by_name || undefined,
  });

  const mapServerFeeNoteRow = (row: any) => ({
    id: String(row.id),
    invoiceNumber: row.invoice_number || row.id,
    clientName: row.client_name || '',
    clientId: row.client_id || undefined,
    clientEmail: row.client_email || undefined,
    clientKraPin: row.client_kra_pin || undefined,
    clientAddress: row.client_address || undefined,
    matterId: row.matter_id || undefined,
    matterRef: row.matter_ref || undefined,
    matterTitle: row.matter_title || '',
    dateIssued: row.date_issued || new Date().toISOString().split('T')[0],
    dueDate: row.due_date || new Date().toISOString().split('T')[0],
    items: Array.isArray(row.items) ? row.items : [],
    subtotalKES: Number(row.subtotal_kes || 0),
    discountKES: Number(row.discount_kes || 0),
    taxableAmountKES: Number(row.taxable_amount_kes || 0),
    nonTaxableAmountKES: Number(row.non_taxable_amount_kes || 0),
    disbursementsKES: Number(row.disbursements_kes || 0),
    amountKES: Number(row.amount_kes || 0),
    vatRatePercent: Number(row.vat_rate_percent || 16),
    vatKES: Number(row.vat_kes || 0),
    totalKES: Number(row.total_kes || 0),
    amountPaidKES: Number(row.amount_paid_kes || 0),
    balanceKES: Number(
      row.balance_kes !== undefined
        ? row.balance_kes
        : Number(row.total_kes || 0) - Number(row.amount_paid_kes || 0)
    ),
    status: row.status || 'Unpaid',
    paymentRef: row.payment_ref || undefined,
    quoteId: row.quote_id || undefined,
    quoteNumber: row.quote_number || undefined,
    notes: row.notes || undefined,
    customerNotes: row.customer_notes || row.customerNotes || row.notes || undefined,
    termsAndConditions: row.terms_and_conditions || row.termsAndConditions || undefined,
    bankDetails: row.bank_details || undefined,
    paymentsCount: Number(row.payments_count || 0),
  });

  const mapServerPaymentRow = (row: any) => ({
    id: String(row.id),
    receiptNumber: row.receipt_number || row.id,
    paymentReference: row.payment_reference || '',
    invoiceId: row.invoice_id || '',
    invoiceNumber: row.invoice_number || '',
    clientId: row.client_id || '',
    clientName: row.client_name || '',
    matterTitle: row.matter_title || undefined,
    amountKES: Number(row.amount_kes || 0),
    paymentMethod: row.payment_method || 'Bank Transfer',
    paymentDate: row.payment_date || new Date().toISOString().split('T')[0],
    notes: row.notes || undefined,
    receivedBy: row.received_by || undefined,
    createdAt: row.created_at || new Date().toISOString(),
  });

  const mapServerQuoteRow = (row: any) => ({
    id: String(row.id),
    quoteNumber: row.quote_number || row.id,
    title: row.title || 'Quotation',
    clientId: row.client_id || '',
    clientName: row.client_name || '',
    clientEmail: row.client_email || undefined,
    clientPhone: row.client_phone || undefined,
    clientAddress: row.client_address || undefined,
    clientKraPin: row.client_kra_pin || undefined,
    matterId: row.matter_id || undefined,
    matterRef: row.matter_ref || undefined,
    matterTitle: row.matter_title || undefined,
    quoteDate: row.quote_date || new Date().toISOString().split('T')[0],
    expiryDate: row.expiry_date || new Date().toISOString().split('T')[0],
    items: Array.isArray(row.items) ? row.items : [],
    subtotalKES: Number(row.subtotal_kes || 0),
    discountPercent: Number(row.discount_percent || 0),
    discountKES: Number(row.discount_kes || 0),
    taxableAmountKES: Number(row.taxable_amount_kes || 0),
    nonTaxableAmountKES: Number(row.non_taxable_amount_kes || 0),
    vatKES: Number(row.vat_kes || 0),
    totalKES: Number(row.total_kes || 0),
    status: row.status || 'Draft',
    notes: row.notes || undefined,
    termsAndConditions: row.terms_and_conditions || undefined,
    convertedInvoiceId: row.converted_invoice_id || undefined,
    convertedInvoiceNumber: row.converted_invoice_number || undefined,
    convertedDate: row.converted_date || undefined,
    createdBy: row.created_by || undefined,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || undefined,
  });

  const hasBillingAccess = (caller: ServerStaffRecord): boolean => {
    const roleLower = (caller.role || '').toLowerCase();
    return Boolean(
      canServerViewAllMatters(caller) ||
        roleLower === 'office manager' ||
        caller.permissions?.canEditBilling ||
        caller.permissions?.canViewFinancialInsights
    );
  };

  const fetchServerPaginatedRows = async (
    supabase: NonNullable<ReturnType<typeof getServerSupabase>>,
    table: string,
    orderCol?: string
  ): Promise<{ rows: any[] | null; error?: string }> => {
    const pageSize = 1000;
    const all: any[] = [];
    let useOrder = Boolean(orderCol);
    try {
      for (let page = 0; page < 50; page++) {
        const from = page * pageSize;
        const to = from + pageSize - 1;
        let query = supabase.from(table).select('*').range(from, to);
        if (useOrder && orderCol) {
          query = query.order(orderCol, { ascending: false });
        }
        let { data, error } = await query;
        if (error && useOrder) {
          useOrder = false;
          const retry = await supabase.from(table).select('*').range(from, to);
          data = retry.data;
          error = retry.error;
        }
        if (error) {
          if (page === 0) return { rows: null, error: error.message };
          return { rows: all, error: error.message };
        }
        const rows = data || [];
        all.push(...rows);
        if (rows.length < pageSize) break;
      }
      return { rows: all };
    } catch (err: any) {
      return { rows: all.length > 0 ? all : null, error: err?.message || 'Unexpected query failure' };
    }
  };

  app.use('/api/chambers', (_req: Request, res: Response, next: NextFunction) => {
    noStoreAuthHeaders(res);
    next();
  });

  app.get('/api/chambers/matters', async (req: Request, res: Response) => {
    try {
      const authResult = await resolveAuthenticatedStaffWithDiagnostics(req);
      const caller = authResult.caller;
      if (!caller) {
        logAuth401Diagnostic(req, '/api/chambers/matters', authResult);
        return res.status(401).json({
          success: false,
          authenticated: false,
          code: authResult.failureCode,
          error: authResult.failureReason || 'Authentication required.',
        });
      }

      const supabase = getServerSupabase();
      if (!supabase) {
        return res.status(503).json({
          success: false,
          configured: false,
          error: 'Server database connection is not configured.',
        });
      }

      const { rows, error: mattersError } = await fetchServerPaginatedRows(supabase, 'matters', 'created_date');
      if (rows === null) {
        return res.status(500).json({ success: false, error: mattersError || 'Failed to load matters from database.' });
      }

      const mapped = rows
        .map(mapServerMatterRow)
        .filter((m) => m && m.id !== 'mat-dummy-735' && m.referenceNumber !== 'MAA/CIV/2026/735');

      if (canServerViewAllMatters(caller)) {
        return res.json({ success: true, matters: mapped, rawCount: rows.length });
      }

      // Include task-assigned matters for non-admin advocates
      const assignedMatterIds = new Set<string>();
      try {
        const { data: taskRows } = await supabase
          .from('tasks')
          .select('matter_id, assigned_to, assigned_to_id, assigned_to_email, created_by, created_by_id');
        if (Array.isArray(taskRows)) {
          for (const t of taskRows) {
            const isMine =
              (t.assigned_to_id && t.assigned_to_id === caller.id) ||
              (t.created_by_id && t.created_by_id === caller.id) ||
              (t.assigned_to_email && normalizeEmail(t.assigned_to_email) === normalizeEmail(caller.email)) ||
              serverNamesMatch(t.assigned_to, caller.name) ||
              serverNamesMatch(t.created_by, caller.name);
            if (isMine && t.matter_id) {
              assignedMatterIds.add(String(t.matter_id));
            }
          }
        }
      } catch {
        // Ignore task lookup failures
      }

      const visible = mapped.filter((m) =>
        m.responsibleAdvocateId === caller.id ||
        m.createdByAdvocateId === caller.id ||
        serverNamesMatch(m.responsibleAdvocateName, caller.name) ||
        serverNamesMatch(m.createdByName, caller.name) ||
        assignedMatterIds.has(m.id)
      );

      return res.json({ success: true, matters: visible, rawCount: rows.length });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load matters.' });
    }
  });

  app.get('/api/chambers/fee-notes', async (req: Request, res: Response) => {
    try {
      const authResult = await resolveAuthenticatedStaffWithDiagnostics(req);
      const caller = authResult.caller;
      if (!caller) {
        logAuth401Diagnostic(req, '/api/chambers/fee-notes', authResult);
        return res.status(401).json({
          success: false,
          authenticated: false,
          code: authResult.failureCode,
          error: authResult.failureReason || 'Authentication required.',
        });
      }
      if (!hasBillingAccess(caller)) {
        return res.status(403).json({ success: false, error: 'Billing permissions required.' });
      }
      const supabase = getServerSupabase();
      if (!supabase) {
        return res.status(503).json({ success: false, configured: false, error: 'Server database connection is not configured.' });
      }
      const { rows, error } = await fetchServerPaginatedRows(supabase, 'fee_notes', 'date_issued');
      if (rows === null) {
        return res.status(500).json({ success: false, error: error || 'Failed to load fee notes from database.' });
      }
      return res.json({ success: true, feeNotes: rows.map(mapServerFeeNoteRow) });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load fee notes.' });
    }
  });

  app.get('/api/chambers/payments', async (req: Request, res: Response) => {
    try {
      const authResult = await resolveAuthenticatedStaffWithDiagnostics(req);
      const caller = authResult.caller;
      if (!caller) {
        logAuth401Diagnostic(req, '/api/chambers/payments', authResult);
        return res.status(401).json({
          success: false,
          authenticated: false,
          code: authResult.failureCode,
          error: authResult.failureReason || 'Authentication required.',
        });
      }
      if (!hasBillingAccess(caller)) {
        return res.status(403).json({ success: false, error: 'Billing permissions required.' });
      }
      const supabase = getServerSupabase();
      if (!supabase) {
        return res.status(503).json({ success: false, configured: false, error: 'Server database connection is not configured.' });
      }
      const { rows, error } = await fetchServerPaginatedRows(supabase, 'payments', 'payment_date');
      if (rows === null) {
        return res.status(500).json({ success: false, error: error || 'Failed to load payments from database.' });
      }
      return res.json({ success: true, payments: rows.map(mapServerPaymentRow) });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load payments.' });
    }
  });

  app.get('/api/chambers/quotes', async (req: Request, res: Response) => {
    try {
      const authResult = await resolveAuthenticatedStaffWithDiagnostics(req);
      const caller = authResult.caller;
      if (!caller) {
        logAuth401Diagnostic(req, '/api/chambers/quotes', authResult);
        return res.status(401).json({
          success: false,
          authenticated: false,
          code: authResult.failureCode,
          error: authResult.failureReason || 'Authentication required.',
        });
      }
      if (!hasBillingAccess(caller)) {
        return res.status(403).json({ success: false, error: 'Billing permissions required.' });
      }
      const supabase = getServerSupabase();
      if (!supabase) {
        return res.status(503).json({ success: false, configured: false, error: 'Server database connection is not configured.' });
      }
      const { rows, error } = await fetchServerPaginatedRows(supabase, 'quotations', 'quote_date');
      if (rows === null) {
        return res.status(500).json({ success: false, error: error || 'Failed to load quotations from database.' });
      }
      return res.json({ success: true, quotes: rows.map(mapServerQuoteRow) });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load quotations.' });
    }
  });

  app.get('/api/chambers/diagnostics', async (req: Request, res: Response) => {
    try {
      const authResult = await resolveAuthenticatedStaffWithDiagnostics(req);
      const caller = authResult.caller;
      const supabase = getServerSupabase();
      const publicUrlConfigured = Boolean((process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim());
      const publicAnonConfigured = Boolean((process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim());
      const serviceRoleConfigured = Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim());
      const sessionSecretConfigured = hasPersistentSigningSecret();

      if (!caller) {
        logAuth401Diagnostic(req, '/api/chambers/diagnostics', authResult);
        return res.status(401).json({
          success: false,
          authenticated: false,
          code: authResult.failureCode,
          serverSupabaseConfigured: Boolean(supabase),
          env: { publicUrlConfigured, publicAnonConfigured, serviceRoleConfigured, sessionSecretConfigured },
          error: authResult.failureReason || 'Authentication required for database diagnostics.',
        });
      }

      const canViewAll = canServerViewAllMatters(caller);
      const canBilling = hasBillingAccess(caller);

      if (!supabase) {
        return res.json({
          success: true,
          authenticated: true,
          serverSupabaseConfigured: false,
          env: { publicUrlConfigured, publicAnonConfigured, serviceRoleConfigured, sessionSecretConfigured },
          caller: {
            id: caller.id,
            name: caller.name,
            email: caller.email,
            role: caller.role,
            canViewAllMatters: canViewAll,
            canBilling,
          },
          staffUsersMatched: false,
          tableCounts: {},
          tableErrors: {},
        });
      }

      const tablesToCheck = [
        'matters',
        'fee_notes',
        'payments',
        'clients',
        'tasks',
        'deadlines',
        'quotations',
        'staff_users',
        'activities',
        'notifications',
        'documents',
        'document_folders',
        'document_drafts',
        'client_onboardings',
        'leave_requests',
        'leave_balances',
        'time_entries',
        'chambers_settings',
      ];

      let staffRowSummary: { id: string; email: string; role: string; is_system_admin?: boolean } | null = null;
      try {
        const cleanEmail = normalizeEmail(caller.email);
        const orParts = [
          caller.id ? `id.eq.${caller.id}` : '',
          cleanEmail ? `email.ilike.${cleanEmail}` : '',
        ].filter(Boolean);
        if (orParts.length > 0) {
          const { data: staffMatches } = await supabase
            .from('staff_users')
            .select('id, email, role, is_system_admin')
            .or(orParts.join(','))
            .limit(1);
          if (Array.isArray(staffMatches) && staffMatches.length > 0) {
            staffRowSummary = staffMatches[0];
          }
        }
      } catch {
        staffRowSummary = null;
      }

      const tableCounts: Record<string, number | null> = {};
      const tableErrors: Record<string, string> = {};

      if (canViewAll || canBilling) {
        await Promise.all(
          tablesToCheck.map(async (tbl) => {
            try {
              const { count, error } = await supabase
                .from(tbl)
                .select('*', { count: 'exact', head: true });
              if (error) {
                tableCounts[tbl] = null;
                tableErrors[tbl] = error.message;
              } else {
                tableCounts[tbl] = count ?? 0;
              }
            } catch (err: any) {
              tableCounts[tbl] = null;
              tableErrors[tbl] = err?.message || 'Count failed';
            }
          })
        );
      }

      let staffSyncSummary: {
        serverRosterCount: number;
        supabaseStaffCount: number;
        missingInSupabase: Array<{ id: string; name: string; email: string; role: string }>;
        missingAuthEmails: string[];
      } | null = null;

      if (canManageStaff(caller)) {
        try {
          const serverRoster = loadServerStaffStore();
          const { data: remoteStaffRows } = await supabase
            .from('staff_users')
            .select('id, email');
          const remoteIds = new Set((remoteStaffRows || []).map((r: any) => String(r.id || '').trim()));
          const remoteEmails = new Set((remoteStaffRows || []).map((r: any) => normalizeEmail(r.email)));
          const authEmails = await listAllSupabaseAuthEmails(supabase);

          const missingInSupabase = serverRoster
            .filter(
              (s) =>
                !remoteIds.has(String(s.id || '').trim()) &&
                !remoteEmails.has(normalizeEmail(s.email))
            )
            .map((s) => ({
              id: s.id,
              name: s.name,
              email: normalizeEmail(s.email),
              role: s.role,
            }));

          const missingAuthEmails = serverRoster
            .map((s) => normalizeEmail(s.email))
            .filter((e) => e && !authEmails.has(e));

          staffSyncSummary = {
            serverRosterCount: serverRoster.length,
            supabaseStaffCount: Array.isArray(remoteStaffRows) ? remoteStaffRows.length : 0,
            missingInSupabase,
            missingAuthEmails,
          };
        } catch {
          staffSyncSummary = null;
        }
      }

      return res.json({
        success: true,
        authenticated: true,
        serverSupabaseConfigured: true,
        env: { publicUrlConfigured, publicAnonConfigured, serviceRoleConfigured, sessionSecretConfigured },
        caller: {
          id: caller.id,
          name: caller.name,
          email: caller.email,
          role: caller.role,
          canViewAllMatters: canViewAll,
          canBilling,
        },
        staffUsersMatched: Boolean(staffRowSummary),
        staffUsersRecord: staffRowSummary,
        staffSyncSummary,
        tableCounts,
        tableErrors,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Diagnostics failed.' });
    }
  });

  app.post('/api/chambers/matters/upsert', async (req: Request, res: Response) => {
    try {
      if (!isSameOriginAllowed(req)) {
        return res.status(403).json({ success: false, error: 'Cross-origin request rejected.' });
      }
      const authResult = await resolveAuthenticatedStaffWithDiagnostics(req);
      const caller = authResult.caller;
      if (!caller) {
        logAuth401Diagnostic(req, '/api/chambers/matters/upsert', authResult);
        return res.status(401).json({
          success: false,
          authenticated: false,
          code: authResult.failureCode,
          error: authResult.failureReason || 'Authentication required.',
        });
      }

      const supabase = getServerSupabase();
      if (!supabase) {
        return res.status(503).json({ success: false, configured: false, error: 'Server database is not configured.' });
      }

      const { payload } = req.body || {};
      if (!payload || typeof payload !== 'object' || !payload.id) {
        return res.status(400).json({ success: false, error: 'Valid matter payload with id is required.' });
      }

      // Check existing ownership for non-managers
      if (!canServerViewAllMatters(caller)) {
        const { data: existing } = await supabase
          .from('matters')
          .select('id, responsible_advocate_id, responsible_advocate_name, created_by_advocate_id, created_by_name')
          .eq('id', String(payload.id))
          .maybeSingle();

        if (existing) {
          const isOwner =
            existing.responsible_advocate_id === caller.id ||
            existing.created_by_advocate_id === caller.id ||
            serverNamesMatch(existing.responsible_advocate_name, caller.name) ||
            serverNamesMatch(existing.created_by_name, caller.name);
          if (!isOwner) {
            return res.status(403).json({ success: false, error: 'Not authorized to update this matter.' });
          }
        } else if (!canServerDeleteMatters(caller)) {
          return res.status(403).json({ success: false, error: 'Only Managing Advocate or System Admin can create new matters.' });
        }
      }

      const ALLOWED_MATTER_KEYS = new Set([
        'id',
        'reference_number',
        'title',
        'client_name',
        'client_id',
        'practice_area',
        'court_registry',
        'court_case_number',
        'cts_filing_id',
        'responsible_advocate_id',
        'responsible_advocate_name',
        'status',
        'next_deadline_date',
        'next_deadline_description',
        'next_court_date',
        'court_date_purpose',
        'estimated_fee_kes',
        'fee_to_be_discussed_later',
        'fee_notes',
        'billed_kes',
        'paid_kes',
        'created_date',
        'lodged_date',
        'description',
        'priority',
        'documents_count',
        'opposing_party',
        'conflict_check_status',
        'conflict_certificate_ref',
        'tags',
        'archived_at',
        'archived_by',
        'archive_reason',
        'created_by_advocate_id',
        'created_by_name',
      ]);

      const sanitizedPayload: Record<string, any> = {
        id: String(payload.id).trim(),
        updated_at: new Date().toISOString(),
      };
      if (!sanitizedPayload.id) {
        return res.status(400).json({ success: false, error: 'Matter id must be non-empty.' });
      }
      for (const [key, val] of Object.entries(payload)) {
        if (key !== 'id' && ALLOWED_MATTER_KEYS.has(key)) {
          sanitizedPayload[key] = val;
        }
      }

      const { error } = await supabase.from('matters').upsert(sanitizedPayload, { onConflict: 'id' });
      if (error) {
        return res.status(400).json({ success: false, error: error.message });
      }

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to save matter.' });
    }
  });

  app.delete('/api/chambers/matters/:id', async (req: Request, res: Response) => {
    try {
      if (!isSameOriginAllowed(req)) {
        return res.status(403).json({ success: false, error: 'Cross-origin request rejected.' });
      }
      const authResult = await resolveAuthenticatedStaffWithDiagnostics(req);
      const caller = authResult.caller;
      if (!caller) {
        logAuth401Diagnostic(req, '/api/chambers/matters/:id', authResult);
        return res.status(401).json({
          success: false,
          authenticated: false,
          code: authResult.failureCode,
          error: authResult.failureReason || 'Authentication required.',
        });
      }
      if (!canServerDeleteMatters(caller)) {
        return res.status(403).json({ success: false, error: 'Only Managing Advocate or System Admin can delete matters.' });
      }

      const supabase = getServerSupabase();
      if (!supabase) {
        return res.status(503).json({ success: false, configured: false, error: 'Server database is not configured.' });
      }

      const matterId = String(req.params.id || '').trim();
      if (!matterId) {
        return res.status(400).json({ success: false, error: 'Matter ID is required.' });
      }

      const { error } = await supabase.from('matters').delete().eq('id', matterId);
      if (error) {
        return res.status(400).json({ success: false, error: error.message });
      }

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to delete matter.' });
    }
  });

  app.get('/api/chambers/workspace-snapshot', async (req: Request, res: Response) => {
    noStoreAuthHeaders(res);
    try {
      const authResult = await resolveAuthenticatedStaffWithDiagnostics(req);
      const caller = authResult.caller;
      if (!caller) {
        logAuth401Diagnostic(req, '/api/chambers/workspace-snapshot', authResult);
        return res.status(401).json({
          success: false,
          authenticated: false,
          code: authResult.failureCode,
          error: authResult.failureReason || 'Authentication required.',
        });
      }

      const supabase = getServerSupabase();
      if (!supabase) {
        return res.status(503).json({
          success: false,
          configured: false,
          error: 'Server database connection is not configured.',
        });
      }

      const canViewAll = canServerViewAllMatters(caller);
      const canBilling = hasBillingAccess(caller);
      const tableErrors: Record<string, string> = {};

      const safeSelect = async (table: string) => {
        const pageSize = 1000;
        const collected: any[] = [];
        try {
          for (let page = 0; page < 50; page++) {
            const from = page * pageSize;
            const to = from + pageSize - 1;
            const { data, error } = await supabase.from(table).select('*').range(from, to);
            if (error) {
              console.warn(`[Workspace Snapshot] Select failed on ${table}:`, error.message);
              tableErrors[table] = error.message;
              return page === 0 ? null : collected;
            }
            const chunk = data || [];
            collected.push(...chunk);
            if (chunk.length < pageSize) break;
          }
          return collected;
        } catch (err: any) {
          console.warn(`[Workspace Snapshot] Select exception on ${table}:`, err?.message || err);
          tableErrors[table] = err?.message || 'Select exception';
          return collected.length > 0 ? collected : null;
        }
      };

      const [
        rawMatters,
        rawClients,
        rawTasks,
        rawDeadlines,
        rawActivities,
        rawNotifications,
        rawFeeNotes,
        rawPayments,
        rawQuotes,
        rawDocuments,
        rawFolders,
        rawDrafts,
        rawOnboardings,
        rawTimeEntries,
        rawLeaveRequests,
        rawLeaveBalances,
        rawChambersSettings,
      ] = await Promise.all([
        safeSelect('matters'),
        safeSelect('clients'),
        safeSelect('tasks'),
        safeSelect('deadlines'),
        safeSelect('activities'),
        safeSelect('notifications'),
        canBilling ? safeSelect('fee_notes') : Promise.resolve([]),
        canBilling ? safeSelect('payments') : Promise.resolve([]),
        canBilling ? safeSelect('quotations') : Promise.resolve([]),
        safeSelect('documents'),
        safeSelect('document_folders'),
        safeSelect('document_drafts'),
        safeSelect('client_onboardings'),
        safeSelect('time_entries'),
        safeSelect('leave_requests'),
        safeSelect('leave_balances'),
        safeSelect('chambers_settings'),
      ]);

      const mattersAll = (rawMatters || [])
        .map(mapServerMatterRow)
        .filter((m) => m && m.id !== 'mat-dummy-735' && m.referenceNumber !== 'MAA/CIV/2026/735');

      const tasksAll = (rawTasks || []).map((row: any) => ({
        id: String(row.id),
        title: row.title || 'Untitled Task',
        description: row.description || '',
        matterId: row.matter_id || '',
        matterRef: row.matter_ref || '',
        clientName: row.client_name || '',
        assignedTo: row.assigned_to || '',
        assignedToId: row.assigned_to_id || undefined,
        assignedToEmail: row.assigned_to_email || undefined,
        createdBy: row.created_by || '',
        createdById: row.created_by_id || undefined,
        dueDate: row.due_date || '',
        startDate: row.start_date || '',
        priority: row.priority || 'Medium',
        status: row.status || 'Not Started',
        estimatedHours: Number(row.estimated_hours || 0),
        actualHours: Number(row.actual_hours || 0),
        subtasks: Array.isArray(row.subtasks) ? row.subtasks : [],
        commentsCount: Number(row.comments_count || 0),
      }));

      const assignedMatterIds = new Set<string>();
      for (const t of tasksAll) {
        const isMine =
          (t.assignedToId && t.assignedToId === caller.id) ||
          (t.createdById && t.createdById === caller.id) ||
          (t.assignedToEmail && normalizeEmail(t.assignedToEmail) === normalizeEmail(caller.email)) ||
          serverNamesMatch(t.assignedTo, caller.name) ||
          serverNamesMatch(t.createdBy, caller.name);
        if (isMine && t.matterId) {
          assignedMatterIds.add(String(t.matterId));
        }
      }

      const matters = canViewAll
        ? mattersAll
        : mattersAll.filter(
            (m) =>
              m.responsibleAdvocateId === caller.id ||
              m.createdByAdvocateId === caller.id ||
              serverNamesMatch(m.responsibleAdvocateName, caller.name) ||
              serverNamesMatch(m.createdByName, caller.name) ||
              assignedMatterIds.has(m.id)
          );

      const visibleMatterIds = new Set(matters.map((m) => m.id));
      const tasks = canViewAll
        ? tasksAll
        : tasksAll.filter(
            (t) =>
              (t.assignedToId && t.assignedToId === caller.id) ||
              (t.createdById && t.createdById === caller.id) ||
              (t.assignedToEmail && normalizeEmail(t.assignedToEmail) === normalizeEmail(caller.email)) ||
              serverNamesMatch(t.assignedTo, caller.name) ||
              serverNamesMatch(t.createdBy, caller.name) ||
              (t.matterId && visibleMatterIds.has(t.matterId))
          );

      const clients = (rawClients || []).map((row: any) => ({
        id: String(row.id),
        name: row.name || 'Unnamed Client',
        type: row.type || 'Corporate',
        industry: row.industry || '',
        kraPin: row.kra_pin || '',
        contactPerson: row.contact_person || '',
        email: row.email || '',
        phone: row.phone || '',
        city: row.city || 'Nairobi',
        activeMattersCount: Number(row.active_matters_count || 0),
        totalBilledKES: Number(row.total_billed_kes || 0),
        retainerStatus: row.retainer_status || 'Per-Matter',
      }));

      const deadlinesAll = (rawDeadlines || []).map((row: any) => ({
        id: String(row.id),
        title: row.title || '',
        category: row.category || 'Hearing',
        matterId: row.matter_id || '',
        matterRef: row.matter_ref || '',
        matterTitle: row.matter_title || '',
        courtLocation: row.court_location || '',
        dueDate: row.due_date || '',
        time: row.time || '09:00 AM',
        advocateName: row.advocate_name || '',
        presidingJudge: row.presiding_judge || '',
        completed: Boolean(row.completed),
        priority: row.priority || 'High',
      }));

      const deadlines = canViewAll
        ? deadlinesAll
        : deadlinesAll.filter(
            (d) => serverNamesMatch(d.advocateName, caller.name) || (d.matterId && visibleMatterIds.has(d.matterId))
          );

      const activities = (rawActivities || [])
        .map((row: any) => ({
          id: String(row.id),
          type: row.type || 'Court Event',
          title: row.title || '',
          description: row.description || '',
          timestamp: row.timestamp || new Date().toISOString(),
          user: row.user_name || 'Advocate',
          matterId: row.matter_id || undefined,
          matterRef: row.matter_ref || undefined,
        }))
        .slice(0, 100);

      const notifications = (rawNotifications || [])
        .map((row: any) => ({
          id: String(row.id),
          title: row.title || '',
          message: row.message || '',
          timestamp: row.timestamp || new Date().toISOString(),
          read: Boolean(row.read),
          type: row.type || 'System',
          recipientEmail: row.recipient_email || undefined,
          emailPayload: row.email_payload || undefined,
        }))
        .filter(
          (n) =>
            canViewAll ||
            !n.recipientEmail ||
            normalizeEmail(n.recipientEmail) === normalizeEmail(caller.email)
        );

      const feeNotes = (rawFeeNotes || []).map(mapServerFeeNoteRow);

      const payments = (rawPayments || []).map(mapServerPaymentRow);

      const quotes = (rawQuotes || []).map(mapServerQuoteRow);

      const documents = (rawDocuments || []).map((row: any) => {
        const versions = Array.isArray(row.versions) ? row.versions : [];
        const firstVer = versions[0];
        return {
          id: String(row.id),
          title: row.title || 'Untitled Document',
          matterRef: row.matter_ref || '',
          category: row.category || 'Pleading',
          fileSize: row.file_size || '1.0 MB',
          uploadedBy: row.uploaded_by || 'Advocate',
          uploadedDate: row.uploaded_date || new Date().toISOString().split('T')[0],
          ctsReceiptNo: row.cts_receipt_no || undefined,
          currentVersion: row.current_version || 'v1.0',
          versions,
          folderId: row.folder_id || null,
          isArchived: Boolean(row.is_archived || firstVer?.isArchived || row.archived_at),
          archivedAt: row.archived_at || firstVer?.archivedAt || undefined,
          archivedBy: row.archived_by || firstVer?.archivedBy || undefined,
        };
      });

      const folders = (rawFolders || []).map((row: any) => ({
        id: String(row.id),
        name: row.name || 'Folder',
        parentId: row.parent_id || null,
        matterRef: row.matter_ref || undefined,
        createdDate: row.created_date || new Date().toISOString().split('T')[0],
        itemCount: Number(row.item_count || 0),
      }));

      const drafts = (rawDrafts || []).map((row: any) => ({
        id: String(row.id),
        title: row.title || 'Draft',
        matterRef: row.matter_ref || '',
        folderId: row.folder_id || undefined,
        category: row.category || 'Pleading',
        content: row.content || '',
        author: row.author || 'Advocate',
        lastModified: row.last_modified || new Date().toISOString(),
        status: row.status || 'Draft',
      }));

      const onboardings = (rawOnboardings || []).map((row: any) => ({
        id: String(row.id),
        clientName: row.client_name || '',
        clientType: row.client_type || 'Individual',
        idOrRegNo: row.id_or_reg_no || '',
        email: row.email || '',
        phone: row.phone || '',
        address: row.address || '',
        matterType: row.matter_type || '',
        assignedAdvocate: row.assigned_advocate || '',
        retainerFeeKES: Number(row.retainer_fee_kes || 0),
        status: row.status || 'Pending Review',
        submittedDate: row.submitted_date || new Date().toISOString().split('T')[0],
        notes: row.notes || undefined,
      }));

      const timeEntries = (rawTimeEntries || []).map((row: any) => ({
        id: String(row.id),
        matterId: row.matter_id || '',
        matterRef: row.matter_ref || '',
        advocateName: row.advocate_name || '',
        date: row.date || new Date().toISOString().split('T')[0],
        activityType: row.activity_type || 'Legal Research',
        description: row.description || '',
        durationMinutes: Number(row.duration_minutes || 0),
        billable: Boolean(row.billable),
        hourlyRateKES: Number(row.hourly_rate_kes || 0),
        totalFeeKES: Number(row.total_fee_kes || 0),
        billed: Boolean(row.billed),
      }));

      const leaveRequests = (rawLeaveRequests || []).map((row: any) => ({
        id: String(row.id),
        staffName: row.staff_name || '',
        role: row.role || 'Advocate',
        leaveType: row.leave_type || 'Annual Leave',
        startDate: row.start_date || new Date().toISOString().split('T')[0],
        endDate: row.end_date || new Date().toISOString().split('T')[0],
        daysRequested: Number(row.days_requested || 1),
        reason: row.reason || '',
        reliefStaff: row.relief_staff || '',
        status: row.status || 'Pending',
        requestedOn: row.requested_on || new Date().toISOString().split('T')[0],
        approvedBy: row.approved_by || undefined,
      }));

      const leaveBalances = (rawLeaveBalances || []).map((row: any) => ({
        staffName: row.staff_name || '',
        role: row.role || 'Advocate',
        annualTotal: Number(row.annual_total || 21),
        annualUsed: Number(row.annual_used || 0),
        sickTotal: Number(row.sick_total || 14),
        sickUsed: Number(row.sick_used || 0),
        cleTotal: Number(row.cle_total || 7),
        cleUsed: Number(row.cle_used || 0),
      }));

      const settingsRow = Array.isArray(rawChambersSettings) && rawChambersSettings.length > 0 ? rawChambersSettings[0] : null;
      const chambersSettings = settingsRow
        ? {
            firmName: settingsRow.firm_name || 'Muthoni Ahago Advocates',
            tagline: settingsRow.motto || 'Exceptional Legal Insight',
            logoUrl: settingsRow.customization?.logoUrl || null,
            lskFirmRegNo: settingsRow.lsk_registration_number || '',
            kraPin: settingsRow.kra_pin || '',
            physicalAddress: settingsRow.physical_address || '',
            postalAddress: settingsRow.postal_address || '',
            phone: settingsRow.official_phone || '',
            email: settingsRow.official_email || '',
            billingEmail: settingsRow.billing_email || '',
            website: settingsRow.website || '',
            managingPartner: settingsRow.senior_partner_name || '',
            bankDetails: {
              bankName: settingsRow.bank_name || '',
              accountName: settingsRow.bank_account_name || '',
              accountNumber: settingsRow.bank_account_number || '',
              branch: settingsRow.bank_branch || '',
              swiftCode: settingsRow.bank_swift_code || '',
              paybillNumber: settingsRow.mpesa_paybill_number || '',
            },
            displayPreferences: {
              defaultCurrency: settingsRow.default_currency || 'KES',
              dateFormat: settingsRow.customization?.dateFormat || 'DD/MM/YYYY',
            },
            customization: settingsRow.customization || undefined,
            lastSaved: settingsRow.updated_at || new Date().toISOString(),
          }
        : null;

      return res.json({
        success: true,
        matters: rawMatters !== null ? matters : null,
        clients: rawClients !== null ? clients : null,
        tasks: rawTasks !== null ? tasks : null,
        deadlines: rawDeadlines !== null ? deadlines : null,
        activities: rawActivities !== null ? activities : null,
        notifications: rawNotifications !== null ? notifications : null,
        feeNotes: canBilling && rawFeeNotes !== null ? feeNotes : null,
        payments: canBilling && rawPayments !== null ? payments : null,
        quotes: canBilling && rawQuotes !== null ? quotes : null,
        documents: rawDocuments !== null ? documents : null,
        folders: rawFolders !== null ? folders : null,
        drafts: rawDrafts !== null ? drafts : null,
        onboardings: rawOnboardings !== null ? onboardings : null,
        timeEntries: rawTimeEntries !== null ? timeEntries : null,
        leaveRequests: rawLeaveRequests !== null ? leaveRequests : null,
        leaveBalances: rawLeaveBalances !== null ? leaveBalances : null,
        chambersSettings,
        meta: {
          callerId: caller.id,
          callerEmail: caller.email,
          callerRole: caller.role,
          canViewAll,
          canBilling,
          rawCounts: {
            matters: rawMatters ? rawMatters.length : null,
            feeNotes: rawFeeNotes ? rawFeeNotes.length : null,
            payments: rawPayments ? rawPayments.length : null,
            clients: rawClients ? rawClients.length : null,
            tasks: rawTasks ? rawTasks.length : null,
          },
          tableErrors,
        },
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load workspace snapshot.' });
    }
  });
}
