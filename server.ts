import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import {
  MEDEX_BASE_URL,
  type MedexBrandFetchResult,
  defaultMedexFetchHtml,
  parseMedexBrandDetailHtml,
  searchMedexLiveUsingFetcher,
} from './src/utils/medexEngine.ts';

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const DB_FILE_PATH = path.resolve(process.cwd(), 'pharmacy-persistent-db.json');
const DB_BACKUP_FILE_PATH = path.resolve(process.cwd(), '.pharmacy-persistent-db.backup.json');
const SNAPSHOTS_FILE_PATH = path.resolve(process.cwd(), '.pharmacy-snapshots.json');

// Ephemeral fallback ensures no hardcoded JWT secret exists in source code or .env.example
const JWT_SECRET = (process.env.JWT_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
const JWT_TTL_SECONDS = 7 * 24 * 60 * 60;

function timingSafeEqualStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(String(a)).digest();
  const digestB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function hashPasswordScrypt(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPasswordScrypt(plainPassword: string, storedHash?: string): boolean {
  if (!plainPassword || !storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = crypto.scryptSync(plainPassword, salt, 64);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

interface AuthTokenPayload {
  uid: string;
  shopId: string;
  staffId?: string;
  email: string;
  phone: string;
  displayName: string;
  shopName: string;
  operatorRole: string;
  isPlatformAdmin?: boolean;
  iat: number;
  exp: number;
}

function signSessionJwt(payload: Omit<AuthTokenPayload, 'iat' | 'exp'>): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: AuthTokenPayload = {
    ...payload,
    iat: nowSec,
    exp: nowSec + JWT_TTL_SECONDS,
  };
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadB64 = base64UrlEncode(JSON.stringify(fullPayload));
  const data = `${headerB64}.${payloadB64}`;
  const sig = base64UrlEncode(crypto.createHmac('sha256', JWT_SECRET).update(data).digest());
  return `${data}.${sig}`;
}

function verifySessionJwt(token: string): AuthTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  const data = `${headerB64}.${payloadB64}`;
  const expectedSig = base64UrlEncode(crypto.createHmac('sha256', JWT_SECRET).update(data).digest());
  if (!timingSafeEqualStrings(sigB64, expectedSig)) return null;
  try {
    const parsed = JSON.parse(base64UrlDecode(payloadB64)) as AuthTokenPayload;
    if (!parsed || typeof parsed !== 'object' || !parsed.uid || !parsed.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  authUser?: AuthTokenPayload;
}

function requireServerAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = String(req.headers.authorization || '').trim();
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  const payload = verifySessionJwt(token);
  if (!payload) {
    res.status(401).json({
      ok: false,
      error: 'অননুমোদিত অ্যাক্সেস! অনুগ্রহ করে পুনরায় লগইন করুন।',
    });
    return;
  }
  req.authUser = payload;
  next();
}

function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, number[]>();
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const key = req.authUser?.uid || req.ip || 'unknown';
    const now = Date.now();
    const recent = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      res.status(429).json({
        ok: false,
        error: 'অনুগ্রহ করে কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন (Rate limit reached)।',
      });
      return;
    }
    recent.push(now);
    buckets.set(key, recent);
    if (buckets.size > 2000) {
      for (const [k, list] of buckets.entries()) {
        if (list.every((ts) => now - ts >= windowMs)) buckets.delete(k);
      }
    }
    next();
  };
}

function scopeRecordsByShop<T extends Record<string, any>>(items: T[], authUser?: AuthTokenPayload): T[] {
  if (!Array.isArray(items)) return [];
  if (isStrictSuperAdminSession(authUser)) return items;
  const shopId = authUser?.shopId || 'shop_iqbal_pharmacy';
  return items.filter((item) => !item?.shopId || item.shopId === shopId);
}

function sanitizePublicUser(u: any): Record<string, any> {
  if (!u || typeof u !== 'object') return {};
  const { password: _p, passwordHash: _ph, ...rest } = u;
  return {
    ...rest,
    hasPassword: Boolean(_ph || u.hasPassword),
  };
}

function sanitizeRegistration(r: any): Record<string, any> {
  if (!r || typeof r !== 'object') return {};
  const { password: _p, passwordHash: _ph, ...rest } = r;
  return rest;
}

function sanitizeStaffMember(s: any): Record<string, any> {
  if (!s || typeof s !== 'object') return s;
  const { password: _p, passwordHash: _ph, ...rest } = s;
  return {
    ...rest,
    hasPassword: Boolean(_ph || s.hasPassword || _p),
  };
}

function getCanonicalId(rawId: unknown): string {
  if (!rawId || typeof rawId !== 'string') return String(rawId || '');
  const stripped = rawId
    .trim()
    .replace(/^(?:shop_[a-zA-Z0-9_-]+?_)+(?=(?:inv|cust|tx|staff|watch|alert|cmed|med|custom)[_-])/, '');
  return stripped.replace(
    /^(inv-[a-z0-9-]+|cust-\d+|tx-(?:sale|pur|due)-\d+|staff-[a-z0-9-]+|watch-[a-z0-9-]+|alert-demo-\d+)(?:_[a-zA-Z0-9_-]{6})+$/,
    '$1'
  );
}

function isMandatoryOwnerServer(st: any): boolean {
  if (!st || typeof st !== 'object') return false;
  if (st.isMandatoryOwner) return true;
  if (st.id === 'staff-owner-1' || st.id === 'staff_owner_default') return true;
  const digits = String(st.phone || '').replace(/[^0-9]/g, '');
  if (digits.endsWith('01812358839') || digits.endsWith('1812358839')) return true;
  const email = String(st.email || '').toLowerCase();
  return (
    email === 'iqbalmahmud498@gmail.com' ||
    email === '01812358839@iqbalpharmacy.bd' ||
    email === 'mhakbor2001@gmail.com'
  );
}

function deduplicateStaffArray(staffList: any[]): any[] {
  if (!Array.isArray(staffList)) return [];
  const byIdentity = new Map<string, any>();
  for (const raw of staffList) {
    if (!raw || !raw.id) continue;
    const canonId = getCanonicalId(raw.id);
    const isMand = isMandatoryOwnerServer({ ...raw, id: canonId });
    const shopPrefix = raw.shopId || 'shop_iqbal_pharmacy';
    const digits = String(raw.phone || '').replace(/[^0-9]/g, '');
    const normPhone = digits.length >= 10 ? digits.slice(-10) : digits;
    const email = String(raw.email || '').trim().toLowerCase();
    const idKey = isMand
      ? `${shopPrefix}::__MANDATORY_OWNER__`
      : normPhone.length >= 6
      ? `${shopPrefix}::phone:${normPhone}`
      : email
      ? `${shopPrefix}::email:${email}`
      : `${shopPrefix}::id:${canonId}`;

    const norm = {
      ...raw,
      id: isMand && shopPrefix === 'shop_iqbal_pharmacy' ? 'staff-owner-1' : canonId,
      isMandatoryOwner: isMand,
      roleTitle: isMand ? 'owner' : raw.roleTitle === 'owner' ? 'sub_owner' : raw.roleTitle,
      name: isMand ? 'Owner' : raw.name,
    };

    const existing = byIdentity.get(idKey);
    const cleanedNorm = sanitizeStaffMember(norm);
    if (!existing) {
      byIdentity.set(idKey, cleanedNorm);
    } else {
      const nTs = typeof norm.updatedAtMs === 'number' ? norm.updatedAtMs : 0;
      const eTs = typeof existing.updatedAtMs === 'number' ? existing.updatedAtMs : 0;
      if (nTs >= eTs) {
        byIdentity.set(idKey, {
          ...cleanedNorm,
          phone: norm.phone || existing.phone,
          email: norm.email || existing.email,
          hasPassword: Boolean(cleanedNorm.hasPassword || existing.hasPassword),
        });
      }
    }
  }
  return Array.from(byIdentity.values());
}

function isSuperAdminServerIdent(ident: string): boolean {
  const clean = String(ident || '').trim().toLowerCase();
  const digits = clean.replace(/[^0-9]/g, '');
  return (
    clean === 'mhakbor2001@gmail.com' ||
    clean === 'iqbalmahmud498@gmail.com' ||
    digits.endsWith('01629845006') ||
    digits.endsWith('1629845006') ||
    digits.endsWith('01812358839') ||
    digits.endsWith('1812358839') ||
    digits.endsWith('01822487909') ||
    digits.endsWith('1822487909') ||
    clean === 'owner' ||
    ident.trim() === 'মালিক'
  );
}

function isStrictSuperAdminSession(authUser?: AuthTokenPayload | null): boolean {
  if (!authUser) return false;
  if (authUser.isPlatformAdmin) return true;
  const email = (authUser.email || '').trim().toLowerCase();
  const digits = (authUser.phone || '').replace(/[^0-9]/g, '');
  return email === 'mhakbor2001@gmail.com' || digits.endsWith('01629845006') || digits.endsWith('1629845006');
}

interface PersistentDbRecord {
  updatedAtMs?: number;
  serverRevision?: number;
  state?: Record<string, any>;
  registeredUsers?: any[];
  shopRegistrations?: any[];
  auditLogs?: any[];
  cashClosings?: any[];
  deliveryOrders?: any[];
  appointments?: any[];
  prescriptions?: any[];
}

function migrateLegacyPasswordsInRecord(record: PersistentDbRecord): { record: PersistentDbRecord; migrated: boolean } {
  let migrated = false;
  const users: any[] = Array.isArray(record.registeredUsers) ? [...record.registeredUsers] : [];
  const regs: any[] = Array.isArray(record.shopRegistrations) ? [...record.shopRegistrations] : [];

  for (let i = 0; i < users.length; i++) {
    const u = users[i];
    if (!u || typeof u !== 'object') continue;
    if (typeof u.password === 'string' && u.password.trim()) {
      if (!u.passwordHash) {
        u.passwordHash = hashPasswordScrypt(u.password.trim());
      }
      delete u.password;
      migrated = true;
    }
  }

  for (let i = 0; i < regs.length; i++) {
    const r = regs[i];
    if (!r || typeof r !== 'object') continue;
    if ('password' in r || 'passwordHash' in r) {
      delete r.password;
      delete r.passwordHash;
      migrated = true;
    }
  }

  if (record.state && Array.isArray(record.state.staffList)) {
    for (let i = 0; i < record.state.staffList.length; i++) {
      const s = record.state.staffList[i];
      if (!s || typeof s !== 'object') continue;
      if (typeof s.password === 'string' && s.password.trim()) {
        const sDigits = String(s.phone || '').replace(/[^0-9]/g, '');
        const sEmail = String(s.email || '').trim().toLowerCase();
        const existingUser = users.find((u) => {
          const uDigits = String(u.phone || '').replace(/[^0-9]/g, '');
          return (
            (sDigits.length >= 6 && (uDigits === sDigits || uDigits.endsWith(sDigits.slice(-10)))) ||
            (sEmail && String(u.email || '').toLowerCase() === sEmail)
          );
        });
        if (!existingUser) {
          users.push({
            id: getCanonicalId(s.id),
            shopId: s.shopId || 'shop_iqbal_pharmacy',
            staffId: getCanonicalId(s.id),
            ownerId: s.ownerId || 'shop_owner_default',
            phone: s.phone || '',
            phoneDigits: sDigits,
            email: sEmail,
            passwordHash: hashPasswordScrypt(s.password.trim()),
            name: s.name || 'Staff',
            ownerName: s.name || 'Staff',
            shopName: record.state?.shopProfile?.shopName || 'ইকবাল ফার্মেসী',
            role: s.roleTitle === 'owner' ? 'owner' : (s.roleTitle || 'staff'),
            roleTitle: s.roleTitle || 'staff',
            status: 'approved',
            isApproved: true,
            updatedAtMs: s.updatedAtMs || Date.now(),
          });
        } else if (!existingUser.passwordHash) {
          existingUser.passwordHash = hashPasswordScrypt(s.password.trim());
        }
        delete s.password;
        delete s.passwordHash;
        s.hasPassword = true;
        migrated = true;
      }
    }
  }

  record.registeredUsers = users;
  record.shopRegistrations = regs;
  return { record, migrated };
}

