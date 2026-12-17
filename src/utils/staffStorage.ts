import { Advocate, UserRole } from '../types';

export const SYS_ADMIN_ACCOUNT: Advocate = {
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
  password: 'password123',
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
};

export const INITIAL_STAFF_ROSTER: Advocate[] = [
  SYS_ADMIN_ACCOUNT,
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
    password: 'password123',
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
    password: 'password123',
    permissions: {
      canViewAllMatters: false,
      canManageStaff: false,
      canEditBilling: false,
      canViewFinancialInsights: false,
      canAccessTrustAudit: false,
      canViewReports: false,
      canExportReports: true,
    },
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
    password: 'password123',
    permissions: {
      canViewAllMatters: false,
      canManageStaff: false,
      canEditBilling: false,
      canViewFinancialInsights: false,
      canAccessTrustAudit: false,
      canViewReports: false,
      canExportReports: true,
    },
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
    password: 'password123',
    permissions: {
      canViewAllMatters: false,
      canManageStaff: false,
      canEditBilling: false,
      canViewFinancialInsights: false,
      canAccessTrustAudit: false,
      canViewReports: false,
      canExportReports: false,
    },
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
    password: 'password123',
    permissions: {
      canViewAllMatters: true,
      canManageStaff: false,
      canEditBilling: true, // Invoicing Role assigned (can generate & send fee notes)
      canViewFinancialInsights: false, // Detailed financial details belong to senior / Managing Advocate!
      canAccessTrustAudit: false,
      canViewReports: false,
      canExportReports: true,
    },
  },
];

const STAFF_STORAGE_KEY = 'muthoni_ahago_staff_roster_v15';

// Default African cartoon avatars mapping for standard accounts
const DEFAULT_CARTOON_AVATARS: Record<string, string> = {
  'dev-admin': '/avatars/african_lawyer.jpg',
  'adv-1': '/avatars/african_senior_partner_female.jpg',
  'adv-allan': '/avatars/african_consultant.jpg',
  'adv-moraa': '/avatars/african_female_lawyer.jpg',
  'staff-clerk-1': '/avatars/african_clerk.jpg',
  'staff-om-1': '/avatars/african_operations_mgr.jpg',
};

// Email normalization map to ensure official emails persist
const EMAIL_CANONICAL_MAP: Record<string, string> = {
  'dev-admin': 'eahago@gmail.com',
  'adv-1': 'muthoni@muthoniahagolaw.co.ke',
  'adv-allan': 'allan@muthoniahagolaw.co.ke',
  'adv-moraa': 'wendy@muthoniahagolaw.co.ke',
  'staff-clerk-1': 'irungu@muthoniahagolaw.co.ke',
  'staff-om-1': 'phylis@muthoniahagolaw.co.ke',
};

export const normalizeEmailValue = (email?: string | null): string => {
  return (email || '').trim().toLowerCase();
};

export const isValidEmailFormat = (email: string): boolean => {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
};

/**
 * Matches an advocate/staff member by email, ID, full name, title-less name,
 * email username/local-part, or unambiguous name token.
 */
