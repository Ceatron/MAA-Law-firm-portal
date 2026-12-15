import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response, NextFunction } from 'express';
import { getServerSupabase } from './supabaseServer.ts';

const DATA_DIR = path.join(process.cwd(), 'data');
const STAFF_DB_FILE = path.join(DATA_DIR, 'chambers_staff.json');

// Session signing key: read from env or fall back to ephemeral in-memory random bytes
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32);
function getSigningSecret(): string | Buffer {
  return process.env.SESSION_SECRET || EPHEMERAL_SESSION_SECRET;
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
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  try {
    if (fs.existsSync(STAFF_DB_FILE)) {
      const raw = fs.readFileSync(STAFF_DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('[Server Staff] Failed reading staff store, initializing:', err);
  }
  const initial = buildDefaultStaff();
  saveServerStaffStore(initial);
  return initial;
}

function saveServerStaffStore(staffList: ServerStaffRecord[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${STAFF_DB_FILE}.tmp.${Date.now()}`;
  fs.writeFileSync(tmpFile, JSON.stringify(staffList, null, 2), 'utf-8');
  fs.renameSync(tmpFile, STAFF_DB_FILE);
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

function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf-8');
    const expectedBuf = Buffer.from(expectedSig, 'utf-8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
    if (!payload.sub || !payload.exp || payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

async function resolveAuthenticatedStaff(req: Request): Promise<ServerStaffRecord | null> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const roster = loadServerStaffStore();

  // 1. Check server-signed HMAC session token
  const verified = verifySessionToken(token);
  if (verified) {
    return (
      roster.find(
        (s) => s.id === verified.sub || normalizeEmail(s.email) === normalizeEmail(verified.email)
      ) || null
    );
  }

  // 2. Fallback: verify Supabase JWT if server Supabase client is configured
  const supabase = getServerSupabase();
  if (supabase) {
    try {
      const { data, error } = await supabase.auth.getUser(token);
      if (!error && data?.user?.email) {
        const userEmail = normalizeEmail(data.user.email);
        return roster.find((s) => normalizeEmail(s.email) === userEmail) || null;
      }
    } catch {
      return null;
    }
  }

  return null;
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

async function syncStaffToSupabase(record: ServerStaffRecord): Promise<void> {
  const supabase = getServerSupabase();
  if (!supabase) return;
  try {
    await supabase.from('staff_users').upsert(
      {
        id: record.id,
        name: record.name,
        title: record.title,
        lsk_roll_no: record.lskRollNo || null,
        avatar: record.avatar || null,
        email: normalizeEmail(record.email),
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
      },
      { onConflict: 'id' }
    );
  } catch (err) {
    console.warn('[Server Staff] Supabase staff_users sync skipped:', err);
  }
}

export function registerStaffAuthRoutes(app: Express): void {
  // Public directory profile metadata only (strictly stripped of password hashes & OTPs)
  app.get('/api/staff/roster', async (_req: Request, res: Response) => {
    try {
      const roster = loadServerStaffStore();
      const supabase = getServerSupabase();

      if (supabase) {
        try {
          const { data } = await supabase.from('staff_users').select('*');
          if (Array.isArray(data) && data.length > 0) {
            const byId = new Map(roster.map((r) => [r.id, r]));
            let changed = false;
            for (const row of data) {
              const email = normalizeEmail(row.email);
              if (!row.id || !email) continue;
              if (!byId.has(row.id)) {
                roster.push({
                  id: String(row.id),
                  name: row.name || '',
                  title: row.title || row.role || 'Advocate',
                  lskRollNo: row.lsk_roll_no || '',
                  avatar: row.avatar || '/avatars/african_lawyer.jpg',
                  email,
                  phone: row.phone || '+254 700 000 000',
                  practiceArea: row.practice_area || 'Commercial Law',
                  activeCasesCount: Number(row.active_cases_count || 0),
                  billableHoursThisMonth: Number(row.billable_hours_this_month || 0),
                  billingRatePerHour: Number(row.billing_rate_per_hour || 0),
                  role: row.role || 'Advocate',
                  status: row.status || 'Active',
                  joinedDate: row.joined_date || '2024-01-01',
                  isDeveloper: Boolean(row.is_developer),
                  isSystemAdmin: Boolean(row.is_system_admin),
                  permissions: row.permissions || {},
                  passwordHash: hashSecret('TemporaryPass2026!'),
                });
                changed = true;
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

  // Server-verified password / OTP login
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const { identifier, password } = req.body || {};
      if (typeof identifier !== 'string' || !identifier.trim()) {
        return res.status(400).json({ success: false, error: 'Email or username is required.' });
      }
      if (typeof password !== 'string' || !password.trim()) {
        return res.status(400).json({ success: false, error: 'Password is required.' });
      }

      const roster = loadServerStaffStore();
      const matched = findServerStaffByIdentifier(roster, identifier);

      if (!matched) {
        return res.status(401).json({
          success: false,
          code: 'STAFF_NOT_FOUND',
          error: 'No staff account matches that email or username.',
        });
      }

      if (matched.status === 'Suspended' || matched.status === 'Inactive') {
        return res.status(403).json({
          success: false,
          code: 'ACCOUNT_DISABLED',
          error: `Your account is currently ${matched.status}. Please contact the Managing Advocate or System Admin.`,
        });
      }

      const candidate = password.trim();
      const passwordMatches = verifySecretHash(candidate, matched.passwordHash);
      let otpMatches = false;

      if (!passwordMatches && matched.activeOtp?.codeHash && matched.activeOtp?.expiresAt) {
        const notExpired = new Date(matched.activeOtp.expiresAt).getTime() >= Date.now();
        if (notExpired && verifySecretHash(candidate, matched.activeOtp.codeHash)) {
          otpMatches = true;
          matched.activeOtp = undefined;
          saveServerStaffStore(roster);
        }
      }

      if (!passwordMatches && !otpMatches) {
        return res.status(401).json({
          success: false,
          code: 'INVALID_PASSWORD',
          error: 'Incorrect password. Please verify your password or use "Forgot password?".',
        });
      }

      const token = signSessionToken(matched);
      return res.json({
        success: true,
        token,
        advocate: sanitizeStaffProfile(matched),
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Authentication failed.' });
    }
  });

  // Admin / Managing Advocate creates or updates a staff member
  app.post('/api/staff/upsert', async (req: Request, res: Response) => {
    try {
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
        permissions: staff.permissions || existing?.permissions || {},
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
      await syncStaffToSupabase(updatedRecord);

      return res.json({ success: true, staff: sanitizeStaffProfile(updatedRecord) });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to save staff member.' });
    }
  });

  // Admin / Managing Advocate deletes a staff member
  app.delete('/api/staff/:id', async (req: Request, res: Response) => {
    try {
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
      const caller = await resolveAuthenticatedStaff(req);
      if (!caller) {
        return res.status(401).json({ success: false, error: 'Authentication required.' });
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

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to update password.' });
    }
  });
}