function readPersistentDb(): PersistentDbRecord | null {
  for (const filePath of [DB_FILE_PATH, DB_BACKUP_FILE_PATH]) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        if (raw && raw.trim()) {
          const parsed = JSON.parse(raw) as PersistentDbRecord;
          if (parsed && typeof parsed === 'object' && (parsed.state || parsed.registeredUsers || parsed.shopRegistrations)) {
            const { record, migrated } = migrateLegacyPasswordsInRecord(parsed);
            if (migrated) {
              writePersistentDb(record);
            }
            return record;
          }
        }
      }
    } catch (err) {
      console.warn(`Warning reading ${filePath}:`, err);
    }
  }
  return null;
}

function writePersistentDb(payload: unknown): boolean {
  try {
    const serialized = JSON.stringify(payload, null, 2);
    const tempPath = `${DB_FILE_PATH}.tmp`;
    fs.writeFileSync(tempPath, serialized, 'utf-8');
    fs.renameSync(tempPath, DB_FILE_PATH);
    try {
      fs.writeFileSync(DB_BACKUP_FILE_PATH, serialized, 'utf-8');
    } catch (backupErr) {
      console.warn('Warning writing DB backup file:', backupErr);
    }
    return true;
  } catch (err) {
    console.error('Error writing persistent DB:', err);
    return false;
  }
}