export const findStaffByIdentifier = (roster: Advocate[], identifier: string): Advocate | undefined => {
  const clean = identifier.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!clean || !Array.isArray(roster) || roster.length === 0) return undefined;

  const isDeveloperKeyword = ['dev', 'admin', 'developer', 'sysadmin', 'eahago', 'eric'].includes(clean);
  if (isDeveloperKeyword) {
    const devMatch = roster.find(
      (a) => a.id === 'dev-admin' || Boolean(a.isDeveloper) || Boolean(a.isSystemAdmin)
    );
    if (devMatch) return devMatch;
  }

  // 1. Exact email match (case-insensitive, trimmed)
  const exactEmail = roster.find((a) => normalizeEmailValue(a.email) === clean);
  if (exactEmail) return exactEmail;

  // 2. Exact ID match
  const exactId = roster.find((a) => (a.id || '').trim().toLowerCase() === clean);
  if (exactId) return exactId;

  // 3. Exact name match (with or without leading "adv." / "adv " honorific)
  const stripHonorific = (val: string) =>
    val.toLowerCase().replace(/\./g, '').replace(/^adv\s+/, '').replace(/\s+/g, ' ').trim();
  const cleanStripped = stripHonorific(clean);

  const exactName = roster.find((a) => {
    const rawName = (a.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    return rawName === clean || stripHonorific(rawName) === cleanStripped;
  });
  if (exactName) return exactName;

  // 4. Exact email local-part match (when identifier has no '@')
  if (!clean.includes('@')) {
    const localPartMatches = roster.filter((a) => {
      const email = normalizeEmailValue(a.email);
      const localPart = email.split('@')[0] || '';
      return localPart === clean;
    });
    if (localPartMatches.length === 1) return localPartMatches[0];
  }

  // 5. Unique name word / token match (e.g. "costa", "kimathi", "moraa", "khasabuli", "adhiambo", "irungu")
  if (!clean.includes('@') && cleanStripped.length >= 3) {
    const tokenMatches = roster.filter((a) => {
      const words = stripHonorific(a.name || '').split(' ').filter(Boolean);
      return words.some((w) => w === cleanStripped || (cleanStripped.length >= 4 && w.startsWith(cleanStripped)));
    });
    if (tokenMatches.length === 1) return tokenMatches[0];
  }

  return undefined;
};

export const verifyStaffPasswordOrOtp = (
  staff: Advocate | undefined,
  inputPassword: string
): { valid: boolean; viaOtp?: boolean; reason?: string } => {
  if (!staff) return { valid: false, reason: 'Account not found' };
  const candidate = inputPassword.trim();
  if (!candidate) return { valid: false, reason: 'Password is required' };

  if (staff.password && candidate === staff.password.trim()) {
    return { valid: true };
  }

  // Fallback for seeded accounts that haven't had a password set yet
  if (!staff.password && candidate === 'password123') {
    return { valid: true };
  }

  // Check active unexpired 6-digit OTP issued by Managing Advocate / System Admin
  if (staff.activeOtp?.code && staff.activeOtp.expiresAt) {
    const notExpired = new Date(staff.activeOtp.expiresAt).getTime() >= Date.now();
    if (notExpired && candidate === staff.activeOtp.code.trim()) {
      return { valid: true, viaOtp: true };
    }
  }

  return { valid: false, reason: 'Incorrect password' };
};

export const isSysAdminUser = (adv: Advocate | null | undefined): boolean => {
  if (!adv) return false;
  return (
    adv.id === 'dev-admin' ||
    Boolean(adv.isDeveloper) ||
    adv.role === 'System Admin' ||
    normalizeEmailValue(adv.email) === 'eahago@gmail.com' ||
    adv.name?.trim().toLowerCase() === 'eric' ||
    adv.title?.toLowerCase().includes('sys admin') ||
    adv.title?.toLowerCase().includes('system administrator')
  );
};

export const loadStaffRoster = (): Advocate[] => {
  try {
    const saved = localStorage.getItem(STAFF_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        // Normalize missing canonical emails without overwriting explicitly updated staff emails
        const normalized: Advocate[] = parsed.map((m: Advocate): Advocate => {
          const cleanRollNo = (m.lskRollNo === 'SYS/ADM/001' || m.lskRollNo?.includes('SYS/ADM')) ? '' : (m.lskRollNo || '');
          const cleanAvatar =
            (!m.avatar || m.avatar.includes('images.unsplash.com') || (m.id === 'adv-1' && m.avatar === '/avatars/african_lawyer.jpg'))
              ? (DEFAULT_CARTOON_AVATARS[m.id] || '/avatars/african_lawyer.jpg')
              : m.avatar;
          const preservedEmail = normalizeEmailValue(m.email) || EMAIL_CANONICAL_MAP[m.id] || '';

          if (m.id === 'dev-admin' || normalizeEmailValue(m.email) === 'eahago@gmail.com') {
            return {
              ...m,
              name: m.name?.trim() || 'Eric',
              email: preservedEmail || 'eahago@gmail.com',
              avatar: cleanAvatar,
              role: 'System Admin' as UserRole,
              title: m.title || 'Sys Admin & Technical Lead',
              lskRollNo: '',
              isSystemAdmin: true,
              isDeveloper: true,
              password: m.password || 'password123',
            };
          }
          if (m.id === 'adv-1') {
            return {
              ...m,
              name: m.name?.trim() || 'Adv. Costa Kimathi',
              avatar: cleanAvatar,
              lskRollNo: cleanRollNo,
              isSystemAdmin: false,
              role: 'Managing Advocate',
              email: preservedEmail,
              password: m.password || 'password123',
            };
          }
          return {
            ...m,
            name: (m.name || '').trim(),
            avatar: cleanAvatar,
            lskRollNo: cleanRollNo,
            email: preservedEmail,
            password: m.password || 'password123',
          };
        });

        // Ensure dev-admin Eric exists in full auth roster
        if (!normalized.some((m: Advocate) => m.id === 'dev-admin' || normalizeEmailValue(m.email) === 'eahago@gmail.com')) {
          normalized.unshift(SYS_ADMIN_ACCOUNT);
        }

        return normalized;
      }
    }
  } catch (err) {
    console.error('Failed to load staff roster from storage:', err);
  }
  // Store and return initial roster
  saveStaffRoster(INITIAL_STAFF_ROSTER);
  return INITIAL_STAFF_ROSTER;
};

export const loadVisibleStaffRoster = (): Advocate[] => {
  const all = loadStaffRoster();
  return all.filter((s) => !isSysAdminUser(s));
};

export const saveStaffRoster = (roster: Advocate[]): void => {
  try {
    localStorage.setItem(STAFF_STORAGE_KEY, JSON.stringify(roster));
    window.dispatchEvent(new CustomEvent('chambers-staff-updated', { detail: roster }));
  } catch (err) {
    console.error('Failed to save staff roster to storage:', err);
  }
};

/**
 * Merges staff profiles fetched from Supabase staff_users or the central server
 * into the local roster while preserving locally stored credentials if remote omits them.
 */
export const mergeRemoteStaffRoster = (remoteStaff: Advocate[]): Advocate[] => {
  if (!Array.isArray(remoteStaff) || remoteStaff.length === 0) {
    return loadStaffRoster();
  }

  const localRoster = loadStaffRoster();
  const mergedMap = new Map<string, Advocate>();

  for (const local of localRoster) {
    mergedMap.set(local.id, local);
  }

  for (const remote of remoteStaff) {
    if (!remote || !remote.id) continue;
    const cleanEmail = normalizeEmailValue(remote.email);
    const existing =
      mergedMap.get(remote.id) ||
      Array.from(mergedMap.values()).find((x) => cleanEmail && normalizeEmailValue(x.email) === cleanEmail);

    if (existing) {
      mergedMap.set(existing.id, {
        ...existing,
        ...remote,
        id: existing.id,
        email: cleanEmail || existing.email,
        name: (remote.name || existing.name || '').trim(),
        password: remote.password || existing.password,
        activeOtp: remote.activeOtp || existing.activeOtp,
        permissions: {
          ...(existing.permissions || {}),
          ...(remote.permissions || {}),
        },
      });
    } else if (cleanEmail) {
      mergedMap.set(remote.id, {
        ...remote,
        email: cleanEmail,
        name: (remote.name || '').trim(),
        avatar: remote.avatar || '/avatars/african_lawyer.jpg',
        status: remote.status || 'Active',
      });
    }
  }

  const merged = Array.from(mergedMap.values());
  saveStaffRoster(merged);
  return merged;
};