function readSnapshotsStore(): any[] {
  try {
    if (fs.existsSync(SNAPSHOTS_FILE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(SNAPSHOTS_FILE_PATH, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.warn('Warning reading snapshots store:', err);
  }
  return [];
}

function saveAutoSnapshot(state: Record<string, any>, reason: string): void {
  try {
    const existing = readSnapshotsStore();
    const last = existing[0];
    const nowMs = Date.now();
    // Avoid spamming snapshots more than once every 3 minutes unless explicit/critical
    if (last && reason === 'auto_sync' && nowMs - (last.createdAtMs || 0) < 3 * 60 * 1000) {
      return;
    }
    const entry = {
      id: `snap_${nowMs}`,
      createdAtMs: nowMs,
      reason,
      inventoryCount: Array.isArray(state.inventory) ? state.inventory.length : 0,
      transactionsCount: Array.isArray(state.transactions) ? state.transactions.length : 0,
      customersCount: Array.isArray(state.customers) ? state.customers.length : 0,
      state,
    };
    const next = [entry, ...existing].slice(0, 12);
    fs.writeFileSync(SNAPSHOTS_FILE_PATH, JSON.stringify(next), 'utf-8');
  } catch (err) {
    console.warn('Warning saving auto snapshot:', err);
  }
}

function appendServerAuditLog(record: PersistentDbRecord, entry: Record<string, any>): void {
  const logs = Array.isArray(record.auditLogs) ? [...record.auditLogs] : [];
  logs.unshift({
    id: entry.id || `audit_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`,
    timestampMs: entry.timestampMs || Date.now(),
    dateStr: entry.dateStr || new Date().toISOString().slice(0, 10),
    ...entry,
  });
  record.auditLogs = logs.slice(0, 500);
}

function mergeEntityArray(
  serverList: any[],
  incomingList: any[],
  deletedSet: Set<string>,
  options: { isInventory?: boolean } = {}
): any[] {
  const isInventory = Boolean(options.isInventory);
  const byId = new Map<string, any>();

  const canDelete = (id: string) => {
    if (isInventory && String(id).startsWith('inv-seed-')) return false;
    return true;
  };

  if (Array.isArray(serverList)) {
    for (const item of serverList) {
      if (!item || !item.id) continue;
      const canonId = getCanonicalId(item.id);
      if (canDelete(canonId) && (deletedSet.has(item.id) || deletedSet.has(canonId))) {
        continue;
      }
      byId.set(canonId, { ...item, id: canonId });
    }
  }

  if (Array.isArray(incomingList)) {
    for (const item of incomingList) {
      if (!item || !item.id) continue;
      const canonId = getCanonicalId(item.id);
      if (canDelete(canonId) && (deletedSet.has(item.id) || deletedSet.has(canonId))) {
        continue;
      }
      const existing = byId.get(canonId);
      const inTs = typeof item.updatedAtMs === 'number' ? item.updatedAtMs : 0;
      const exTs = existing && typeof existing.updatedAtMs === 'number' ? existing.updatedAtMs : 0;

      if (!existing || inTs >= exTs) {
        byId.set(canonId, { ...item, id: canonId });
      }
    }
  }

  return Array.from(byId.values());
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  const loginRateLimiter = createRateLimiter(25, 60 * 1000);
  const aiRateLimiter = createRateLimiter(15, 60 * 1000);
  const deliveryOrderRateLimiter = createRateLimiter(15, 60 * 1000);

  // CORS Middleware: Allow all cross-origin requests from any client domain (including Cloudflare Pages, mobile browsers, etc.)
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  // Cloud Run and container health check probes
  app.get(['/health', '/api/health', '/_health'], (_req, res) => {
    res.status(200).json({ status: 'ok', uptime: process.uptime(), timestamp: Date.now() });
  });

  // Multi-Device Cloud Auth: Check if first-run admin setup is required
  app.get('/api/auth/bootstrap-status', (_req, res) => {
    const record = readPersistentDb() || {};
    const users = Array.isArray(record.registeredUsers) ? record.registeredUsers : [];
    const hasOwnerAccount = users.some(
      (u) => (u.role === 'owner' || u.roleTitle === 'owner') && Boolean(u.passwordHash)
    );
    const envPasscodeConfigured = Boolean((process.env.ADMIN_PASSCODE || '').trim());
    res.json({
      ok: true,
      needsBootstrap: !hasOwnerAccount && !envPasscodeConfigured,
      hasOwnerAccount,
      envPasscodeConfigured,
    });
  });

  // First-Run Admin Claim Setup (locks permanently once any owner passwordHash exists)
  app.post('/api/auth/bootstrap-admin', (req, res) => {
    try {
      const record: PersistentDbRecord = readPersistentDb() || { updatedAtMs: Date.now(), state: {} };
      const users: any[] = Array.isArray(record.registeredUsers) ? [...record.registeredUsers] : [];
      const hasOwnerAccount = users.some(
        (u) => (u.role === 'owner' || u.roleTitle === 'owner') && Boolean(u.passwordHash)
      );
      if (hasOwnerAccount) {
        res.status(409).json({
          ok: false,
          error: 'অ্যাডমিন একাউন্ট ইতিমধ্যেই সেটআপ করা আছে। দয়া করে লগইন করুন।',
        });
        return;
      }

      const { phone, email, password, name, shopName } = req.body || {};
      const cleanPhone = String(phone || '01812-358839').trim();
      const cleanDigits = cleanPhone.replace(/[^0-9]/g, '');
      const cleanEmail = String(email || 'iqbalmahmud498@gmail.com').trim().toLowerCase();
      const cleanPass = String(password || '').trim();
      const cleanName = String(name || 'ইকবাল মাহমুদ (Owner)').trim();
      const cleanShop = String(shopName || 'ইকবাল ফার্মেসী').trim();

      if (cleanPass.length < 6) {
        res.status(400).json({ ok: false, error: 'অ্যাডমিন পাসওয়ার্ড নূন্যতম ৬ অক্ষরের হতে হবে!' });
        return;
      }

      const nowMs = Date.now();
      const ownerRecord = {
        id: 'staff-owner-1',
        shopId: 'shop_iqbal_pharmacy',
        staffId: 'staff-owner-1',
        ownerId: 'shop_owner_default',
        phone: cleanPhone,
        phoneDigits: cleanDigits,
        email: cleanEmail,
        passwordHash: hashPasswordScrypt(cleanPass),
        name: cleanName,
        ownerName: cleanName,
        shopName: cleanShop,
        role: 'owner',
        roleTitle: 'owner',
        isMandatoryOwner: true,
        status: 'approved',
        isApproved: true,
        updatedAtMs: nowMs,
      };
      users.push(ownerRecord);
      record.registeredUsers = users;
      record.updatedAtMs = nowMs;
      appendServerAuditLog(record, {
        actorName: cleanName,
        actorRole: 'owner',
        actionType: 'auth_register',
        targetId: ownerRecord.id,
        targetLabel: cleanPhone || cleanEmail,
        summary: 'প্রথমবার অ্যাডমিন ওনার একাউন্ট সেটআপ সম্পন্ন হয়েছে',
        dateStr: new Date(nowMs).toISOString().slice(0, 10),
      });
      writePersistentDb(record);

      const isAdmin = isSuperAdminServerIdent(cleanEmail) || isSuperAdminServerIdent(cleanPhone);
      const token = signSessionJwt({
        uid: ownerRecord.ownerId,
        shopId: ownerRecord.shopId,
        staffId: ownerRecord.staffId,
        email: ownerRecord.email,
        phone: ownerRecord.phone,
        displayName: ownerRecord.name,
        shopName: ownerRecord.shopName,
        operatorRole: 'owner',
        isPlatformAdmin: isAdmin,
      });

      res.json({
        ok: true,
        token,
        user: {
          ...sanitizePublicUser(ownerRecord),
          uid: ownerRecord.ownerId,
          displayName: ownerRecord.name,
          operatorRole: 'owner',
          loggedInAt: nowMs,
        },
      });
    } catch (e) {
      console.error('Error in /api/auth/bootstrap-admin:', e);
      res.status(500).json({ ok: false, error: 'Failed to bootstrap admin account' });
    }
  });

  // Multi-Device Cloud Auth: Get sanitized registered users & staff (no passwords/hashes exposed)
  app.get('/api/auth/users', requireServerAuth, (req: AuthedRequest, res) => {
    const record = readPersistentDb() || {};
    const regUsers = Array.isArray(record.registeredUsers) ? record.registeredUsers : [];
    const filtered = isStrictSuperAdminSession(req.authUser)
      ? regUsers
      : regUsers.filter((u) => !u.shopId || u.shopId === req.authUser?.shopId);
    res.json({ ok: true, users: filtered.map(sanitizePublicUser) });
  });

  // Multi-Device Cloud Auth: Register new owner or staff account (requires authenticated operator)
  app.post('/api/auth/register', requireServerAuth, (req: AuthedRequest, res) => {
    try {
      const { phone, email, password, name, shopName, role, shopId } = req.body || {};
      const cleanPhone = String(phone || '').trim();
      const cleanPass = String(password || '').trim();
      const cleanName = String(name || '').trim() || 'মালিক (Owner)';
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanShop = String(shopName || '').trim() || 'ইকবাল ফার্মেসী';
      const cleanDigits = cleanPhone.replace(/[^0-9]/g, '');
      const requestedRole = String(role || 'staff').trim();

      if (requestedRole === 'owner' && !isStrictSuperAdminSession(req.authUser)) {
        res.status(403).json({
          ok: false,
          error: 'নতুন শপ Owner একাউন্ট শুধুমাত্র প্ল্যাটফর্ম অ্যাডমিন তৈরি করতে পারবেন।',
        });
        return;
      }

      const record: PersistentDbRecord = readPersistentDb() || { updatedAtMs: Date.now(), state: {} };
      const users: any[] = Array.isArray(record.registeredUsers) ? [...record.registeredUsers] : [];
      const regs: any[] = Array.isArray(record.shopRegistrations) ? [...record.shopRegistrations] : [];
      const bd11 = cleanDigits.length >= 10 ? '0' + cleanDigits.slice(-10) : cleanDigits;
      const autoId =
        requestedRole === 'owner'
          ? (cleanDigits.length >= 6 ? `staff_owner_${bd11}` : `staff_owner_${cleanEmail.replace(/[^a-zA-Z0-9_-]/g, '_')}`)
          : (cleanDigits.length >= 6 ? `staff_${bd11}` : `staff_${cleanEmail.replace(/[^a-zA-Z0-9_-]/g, '_')}`);
      const cleanShopId =
        typeof shopId === 'string' && shopId.trim()
          ? shopId.trim()
          : req.authUser?.shopId || (cleanDigits.length >= 6 ? `shop_${bd11}` : 'shop_iqbal_pharmacy');

      const existingIdx = users.findIndex((u) => {
        const uDigits = String(u.phone || '').replace(/[^0-9]/g, '');
        return (
          (cleanDigits.length >= 6 && (uDigits === cleanDigits || (cleanDigits.length >= 10 && uDigits.endsWith(cleanDigits.slice(-10))))) ||
          (cleanEmail && u.email && String(u.email).toLowerCase() === cleanEmail)
        );
      });
      const existingUser = existingIdx >= 0 ? users[existingIdx] : null;

      if (!cleanPass && !existingUser?.passwordHash) {
        res.status(400).json({ ok: false, error: 'পাসওয়ার্ড নূন্যতম ৬ অক্ষরের হতে হবে!' });
        return;
      }
      if (cleanPass && cleanPass.length < 6) {
        res.status(400).json({ ok: false, error: 'পাসওয়ার্ড নূন্যতম ৬ অক্ষরের হতে হবে!' });
        return;
      }

      const isMasterAccount = isSuperAdminServerIdent(cleanEmail) || isSuperAdminServerIdent(cleanPhone);
      const existingReg = regs.find((r) => {
        const rDigits = String(r.phone || '').replace(/[^0-9]/g, '');
        return (
          (cleanDigits.length >= 6 && (rDigits === cleanDigits || (cleanDigits.length >= 10 && rDigits.endsWith(cleanDigits.slice(-10))))) ||
          (cleanEmail && r.email && String(r.email).toLowerCase() === cleanEmail) ||
          (cleanShopId && r.shopId === cleanShopId)
        );
      });

      const resolvedStatus = isMasterAccount
        ? 'approved'
        : requestedRole !== 'owner'
        ? 'approved'
        : existingReg?.status || existingUser?.status || 'approved';
      const resolvedApproved = resolvedStatus === 'approved';
      const nowMs = Date.now();

      const newRecord = {
        id: existingUser?.id || autoId,
        shopId: cleanShopId,
        staffId: existingUser?.staffId || autoId,
        ownerId: existingUser?.ownerId || `shop_owner_${bd11 || autoId}`,
        phone: cleanPhone,
        phoneDigits: cleanDigits,
        email: cleanEmail,
        passwordHash: cleanPass ? hashPasswordScrypt(cleanPass) : existingUser?.passwordHash,
        name: cleanName,
        ownerName: cleanName,
        shopName: cleanShop,
        role: requestedRole,
        roleTitle: requestedRole,
        status: resolvedStatus,
        isApproved: resolvedApproved,
        updatedAtMs: nowMs,
      };

      if (existingIdx >= 0) {
        users[existingIdx] = { ...users[existingIdx], ...newRecord };
      } else {
        users.push(newRecord);
      }

      if (requestedRole === 'owner' && !isMasterAccount) {
        const regId = existingReg?.id || `shop_reg_${cleanDigits || nowMs}`;
        const regEntry = {
          id: regId,
          shopId: cleanShopId,
          shopName: cleanShop,
          ownerName: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
          address: '',
          status: resolvedStatus,
          isApproved: resolvedApproved,
          registeredAtMs: existingReg?.registeredAtMs || nowMs,
          updatedAtMs: nowMs,
        };
        const regIdx = regs.findIndex((r) => r.id === regId);
        if (regIdx >= 0) {
          regs[regIdx] = { ...regs[regIdx], ...regEntry };
        } else {
          regs.unshift(regEntry);
        }
      }

      record.registeredUsers = users;
      record.shopRegistrations = regs;
      record.updatedAtMs = nowMs;
      appendServerAuditLog(record, {
        shopId: cleanShopId,
        actorName: req.authUser?.displayName || 'Admin',
        actorRole: req.authUser?.operatorRole || 'owner',
        actionType: 'auth_register',
        targetId: newRecord.id,
        targetLabel: cleanPhone || cleanEmail,
        summary: `${cleanName} (${requestedRole}) একাউন্ট তৈরি/হালনাগাদ করা হয়েছে`,
        dateStr: new Date(nowMs).toISOString().slice(0, 10),
      });
      writePersistentDb(record);

      res.json({ ok: true, user: sanitizePublicUser(newRecord) });
    } catch (e) {
      console.error('Error in /api/auth/register:', e);
      res.status(500).json({ ok: false, error: 'Failed to register account' });
    }
  });

  // Shop Registration Approval Management (Platform Admin)
  app.get('/api/shop-registrations', requireServerAuth, (req: AuthedRequest, res) => {
    const record = readPersistentDb() || {};
    const regs = Array.isArray(record.shopRegistrations) ? record.shopRegistrations : [];
    const visibleRegs = isStrictSuperAdminSession(req.authUser)
      ? regs
      : regs.filter((r) => r.shopId === req.authUser?.shopId);
    res.json({ ok: true, registrations: visibleRegs.map(sanitizeRegistration) });
  });

  app.post('/api/shop-registrations', requireServerAuth, (req: AuthedRequest, res) => {
    try {
      if (!isStrictSuperAdminSession(req.authUser)) {
        res.status(403).json({ ok: false, error: 'শুধুমাত্র প্ল্যাটফর্ম অ্যাডমিন এই অপারেশন করতে পারবেন।' });
        return;
      }
      const reg = req.body?.registration || req.body || {};
      if (!reg || (!reg.phone && !reg.email && !reg.id)) {
        res.status(400).json({ ok: false, error: 'Invalid shop registration payload' });
        return;
      }
      const record: PersistentDbRecord = readPersistentDb() || { updatedAtMs: Date.now(), state: {} };
      const regs: any[] = Array.isArray(record.shopRegistrations) ? [...record.shopRegistrations] : [];
      const cleanDigits = String(reg.phone || '').replace(/[^0-9]/g, '');
      const cleanEmail = String(reg.email || '').trim().toLowerCase();
      const regId = reg.id || `shop_reg_${cleanDigits || Date.now()}`;

      const isMaster = isSuperAdminServerIdent(cleanEmail) || isSuperAdminServerIdent(reg.phone || '');
      const existingIdx = regs.findIndex(
        (r) =>
          r.id === regId ||
          (cleanDigits.length >= 6 && String(r.phone || '').replace(/[^0-9]/g, '').endsWith(cleanDigits.slice(-10))) ||
          (cleanEmail && String(r.email || '').toLowerCase() === cleanEmail)
      );
      const existing = existingIdx >= 0 ? regs[existingIdx] : null;
      const nextStatus = isMaster
        ? 'approved'
        : existing?.status === 'approved' || existing?.status === 'rejected'
        ? existing.status
        : reg.status || 'pending_approval';
      const entry = sanitizeRegistration({
        ...existing,
        ...reg,
        id: existing?.id || regId,
        status: nextStatus,
        isApproved: nextStatus === 'approved',
        registeredAtMs: existing?.registeredAtMs || reg.registeredAtMs || Date.now(),
        updatedAtMs: Date.now(),
      });
      if (existingIdx >= 0) {
        regs[existingIdx] = entry;
      } else {
        regs.unshift(entry);
      }
      record.shopRegistrations = regs;
      record.updatedAtMs = Date.now();
      writePersistentDb(record);
      res.json({ ok: true, registration: entry, registrations: regs.map(sanitizeRegistration) });
    } catch (e) {
      console.error('Error in POST /api/shop-registrations:', e);
      res.status(500).json({ ok: false, error: 'Failed to save shop registration' });
    }
  });

  app.patch('/api/shop-registrations/:id', requireServerAuth, (req: AuthedRequest, res) => {
    try {
      if (!isStrictSuperAdminSession(req.authUser)) {
        res.status(403).json({ ok: false, error: 'শুধুমাত্র প্ল্যাটফর্ম অ্যাডমিন অনুমোদন বা বাতিল করতে পারবেন।' });
        return;
      }
      const regId = req.params.id;
      const { status, actionBy } = req.body || {};
      if (status !== 'approved' && status !== 'rejected' && status !== 'pending_approval') {
        res.status(400).json({ ok: false, error: 'Invalid status' });
        return;
      }
      const record: PersistentDbRecord = readPersistentDb() || { updatedAtMs: Date.now(), state: {} };
      const regs: any[] = Array.isArray(record.shopRegistrations) ? [...record.shopRegistrations] : [];
      const users: any[] = Array.isArray(record.registeredUsers) ? [...record.registeredUsers] : [];
      const nowMs = Date.now();
      const isApproved = status === 'approved';

      let updatedReg: any = null;
      const idx = regs.findIndex((r) => r.id === regId);
      if (idx >= 0) {
        regs[idx] = sanitizeRegistration({
          ...regs[idx],
          status,
          isApproved,
          ...(isApproved
            ? { approvedAtMs: nowMs, approvedBy: actionBy || req.authUser?.phone || 'Admin' }
            : { cancelledAtMs: nowMs, cancelledBy: actionBy || req.authUser?.phone || 'Admin' }),
          updatedAtMs: nowMs,
        });
        updatedReg = regs[idx];
      }

      if (updatedReg) {
        const regDigits = String(updatedReg.phone || '').replace(/[^0-9]/g, '');
        const regEmail = String(updatedReg.email || '').trim().toLowerCase();
        for (let i = 0; i < users.length; i++) {
          const u = users[i];
          const uDigits = String(u.phone || '').replace(/[^0-9]/g, '');
          const phoneMatch = regDigits.length >= 6 && (uDigits === regDigits || uDigits.endsWith(regDigits.slice(-10)));
          const emailMatch = regEmail && String(u.email || '').toLowerCase() === regEmail;
          const shopMatch = updatedReg.shopId && u.shopId === updatedReg.shopId;
          if (phoneMatch || emailMatch || shopMatch) {
            users[i] = { ...u, status, isApproved, updatedAtMs: nowMs };
          }
        }
      }

      record.shopRegistrations = regs;
      record.registeredUsers = users;
      record.updatedAtMs = nowMs;
      writePersistentDb(record);
      res.json({ ok: true, registration: updatedReg, registrations: regs.map(sanitizeRegistration) });
    } catch (e) {
      console.error('Error in PATCH /api/shop-registrations:', e);
      res.status(500).json({ ok: false, error: 'Failed to update registration status' });
    }
  });

  // Multi-Device Cloud Auth: Verify scrypt hash (or ADMIN_PASSCODE env var for master admin) & issue JWT
  app.post('/api/auth/login', loginRateLimiter, (req, res) => {
    try {
      const { ident, password } = req.body || {};
      const cleanIdent = String(ident || '').trim();
      const cleanPass = String(password || '').trim();
      const cleanDigits = cleanIdent.replace(/[^0-9]/g, '');
      const isEmail = cleanIdent.includes('@');

      if (!cleanIdent || !cleanPass) {
        res.status(400).json({ ok: false, error: 'মোবাইল নম্বর ও পাসওয়ার্ড প্রদান করুন!' });
        return;
      }

      const record: PersistentDbRecord = readPersistentDb() || { updatedAtMs: Date.now(), state: {} };
      const users: any[] = Array.isArray(record.registeredUsers) ? record.registeredUsers : [];
      const regs: any[] = Array.isArray(record.shopRegistrations) ? record.shopRegistrations : [];

      const matched = users.find((u) => {
        const uDigits = String(u.phone || '').replace(/[^0-9]/g, '');
        const phoneMatch =
          cleanDigits.length >= 6 &&
          (uDigits === cleanDigits ||
            (cleanDigits.length >= 10 && uDigits.endsWith(cleanDigits.slice(-10))) ||
            (uDigits.length >= 10 && cleanDigits.endsWith(uDigits.slice(-10))));
        const emailMatch = isEmail && u.email && String(u.email).toLowerCase() === cleanIdent.toLowerCase();
        const idMatch = u.id && String(u.id).toLowerCase() === cleanIdent.toLowerCase();
        const roleOwnerMatch =
          (u.role === 'owner' || u.roleTitle === 'owner') &&
          (cleanIdent.toLowerCase() === 'owner' || cleanIdent === 'মালিক');
        return phoneMatch || emailMatch || idMatch || roleOwnerMatch;
      });

      const matchedReg = regs.find((r) => {
        const rDigits = String(r.phone || '').replace(/[^0-9]/g, '');
        const phoneMatch =
          cleanDigits.length >= 6 &&
          (rDigits === cleanDigits ||
            (cleanDigits.length >= 10 && rDigits.endsWith(cleanDigits.slice(-10))) ||
            (rDigits.length >= 10 && cleanDigits.endsWith(rDigits.slice(-10))));
        const emailMatch = isEmail && r.email && String(r.email).toLowerCase() === cleanIdent.toLowerCase();
        const shopMatch = matched?.shopId && r.shopId === matched.shopId;
        return phoneMatch || emailMatch || shopMatch;
      });

      const envAdminPasscode = (process.env.ADMIN_PASSCODE || '').trim();
      const isMasterIdent = isSuperAdminServerIdent(cleanIdent);
      const envPasscodeMatched =
        Boolean(envAdminPasscode) &&
        isMasterIdent &&
        timingSafeEqualStrings(cleanPass, envAdminPasscode);

      if (matched) {
        const validHash = verifyPasswordScrypt(cleanPass, matched.passwordHash);
        if (!validHash && !envPasscodeMatched) {
          res.status(401).json({ ok: false, error: 'ভুল পাসওয়ার্ড! অনুগ্রহ করে সঠিক পাসওয়ার্ড দিন।' });
          return;
        }

        const effectiveStatus =
          matchedReg?.status || matched.status || (matched.isApproved === false ? 'pending_approval' : 'approved');
        const effectiveApproved =
          effectiveStatus === 'approved' || (!matchedReg && matched.isApproved !== false && matched.role !== 'owner');

        if (!isMasterIdent && effectiveStatus === 'rejected') {
          res.status(403).json({
            ok: false,
            status: 'rejected',
            error: 'আপনার শপ একাউন্টটি অ্যাপস মালিক কর্তৃক বাতিল বা স্থগিত করা হয়েছে।',
          });
          return;
        }

        if (!isMasterIdent && (!effectiveApproved || effectiveStatus === 'pending_approval')) {
          res.status(403).json({
            ok: false,
            status: 'pending_approval',
            error: 'আপনার শপ একাউন্টটি এখনও পেন্ডিং অবস্থায় আছে। অনুমোদনের পর লগইন করতে পারবেন।',
          });
          return;
        }

        const nowMs = Date.now();
        const safeUser = {
          ...sanitizePublicUser(matched),
          uid: String(matched.ownerId || matched.id || 'shop_owner_default'),
          shopId: String(matched.shopId || 'shop_iqbal_pharmacy'),
          staffId: String(matched.staffId || matched.id || ''),
          email: String(matched.email || ''),
          phone: String(matched.phone || ''),
          displayName: String(matched.ownerName || matched.name || 'Owner'),
          shopName: String(matched.shopName || 'ইকবাল ফার্মেসী'),
          operatorRole: matched.role === 'owner' || matched.roleTitle === 'owner' ? 'owner' : 'staff',
          status: 'approved',
          isApproved: true,
          loggedInAt: nowMs,
        };
        const isPlatformAdmin =
          String(safeUser.email || '').toLowerCase() === 'mhakbor2001@gmail.com' ||
          String(safeUser.phone || '').replace(/[^0-9]/g, '').endsWith('1629845006');
        const token = signSessionJwt({
          uid: safeUser.uid,
          shopId: safeUser.shopId,
          staffId: safeUser.staffId,
          email: safeUser.email || '',
          phone: safeUser.phone || '',
          displayName: safeUser.displayName,
          shopName: safeUser.shopName,
          operatorRole: safeUser.operatorRole,
          isPlatformAdmin,
        });

        appendServerAuditLog(record, {
          shopId: safeUser.shopId,
          actorName: safeUser.displayName,
          actorRole: safeUser.operatorRole,
          actionType: 'auth_login',
          targetId: safeUser.staffId,
          targetLabel: safeUser.phone || safeUser.email,
          summary: `${safeUser.displayName} সিস্টেমে লগইন করেছেন`,
          dateStr: new Date(nowMs).toISOString().slice(0, 10),
        });
        writePersistentDb(record);

        res.json({ ok: true, token, user: safeUser });
        return;
      }

      if (envPasscodeMatched) {
        const is01629 = cleanDigits.endsWith('01629845006') || cleanDigits.endsWith('1629845006') || cleanIdent.toLowerCase() === 'mhakbor2001@gmail.com';
        const is01822 = cleanDigits.endsWith('01822487909') || cleanDigits.endsWith('1822487909');
        const nowMs = Date.now();
        const masterSession = {
          uid: is01822 ? 'shop_owner_01822487909' : 'shop_owner_default',
          shopId: 'shop_iqbal_pharmacy',
          email: is01822
            ? '01822487909@iqbalpharmacy.bd'
            : is01629
            ? 'mhakbor2001@gmail.com'
            : 'iqbalmahmud498@gmail.com',
          displayName: is01629 ? 'অ্যাডমিন (01629845006)' : 'ইকবাল মাহমুদ (Owner)',
          shopName: 'ইকবাল ফার্মেসী',
          phone: is01822 ? '01822-487909' : is01629 ? '01629845006' : '01812-358839',
          operatorRole: 'owner',
          staffId: is01822 ? 'staff-owner-2' : 'staff-owner-1',
          isApproved: true,
          status: 'approved',
          loggedInAt: nowMs,
        };
        const token = signSessionJwt({
          uid: masterSession.uid,
          shopId: masterSession.shopId,
          staffId: masterSession.staffId,
          email: masterSession.email,
          phone: masterSession.phone,
          displayName: masterSession.displayName,
          shopName: masterSession.shopName,
          operatorRole: 'owner',
          isPlatformAdmin: is01629,
        });
        res.json({ ok: true, token, user: masterSession });
        return;
      }

      if (matchedReg) {
        if (matchedReg.status === 'rejected') {
          res.status(403).json({
            ok: false,
            status: 'rejected',
            error: 'আপনার শপ একাউন্টটি অ্যাপস মালিক কর্তৃক বাতিল করা হয়েছে।',
          });
          return;
        }
        if (!matchedReg.isApproved && matchedReg.status !== 'approved') {
          res.status(403).json({
            ok: false,
            status: 'pending_approval',
            error: 'আপনার শপ একাউন্টটি এখনও পেন্ডিং অবস্থায় আছে। অনুমোদনের পর লগইন করতে পারবেন।',
          });
          return;
        }
      }

      res.status(404).json({
        ok: false,
        error: 'এই মোবাইল বা ইমেইলে কোনো শপ একাউন্ট পাওয়া যায়নি অথবা পাসওয়ার্ড সেট করা হয়নি।',
      });
    } catch (e) {
      console.error('Error in /api/auth/login:', e);
      res.status(500).json({ ok: false, error: 'Login verification failed' });
    }
  });

  // Update password securely (authenticated user)
  app.post('/api/auth/change-password', requireServerAuth, (req: AuthedRequest, res) => {
    try {
      const { currentPassword, newPassword } = req.body || {};
      const cleanNew = String(newPassword || '').trim();
      if (cleanNew.length < 6) {
        res.status(400).json({ ok: false, error: 'নতুন পাসওয়ার্ড নূন্যতম ৬ অক্ষরের হতে হবে!' });
        return;
      }
      const record: PersistentDbRecord = readPersistentDb() || {};
      const users: any[] = Array.isArray(record.registeredUsers) ? [...record.registeredUsers] : [];
      const userIdx = users.findIndex(
        (u) =>
          (req.authUser?.staffId && (u.staffId === req.authUser.staffId || u.id === req.authUser.staffId)) ||
          (req.authUser?.email && String(u.email || '').toLowerCase() === req.authUser.email.toLowerCase())
      );
      if (userIdx < 0) {
        res.status(404).json({ ok: false, error: 'ব্যবহারকারী পাওয়া যায়নি' });
        return;
      }
      if (users[userIdx].passwordHash && !verifyPasswordScrypt(String(currentPassword || '').trim(), users[userIdx].passwordHash)) {
        res.status(401).json({ ok: false, error: 'বর্তমান পাসওয়ার্ড সঠিক নয়!' });
        return;
      }
      users[userIdx].passwordHash = hashPasswordScrypt(cleanNew);
      delete users[userIdx].password;
      users[userIdx].updatedAtMs = Date.now();
      record.registeredUsers = users;
      record.updatedAtMs = Date.now();
      writePersistentDb(record);
      res.json({ ok: true });
    } catch (e) {
      console.error('Error in /api/auth/change-password:', e);
      res.status(500).json({ ok: false, error: 'Password update failed' });
    }
  });

  app.get('/api/pharmacy-state', requireServerAuth, (req: AuthedRequest, res) => {
    const record = readPersistentDb();
    if (!record || !record.state) {
      res.json({ hasData: false, updatedAtMs: 0, serverRevision: 0, state: null });
      return;
    }
    const rawState = record.state;
    const deletedSet = new Set<string>(Array.isArray(rawState.deletedIds) ? rawState.deletedIds : []);
    // Strip any credentials/sessions from shared state and scope by tenant shopId
    const cleanState = {
      ...rawState,
      inventory: scopeRecordsByShop(mergeEntityArray([], rawState.inventory, deletedSet, { isInventory: true }), req.authUser),
      customers: scopeRecordsByShop(mergeEntityArray([], rawState.customers, deletedSet), req.authUser),
      transactions: scopeRecordsByShop(mergeEntityArray([], rawState.transactions, deletedSet), req.authUser),
      staffList: scopeRecordsByShop(deduplicateStaffArray(mergeEntityArray([], rawState.staffList, deletedSet)), req.authUser),
      customMedicines: scopeRecordsByShop(mergeEntityArray([], rawState.customMedicines, deletedSet), req.authUser),
      priceWatches: scopeRecordsByShop(mergeEntityArray([], rawState.priceWatches, deletedSet), req.authUser),
      priceAlerts: scopeRecordsByShop(mergeEntityArray([], rawState.priceAlerts, deletedSet), req.authUser),
      supplierPharmacies: scopeRecordsByShop(mergeEntityArray([], rawState.supplierPharmacies, deletedSet), req.authUser),
      expenses: scopeRecordsByShop(mergeEntityArray([], rawState.expenses, deletedSet), req.authUser),
      stockTransfers: scopeRecordsByShop(mergeEntityArray([], rawState.stockTransfers, deletedSet), req.authUser),
      purchaseOrders: scopeRecordsByShop(mergeEntityArray([], rawState.purchaseOrders, deletedSet), req.authUser),
      attendance: scopeRecordsByShop(mergeEntityArray([], rawState.attendance, deletedSet), req.authUser),
      auditLogs: scopeRecordsByShop(
        Array.isArray(record.auditLogs) ? record.auditLogs.slice(0, 200) : (Array.isArray(rawState.auditLogs) ? rawState.auditLogs : []),
        req.authUser
      ),
      cashClosings: scopeRecordsByShop(
        Array.isArray(record.cashClosings) ? record.cashClosings.slice(0, 90) : (Array.isArray(rawState.cashClosings) ? rawState.cashClosings : []),
        req.authUser
      ),
      deliveryOrders: scopeRecordsByShop(
        Array.isArray(record.deliveryOrders) ? record.deliveryOrders.slice(0, 200) : (Array.isArray(rawState.deliveryOrders) ? rawState.deliveryOrders : []),
        req.authUser
      ),
      appointments: scopeRecordsByShop(
        mergeEntityArray(
          Array.isArray(rawState.appointments) ? rawState.appointments : [],
          Array.isArray(record.appointments) ? record.appointments.slice(0, 500) : [],
          deletedSet
        ),
        req.authUser
      ),
      prescriptions: scopeRecordsByShop(
        Array.isArray(record.prescriptions)
          ? record.prescriptions.slice(0, 500)
          : (Array.isArray(rawState.prescriptions) ? rawState.prescriptions : []),
        req.authUser
      ),
      cloudSession: null,
    };
    res.json({
      hasData: true,
      updatedAtMs: record.updatedAtMs || Date.now(),
      serverRevision: record.serverRevision || 1,
      state: cleanState,
    });
  });

  app.post('/api/pharmacy-state', requireServerAuth, (req: AuthedRequest, res) => {
    try {
      const body = req.body || {};
      const incomingState = body.state;
      const mode = body.mode || 'merge';
      const unmarkedIds = new Set(Array.isArray(body.unmarkedIds) ? body.unmarkedIds : []);

      if (!incomingState || typeof incomingState !== 'object') {
        res.status(400).json({ ok: false, error: 'Invalid state payload' });
        return;
      }

      const existingRecord: PersistentDbRecord = readPersistentDb() || {};
      const existingRegisteredUsers = Array.isArray(existingRecord?.registeredUsers)
        ? existingRecord.registeredUsers
        : [];
      const existingShopRegistrations = Array.isArray(existingRecord?.shopRegistrations)
        ? existingRecord.shopRegistrations
        : [];
      const existingAuditLogs = Array.isArray(existingRecord?.auditLogs) ? existingRecord.auditLogs : [];
      const existingCashClosings = Array.isArray(existingRecord?.cashClosings) ? existingRecord.cashClosings : [];
      const existingDeliveryOrders = Array.isArray(existingRecord?.deliveryOrders) ? existingRecord.deliveryOrders : [];
      const existingAppointments = Array.isArray(existingRecord?.appointments) ? existingRecord.appointments : [];
      const existingPrescriptions = Array.isArray(existingRecord?.prescriptions) ? existingRecord.prescriptions : [];
      const nowMs = Date.now();
      const nextRevision = (existingRecord.serverRevision || 0) + 1;

      const mergeSimpleRecords = (srv: any[], inc: any[], tsField = 'updatedAtMs') => {
        const m = new Map<string, any>();
        for (const r of [...(Array.isArray(srv) ? srv : []), ...(Array.isArray(inc) ? inc : [])]) {
          if (!r || !r.id) continue;
          const prev = m.get(r.id);
          const rTs = Number(r[tsField] || r.timestampMs || r.closedAtMs || r.createdAtMs || 0);
          const pTs = prev ? Number(prev[tsField] || prev.timestampMs || prev.closedAtMs || prev.createdAtMs || 0) : -1;
          if (!prev || rTs >= pTs) m.set(r.id, r);
        }
        return Array.from(m.values()).sort(
          (a, b) =>
            Number(b[tsField] || b.timestampMs || b.closedAtMs || b.createdAtMs || 0) -
            Number(a[tsField] || a.timestampMs || a.closedAtMs || a.createdAtMs || 0)
        );
      };

      const mergedAuditLogs = mergeSimpleRecords(existingAuditLogs, incomingState.auditLogs, 'timestampMs').slice(0, 500);
      const mergedCashClosings = mergeSimpleRecords(existingCashClosings, incomingState.cashClosings, 'closedAtMs').slice(0, 120);
      const mergedDeliveryOrders = mergeSimpleRecords(existingDeliveryOrders, incomingState.deliveryOrders, 'updatedAtMs').slice(0, 250);
      const mergedAppointments = mergeSimpleRecords(existingAppointments, incomingState.appointments, 'updatedAtMs').slice(0, 500);
      const mergedPrescriptions = mergeSimpleRecords(existingPrescriptions, incomingState.prescriptions, 'updatedAtMs').slice(0, 500);

      if (mode === 'overwrite' || !existingRecord || !existingRecord.state) {
        const cleanDeleted: string[] = Array.isArray(incomingState.deletedIds)
          ? Array.from(new Set<string>(incomingState.deletedIds.map((id: unknown) => String(id)))).filter(
              (id) => !unmarkedIds.has(id)
            )
          : [];
        const deletedSet = new Set<string>(cleanDeleted);
        const nextState = {
          shopProfile: incomingState.shopProfile || null,
          inventory: mergeEntityArray([], incomingState.inventory, deletedSet, { isInventory: true }),
          customers: mergeEntityArray([], incomingState.customers, deletedSet),
          transactions: mergeEntityArray([], incomingState.transactions, deletedSet),
          staffList: deduplicateStaffArray(
            mergeEntityArray([], incomingState.staffList, deletedSet)
          ),
          customMedicines: mergeEntityArray([], incomingState.customMedicines, deletedSet),
          priceWatches: mergeEntityArray([], incomingState.priceWatches, deletedSet),
          priceAlerts: mergeEntityArray([], incomingState.priceAlerts, deletedSet),
          supplierPharmacies: mergeEntityArray([], incomingState.supplierPharmacies, deletedSet),
          expenses: mergeEntityArray([], incomingState.expenses, deletedSet),
          stockTransfers: mergeEntityArray([], incomingState.stockTransfers, deletedSet),
          purchaseOrders: mergeEntityArray([], incomingState.purchaseOrders, deletedSet),
          attendance: mergeEntityArray([], incomingState.attendance, deletedSet),
          appointments: mergedAppointments.filter((a: any) => !deletedSet.has(a.id)),
          prescriptions: mergedPrescriptions.filter((p: any) => !deletedSet.has(p.id)),
          auditLogs: mergedAuditLogs,
          cashClosings: mergedCashClosings,
          deliveryOrders: mergedDeliveryOrders,
          deletedIds: cleanDeleted,
          posCart: Array.isArray(incomingState.posCart) ? incomingState.posCart : [],
          purchaseCart: Array.isArray(incomingState.purchaseCart) ? incomingState.purchaseCart : [],
          cloudSession: null,
          updatedAtMs: nowMs,
        };

        const payload: PersistentDbRecord = {
          updatedAtMs: nowMs,
          serverRevision: nextRevision,
          registeredUsers: existingRegisteredUsers,
          shopRegistrations: existingShopRegistrations,
          auditLogs: mergedAuditLogs,
          cashClosings: mergedCashClosings,
          deliveryOrders: mergedDeliveryOrders,
          appointments: nextState.appointments,
          prescriptions: nextState.prescriptions,
          state: nextState,
        };
        writePersistentDb(payload);
        saveAutoSnapshot(nextState, mode === 'overwrite' ? 'manual_restore' : 'initial_sync');
        res.json({ ok: true, updatedAtMs: nowMs, serverRevision: nextRevision, state: nextState });
        return;
      }

      const serverState = existingRecord.state;
      const mergedDeletedSet = new Set([
        ...(Array.isArray(serverState.deletedIds) ? serverState.deletedIds : []),
        ...(Array.isArray(incomingState.deletedIds) ? incomingState.deletedIds : []),
      ]);
      for (const id of unmarkedIds) {
        mergedDeletedSet.delete(id);
      }

      const serverShopTs = serverState.shopProfile?.updatedAtMs || 0;
      const incomingShopTs = incomingState.shopProfile?.updatedAtMs || 0;
      const mergedShop =
        incomingState.shopProfile && incomingShopTs >= serverShopTs
          ? incomingState.shopProfile
          : serverState.shopProfile || incomingState.shopProfile || null;

      const mergedTransactions = mergeEntityArray(
        serverState.transactions,
        incomingState.transactions,
        mergedDeletedSet
      );
      mergedTransactions.sort(
        (a, b) =>
          (b.updatedAtMs || 0) - (a.updatedAtMs || 0) ||
          String(b.invoiceNo || '').localeCompare(String(a.invoiceNo || ''))
      );

      const mergedState = {
        shopProfile: mergedShop,
        inventory: mergeEntityArray(
          serverState.inventory,
          incomingState.inventory,
          mergedDeletedSet,
          { isInventory: true }
        ),
        customers: mergeEntityArray(
          serverState.customers,
          incomingState.customers,
          mergedDeletedSet
        ),
        transactions: mergedTransactions,
        staffList: deduplicateStaffArray(
          mergeEntityArray(
            serverState.staffList,
            incomingState.staffList,
            mergedDeletedSet
          )
        ),
        customMedicines: mergeEntityArray(
          serverState.customMedicines,
          incomingState.customMedicines,
          mergedDeletedSet
        ),
        priceWatches: mergeEntityArray(
          serverState.priceWatches,
          incomingState.priceWatches,
          mergedDeletedSet
        ),
        priceAlerts: mergeEntityArray(
          serverState.priceAlerts,
          incomingState.priceAlerts,
          mergedDeletedSet
        ),
        supplierPharmacies: mergeEntityArray(
          serverState.supplierPharmacies,
          incomingState.supplierPharmacies,
          mergedDeletedSet
        ),
        expenses: mergeEntityArray(serverState.expenses, incomingState.expenses, mergedDeletedSet),
        stockTransfers: mergeEntityArray(serverState.stockTransfers, incomingState.stockTransfers, mergedDeletedSet),
        purchaseOrders: mergeEntityArray(serverState.purchaseOrders, incomingState.purchaseOrders, mergedDeletedSet),
        attendance: mergeEntityArray(serverState.attendance, incomingState.attendance, mergedDeletedSet),
        appointments: mergeSimpleRecords(
          mergeEntityArray(serverState.appointments, incomingState.appointments, mergedDeletedSet),
          mergedAppointments,
          'updatedAtMs'
        ).filter((a: any) => !mergedDeletedSet.has(a.id)).slice(0, 500),
        prescriptions: mergeSimpleRecords(
          mergeEntityArray(serverState.prescriptions, incomingState.prescriptions, mergedDeletedSet),
          mergedPrescriptions,
          'updatedAtMs'
        ).filter((p: any) => !mergedDeletedSet.has(p.id)).slice(0, 500),
        auditLogs: mergedAuditLogs,
        cashClosings: mergedCashClosings,
        deliveryOrders: mergedDeliveryOrders,
        deletedIds: Array.from(mergedDeletedSet),
        posCart: Array.isArray(incomingState.posCart)
          ? incomingState.posCart
          : Array.isArray(serverState.posCart)
          ? serverState.posCart
          : [],
        purchaseCart: Array.isArray(incomingState.purchaseCart)
          ? incomingState.purchaseCart
          : Array.isArray(serverState.purchaseCart)
          ? serverState.purchaseCart
          : [],
        cloudSession: null,
        updatedAtMs: nowMs,
      };

      const payload: PersistentDbRecord = {
        updatedAtMs: nowMs,
        serverRevision: nextRevision,
        registeredUsers: existingRegisteredUsers,
        shopRegistrations: existingShopRegistrations,
        auditLogs: mergedAuditLogs,
        cashClosings: mergedCashClosings,
        deliveryOrders: mergedDeliveryOrders,
        appointments: mergedState.appointments,
        prescriptions: mergedState.prescriptions,
        state: mergedState,
      };
      writePersistentDb(payload);
      saveAutoSnapshot(mergedState, 'auto_sync');
      res.json({ ok: true, updatedAtMs: nowMs, serverRevision: nextRevision, state: mergedState });
    } catch (err) {
      console.error('Error in POST /api/pharmacy-state:', err);
      res.status(500).json({ ok: false, error: 'Failed to persist pharmacy state' });
    }
  });

  // ============================================================================
  // Audit Log, Cash Closing, Auto Snapshots & Home Delivery Order Endpoints
  // ============================================================================
  app.get('/api/audit-logs', requireServerAuth, (req: AuthedRequest, res) => {
    const record = readPersistentDb() || {};
    const logs = Array.isArray(record.auditLogs) ? record.auditLogs : [];
    const filtered = isStrictSuperAdminSession(req.authUser)
      ? logs
      : logs.filter((l) => !l.shopId || l.shopId === req.authUser?.shopId);
    res.json({ ok: true, logs: filtered.slice(0, 300) });
  });

  app.post('/api/audit-logs', requireServerAuth, (req: AuthedRequest, res) => {
    try {
      const entry = req.body?.entry || req.body || {};
      if (!entry.summary || !entry.actionType) {
        res.status(400).json({ ok: false, error: 'Invalid audit entry' });
        return;
      }
      const record: PersistentDbRecord = readPersistentDb() || { updatedAtMs: Date.now(), state: {} };
      appendServerAuditLog(record, {
        ...entry,
        shopId: entry.shopId || req.authUser?.shopId || 'shop_iqbal_pharmacy',
        actorName: entry.actorName || req.authUser?.displayName || 'Operator',
        actorRole: entry.actorRole || req.authUser?.operatorRole || 'staff',
      });
      writePersistentDb(record);
      res.json({ ok: true, logs: record.auditLogs?.slice(0, 200) || [] });
    } catch (err) {
      console.error('Error in POST /api/audit-logs:', err);
      res.status(500).json({ ok: false, error: 'Failed to record audit log' });
    }
  });

  app.get('/api/cash-closings', requireServerAuth, (req: AuthedRequest, res) => {
    const record = readPersistentDb() || {};
    const list = Array.isArray(record.cashClosings) ? record.cashClosings : [];
    res.json({ ok: true, closings: scopeRecordsByShop(list, req.authUser) });
  });

  app.post('/api/cash-closing', requireServerAuth, (req: AuthedRequest, res) => {
    try {
      const closing = req.body?.closing || req.body;
      if (!closing || typeof closing !== 'object' || !closing.dateStr) {
        res.status(400).json({ ok: false, error: 'Invalid cash closing payload' });
        return;
      }
      const record: PersistentDbRecord = readPersistentDb() || { updatedAtMs: Date.now(), state: {} };
      const list = Array.isArray(record.cashClosings) ? [...record.cashClosings] : [];
      const entry = {
        ...closing,
        id: closing.id || `close_${Date.now()}`,
        shopId: closing.shopId || req.authUser?.shopId || 'shop_iqbal_pharmacy',
        closedBy: closing.closedBy || req.authUser?.displayName || 'Operator',
        closedAtMs: closing.closedAtMs || Date.now(),
      };
      list.unshift(entry);
      record.cashClosings = list.slice(0, 120);
      appendServerAuditLog(record, {
        shopId: entry.shopId,
        actorName: entry.closedBy,
        actorRole: req.authUser?.operatorRole || 'owner',
        actionType: 'cash_closing',
        targetId: entry.id,
        targetLabel: entry.dateStr,
        summary: `দৈনিক ক্যাশ ক্লোজিং (${entry.dateStr}): গণনাকৃত ৳${entry.countedCash} (পার্থক্য ৳${entry.variance})`,
        amount: Number(entry.countedCash || 0),
        dateStr: entry.dateStr,
      });
      writePersistentDb(record);
      res.json({ ok: true, closing: entry, closings: record.cashClosings });
    } catch (err) {
      console.error('Error in POST /api/cash-closing:', err);
      res.status(500).json({ ok: false, error: 'Failed to save cash closing' });
    }
  });

  app.get('/api/snapshots', requireServerAuth, (_req, res) => {
    const list = readSnapshotsStore();
    res.json({
      ok: true,
      snapshots: list.map(({ state: _s, ...meta }) => meta),
    });
  });

  app.post('/api/snapshots/restore', requireServerAuth, (req: AuthedRequest, res) => {
    try {
      const { snapshotId } = req.body || {};
      const list = readSnapshotsStore();
      const target = list.find((s) => s.id === snapshotId);
      if (!target || !target.state) {
        res.status(404).json({ ok: false, error: 'স্ন্যাপশট পাওয়া যায়নি' });
        return;
      }
      const record: PersistentDbRecord = readPersistentDb() || {};
      const nowMs = Date.now();
      record.state = { ...target.state, updatedAtMs: nowMs, cloudSession: null };
      record.updatedAtMs = nowMs;
      record.serverRevision = (record.serverRevision || 0) + 1;
      appendServerAuditLog(record, {
        shopId: req.authUser?.shopId || 'shop_iqbal_pharmacy',
        actorName: req.authUser?.displayName || 'Owner',
        actorRole: req.authUser?.operatorRole || 'owner',
        actionType: 'snapshot_restore',
        targetId: snapshotId,
        summary: `সিস্টেম স্ন্যাপশট রিস্টোর করা হয়েছে (${new Date(target.createdAtMs).toLocaleString()})`,
        dateStr: new Date(nowMs).toISOString().slice(0, 10),
      });
      writePersistentDb(record);
      res.json({ ok: true, state: record.state, serverRevision: record.serverRevision });
    } catch (err) {
      console.error('Error in POST /api/snapshots/restore:', err);
      res.status(500).json({ ok: false, error: 'Snapshot restore failed' });
    }
  });

  app.get('/api/delivery-orders', requireServerAuth, (req: AuthedRequest, res) => {
    const record = readPersistentDb() || {};
    const orders = Array.isArray(record.deliveryOrders) ? record.deliveryOrders : [];
    res.json({ ok: true, orders: scopeRecordsByShop(orders, req.authUser) });
  });

  // Public customer home delivery order submission with strict field limits & rate limiting
  app.post('/api/delivery-orders', deliveryOrderRateLimiter, (req, res) => {
    try {
      const body = req.body || {};
      const customerName = String(body.customerName || '').trim().slice(0, 120);
      const customerPhone = String(body.customerPhone || '').trim().slice(0, 30);
      const deliveryAddress = String(body.deliveryAddress || '').trim().slice(0, 300);
      const requestedItemsText = String(body.requestedItemsText || '').trim().slice(0, 2000);
      const notes = String(body.notes || '').trim().slice(0, 500);
      const prescriptionImageDataUrl =
        typeof body.prescriptionImageDataUrl === 'string' &&
        body.prescriptionImageDataUrl.startsWith('data:image/') &&
        body.prescriptionImageDataUrl.length < 3_000_000
          ? body.prescriptionImageDataUrl
          : undefined;

      if (!customerName || !customerPhone || !deliveryAddress || !requestedItemsText) {
        res.status(400).json({ ok: false, error: 'নাম, মোবাইল, ঠিকানা ও ওষুধের বিবরণ আবশ্যক!' });
        return;
      }

      const nowMs = Date.now();
      const orderNo = `DLV-${new Date(nowMs).toISOString().slice(2, 10).replace(/-/g, '')}-${crypto.randomInt(100, 1000)}`;
      const entry = {
        id: `dlv_${nowMs}_${crypto.randomUUID().slice(0, 6)}`,
        shopId: String(body.shopId || 'shop_iqbal_pharmacy').slice(0, 128),
        orderNo,
        customerName,
        customerPhone,
        deliveryAddress,
        requestedItemsText,
        notes: notes || undefined,
        prescriptionImageDataUrl,
        status: 'pending',
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };
      const record: PersistentDbRecord = readPersistentDb() || { updatedAtMs: nowMs, state: {} };
      const orders = Array.isArray(record.deliveryOrders) ? [...record.deliveryOrders] : [];
      orders.unshift(entry);
      record.deliveryOrders = orders.slice(0, 250);
      record.updatedAtMs = nowMs;
      appendServerAuditLog(record, {
        shopId: entry.shopId,
        actorName: customerName,
        actorRole: 'customer',
        actionType: 'delivery_order',
        targetId: entry.id,
        targetLabel: orderNo,
        summary: `নতুন হোম ডেলিভারি অর্ডার (${orderNo}) - ${customerName}`,
        dateStr: new Date(nowMs).toISOString().slice(0, 10),
      });
      writePersistentDb(record);
      res.status(201).json({ ok: true, order: entry });
    } catch (err) {
      console.error('Error in POST /api/delivery-orders:', err);
      res.status(500).json({ ok: false, error: 'Failed to submit delivery order' });
    }
  });

  app.patch('/api/delivery-orders/:id', requireServerAuth, (req: AuthedRequest, res) => {
    try {
      const id = req.params.id;
      const { status, convertedInvoiceNo } = req.body || {};
      const validStatuses = ['pending', 'confirmed', 'packing', 'out_for_delivery', 'delivered', 'cancelled'];
      if (status && !validStatuses.includes(status)) {
        res.status(400).json({ ok: false, error: 'Invalid delivery status' });
        return;
      }
      const record: PersistentDbRecord = readPersistentDb() || {};
      const orders = Array.isArray(record.deliveryOrders) ? [...record.deliveryOrders] : [];
      const idx = orders.findIndex((o) => o.id === id);
      if (idx < 0) {
        res.status(404).json({ ok: false, error: 'অর্ডার পাওয়া যায়নি' });
        return;
      }
      orders[idx] = {
        ...orders[idx],
        ...(status ? { status } : {}),
        ...(convertedInvoiceNo ? { convertedInvoiceNo } : {}),
        updatedAtMs: Date.now(),
      };
      record.deliveryOrders = orders;
      record.updatedAtMs = Date.now();
      writePersistentDb(record);
      res.json({ ok: true, order: orders[idx], orders });
    } catch (err) {
      console.error('Error in PATCH /api/delivery-orders:', err);
      res.status(500).json({ ok: false, error: 'Failed to update delivery order' });
    }
  });

  // Public live serial queue summary (no private patient contact data exposed)
  app.get('/api/public-queue', (req, res) => {
    try {
      const targetDate = String(req.query.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
      const record: PersistentDbRecord = readPersistentDb() || {};
      const list = Array.isArray(record.appointments)
        ? record.appointments
        : Array.isArray(record.state?.appointments)
        ? record.state.appointments
        : [];
      const chambers: Array<{ chamber: string; label: string; address: string }> = [
        { chamber: 'dental_care_1', label: 'ইকবাল ডেন্টাল কেয়ার-১', address: 'নতুনহাট, চন্দ্রগঞ্জ, লক্ষ্মীপুর' },
        { chamber: 'dental_care_2', label: 'ইকবাল ডেন্টাল কেয়ার-২', address: 'ওদারহাট, নোয়াখালী' },
        { chamber: 'iqbal_pharmacy', label: 'ইকবাল ফার্মেসী কনসালটেশন', address: 'চন্দ্রগঞ্জ, লক্ষ্মীপুর' },
      ];
      const summaries = chambers.map((meta) => {
        const todays = list.filter(
          (a: any) => a && a.chamber === meta.chamber && a.dateStr === targetDate && a.status !== 'cancelled'
        );
        const inConsultation = todays
          .filter((a: any) => a.status === 'in_consultation')
          .sort((a: any, b: any) => Number(a.serialNo || 0) - Number(b.serialNo || 0));
        const completed = todays.filter((a: any) => a.status === 'completed');
        const waiting = todays.filter((a: any) => a.status === 'waiting');
        const telehealthCount = todays.filter((a: any) => a.visitType === 'telehealth').length;
        const lastCompletedSerial = completed.reduce((mx: number, a: any) => Math.max(mx, Number(a.serialNo || 0)), 0);
        const runningSerial =
          inConsultation.length > 0 ? Number(inConsultation[0].serialNo || 0) : lastCompletedSerial;
        const lastSerial = todays.reduce((mx: number, a: any) => Math.max(mx, Number(a.serialNo || 0)), 0);
        return {
          ...meta,
          runningSerial,
          lastSerial,
          waitingCount: waiting.length,
          completedCount: completed.length,
          telehealthCount,
          dateStr: targetDate,
        };
      });
      res.json({ ok: true, dateStr: targetDate, summaries, updatedAtMs: record.updatedAtMs || Date.now() });
    } catch (err) {
      console.error('Error in GET /api/public-queue:', err);
      res.status(500).json({ ok: false, error: 'Failed to load queue summary' });
    }
  });

  // Public online serial & telehealth booking (rate-limited, strict sanitization)
  app.post('/api/public-appointments', deliveryOrderRateLimiter, (req, res) => {
    try {
      const body = req.body || {};
      const patientName = String(body.patientName || '').trim().slice(0, 120);
      const patientPhone = String(body.patientPhone || '').trim().slice(0, 30);
      const patientAge = String(body.patientAge || '').trim().slice(0, 30);
      const complaint = String(body.complaint || '').trim().slice(0, 400);
      const rawChamber = String(body.chamber || 'dental_care_1');
      const chamber = ['dental_care_1', 'dental_care_2', 'iqbal_pharmacy'].includes(rawChamber)
        ? rawChamber
        : 'dental_care_1';
      const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(String(body.dateStr || ''))
        ? String(body.dateStr)
        : new Date().toISOString().slice(0, 10);
      const visitType = body.visitType === 'telehealth' ? 'telehealth' : 'chamber';
      const telehealthMethod =
        visitType === 'telehealth' && ['whatsapp', 'google_meet', 'zoom'].includes(body.telehealthMethod)
          ? body.telehealthMethod
          : visitType === 'telehealth'
          ? 'whatsapp'
          : undefined;
      const timeSlot = String(body.timeSlot || '').trim().slice(0, 60) || undefined;
      const paymentMethod = ['cash', 'bkash', 'nagad'].includes(body.paymentMethod)
        ? body.paymentMethod
        : visitType === 'telehealth'
        ? 'bkash'
        : 'cash';
      const paymentTxId = String(body.paymentTxId || '').trim().slice(0, 64) || undefined;
      const feeBdt = Number.isFinite(Number(body.feeBdt)) && Number(body.feeBdt) >= 0 ? Number(body.feeBdt) : undefined;

      if (!patientName || !patientPhone) {
        res.status(400).json({ ok: false, error: 'রোগীর নাম ও মোবাইল নম্বর আবশ্যক!' });
        return;
      }

      const nowMs = Date.now();
      const record: PersistentDbRecord = readPersistentDb() || { updatedAtMs: nowMs, state: {} };
      const existingList = Array.isArray(record.appointments)
        ? [...record.appointments]
        : Array.isArray(record.state?.appointments)
        ? [...record.state.appointments]
        : [];
      const maxSerial = existingList
        .filter((a: any) => a && a.chamber === chamber && a.dateStr === dateStr)
        .reduce((mx: number, a: any) => Math.max(mx, Number(a.serialNo || 0)), 0);
      const entry = {
        id: `appt_${nowMs}_${crypto.randomUUID().slice(0, 6)}`,
        shopId: String(body.shopId || 'shop_iqbal_pharmacy').slice(0, 128),
        serialNo: maxSerial + 1,
        dateStr,
        chamber,
        patientName,
        patientPhone,
        patientAge: patientAge || undefined,
        complaint: complaint || undefined,
        status: 'waiting',
        visitType,
        telehealthMethod,
        timeSlot,
        paymentMethod,
        paymentTxId,
        paymentVerified: false,
        feeBdt,
        source: 'online',
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };
      const updated = [entry, ...existingList].slice(0, 500);
      record.appointments = updated;
      if (record.state && typeof record.state === 'object') {
        record.state = { ...record.state, appointments: updated };
      }
      record.updatedAtMs = nowMs;
      writePersistentDb(record);
      res.status(201).json({ ok: true, appointment: entry });
    } catch (err) {
      console.error('Error in POST /api/public-appointments:', err);
      res.status(500).json({ ok: false, error: 'সিরিয়াল বুকিং সম্পন্ন করা যায়নি' });
    }
  });

  app.get('/api/appointments', requireServerAuth, (req: AuthedRequest, res) => {
    const record: PersistentDbRecord = readPersistentDb() || {};
    const list = Array.isArray(record.appointments)
      ? record.appointments
      : Array.isArray(record.state?.appointments)
      ? record.state.appointments
      : [];
    res.json({ ok: true, appointments: scopeRecordsByShop(list, req.authUser) });
  });

  app.patch('/api/appointments/:id', requireServerAuth, (req: AuthedRequest, res) => {
    try {
      const id = req.params.id;
      const body = req.body || {};
      const validStatuses = ['waiting', 'in_consultation', 'completed', 'cancelled'];
      if (body.status && !validStatuses.includes(body.status)) {
        res.status(400).json({ ok: false, error: 'Invalid status' });
        return;
      }
      const record: PersistentDbRecord = readPersistentDb() || {};
      const list = Array.isArray(record.appointments)
        ? [...record.appointments]
        : Array.isArray(record.state?.appointments)
        ? [...record.state.appointments]
        : [];
      const idx = list.findIndex((a: any) => a && a.id === id);
      if (idx < 0) {
        res.status(404).json({ ok: false, error: 'সিরিয়াল পাওয়া যায়নি' });
        return;
      }
      list[idx] = {
        ...list[idx],
        ...(body.status ? { status: body.status } : {}),
        ...(typeof body.paymentVerified === 'boolean' ? { paymentVerified: body.paymentVerified } : {}),
        ...(typeof body.meetingLink === 'string' ? { meetingLink: body.meetingLink.slice(0, 300) } : {}),
        updatedAtMs: Date.now(),
      };
      record.appointments = list;
      if (record.state && typeof record.state === 'object') {
        record.state = { ...record.state, appointments: list };
      }
      record.updatedAtMs = Date.now();
      writePersistentDb(record);
      res.json({ ok: true, appointment: list[idx], appointments: list });
    } catch (err) {
      console.error('Error in PATCH /api/appointments/:id:', err);
      res.status(500).json({ ok: false, error: 'Failed to update appointment' });
    }
  });


  app.post('/api/scan-medicine-box', requireServerAuth, aiRateLimiter, async (req: AuthedRequest, res) => {
    try {
      const { image } = req.body || {};
      if (!image || typeof image !== 'string') {
        res.status(400).json({ ok: false, error: 'No image provided' });
        return;
      }

      const base64Data = image.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
      if (base64Data.length > 4_000_000) {
        res.status(413).json({ ok: false, error: 'ছবির আকার অনেক বড় (সর্বোচ্চ ৩-৪ MB অনুমোদিত)।' });
        return;
      }
      const mimeMatch = image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
      const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(500).json({ ok: false, error: 'GEMINI_API_KEY is not configured' });
        return;
      }

      const ai = new GoogleGenAI({ httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
      const prompt = `You are a precision pharmaceutical OCR engine for medicine packages, blister strips, and bottles in Bangladesh pharmacies.
Carefully examine this image taken directly by a pharmacy camera.
CRITICAL RULES:
1. Extract ONLY what is ACTUALLY printed or visible on this medicine package.
2. DO NOT hallucinate, guess, or default to any common brand name like "Napa" or "Seclo" if that brand name is NOT written on this package.
3. If the package reads "Ostogen C" or "Ostogen", brandName must be "Ostogen C".
If the package reads "Otogen-C", brandName must be "Otogen-C".
Always prioritize the EXACT letters printed on the medicine box.
4. If this angle/frame shows only some information (for example, only the brand name and strength, or only the MRP price, or only the batch and expiry), return the detected values and return null for the others so previous fields can be preserved without being overwritten.
5. Extract:
- brandName: (exact brand name e.g. "Otogen-C", "Seclo", "Napa", or null if not readable)
- strength: (e.g. "10 ml", "20 mg", "500 mg", or null)
- dosageForm: (e.g. "Ear Drop", "Tablet", "Capsule", "Eye Drop", "Syrup", or null)
- companyName: (e.g. "Square Pharmaceuticals", "Popular Pharmaceuticals Ltd.", "Beximco", or null)
- genericName: (generic name if printed on package or known for this brand, or null)
- boxSize: (pack size printed on the box, e.g. "1*1 (10 ml)", "1*10*10", "1*14", or null)
- totalPcs: (total units/tablets/bottles in the box as integer e.g. 1, 100, 10, or null)
- boxRate: (MRP / box price in BDT as number e.g. 85, 520, 151.2, or null)
- unitPrice: (piece or bottle price as number, or null)
- batchNo: (printed batch number e.g. "B-2409", "B-8142", or null)
- expiryDate: (expiry date in YYYY-MM-DD or MM/YYYY e.g. "2027-11-30", or null)

Return STRICTLY a JSON object matching these keys.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Data,
                },
              },
              {
                text: prompt,
              },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: {
            thinkingBudget: 0,
          },
        },
      });

      const responseText = response.text || '';
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(responseText) as Record<string, unknown>;
      } catch {
        const jsonMatch = responseText.match(/\{[\s\S]*\}/);
        if (jsonMatch) parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
      }

      if (parsed) {
        res.json({ ok: true, data: parsed });
      } else {
        res.status(500).json({ ok: false, error: 'Could not parse response' });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Vision scan failed';
      console.error('Error in /api/scan-medicine-box:', err);
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // Authenticated AI Handwritten Prescription Reader (Rx Photo -> Structured Medicine List)
  app.post('/api/ai/read-prescription', requireServerAuth, aiRateLimiter, async (req: AuthedRequest, res) => {
    try {
      const { image } = req.body || {};
      if (!image || typeof image !== 'string') {
        res.status(400).json({ ok: false, error: 'প্রেসক্রিপশনের ছবি প্রদান করুন।' });
        return;
      }
      const base64Data = image.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
      if (base64Data.length > 4_000_000) {
        res.status(413).json({ ok: false, error: 'ছবির আকার অনেক বড় (সর্বোচ্চ ৩-৪ MB অনুমোদিত)।' });
        return;
      }
      const mimeMatch = image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
      const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ ok: false, error: 'GEMINI_API_KEY is not configured' });
        return;
      }

      const ai = new GoogleGenAI({ httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
      const prompt = `You are a pharmacist assistant in Bangladesh reading a handwritten or printed medical/dental prescription.
Extract ONLY medicine items visible in the prescription. Do NOT invent items not present.
Return a strict JSON object with key "items": an array of objects:
{
  "brandName": "e.g. Seclo",
  "strength": "e.g. 20 mg or 500 mg or empty string",
  "dosageForm": "Tablet | Capsule | Syrup | Suspension | Drop | Injection | Ointment",
  "dosageInstruction": "e.g. 1+0+1",
  "durationDays": number or 5,
  "suggestedQty": integer total pieces (e.g. 1+0+1 for 7 days = 14)
}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType, data: base64Data } },
              { text: prompt },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingBudget: 0 },
        },
      });

      const responseText = response.text || '';
      let parsed: { items?: unknown[] } | null = null;
      try {
        parsed = JSON.parse(responseText) as { items?: unknown[] };
      } catch {
        const match = responseText.match(/\{[\s\S]*\}/);
        if (match) parsed = JSON.parse(match[0]) as { items?: unknown[] };
      }
      const items = Array.isArray(parsed?.items) ? parsed.items.slice(0, 30) : [];
      res.json({ ok: true, items });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Prescription reading failed';
      console.error('Error in /api/ai/read-prescription:', err);
      res.status(500).json({ ok: false, error: msg });
    }
  });

  // ============================================================================
  // Live MedEx (https://medex.com.bd/) Direct Search & Price Sync Engine
  // ============================================================================
  const medexBrandCache = new Map<string, { fetchedAtMs: number; data: MedexBrandFetchResult }>();
  const medexSearchCache = new Map<string, { fetchedAtMs: number; items: any[] }>();
  const MEDEX_BRAND_CACHE_TTL_MS = 60 * 1000;
  const MEDEX_SEARCH_CACHE_TTL_MS = 90 * 1000;

  async function fetchMedexBrandDetail(url: string, bypassCache = false) {
    const cleanUrl = (
      url.startsWith('http') ? url : `${MEDEX_BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`
    ).split('?')[0];
    const cached = medexBrandCache.get(cleanUrl);
    if (!bypassCache && cached && Date.now() - cached.fetchedAtMs < MEDEX_BRAND_CACHE_TTL_MS) {
      return cached.data.item;
    }
    const html = await defaultMedexFetchHtml(cleanUrl, 6500);
    const parsed = parseMedexBrandDetailHtml(html, cleanUrl);
    if (!parsed) return null;
    return parsed;
  }

  async function searchMedexLive(query: string, limit = 24, bypassCache = false) {
    return searchMedexLiveUsingFetcher(query, {
      limit,
      bypassCache,
      fetchHtml: defaultMedexFetchHtml,
      brandCache: medexBrandCache,
      searchCache: medexSearchCache,
      brandCacheTtlMs: MEDEX_BRAND_CACHE_TTL_MS,
      searchCacheTtlMs: MEDEX_SEARCH_CACHE_TTL_MS,
    });
  }

  app.get('/api/medex/search', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const limit = parseInt(String(req.query.limit || '20'), 10) || 20;
      const refresh = req.query.refresh === '1' || req.query.refresh === 'true';

      if (q.length < 2) {
        res.json({ ok: true, source: 'medex.com.bd', query: q, fetchedAtMs: Date.now(), items: [] });
        return;
      }

      const items = await searchMedexLive(q, limit, refresh);
      res.json({
        ok: true,
        source: 'medex.com.bd',
        query: q,
        fetchedAtMs: Date.now(),
        items,
      });
    } catch (err: any) {
      console.error('Error in /api/medex/search:', err?.message || err);
      res.status(502).json({
        ok: false,
        error: err?.message || 'MedEx search failed',
        items: [],
      });
    }
  });

  app.post('/api/medex/sync-prices', async (req, res) => {
    try {
      const rawItems = Array.isArray(req.body?.items) ? req.body.items.slice(0, 12) : [];
      if (rawItems.length === 0) {
        res.json({ ok: true, fetchedAtMs: Date.now(), updatedItems: [] });
        return;
      }

      const settled = await Promise.allSettled(
        rawItems.map(async (entry: any) => {
          if (!entry) return null;
          if (entry.medexUrl && typeof entry.medexUrl === 'string' && entry.medexUrl.includes('medex.com.bd/brands/')) {
            const detail = await fetchMedexBrandDetail(entry.medexUrl, true);
            return detail ? { ...detail, targetCatalogId: entry.id } : null;
          }
          const q = `${entry.brandName || ''} ${entry.strength || ''}`.trim();
          if (q.length < 2) return null;
          const found = await searchMedexLive(q, 5, true);
          const normBrand = String(entry.brandName || '').trim().toLowerCase();
          const normStr = String(entry.strength || '').trim().toLowerCase();
          const matched =
            found.find(
              (f: any) =>
                f.brandName.toLowerCase() === normBrand &&
                (!normStr || f.strength.toLowerCase() === normStr)
            ) || found[0];
          return matched ? { ...matched, targetCatalogId: entry.id } : null;
        })
      );

      const updatedItems = settled
        .filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled' && Boolean(r.value))
        .map((r) => r.value);

      res.json({
        ok: true,
        source: 'medex.com.bd',
        fetchedAtMs: Date.now(),
        updatedItems,
      });
    } catch (err: any) {
      console.error('Error in /api/medex/sync-prices:', err?.message || err);
      res.status(502).json({
        ok: false,
        error: err?.message || 'MedEx price sync failed',
        updatedItems: [],
      });
    }
  });

  const distPath = path.join(process.cwd(), 'dist');
  const distIndexPath = path.join(distPath, 'index.html');
  const isProduction = process.env.NODE_ENV === 'production' || (fs.existsSync(distIndexPath) && process.env.NODE_ENV !== 'development');

  if (!isProduction) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath, { maxAge: '1d', index: false }));
    app.get('*', (_req, res) => {
      if (fs.existsSync(distIndexPath)) {
        res.sendFile(distIndexPath);
      } else {
        res.status(404).send('Application bundle is compiling. Please refresh in a moment.');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Iqbal Pharmacy persistent server running on http://0.0.0.0:${PORT} (PID ${process.pid})`);
  });

  process.on('SIGTERM', () => {
    console.log('SIGTERM signal received: closing HTTP server');
    server.close(() => {
      console.log('HTTP server closed');
      process.exit(0);
    });
  });

  process.on('SIGINT', () => {
    server.close(() => {
      process.exit(0);
    });
  });
}

startServer();