export const addStaffMember = (
  staffData: Omit<Advocate, 'id'> & { id?: string }
): Advocate => {
  const currentRoster = loadStaffRoster();
  const id = staffData.id || `staff-${Date.now()}`;
  
  const defaultPermissions = {
    canViewAllMatters:
      staffData.role === 'System Admin' ||
      staffData.role === 'Managing Advocate' ||
      staffData.role === 'Office Manager',
    canManageStaff: staffData.role === 'System Admin' || staffData.role === 'Managing Advocate',
    canEditBilling:
      staffData.role === 'System Admin' ||
      staffData.role === 'Managing Advocate' ||
      staffData.role === 'Office Manager',
    canAccessTrustAudit: staffData.role === 'System Admin' || staffData.role === 'Managing Advocate',
    canViewReports: staffData.role === 'System Admin' || staffData.role === 'Managing Advocate',
    canExportReports: true,
  };

  const newMember: Advocate = {
    ...staffData,
    id,
    name: (staffData.name || '').trim(),
    email: normalizeEmailValue(staffData.email),
    avatar:
      staffData.avatar && !staffData.avatar.includes('images.unsplash.com')
        ? staffData.avatar
        : '/avatars/african_lawyer.jpg',
    activeCasesCount: staffData.activeCasesCount ?? 0,
    billableHoursThisMonth: staffData.billableHoursThisMonth ?? 0,
    billingRatePerHour: 0,
    status: staffData.status || 'Active',
    joinedDate: staffData.joinedDate || new Date().toISOString().split('T')[0],
    password: staffData.password || 'TemporaryPass2026!',
    permissions: staffData.permissions || defaultPermissions,
  };

  const updated = [newMember, ...currentRoster];
  saveStaffRoster(updated);
  return newMember;
};

export const updateStaffMember = (
  id: string,
  updates: Partial<Advocate>
): Advocate | null => {
  const currentRoster = loadStaffRoster();
  const index = currentRoster.findIndex((s) => s.id === id);
  if (index === -1) return null;

  const existing = currentRoster[index];
  const updatedMember: Advocate = {
    ...existing,
    ...updates,
    name: updates.name !== undefined ? updates.name.trim() : existing.name,
    email: updates.email !== undefined ? normalizeEmailValue(updates.email) : existing.email,
    permissions: {
      ...existing.permissions,
      ...(updates.permissions || {}),
    },
  };

  currentRoster[index] = updatedMember;
  saveStaffRoster(currentRoster);
  return updatedMember;
};

export const deleteStaffMember = (id: string): boolean => {
  const currentRoster = loadStaffRoster();
  // Prevent deleting primary dev-admin root account
  if (id === 'dev-admin') {
    return false;
  }
  const filtered = currentRoster.filter((s) => s.id !== id);
  if (filtered.length === currentRoster.length) return false;

  saveStaffRoster(filtered);
  return true;
};

export const resetStaffMemberPassword = (
  id: string,
  newPassword?: string
): { success: boolean; tempPassword?: string; staff?: Advocate } => {
  const currentRoster = loadStaffRoster();
  const member = currentRoster.find((s) => s.id === id);
  if (!member) return { success: false };

  const pass = newPassword || `Muthoni@${Math.floor(1000 + Math.random() * 9000)}`;
  member.password = pass;
  // Clear any existing active OTP
  member.activeOtp = undefined;
  saveStaffRoster(currentRoster);
  return { success: true, tempPassword: pass, staff: member };
};

export const generateStaffMemberOtp = (
  emailOrId: string
): { success: boolean; otp?: string; staff?: Advocate; message?: string } => {
  const currentRoster = loadStaffRoster();
  const member = findStaffByIdentifier(currentRoster, emailOrId);

  if (!member) {
    return { success: false, message: `No active account found for ${emailOrId}` };
  }

  // Generate 6-digit numeric OTP
  const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15 minutes validity

  member.activeOtp = {
    code: otpCode,
    expiresAt,
  };

  saveStaffRoster(currentRoster);
  return {
    success: true,
    otp: otpCode,
    staff: member,
    message: `Secure 6-digit OTP dispatched to ${member.email}`,
  };
};

export const verifyStaffMemberOtp = (
  emailOrId: string,
  otp: string
): { success: boolean; staff?: Advocate; message?: string } => {
  const currentRoster = loadStaffRoster();
  const member = findStaffByIdentifier(currentRoster, emailOrId);

  if (!member) {
    return { success: false, message: 'User profile not found.' };
  }

  if (!member.activeOtp || !member.activeOtp.code) {
    return { success: false, message: 'No active OTP requested. Please request a new code.' };
  }

  const isExpired = new Date(member.activeOtp.expiresAt).getTime() < Date.now();
  if (isExpired) {
    return { success: false, message: 'OTP has expired. Please request a fresh code.' };
  }

  if (member.activeOtp.code !== otp.trim()) {
    return { success: false, message: 'Invalid OTP entered. Please check your email and try again.' };
  }

  // Valid OTP - consume it
  member.activeOtp = undefined;
  saveStaffRoster(currentRoster);

  return { success: true, staff: member, message: 'Verification successful.' };
};

export const updateStaffPasswordDirectly = (
  emailOrUsername: string,
  newPassword: string
): { success: boolean; staff?: Advocate; message?: string } => {
  const currentRoster = loadStaffRoster();
  const member = findStaffByIdentifier(currentRoster, emailOrUsername);

  if (!member) {
    return { success: false, message: `No registered account found for "${emailOrUsername}".` };
  }

  member.password = newPassword.trim();
  member.activeOtp = undefined;
  saveStaffRoster(currentRoster);
  return {
    success: true,
    staff: member,
    message: `Password successfully updated for ${member.name} (${member.email}).`,
  };
};

export interface PasswordResetEmailPayload {
  recipientEmail: string;
  recipientName: string;
  newPassword: string;
  subject: string;
  bodyText: string;
  sentAt: string;
}

export const generateSecurePassword = (): string => {
  const prefixes = ['Muthoni', 'Advocate', 'Chambers', 'Legal', 'Lex'];
  const symbols = ['!', '@', '#', '$'];
  const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
  const num = Math.floor(1000 + Math.random() * 9000);
  const sym = symbols[Math.floor(Math.random() * symbols.length)];
  return `${prefix}@${num}${sym}`;
};

export const requestPasswordResetByEmail = (
  emailOrUsername: string
): { success: boolean; staff?: Advocate; newPassword?: string; emailPayload?: PasswordResetEmailPayload; message?: string } => {
  const currentRoster = loadStaffRoster();
  const member = findStaffByIdentifier(currentRoster, emailOrUsername);

  if (!member) {
    return {
      success: false,
      message: `No active staff or advocate account registered for "${emailOrUsername}".`,
    };
  }

  const newPass = generateSecurePassword();
  member.password = newPass;
  member.activeOtp = undefined;
  saveStaffRoster(currentRoster);

  const sentAt = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short', year: 'numeric' });

  const emailPayload: PasswordResetEmailPayload = {
    recipientEmail: member.email,
    recipientName: member.name,
    newPassword: newPass,
    subject: `Password Reset - Muthoni Ahago Advocates Portal Credentials`,
    bodyText: `Dear ${member.name},\n\nYour portal login password has been reset per your request.\n\nYour New Temporary Password: ${newPass}\n\nPlease return to the sign-in portal and log in using your work email (${member.email}) and this new password.\n\nBest regards,\nMuthoni Ahago Advocates Security & System Administration`,
    sentAt,
  };

  return {
    success: true,
    staff: member,
    newPassword: newPass,
    emailPayload,
    message: `A new secure password has been generated and dispatched to ${member.email}.`,
  };
};

export const resetStaffToDefaults = (): Advocate[] => {
  saveStaffRoster(INITIAL_STAFF_ROSTER);
  return INITIAL_STAFF_ROSTER;
};
