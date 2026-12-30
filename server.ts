import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

dotenv.config();

interface StoredAdminRecord {
  name: string;
  email: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

interface SessionPayload {
  jti: string;
  name: string;
  email: string;
  role: 'super_admin';
  iat: number;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  adminSession?: SessionPayload;
}

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const STORE_DIR = process.env.ADMIN_STORE_DIR
  ? path.resolve(process.env.ADMIN_STORE_DIR)
  : path.resolve(process.cwd(), '.admin-data');
const STORE_FILE = path.join(STORE_DIR, 'admin-auth.json');
const SESSIONS_FILE = path.join(STORE_DIR, 'sessions.json');
const SESSION_COOKIE_NAME = 'hisabnexa_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 180; // 180 days persistent login (desktop app stays signed in until explicit logout)

interface PersistedSessionStore {
  secret: string;
  sessions: Record<string, number>; // jti -> exp unix seconds
}

function loadOrCreateSessionStore(): PersistedSessionStore {
  try {
    if (!fs.existsSync(STORE_DIR)) {
      fs.mkdirSync(STORE_DIR, { recursive: true, mode: 0o700 });
    }
    if (fs.existsSync(SESSIONS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8')) as Partial<PersistedSessionStore>;
      if (parsed && typeof parsed.secret === 'string' && parsed.secret.length >= 32) {
        const now = Math.floor(Date.now() / 1000);
        const cleanSessions: Record<string, number> = {};
        if (parsed.sessions && typeof parsed.sessions === 'object') {
          for (const [jti, exp] of Object.entries(parsed.sessions)) {
            if (typeof exp === 'number' && exp > now) {
              cleanSessions[jti] = exp;
            }
          }
        }
        return {
          secret: process.env.SESSION_SECRET?.trim() || parsed.secret,
          sessions: cleanSessions,
        };
      }
    }
  } catch {
    // Fallback to creating a fresh session store
  }
  const fresh: PersistedSessionStore = {
    secret: process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex'),
    sessions: {},
  };
  saveSessionStore(fresh);
  return fresh;
}

function saveSessionStore(store: PersistedSessionStore): void {
  try {
    if (!fs.existsSync(STORE_DIR)) {
      fs.mkdirSync(STORE_DIR, { recursive: true, mode: 0o700 });
    }
    const tmp = path.join(STORE_DIR, `sessions.${crypto.randomBytes(4).toString('hex')}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(store), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, SESSIONS_FILE);
  } catch {
    // Ignore transient disk errors
  }
}

const sessionStore = loadOrCreateSessionStore();
const SESSION_SECRET = sessionStore.secret;
const activeSessionIds = new Map<string, number>(Object.entries(sessionStore.sessions));

function persistActiveSessions(): void {
  const now = Math.floor(Date.now() / 1000);
  const obj: Record<string, number> = {};
  for (const [jti, exp] of activeSessionIds.entries()) {
    if (exp > now) obj[jti] = exp;
    else activeSessionIds.delete(jti);
  }
  saveSessionStore({ secret: SESSION_SECRET, sessions: obj });
}

// Simple per-IP login failure rate limiter (in-memory)
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_FAILURES = 10;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_IDENT_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/;

function normalizeValidSupabaseUrl(raw: string): string | null {
  const cleaned = raw.trim().replace(/^['"]+|['"]+$/g, '').replace(/\/+$/, '');
  if (!cleaned) return null;
  // Reject accidentally pasted API keys
  if (/^sb_(publishable|secret)_/i.test(cleaned) || cleaned.startsWith('eyJ')) return null;

  const withScheme =
    /^https?:\/\//i.test(cleaned)
      ? cleaned
      : /^[a-z0-9-]+\.supabase\.(co|in|net)$/i.test(cleaned)
      ? `https://${cleaned}`
      : '';
  if (!withScheme) return null;

  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function getServerSupabaseConfig(): {
  url: string;
  serviceKey: string;
  urlSource: 'SUPABASE_URL' | 'VITE_SUPABASE_URL';
} | null {
  const primaryUrl = normalizeValidSupabaseUrl(process.env.SUPABASE_URL || '');
  const fallbackUrl = normalizeValidSupabaseUrl(process.env.VITE_SUPABASE_URL || '');
  const url = primaryUrl || fallbackUrl;
  const urlSource: 'SUPABASE_URL' | 'VITE_SUPABASE_URL' = primaryUrl ? 'SUPABASE_URL' : 'VITE_SUPABASE_URL';

  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '');
  if (!url || !serviceKey) return null;
  // Reject accidentally pasted publishable key in service role slot
  if (/^sb_publishable_/i.test(serviceKey)) return null;

  return { url, serviceKey, urlSource };
}

let cachedSupabaseAdmin: SupabaseClient | null = null;
let cachedSupabaseAdminSig = '';

function getSupabaseAdminClient(): SupabaseClient | null {
  const cfg = getServerSupabaseConfig();
  if (!cfg) return null;
  const sig = `${cfg.url}::${cfg.serviceKey}`;
  if (cachedSupabaseAdmin && cachedSupabaseAdminSig === sig) {
    return cachedSupabaseAdmin;
  }
  cachedSupabaseAdmin = createClient(cfg.url, cfg.serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  cachedSupabaseAdminSig = sig;
  return cachedSupabaseAdmin;
}

function isSafeIdent(value: unknown): value is string {
  return typeof value === 'string' && SAFE_IDENT_PATTERN.test(value);
}

function sanitizeRowPayload(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!isSafeIdent(key)) continue;
    if (
      val === null ||
      typeof val === 'string' ||
      typeof val === 'number' ||
      typeof val === 'boolean'
    ) {
      out[key] = val;
    }
  }
  return out;
}

function isEnvManaged(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0);
}

function getEnvAdminEmail(): string | null {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  return email ? email : null;
}

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64);
  return { salt, hash: derived.toString('hex') };
}

function verifyPasswordScrypt(password: string, salt: string, expectedHashHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function verifyPasswordPlainTimingSafe(input: string, expected: string): boolean {
  const inputHash = crypto.createHash('sha256').update(input, 'utf8').digest();
  const expectedHash = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(inputHash, expectedHash);
}

function readStoredAdmin(): StoredAdminRecord | null {
  try {
    if (!fs.existsSync(STORE_FILE)) return null;
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAdminRecord>;
    if (
      typeof parsed.email === 'string' &&
      typeof parsed.salt === 'string' &&
      typeof parsed.passwordHash === 'string' &&
      parsed.email.length > 0 &&
      parsed.salt.length > 0 &&
      parsed.passwordHash.length > 0
    ) {
      return {
        name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : 'Admin',
        email: parsed.email.trim().toLowerCase(),
        salt: parsed.salt,
        passwordHash: parsed.passwordHash,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function ensureStoreDir(): void {
  if (!fs.existsSync(STORE_DIR)) {
    fs.mkdirSync(STORE_DIR, { recursive: true, mode: 0o700 });
  }
}

function writeStoredAdminExclusive(record: StoredAdminRecord): boolean {
  ensureStoreDir();
  const payload = JSON.stringify(record, null, 2);
  try {
    const fd = fs.openSync(STORE_FILE, 'wx', 0o600);
    try {
      fs.writeFileSync(fd, payload, 'utf8');
    } finally {
      fs.closeSync(fd);
    }
    return true;
  } catch (err) {
    const code = err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
    if (code === 'EEXIST') {
      return false;
    }
    throw err;
  }
}

function replaceStoredAdminAtomic(record: StoredAdminRecord): void {
  ensureStoreDir();
  const tmpFile = path.join(STORE_DIR, `admin-auth.${crypto.randomBytes(6).toString('hex')}.tmp`);
  fs.writeFileSync(tmpFile, JSON.stringify(record, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, STORE_FILE);
}

function signToken(name: string, email: string): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    jti: crypto.randomBytes(16).toString('hex'),
    name,
    email,
    role: 'super_admin',
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  activeSessionIds.set(payload.jti, payload.exp);
  persistActiveSessions();
  return `${payloadB64}.${sig}`;
}

function revokeSession(jti: string): void {
  activeSessionIds.delete(jti);
  persistActiveSessions();
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest();
  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return null;
  }
  if (expectedSig.length !== providedSig.length) return null;
  if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SessionPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!payload || typeof payload.jti !== 'string' || typeof payload.exp !== 'number') return null;
    if (payload.exp <= now) {
      revokeSession(payload.jti);
      return null;
    }
    if (!activeSessionIds.has(payload.jti)) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim().toLowerCase() === 'https') {
    return true;
  }
  return Boolean(req.secure);
}

function setAdminSessionCookie(req: Request, res: Response, token: string): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${SESSION_TTL_SECONDS}`,
    https ? 'SameSite=None' : 'SameSite=Lax',
    ...(https ? ['Secure'] : []),
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearAdminSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    https ? 'SameSite=None' : 'SameSite=Lax',
    ...(https ? ['Secure'] : []),
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}

function extractAdminToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && typeof header === 'string') {
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (match?.[1]) return match[1].trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

function requireAdminAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractAdminToken(req);
  if (!token) {
    res.status(401).json({ ok: false, error: 'Authentication required.' });
    return;
  }
  const session = verifyToken(token);
  if (!session) {
    res.status(401).json({ ok: false, error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.adminSession = session;
  next();
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) return true;
  return entry.count < MAX_LOGIN_FAILURES;
}

function recordLoginFailure(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearLoginFailures(ip: string): void {
  loginAttempts.delete(ip);
}

function sanitizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

function sanitizeString(raw: unknown, maxLen = 120): string {
  return typeof raw === 'string' ? raw.trim().slice(0, maxLen) : '';
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/admin/auth/status', (_req: Request, res: Response) => {
    const envManaged = isEnvManaged();
    const stored = envManaged ? null : readStoredAdmin();
    const initialized = envManaged || Boolean(stored);
    const adminEmailHint = envManaged ? getEnvAdminEmail() : stored?.email || null;
    res.json({
      ok: true,
      initialized,
      envManaged,
      adminEmailHint,
    });
  });

  app.post('/api/admin/auth/setup', (req: Request, res: Response) => {
    if (isEnvManaged() || readStoredAdmin()) {
      res.status(409).json({
        ok: false,
        error: 'Admin account is already configured. Please sign in with your email and password.',
      });
      return;
    }

    const name = sanitizeString(req.body?.name, 80) || 'Admin';
    const email = sanitizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!EMAIL_PATTERN.test(email)) {
      res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ ok: false, error: 'Password must be at least 6 characters long.' });
      return;
    }
    if (password.length > 200) {
      res.status(400).json({ ok: false, error: 'Password is too long.' });
      return;
    }

    const { salt, hash } = hashPassword(password);
    const nowIso = new Date().toISOString();
    const record: StoredAdminRecord = {
      name,
      email,
      salt,
      passwordHash: hash,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const created = writeStoredAdminExclusive(record);
    if (!created) {
      res.status(409).json({
        ok: false,
        error: 'Admin account was already configured. Please sign in.',
      });
      return;
    }

    const token = signToken(record.name, record.email);
    setAdminSessionCookie(req, res, token);
    res.status(201).json({
      ok: true,
      token,
      admin: {
        name: record.name,
        email: record.email,
        role: 'super_admin',
      },
    });
  });

  app.post('/api/admin/auth/login', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(ip)) {
      res.status(429).json({
        ok: false,
        error: 'Too many failed attempts. Please wait 15 minutes and try again.',
      });
      return;
    }

    const email = sanitizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ ok: false, error: 'Email and password are required.' });
      return;
    }

    if (isEnvManaged()) {
      const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
      const envEmail = getEnvAdminEmail();
      const emailOk = !envEmail || verifyPasswordPlainTimingSafe(email, envEmail);
      const passOk = verifyPasswordPlainTimingSafe(password, envPassword);
      if (!emailOk || !passOk) {
        recordLoginFailure(ip);
        res.status(401).json({ ok: false, error: 'Invalid admin email or password.' });
        return;
      }
      clearLoginFailures(ip);
      const resolvedEmail = envEmail || email;
      const token = signToken('Admin', resolvedEmail);
      setAdminSessionCookie(req, res, token);
      res.json({
        ok: true,
        token,
        admin: {
          name: 'Admin',
          email: resolvedEmail,
          role: 'super_admin',
        },
      });
      return;
    }

    const stored = readStoredAdmin();
    if (!stored) {
      res.status(404).json({
        ok: false,
        error: 'No admin account has been set up yet. Complete first-time setup first.',
      });
      return;
    }

    const emailOk = verifyPasswordPlainTimingSafe(email, stored.email);
    const passOk = verifyPasswordScrypt(password, stored.salt, stored.passwordHash);
    if (!emailOk || !passOk) {
      recordLoginFailure(ip);
      res.status(401).json({ ok: false, error: 'Invalid admin email or password.' });
      return;
    }

    clearLoginFailures(ip);
    const token = signToken(stored.name, stored.email);
    setAdminSessionCookie(req, res, token);
    res.json({
      ok: true,
      token,
      admin: {
        name: stored.name,
        email: stored.email,
        role: 'super_admin',
      },
    });
  });

  app.get('/api/admin/auth/me', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const session = req.adminSession!;
    const currentToken = extractAdminToken(req) || undefined;
    res.json({
      ok: true,
      token: currentToken,
      admin: {
        name: session.name,
        email: session.email,
        role: session.role,
      },
    });
  });

  app.post('/api/admin/auth/logout', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    const session = req.adminSession!;
    revokeSession(session.jti);
    clearAdminSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/admin/auth/change-credentials', requireAdminAuth, (req: AuthenticatedRequest, res: Response) => {
    if (isEnvManaged()) {
      res.status(403).json({
        ok: false,
        error: 'Admin credentials are managed via server environment secrets (ADMIN_EMAIL / ADMIN_PASSWORD).',
      });
      return;
    }

    const stored = readStoredAdmin();
    if (!stored) {
      res.status(404).json({ ok: false, error: 'Admin account not found.' });
      return;
    }

    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newName = sanitizeString(req.body?.newName, 80) || stored.name;
    const newEmail = sanitizeEmail(req.body?.newEmail) || stored.email;
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!verifyPasswordScrypt(currentPassword, stored.salt, stored.passwordHash)) {
      res.status(401).json({ ok: false, error: 'Current password is incorrect.' });
      return;
    }

    if (!EMAIL_PATTERN.test(newEmail)) {
      res.status(400).json({ ok: false, error: 'Please enter a valid new email address.' });
      return;
    }

    if (newPassword && (newPassword.length < 6 || newPassword.length > 200)) {
      res.status(400).json({ ok: false, error: 'New password must be between 6 and 200 characters.' });
      return;
    }

    const nextCreds = newPassword
      ? hashPassword(newPassword)
      : { salt: stored.salt, hash: stored.passwordHash };

    const updated: StoredAdminRecord = {
      name: newName,
      email: newEmail,
      salt: nextCreds.salt,
      passwordHash: nextCreds.hash,
      createdAt: stored.createdAt,
      updatedAt: new Date().toISOString(),
    };

    replaceStoredAdminAtomic(updated);

    // Revoke previous token and issue a fresh token for the updated credentials
    revokeSession(req.adminSession!.jti);
    const token = signToken(updated.name, updated.email);
    setAdminSessionCookie(req, res, token);

    res.json({
      ok: true,
      token,
      admin: {
        name: updated.name,
        email: updated.email,
        role: 'super_admin',
      },
    });
  });

  // Protected server-side Supabase Admin status check (never exposes keys)
  app.get('/api/admin/supabase/status', requireAdminAuth, (_req: AuthenticatedRequest, res: Response) => {
    const cfg = getServerSupabaseConfig();
    const validUrl =
      normalizeValidSupabaseUrl(process.env.SUPABASE_URL || '') ||
      normalizeValidSupabaseUrl(process.env.VITE_SUPABASE_URL || '');
    const rawKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim().replace(/^['"]+|['"]+$/g, '');
    const hasValidServiceKey = Boolean(rawKey) && !/^sb_publishable_/i.test(rawKey);
    res.json({
      ok: true,
      serverAdminEnabled: Boolean(cfg),
      hasUrl: Boolean(validUrl),
      hasServiceKey: hasValidServiceKey,
      urlSource: cfg ? cfg.urlSource : null,
    });
  });

  // Protected auth.users reader — returns real phone numbers, emails, and metadata from Supabase Auth
  app.post('/api/admin/supabase/auth-users', requireAdminAuth, async (_req: AuthenticatedRequest, res: Response) => {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      res.status(503).json({
        ok: false,
        needsServiceKey: true,
        error: 'Server-side SUPABASE_SERVICE_ROLE_KEY is not configured yet.',
      });
      return;
    }
    try {
      const { data, error } = await sb.auth.admin.listUsers({ page: 1, perPage: 1000 });
      if (error) {
        res.status(400).json({ ok: false, error: error.message });
        return;
      }
      const users = (data?.users || []).map((u) => ({
        id: u.id,
        email: u.email || null,
        phone: u.phone || null,
        created_at: u.created_at || null,
        last_sign_in_at: u.last_sign_in_at || null,
        banned_until: (u as { banned_until?: string | null }).banned_until || null,
        user_metadata: u.user_metadata || {},
      }));
      res.json({ ok: true, users });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to fetch auth users.',
      });
    }
  });

  // Protected server-side user update (bypasses RLS + syncs auth.users metadata so the app updates immediately)
  app.post('/api/admin/supabase/update-user', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      res.status(503).json({
        ok: false,
        needsServiceKey: true,
        error: 'Server-side SUPABASE_SERVICE_ROLE_KEY is not configured yet.',
      });
      return;
    }

    const table = req.body?.table;
    const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
    const idCandidatesRaw = Array.isArray(req.body?.idCandidates) ? req.body.idCandidates : ['id'];
    const idCandidates = idCandidatesRaw.filter(isSafeIdent);
    const payload = sanitizeRowPayload(req.body?.payload);
    const authMetadataPatch = sanitizeRowPayload(req.body?.authMetadataPatch);

    if (!userId) {
      res.status(400).json({ ok: false, error: 'Missing userId.' });
      return;
    }

    let updatedRows = 0;
    let tableError: string | undefined;

    if (isSafeIdent(table) && Object.keys(payload).length > 0 && idCandidates.length > 0) {
      const runUpdate = async (
        idCol: string,
        body: Record<string, unknown>
      ): Promise<{ data: unknown[] | null; error: { message: string } | null }> => {
        const resQuery = await sb
          .from(table)
          .update(body as never)
          .eq(idCol, userId)
          .select();
        return {
          data: Array.isArray(resQuery.data) ? resQuery.data : null,
          error: resQuery.error ? { message: resQuery.error.message } : null,
        };
      };

      // 1) Try full payload across candidate PK columns
      for (const idCol of idCandidates) {
        const { data, error } = await runUpdate(idCol, payload);
        if (!error && data && data.length > 0) {
          updatedRows = data.length;
          break;
        }
        if (error) tableError = error.message;
      }

      // 2) Fallback: update individual columns (trying 'active' if 'approved' hits a CHECK/enum constraint)
      if (updatedRows === 0) {
        const primaryIdCol = idCandidates[0];
        for (const [col, val] of Object.entries(payload)) {
          const single = await runUpdate(primaryIdCol, { [col]: val });
          if (!single.error && single.data && single.data.length > 0) {
            updatedRows += 1;
            continue;
          }
          if (single.error && val === 'approved') {
            const alt = await runUpdate(primaryIdCol, { [col]: 'active' });
            if (!alt.error && alt.data && alt.data.length > 0) {
              updatedRows += 1;
              continue;
            }
            if (alt.error) tableError = alt.error.message;
          } else if (single.error) {
            tableError = single.error.message;
          }
        }
      }
    }

    // Also update auth.users user_metadata so mobile/web apps checking Auth metadata see approval immediately
    let authUpdated = false;
    if (Object.keys(authMetadataPatch).length > 0) {
      try {
        const existingUser = await sb.auth.admin.getUserById(userId);
        if (!existingUser.error && existingUser.data.user) {
          const mergedMeta = {
            ...(existingUser.data.user.user_metadata || {}),
            ...authMetadataPatch,
          };
          const upd = await sb.auth.admin.updateUserById(userId, { user_metadata: mergedMeta });
          if (!upd.error) {
            authUpdated = true;
          }
        }
      } catch {
        // Ignore if userId is not an auth.users UUID
      }
    }

    if (updatedRows === 0 && !authUpdated) {
      res.status(400).json({
        ok: false,
        error: tableError || 'No matching row found to update in Supabase.',
      });
      return;
    }

    res.json({ ok: true, updatedRows, authUpdated });
  });

  // Protected server-side subscription upsert/update
  app.post('/api/admin/supabase/upsert-subscription', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      res.status(503).json({
        ok: false,
        needsServiceKey: true,
        error: 'Server-side SUPABASE_SERVICE_ROLE_KEY is not configured yet.',
      });
      return;
    }
    const table = req.body?.table;
    const existingId = typeof req.body?.existingId === 'string' ? req.body.existingId.trim() : '';
    const payload = sanitizeRowPayload(req.body?.payload);
    if (!isSafeIdent(table) || Object.keys(payload).length === 0) {
      res.status(400).json({ ok: false, error: 'Invalid subscription table or payload.' });
      return;
    }
    try {
      if (existingId && !existingId.startsWith('embedded-')) {
        const { error } = await sb.from(table).update(payload).eq('id', existingId);
        if (error) {
          res.status(400).json({ ok: false, error: error.message });
          return;
        }
        res.json({ ok: true });
        return;
      }
      const { error } = await sb.from(table).insert(payload);
      if (error) {
        res.status(400).json({ ok: false, error: error.message });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to save subscription.',
      });
    }
  });

  // Protected unified dashboard snapshot linking auth.users + profiles + businesses + subscriptions + all business_id data tables
  app.get('/api/admin/supabase/dashboard-snapshot', requireAdminAuth, async (_req: AuthenticatedRequest, res: Response) => {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      res.status(503).json({
        ok: false,
        needsServiceKey: true,
        error: 'Server-side SUPABASE_SERVICE_ROLE_KEY is not configured yet.',
      });
      return;
    }

    const safeStr = (val: unknown): string | null => {
      if (typeof val === 'string') {
        const t = val.trim();
        return t ? t : null;
      }
      if (typeof val === 'number' && Number.isFinite(val)) return String(val);
      return null;
    };

    const safeNum = (val: unknown): number | null => {
      if (typeof val === 'number' && Number.isFinite(val)) return val;
      if (typeof val === 'string' && val.trim() !== '') {
        const n = Number(val);
        if (Number.isFinite(n)) return n;
      }
      return null;
    };

    const rowBytes = (row: unknown): number => {
      try {
        return Buffer.byteLength(JSON.stringify(row), 'utf8');
      } catch {
        return 0;
      }
    };

    const safeSelect = async (tableName: string, limit = 1000): Promise<Record<string, unknown>[]> => {
      if (!isSafeIdent(tableName)) return [];
      try {
        const q = await sb.from(tableName).select('*').limit(limit);
        if (q.error || !Array.isArray(q.data)) return [];
        return q.data as Record<string, unknown>[];
      } catch {
        return [];
      }
    };

    try {
      const BUSINESS_TABLES: Array<{ name: string; category: 'product' | 'accounting' | 'other' }> = [
        { name: 'products', category: 'product' },
        { name: 'product_categories', category: 'product' },
        { name: 'inventory', category: 'product' },
        { name: 'stock_movements', category: 'product' },
        { name: 'sales', category: 'accounting' },
        { name: 'sale_items', category: 'accounting' },
        { name: 'sales_returns', category: 'accounting' },
        { name: 'invoices', category: 'accounting' },
        { name: 'purchases', category: 'accounting' },
        { name: 'purchase_items', category: 'accounting' },
        { name: 'purchase_returns', category: 'accounting' },
        { name: 'customers', category: 'other' },
        { name: 'customer_ledgers', category: 'accounting' },
        { name: 'suppliers', category: 'other' },
        { name: 'supplier_ledgers', category: 'accounting' },
        { name: 'expenses', category: 'accounting' },
        { name: 'income', category: 'accounting' },
        { name: 'cash_entries', category: 'accounting' },
        { name: 'payments', category: 'accounting' },
        { name: 'notifications', category: 'other' },
        { name: 'business_settings', category: 'other' },
        { name: 'business_members', category: 'other' },
        { name: 'subscription_requests', category: 'other' },
        { name: 'payment_requests', category: 'other' },
      ];

      const [
        authRes,
        profiles,
        businesses,
        rawSubscriptions,
        rawAdminNotifs,
        rawAuditLogs,
        ...businessTableRows
      ] = await Promise.all([
        sb.auth.admin.listUsers({ page: 1, perPage: 1000 }).catch(() => ({ data: { users: [] }, error: null })),
        safeSelect('profiles', 1000),
        safeSelect('businesses', 1000),
        safeSelect('subscriptions', 1000),
        safeSelect('admin_notifications', 200),
        safeSelect('admin_audit_logs', 300),
        ...BUSINESS_TABLES.map((t) => safeSelect(t.name, 1000)),
      ]);

      const tableRowsMap = new Map<string, Record<string, unknown>[]>();
      BUSINESS_TABLES.forEach((t, idx) => {
        tableRowsMap.set(t.name, businessTableRows[idx] || []);
      });

      const authById = new Map<
        string,
        {
          id: string;
          email: string | null;
          phone: string | null;
          created_at: string | null;
          last_sign_in_at: string | null;
          banned_until: string | null;
          user_metadata: Record<string, unknown>;
        }
      >();
      const authUsersList = authRes?.data?.users || [];
      for (const u of authUsersList) {
        authById.set(u.id, {
          id: u.id,
          email: u.email || null,
          phone: u.phone || null,
          created_at: u.created_at || null,
          last_sign_in_at: u.last_sign_in_at || null,
          banned_until: (u as { banned_until?: string | null }).banned_until || null,
          user_metadata: (u.user_metadata as Record<string, unknown>) || {},
        });
      }

      // Map businesses by owner_id and by id
      const businessByOwner = new Map<string, Record<string, unknown>>();
      const businessById = new Map<string, Record<string, unknown>>();
      for (const b of businesses) {
        const bid = safeStr(b.id);
        const oid = safeStr(b.owner_id);
        if (bid) businessById.set(bid, b);
        if (oid) {
          const prev = businessByOwner.get(oid);
          const prevStatus = safeStr(prev?.subscription_status)?.toLowerCase() || '';
          const curStatus = safeStr(b.subscription_status)?.toLowerCase() || '';
          if (!prev || (prevStatus !== 'active' && curStatus === 'active')) {
            businessByOwner.set(oid, b);
          }
        }
      }

      // Also track business membership links so staff/owners without owner_id still resolve
      const memberRows = tableRowsMap.get('business_members') || [];
      for (const m of memberRows) {
        const uid = safeStr(m.user_id);
        const bid = safeStr(m.business_id);
        if (uid && bid && !businessByOwner.has(uid) && businessById.has(bid)) {
          businessByOwner.set(uid, businessById.get(bid)!);
        }
      }

      const calcRemainingDays = (endDate: string | null): number | null => {
        if (!endDate) return null;
        const diff = new Date(endDate).getTime() - Date.now();
        if (!Number.isFinite(diff)) return null;
        return Math.ceil(diff / 86400000);
      };

      const calcProgressPercent = (startDate: string | null, endDate: string | null): number => {
        if (!startDate || !endDate) return 0;
        const start = new Date(startDate).getTime();
        const end = new Date(endDate).getTime();
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
        return Math.max(0, Math.min(100, Math.round(((Date.now() - start) / (end - start)) * 100)));
      };

      const normalizeSub = (row: Record<string, unknown>, idx: number) => {
        const id = safeStr(row.id) || `sub-${idx}`;
        const userId = safeStr(row.user_id);
        const businessId = safeStr(row.business_id);
        const planType = safeStr(row.plan_type) || 'Standard';
        const rawStatus = safeStr(row.status);
        const startDate = safeStr(row.start_date);
        const endDate = safeStr(row.expiry_date) || safeStr(row.end_date);
        const paymentStatus = safeStr(row.payment_status);
        const amount = safeNum(row.plan_price) ?? safeNum(row.amount);
        const currency = safeStr(row.currency) || 'BDT';
        const remainingDays = calcRemainingDays(endDate);
        const lowerStatus = (rawStatus || '').toLowerCase();
        const lowerPlan = planType.toLowerCase();
        const isTrial = lowerStatus.includes('trial') || (lowerPlan.includes('trial') && !safeNum(row.plan_price));

        let status: 'trial' | 'active' | 'expiring' | 'expired' | 'suspended' | 'cancelled' | 'none' = 'none';
        if (lowerStatus.includes('cancel')) status = 'cancelled';
        else if (lowerStatus.includes('suspend') || lowerStatus.includes('block')) status = 'suspended';
        else if (lowerStatus.includes('reject')) status = 'cancelled';
        else if (lowerStatus.includes('expire') || (endDate && (remainingDays ?? 0) < 0)) status = 'expired';
        else if (lowerStatus === 'pending') status = 'none';
        else if (isTrial && (lowerStatus.includes('trial') || lowerStatus.includes('active'))) status = 'trial';
        else if (lowerStatus.includes('active') || lowerStatus.includes('paid')) {
          status = endDate && remainingDays !== null && remainingDays > 0 && remainingDays <= 7 ? 'expiring' : 'active';
        }

        return {
          id,
          userId,
          businessId,
          planType,
          status,
          rawStatus,
          startDate,
          endDate,
          isTrial,
          paymentStatus,
          amount,
          currency,
          remainingDays,
          progressPercent: calcProgressPercent(startDate, endDate),
          raw: row,
        };
      };

      const subscriptions = rawSubscriptions.map((r, i) => normalizeSub(r, i));

      // Best subscription per user_id AND per business_id (preferring active/trial/newest)
      const rankSub = (s: ReturnType<typeof normalizeSub>): number => {
        if (s.status === 'active' || s.status === 'expiring') return 4;
        if (s.status === 'trial') return 3;
        if (s.status === 'expired') return 2;
        if ((s.rawStatus || '').toLowerCase() === 'pending') return 1;
        return 0;
      };
      const pickBetterSub = (
        existing: ReturnType<typeof normalizeSub> | undefined,
        candidate: ReturnType<typeof normalizeSub>
      ) => {
        if (!existing) return candidate;
        const tEx = new Date(safeStr(existing.raw.approved_at) || existing.startDate || safeStr(existing.raw.created_at) || 0).getTime();
        const tCa = new Date(safeStr(candidate.raw.approved_at) || candidate.startDate || safeStr(candidate.raw.created_at) || 0).getTime();
        const rEx = rankSub(existing);
        const rCa = rankSub(candidate);
        if (rCa > rEx && tCa >= tEx - 86400000) return candidate;
        if (tCa > tEx) {
          // Only replace active with pending if pending is strictly newer approval attempt
          if (rEx >= 3 && rCa < 2) return existing;
          return candidate;
        }
        return existing;
      };

      const subByUser = new Map<string, ReturnType<typeof normalizeSub>>();
      const subByBusiness = new Map<string, ReturnType<typeof normalizeSub>>();
      for (const s of subscriptions) {
        if (s.userId) subByUser.set(s.userId, pickBetterSub(subByUser.get(s.userId), s));
        if (s.businessId) subByBusiness.set(s.businessId, pickBetterSub(subByBusiness.get(s.businessId), s));
      }

      interface SoldProductLineAgg {
        id: string;
        productName: string;
        color: string | null;
        imei: string | null;
        quantity: number | null;
        unitPrice: number | null;
        totalPrice: number | null;
      }

      const pickColorValue = (row: Record<string, unknown> | undefined | null): string | null => {
        if (!row) return null;
        const candidates = [
          row.color,
          row.colour,
          row.product_color,
          row.variant_color,
          row.item_color,
          row.device_color,
          row.selected_color,
        ];
        for (const c of candidates) {
          const s = safeStr(c);
          if (s) return s;
        }
        return null;
      };

      const pickImeiValue = (row: Record<string, unknown> | undefined | null): string | null => {
        if (!row) return null;
        const parts: string[] = [];
        const addVal = (v: unknown) => {
          if (Array.isArray(v)) {
            for (const entry of v) addVal(entry);
            return;
          }
          const s = safeStr(v);
          if (s && !parts.includes(s)) parts.push(s);
        };
        addVal(row.imei);
        addVal(row.imei_number);
        addVal(row.imei_no);
        addVal(row.imei1);
        addVal(row.imei_1);
        addVal(row.imei2);
        addVal(row.imei_2);
        addVal(row.imeis);
        addVal(row.imei_list);
        if (parts.length === 0) {
          addVal(row.serial_number);
          addVal(row.serial_no);
          addVal(row.serial);
        }
        return parts.length > 0 ? parts.join(', ') : null;
      };

      const productRowById = new Map<string, Record<string, unknown>>();
      for (const pRow of tableRowsMap.get('products') || []) {
        const pid = safeStr(pRow.id);
        if (pid) productRowById.set(pid, pRow);
      }

      const saleItemsBySaleId = new Map<string, SoldProductLineAgg[]>();
      const buildSoldLine = (
        row: Record<string, unknown>,
        fallbackId: string
      ): SoldProductLineAgg => {
        const prodId = safeStr(row.product_id);
        const pRow = prodId ? productRowById.get(prodId) : undefined;
        const productName =
          safeStr(row.product_name) ||
          safeStr(row.item_name) ||
          safeStr(row.name) ||
          safeStr(pRow?.name) ||
          'Product';
        const color = pickColorValue(row) || pickColorValue(pRow);
        const imei = pickImeiValue(row) || pickImeiValue(pRow);
        const quantity = safeNum(row.quantity) ?? safeNum(row.qty);
        const unitPrice = safeNum(row.unit_price) ?? safeNum(row.selling_price) ?? safeNum(row.price);
        const totalPrice =
          safeNum(row.total_price) ??
          safeNum(row.line_total) ??
          safeNum(row.subtotal) ??
          safeNum(row.amount) ??
          (quantity !== null && unitPrice !== null ? quantity * unitPrice : null);
        return {
          id: safeStr(row.id) || fallbackId,
          productName,
          color,
          imei,
          quantity,
          unitPrice,
          totalPrice,
        };
      };

      (tableRowsMap.get('sale_items') || []).forEach((siRow, idx) => {
        const sid = safeStr(siRow.sale_id) || safeStr(siRow.invoice_id);
        if (!sid) return;
        const line = buildSoldLine(siRow, `si-${idx}`);
        const list = saleItemsBySaleId.get(sid) || [];
        list.push(line);
        saleItemsBySaleId.set(sid, list);
      });

      const extractEmbeddedSoldLines = (row: Record<string, unknown>): SoldProductLineAgg[] => {
        const rawList = row.items ?? row.sale_items ?? row.line_items ?? row.sold_items;
        let parsed: unknown = rawList;
        if (typeof rawList === 'string' && rawList.trim().startsWith('[')) {
          try {
            parsed = JSON.parse(rawList);
          } catch {
            parsed = null;
          }
        }
        if (!Array.isArray(parsed)) return [];
        return parsed
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .map((x, idx) => buildSoldLine(x, `emb-${idx}`));
      };

      interface UserContentAggItem {
        id: string;
        tableName: string;
        category: 'product' | 'accounting' | 'other';
        title: string;
        subtitle: string | null;
        amount: number | null;
        createdAt: string | null;
        color?: string | null;
        imei?: string | null;
        soldItems?: SoldProductLineAgg[];
        raw: Record<string, unknown>;
      }

      // Index all business data tables by business_id AND user_id
      interface UserContentAgg {
        totalRows: number;
        totalBytes: number;
        productCount: number;
        accountingCount: number;
        salesCount: number;
        salesTotalAmount: number;
        purchasesCount: number;
        customersCount: number;
        suppliersCount: number;
        expensesCount: number;
        incomeCount: number;
        cashEntriesCount: number;
        invoicesCount: number;
        stockMovementsCount: number;
        inventoryCount: number;
        products: UserContentAggItem[];
        sales: UserContentAggItem[];
        accountingEntries: UserContentAggItem[];
        tableUsageMap: Map<string, { tableName: string; category: 'product' | 'accounting' | 'other'; rowCount: number; bytes: number }>;
      }

      const contentByOwner = new Map<string, UserContentAgg>();
      const ensureAgg = (ownerId: string): UserContentAgg => {
        let agg = contentByOwner.get(ownerId);
        if (!agg) {
          agg = {
            totalRows: 0,
            totalBytes: 0,
            productCount: 0,
            accountingCount: 0,
            salesCount: 0,
            salesTotalAmount: 0,
            purchasesCount: 0,
            customersCount: 0,
            suppliersCount: 0,
            expensesCount: 0,
            incomeCount: 0,
            cashEntriesCount: 0,
            invoicesCount: 0,
            stockMovementsCount: 0,
            inventoryCount: 0,
            products: [],
            sales: [],
            accountingEntries: [],
            tableUsageMap: new Map(),
          };
          contentByOwner.set(ownerId, agg);
        }
        return agg;
      };

      const addTableUsage = (
        agg: UserContentAgg,
        tableName: string,
        category: 'product' | 'accounting' | 'other',
        bytes: number
      ) => {
        agg.totalRows += 1;
        agg.totalBytes += bytes;
        let t = agg.tableUsageMap.get(tableName);
        if (!t) {
          t = { tableName, category, rowCount: 0, bytes: 0 };
          agg.tableUsageMap.set(tableName, t);
        }
        t.rowCount += 1;
        t.bytes += bytes;
      };

      // Map business_id -> owner profile ids
      const ownerIdsByBusinessId = new Map<string, Set<string>>();
      for (const b of businesses) {
        const bid = safeStr(b.id);
        const oid = safeStr(b.owner_id);
        if (bid && oid) {
          if (!ownerIdsByBusinessId.has(bid)) ownerIdsByBusinessId.set(bid, new Set());
          ownerIdsByBusinessId.get(bid)!.add(oid);
        }
      }

      // Count own profile + business + subscription bytes first
      for (const p of profiles) {
        const uid = safeStr(p.id);
        if (!uid) continue;
        const agg = ensureAgg(uid);
        addTableUsage(agg, 'profiles', 'other', rowBytes(p));
      }
      for (const b of businesses) {
        const oid = safeStr(b.owner_id);
        if (!oid) continue;
        const agg = ensureAgg(oid);
        addTableUsage(agg, 'businesses', 'other', rowBytes(b));
      }
      for (const s of rawSubscriptions) {
        const target =
          safeStr(s.user_id) ||
          (safeStr(s.business_id) ? Array.from(ownerIdsByBusinessId.get(safeStr(s.business_id)!) || [])[0] : null);
        if (!target) continue;
        addTableUsage(ensureAgg(target), 'subscriptions', 'other', rowBytes(s));
      }

      // Aggregate every business-owned table row into its owner's content summary
      for (const meta of BUSINESS_TABLES) {
        const rows = tableRowsMap.get(meta.name) || [];
        for (const row of rows) {
          const bid = safeStr(row.business_id);
          const ownerSet = new Set<string>();
          if (bid && ownerIdsByBusinessId.has(bid)) {
            for (const oid of ownerIdsByBusinessId.get(bid)!) ownerSet.add(oid);
          }
          const directUid = safeStr(row.user_id) || safeStr(row.created_by) || safeStr(row.sold_by) || safeStr(row.purchased_by);
          if (ownerSet.size === 0 && directUid) {
            ownerSet.add(directUid);
          }
          if (ownerSet.size === 0) continue;

          const bytes = rowBytes(row);
          for (const oid of ownerSet) {
            const agg = ensureAgg(oid);
            addTableUsage(agg, meta.name, meta.category, bytes);

            if (meta.name === 'products') {
              agg.productCount += 1;
              if (agg.products.length < 40) {
                const stock = safeNum(row.stock_quantity);
                const unit = safeStr(row.unit) || '';
                const color = pickColorValue(row);
                const imei = pickImeiValue(row);
                agg.products.push({
                  id: safeStr(row.id) || `prod-${agg.products.length}`,
                  tableName: 'products',
                  category: 'product',
                  title: safeStr(row.name) || 'Product',
                  subtitle: [safeStr(row.category_name), stock !== null ? `Stock: ${stock}${unit ? ` ${unit}` : ''}` : null, safeStr(row.sku)]
                    .filter(Boolean)
                    .join(' · ') || null,
                  amount: safeNum(row.selling_price) ?? safeNum(row.purchase_price),
                  createdAt: safeStr(row.created_at),
                  color,
                  imei,
                  raw: row,
                });
              }
            } else if (meta.name === 'sales') {
              agg.salesCount += 1;
              agg.accountingCount += 1;
              const grand = safeNum(row.grand_total) ?? safeNum(row.subtotal) ?? 0;
              agg.salesTotalAmount += grand;
              if (agg.sales.length < 40) {
                const saleId = safeStr(row.id) || '';
                const embedded = extractEmbeddedSoldLines(row);
                const linked = saleId ? saleItemsBySaleId.get(saleId) || [] : [];
                const soldItems = linked.length > 0 ? linked : embedded;
                const color = pickColorValue(row);
                const imei = pickImeiValue(row);
                agg.sales.push({
                  id: saleId || `sale-${agg.sales.length}`,
                  tableName: 'sales',
                  category: 'accounting',
                  title: safeStr(row.invoice_number) || safeStr(row.customer_name) || 'Sale',
                  subtitle: [safeStr(row.customer_name), safeStr(row.payment_method), safeStr(row.status)].filter(Boolean).join(' · ') || null,
                  amount: grand,
                  createdAt: safeStr(row.created_at),
                  color,
                  imei,
                  soldItems: soldItems.length > 0 ? soldItems : undefined,
                  raw: row,
                });
              }
            } else if (meta.name === 'purchases') {
              agg.purchasesCount += 1;
              agg.accountingCount += 1;
            } else if (meta.name === 'customers') {
              agg.customersCount += 1;
            } else if (meta.name === 'suppliers') {
              agg.suppliersCount += 1;
            } else if (meta.name === 'expenses') {
              agg.expensesCount += 1;
              agg.accountingCount += 1;
            } else if (meta.name === 'income') {
              agg.incomeCount += 1;
              agg.accountingCount += 1;
            } else if (meta.name === 'cash_entries') {
              agg.cashEntriesCount += 1;
              agg.accountingCount += 1;
            } else if (meta.name === 'invoices') {
              agg.invoicesCount += 1;
              agg.accountingCount += 1;
            } else if (meta.name === 'stock_movements') {
              agg.stockMovementsCount += 1;
            } else if (meta.name === 'inventory') {
              agg.inventoryCount += 1;
            }

            if (meta.category === 'accounting' && meta.name !== 'sales' && agg.accountingEntries.length < 40) {
              const rowId = safeStr(row.id) || '';
              const saleRefId = safeStr(row.sale_id) || rowId;
              const linkedProd = safeStr(row.product_id) ? productRowById.get(safeStr(row.product_id)!) : undefined;
              const entryColor = pickColorValue(row) || (meta.name === 'sale_items' ? pickColorValue(linkedProd) : null);
              const entryImei = pickImeiValue(row) || (meta.name === 'sale_items' ? pickImeiValue(linkedProd) : null);
              const embedded = meta.name === 'invoices' ? extractEmbeddedSoldLines(row) : [];
              const linked =
                meta.name === 'invoices'
                  ? (saleRefId ? saleItemsBySaleId.get(saleRefId) || [] : []).length > 0
                    ? saleItemsBySaleId.get(saleRefId) || []
                    : rowId
                      ? saleItemsBySaleId.get(rowId) || []
                      : []
                  : [];
              const soldItems = linked.length > 0 ? linked : embedded;
              agg.accountingEntries.push({
                id: rowId || `${meta.name}-${agg.accountingEntries.length}`,
                tableName: meta.name,
                category: 'accounting',
                title:
                  safeStr(row.invoice_number) ||
                  safeStr(row.purchase_number) ||
                  safeStr(row.receipt_number) ||
                  safeStr(row.product_name) ||
                  safeStr(linkedProd?.name) ||
                  safeStr(row.category) ||
                  safeStr(row.party_name) ||
                  safeStr(row.note) ||
                  safeStr(row.description) ||
                  meta.name,
                subtitle: [meta.name, safeStr(row.payment_method) || safeStr(row.channel), safeStr(row.status)].filter(Boolean).join(' · '),
                amount: safeNum(row.grand_total) ?? safeNum(row.total_price) ?? safeNum(row.amount) ?? safeNum(row.debit_amount) ?? safeNum(row.credit_amount),
                createdAt: safeStr(row.created_at) || safeStr(row.entry_date) || safeStr(row.expense_date) || safeStr(row.income_date),
                color: entryColor,
                imei: entryImei,
                soldItems: soldItems.length > 0 ? soldItems : undefined,
                raw: row,
              });
            }
          }
        }
      }

      // Build unified users list merging profiles + businesses + subscriptions + auth.users
      const seenUserIds = new Set<string>();
      const normalizedUsers = profiles.map((p) => {
        const uid = safeStr(p.id) || '';
        seenUserIds.add(uid);
        const auth = authById.get(uid);
        const meta = auth?.user_metadata || {};
        const biz = businessByOwner.get(uid);
        const bizId = safeStr(biz?.id);
        const sub = (bizId && subByBusiness.get(bizId)) || subByUser.get(uid) || null;

        const name =
          safeStr(p.full_name) ||
          safeStr(meta.full_name) ||
          safeStr(meta.name) ||
          safeStr(biz?.name) ||
          (auth?.email ? auth.email.split('@')[0] : null) ||
          'Unnamed User';

        const shopName =
          safeStr(biz?.name) ||
          safeStr(p.shop_name) ||
          safeStr(meta.shop_name) ||
          safeStr(meta.business_name) ||
          null;

        const email = safeStr(p.email) || auth?.email || safeStr(meta.email) || null;
        const phone =
          safeStr(p.phone) ||
          safeStr(p.mobile_number) ||
          safeStr(biz?.phone) ||
          auth?.phone ||
          safeStr(meta.phone) ||
          safeStr(meta.mobile) ||
          safeStr(meta.phone_number) ||
          null;

        const address = safeStr(biz?.address) || safeStr(meta.address) || null;
        const role = safeStr(p.role) || safeStr(meta.role) || 'user';
        const systemRole = safeStr(p.system_role) || null;

        const profStatus = (safeStr(p.account_status) || '').toLowerCase();
        const bizStatus = (safeStr(biz?.subscription_status) || '').toLowerCase();
        const subRawStatus = (sub?.rawStatus || '').toLowerCase();

        const authBanned =
          Boolean(auth?.banned_until) &&
          new Date(auth!.banned_until!).getTime() > Date.now();
        const isBlocked = Boolean(p.is_blocked) || profStatus === 'blocked' || authBanned;
        const isSuspended = Boolean(p.is_suspended) || profStatus === 'suspended' || bizStatus === 'suspended';

        const profileApproved = profStatus === 'approved' || profStatus === 'active' || p.is_active === true;
        const businessApproved = bizStatus === 'active' || bizStatus === 'trial' || bizStatus === 'approved';
        const subApproved = subRawStatus === 'active' || subRawStatus === 'trial';

        let accountStatus:
          | 'pending'
          | 'approved'
          | 'recheck'
          | 'rejected'
          | 'cancelled'
          | 'blocked'
          | 'suspended'
          | 'deactivated'
          | 'unknown' = 'pending';
        let approvalSource: 'profile' | 'business' | 'subscription' | 'both' | null = null;

        if (isBlocked) accountStatus = 'blocked';
        else if (isSuspended) accountStatus = 'suspended';
        else if (profStatus.includes('reject') || bizStatus.includes('reject')) accountStatus = 'rejected';
        else if (profStatus.includes('cancel') || bizStatus.includes('cancel')) accountStatus = 'cancelled';
        else if (profStatus.includes('recheck')) accountStatus = 'recheck';
        else if (profileApproved && (businessApproved || subApproved)) {
          accountStatus = 'approved';
          approvalSource = 'both';
        } else if (businessApproved) {
          accountStatus = 'approved';
          approvalSource = 'business';
        } else if (subApproved) {
          accountStatus = 'approved';
          approvalSource = 'subscription';
        } else if (profileApproved) {
          accountStatus = 'approved';
          approvalSource = 'profile';
        } else {
          accountStatus = 'pending';
        }

        const isActive = accountStatus === 'approved' && !isBlocked && !isSuspended;

        // Synthesize subscription from business row if no dedicated subscriptions row matched
        let effectiveSub = sub;
        if (!effectiveSub && biz && (safeStr(biz.subscription_status) || safeStr(biz.subscription_expires_at))) {
          const endDate = safeStr(biz.subscription_expires_at);
          const startDate = safeStr(biz.subscription_start_at) || safeStr(biz.created_at);
          const rem = calcRemainingDays(endDate);
          const stLower = bizStatus;
          let st: 'trial' | 'active' | 'expiring' | 'expired' | 'suspended' | 'cancelled' | 'none' = 'none';
          if (stLower.includes('cancel')) st = 'cancelled';
          else if (stLower.includes('suspend')) st = 'suspended';
          else if (stLower.includes('expire') || (endDate && (rem ?? 0) < 0)) st = 'expired';
          else if (stLower.includes('trial')) st = 'trial';
          else if (stLower.includes('active')) st = endDate && rem !== null && rem > 0 && rem <= 7 ? 'expiring' : 'active';
          effectiveSub = {
            id: `biz-${bizId}`,
            userId: uid,
            businessId: bizId,
            planType: st === 'trial' ? 'Trial' : 'Business Plan',
            status: st,
            rawStatus: safeStr(biz.subscription_status),
            startDate,
            endDate,
            isTrial: st === 'trial',
            paymentStatus: st === 'active' ? 'paid' : null,
            amount: null,
            currency: 'BDT',
            remainingDays: rem,
            progressPercent: calcProgressPercent(startDate, endDate),
            raw: biz,
          };
        }

        const agg = contentByOwner.get(uid);
        const explicitUsage = safeNum(p.data_usage_bytes) || 0;
        const computedUsage = agg ? agg.totalBytes : rowBytes(p);
        const dataUsageBytes = Math.max(explicitUsage, computedUsage);
        const storageUsageBytes = safeNum(p.storage_usage_bytes);

        const approvedAt =
          safeStr(p.approved_at) ||
          safeStr(sub?.raw.approved_at) ||
          (businessApproved ? safeStr(biz?.subscription_start_at) : null) ||
          null;

        // Combine raw profile + key business metadata so "All Database Fields" shows everything
        const combinedRaw: Record<string, unknown> = {
          ...p,
          ...(biz
            ? {
                business_id: bizId,
                business_name: biz.name,
                business_phone: biz.phone,
                business_address: biz.address,
                business_subscription_status: biz.subscription_status,
                business_subscription_start_at: biz.subscription_start_at,
                business_subscription_expires_at: biz.subscription_expires_at,
              }
            : {}),
          ...(auth?.phone ? { auth_phone: auth.phone } : {}),
        };

        return {
          id: uid,
          raw: combinedRaw,
          name,
          shopName,
          email,
          phone,
          role,
          systemRole,
          address,
          businessId: bizId,
          businessStatus: safeStr(biz?.subscription_status),
          approvalSource,
          accountStatus,
          rawStatus: safeStr(p.account_status) || safeStr(biz?.subscription_status),
          createdAt: safeStr(p.created_at) || auth?.created_at || null,
          updatedAt: safeStr(p.updated_at) || safeStr(biz?.updated_at) || null,
          approvedAt,
          rejectedAt: safeStr(p.rejected_at),
          rejectionReason: safeStr(p.rejection_reason) || safeStr(p.recheck_note),
          lastLoginAt: safeStr(p.last_login_at) || auth?.last_sign_in_at || null,
          lastActiveAt: safeStr(p.last_active_at) || auth?.last_sign_in_at || null,
          lastSyncAt: safeStr(p.last_sync_at),
          loginCount: safeNum(p.login_count),
          dataUsageBytes,
          storageUsageBytes,
          isBlocked,
          isSuspended,
          isActive,
          subscription: effectiveSub,
        };
      });

      // Include any auth-only user without a profiles row
      for (const [uid, auth] of authById.entries()) {
        if (seenUserIds.has(uid)) continue;
        const meta = auth.user_metadata || {};
        normalizedUsers.push({
          id: uid,
          raw: { id: uid, email: auth.email, phone: auth.phone, ...meta },
          name: safeStr(meta.full_name) || safeStr(meta.name) || (auth.email ? auth.email.split('@')[0] : 'Auth User'),
          shopName: safeStr(meta.shop_name) || safeStr(meta.business_name) || null,
          email: auth.email,
          phone: auth.phone || safeStr(meta.phone) || safeStr(meta.mobile) || null,
          role: safeStr(meta.role) || 'user',
          systemRole: null,
          address: safeStr(meta.address) || null,
          businessId: null,
          businessStatus: null,
          approvalSource: null,
          accountStatus: 'pending',
          rawStatus: 'pending',
          createdAt: auth.created_at,
          updatedAt: auth.created_at,
          approvedAt: null,
          rejectedAt: null,
          rejectionReason: null,
          lastLoginAt: auth.last_sign_in_at,
          lastActiveAt: auth.last_sign_in_at,
          lastSyncAt: null,
          loginCount: null,
          dataUsageBytes: rowBytes(auth),
          storageUsageBytes: null,
          isBlocked: Boolean(auth.banned_until && new Date(auth.banned_until).getTime() > Date.now()),
          isSuspended: false,
          isActive: false,
          subscription: null,
        });
      }

      // Serialize userContent
      const userContent: Record<string, unknown> = {};
      for (const [uid, agg] of contentByOwner.entries()) {
        userContent[uid] = {
          totalRows: agg.totalRows,
          totalBytes: agg.totalBytes,
          productCount: agg.productCount,
          accountingCount: agg.accountingCount,
          salesCount: agg.salesCount,
          salesTotalAmount: agg.salesTotalAmount,
          purchasesCount: agg.purchasesCount,
          customersCount: agg.customersCount,
          suppliersCount: agg.suppliersCount,
          expensesCount: agg.expensesCount,
          incomeCount: agg.incomeCount,
          cashEntriesCount: agg.cashEntriesCount,
          invoicesCount: agg.invoicesCount,
          stockMovementsCount: agg.stockMovementsCount,
          inventoryCount: agg.inventoryCount,
          products: agg.products,
          sales: agg.sales,
          accountingEntries: agg.accountingEntries,
          tables: Array.from(agg.tableUsageMap.values()).sort((a, b) => b.bytes - a.bytes),
        };
      }

      const dbNotifications = rawAdminNotifs.map((n, i) => ({
        id: safeStr(n.id) || `notif-${i}`,
        title: safeStr(n.title) || 'Notification',
        message: safeStr(n.message) || '',
        category: (safeStr(n.category) || 'activity') as string,
        createdAt: safeStr(n.created_at) || new Date().toISOString(),
        read: Boolean(n.is_read),
        userId: safeStr(n.user_id),
        source: 'database' as const,
      }));

      const dbAuditLogs = rawAuditLogs
        .map((a, i) => ({
          id: safeStr(a.id) || `audit-${i}`,
          actorEmail: safeStr(a.actor_email),
          targetUserId: safeStr(a.target_user_id),
          action: safeStr(a.action) || 'Admin Action',
          details: safeStr(a.details),
          createdAt: safeStr(a.created_at) || new Date().toISOString(),
          source: 'database' as const,
        }))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      res.json({
        ok: true,
        users: normalizedUsers,
        subscriptions,
        activities: [],
        payments: [],
        dbNotifications,
        dbAuditLogs,
        userContent,
        tableErrors: {},
        lastLoadedAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to load dashboard snapshot.',
      });
    }
  });

  // Protected multi-table approval/status sync (updates profiles + businesses + subscriptions + auth.users + admin_audit_logs)
  app.post('/api/admin/supabase/sync-approval', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      res.status(503).json({
        ok: false,
        needsServiceKey: true,
        error: 'Server-side SUPABASE_SERVICE_ROLE_KEY is not configured yet.',
      });
      return;
    }

    const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
    const requestedBusinessId = typeof req.body?.businessId === 'string' ? req.body.businessId.trim() : '';
    const action = typeof req.body?.action === 'string' ? req.body.action.trim().toLowerCase() : '';
    const planType = typeof req.body?.planType === 'string' ? req.body.planType.trim() : '';
    const paymentStatus = typeof req.body?.paymentStatus === 'string' ? req.body.paymentStatus.trim() : 'paid';
    const mode = typeof req.body?.mode === 'string' ? req.body.mode.trim().toLowerCase() : 'paid';
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : '';
    const rawDuration = Number(req.body?.durationDays);
    const durationDays = Number.isFinite(rawDuration) && rawDuration > 0 ? Math.min(Math.round(rawDuration), 3650) : 365;

    if (!userId || !['approve', 'reject', 'recheck', 'cancel', 'block', 'unblock'].includes(action)) {
      res.status(400).json({ ok: false, error: 'Valid userId and action are required.' });
      return;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const endIso = new Date(now.getTime() + durationDays * 86400000).toISOString();
    const durationMonths = Math.max(1, Math.round(durationDays / 30));

    // Resolve business id if not passed
    let businessId = requestedBusinessId || null;
    if (!businessId) {
      const bq = await sb.from('businesses').select('id').eq('owner_id', userId).limit(1);
      if (!bq.error && Array.isArray(bq.data) && bq.data.length > 0) {
        businessId = String((bq.data[0] as Record<string, unknown>).id || '') || null;
      }
    }

    const profilePatch: Record<string, unknown> = { updated_at: nowIso };
    const businessPatch: Record<string, unknown> = { updated_at: nowIso };
    const authMetaPatch: Record<string, unknown> = {};
    let subTargetStatus: string | null = null;
    let auditAction = 'Account Updated';

    if (action === 'approve' || action === 'unblock') {
      const subStatus = mode === 'trial' ? 'trial' : 'active';
      Object.assign(profilePatch, {
        account_status: 'approved',
        is_active: true,
        is_blocked: false,
        is_suspended: false,
        approved_at: nowIso,
        rejection_reason: null,
        ...(mode !== 'none'
          ? {
              subscription_type: planType || (mode === 'trial' ? `${durationDays} Days Trial` : `${durationDays} Days Plan`),
              subscription_status: subStatus,
              subscription_start: nowIso,
              subscription_end: endIso,
            }
          : {}),
      });
      Object.assign(businessPatch, {
        subscription_status: 'active',
        ...(mode !== 'none' ? { subscription_start_at: nowIso, subscription_expires_at: endIso } : {}),
      });
      Object.assign(authMetaPatch, {
        account_status: 'approved',
        approval_status: 'approved',
        is_approved: true,
        approved: true,
        is_active: true,
        is_blocked: false,
        approved_at: nowIso,
        ...(mode !== 'none' ? { subscription_status: subStatus, subscription_end: endIso } : {}),
      });
      subTargetStatus = mode === 'none' ? null : subStatus;
      auditAction = action === 'unblock' ? 'User Unblocked' : 'Account Approved';
    } else if (action === 'reject') {
      Object.assign(profilePatch, {
        account_status: 'rejected',
        is_active: false,
        rejected_at: nowIso,
        rejection_reason: reason || null,
      });
      Object.assign(businessPatch, { subscription_status: 'rejected' });
      Object.assign(authMetaPatch, {
        account_status: 'rejected',
        approval_status: 'rejected',
        is_approved: false,
        approved: false,
        is_active: false,
        rejected_at: nowIso,
        rejection_reason: reason || '',
      });
      subTargetStatus = 'cancelled';
      auditAction = 'Account Rejected';
    } else if (action === 'recheck') {
      Object.assign(profilePatch, {
        account_status: 'recheck',
        is_active: false,
        recheck_note: reason || null,
      });
      Object.assign(businessPatch, { subscription_status: 'pending' });
      Object.assign(authMetaPatch, {
        account_status: 'recheck',
        approval_status: 'recheck',
        is_approved: false,
        approved: false,
        is_active: false,
        ...(reason ? { recheck_note: reason } : {}),
      });
      auditAction = 'Account Recheck';
    } else if (action === 'cancel') {
      Object.assign(profilePatch, {
        account_status: 'cancelled',
        is_active: false,
        subscription_status: 'cancelled',
        rejection_reason: reason || null,
      });
      Object.assign(businessPatch, { subscription_status: 'cancelled' });
      Object.assign(authMetaPatch, {
        account_status: 'cancelled',
        approval_status: 'cancelled',
        is_approved: false,
        approved: false,
        is_active: false,
      });
      subTargetStatus = 'cancelled';
      auditAction = 'Account Cancelled';
    } else if (action === 'block') {
      Object.assign(profilePatch, {
        account_status: 'blocked',
        is_active: false,
        is_blocked: true,
        is_suspended: true,
      });
      Object.assign(businessPatch, { subscription_status: 'suspended' });
      Object.assign(authMetaPatch, {
        account_status: 'blocked',
        is_blocked: true,
        is_active: false,
      });
      subTargetStatus = 'suspended';
      auditAction = 'User Blocked';
    }

    const updated = { profile: false, business: false, subscription: false, auth: false };
    const errors: string[] = [];

    // 1) Update profiles table
    try {
      const pRes = await sb.from('profiles').update(profilePatch as never).eq('id', userId).select('id');
      if (!pRes.error && Array.isArray(pRes.data) && pRes.data.length > 0) {
        updated.profile = true;
      } else if (pRes.error) {
        errors.push(`profiles: ${pRes.error.message}`);
      }
    } catch (e) {
      errors.push(`profiles: ${e instanceof Error ? e.message : 'failed'}`);
    }

    // 2) Update businesses table (where app admin panel stores approval/status)
    if (businessId) {
      try {
        const bRes = await sb.from('businesses').update(businessPatch as never).eq('id', businessId).select('id');
        if (!bRes.error && Array.isArray(bRes.data) && bRes.data.length > 0) {
          updated.business = true;
        } else if (bRes.error) {
          errors.push(`businesses: ${bRes.error.message}`);
        }
      } catch (e) {
        errors.push(`businesses: ${e instanceof Error ? e.message : 'failed'}`);
      }
    }

    // 3) Sync subscriptions table
    if (subTargetStatus) {
      try {
        if (action === 'approve' || action === 'unblock') {
          const existingQ = businessId
            ? await sb.from('subscriptions').select('id,status').eq('business_id', businessId).order('created_at', { ascending: false }).limit(5)
            : await sb.from('subscriptions').select('id,status').eq('user_id', userId).order('created_at', { ascending: false }).limit(5);

          const subPayload: Record<string, unknown> = {
            user_id: userId,
            ...(businessId ? { business_id: businessId } : {}),
            plan_type: planType || (mode === 'trial' ? `${durationDays} Days Trial` : `${durationDays} Days Plan`),
            status: subTargetStatus,
            payment_status: paymentStatus || (mode === 'trial' ? 'trial' : 'paid'),
            start_date: nowIso,
            end_date: endIso,
            expiry_date: endIso,
            duration_months: durationMonths,
            approved_at: nowIso,
            notes: reason || '',
            updated_at: nowIso,
          };

          const existingRows = !existingQ.error && Array.isArray(existingQ.data) ? (existingQ.data as Array<{ id: string; status?: string }>) : [];
          if (existingRows.length > 0) {
            const targetId = existingRows[0].id;
            const sUpd = await sb.from('subscriptions').update(subPayload as never).eq('id', targetId).select('id');
            if (!sUpd.error && Array.isArray(sUpd.data) && sUpd.data.length > 0) {
              updated.subscription = true;
            } else {
              const sIns = await sb.from('subscriptions').insert(subPayload as never);
              if (!sIns.error) updated.subscription = true;
              else errors.push(`subscriptions: ${sIns.error.message}`);
            }
          } else {
            const sIns = await sb.from('subscriptions').insert(subPayload as never);
            if (!sIns.error) updated.subscription = true;
            else errors.push(`subscriptions: ${sIns.error.message}`);
          }
        } else {
          const matchCol = businessId ? 'business_id' : 'user_id';
          const matchVal = businessId || userId;
          const sUpd = await sb
            .from('subscriptions')
            .update({ status: subTargetStatus, updated_at: nowIso } as never)
            .eq(matchCol, matchVal)
            .select('id');
          if (!sUpd.error) updated.subscription = true;
        }
      } catch (e) {
        errors.push(`subscriptions: ${e instanceof Error ? e.message : 'failed'}`);
      }
    }

    // 4) Sync auth.users user_metadata
    try {
      const existingAuth = await sb.auth.admin.getUserById(userId);
      if (!existingAuth.error && existingAuth.data.user) {
        const mergedMeta = {
          ...(existingAuth.data.user.user_metadata || {}),
          ...authMetaPatch,
        };
        const updAuth = await sb.auth.admin.updateUserById(userId, { user_metadata: mergedMeta });
        if (!updAuth.error) updated.auth = true;
      }
    } catch {
      // Ignore if userId is not an auth UUID
    }

    // 5) Write audit log
    try {
      await sb.from('admin_audit_logs').insert({
        actor_email: req.adminSession?.email || null,
        target_user_id: userId,
        ...(businessId ? { target_business_id: businessId } : {}),
        action: auditAction,
        details:
          action === 'approve'
            ? `Approved (${planType || `${durationDays} days`}, synced profile + business + subscription + auth)`
            : reason || auditAction,
      } as never);
    } catch {
      // Audit log failure must not block approval
    }

    if (!updated.profile && !updated.business && !updated.auth) {
      res.status(400).json({
        ok: false,
        error: errors.join(' | ') || 'Could not update user in Supabase.',
      });
      return;
    }

    res.json({ ok: true, updated, businessId, warnings: errors.length > 0 ? errors : undefined });
  });

  // Protected: Direct password reset / set new password for any Supabase Auth user
  app.post('/api/admin/supabase/set-password', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      res.status(503).json({
        ok: false,
        needsServiceKey: true,
        error: 'Server-side SUPABASE_SERVICE_ROLE_KEY is not configured yet.',
      });
      return;
    }
    const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!userId) {
      res.status(400).json({ ok: false, error: 'Missing userId.' });
      return;
    }
    if (newPassword.length < 6 || newPassword.length > 200) {
      res.status(400).json({ ok: false, error: 'Password must be between 6 and 200 characters.' });
      return;
    }
    try {
      const { error } = await sb.auth.admin.updateUserById(userId, { password: newPassword });
      if (error) {
        res.status(400).json({ ok: false, error: error.message });
        return;
      }
      await sb.from('admin_audit_logs').insert({
        actor_email: req.adminSession?.email || null,
        target_user_id: userId,
        action: 'Password Reset',
        details: 'Admin directly set a new password for this user account.',
      } as never);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to update user password.',
      });
    }
  });

  // Protected: Generate password recovery link for any user email
  app.post('/api/admin/supabase/send-reset-link', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      res.status(503).json({
        ok: false,
        needsServiceKey: true,
        error: 'Server-side SUPABASE_SERVICE_ROLE_KEY is not configured yet.',
      });
      return;
    }
    const email = sanitizeEmail(req.body?.email);
    const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
    if (!email || !EMAIL_PATTERN.test(email)) {
      res.status(400).json({ ok: false, error: 'Valid user email is required to generate a recovery link.' });
      return;
    }
    try {
      const { data, error } = await sb.auth.admin.generateLink({
        type: 'recovery',
        email,
      });
      if (error) {
        res.status(400).json({ ok: false, error: error.message });
        return;
      }
      const actionLink = (data as { properties?: { action_link?: string } } | null)?.properties?.action_link || null;
      await sb.from('admin_audit_logs').insert({
        actor_email: req.adminSession?.email || null,
        target_user_id: userId || null,
        action: 'Password Reset Link Generated',
        details: `Generated recovery link for ${email}.`,
      } as never);
      res.json({ ok: true, actionLink });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to generate password reset link.',
      });
    }
  });

  // Protected: Mark admin_notifications as read (single or all)
  app.post('/api/admin/supabase/mark-notifications-read', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      res.status(503).json({ ok: false, needsServiceKey: true, error: 'Service key not configured.' });
      return;
    }
    const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
    const markAll = Boolean(req.body?.markAll);
    try {
      if (markAll) {
        const { error } = await sb
          .from('admin_notifications')
          .update({ is_read: true } as never)
          .eq('is_read', false);
        if (error) {
          res.status(400).json({ ok: false, error: error.message });
          return;
        }
        res.json({ ok: true });
        return;
      }
      if (!id) {
        res.status(400).json({ ok: false, error: 'Notification id or markAll required.' });
        return;
      }
      const { error } = await sb
        .from('admin_notifications')
        .update({ is_read: true } as never)
        .eq('id', id);
      if (error) {
        res.status(400).json({ ok: false, error: error.message });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to update notification.' });
    }
  });

  // Protected: Read app_settings (subscription fee, payment phone numbers, instructions, APK info) + pending payment/subscription requests
  app.get('/api/admin/supabase/app-settings', requireAdminAuth, async (_req: AuthenticatedRequest, res: Response) => {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      res.status(503).json({ ok: false, needsServiceKey: true, error: 'Service key not configured.' });
      return;
    }
    try {
      const [settingsRes, subReqRes, payReqRes] = await Promise.all([
        sb.from('app_settings').select('*').eq('id', 1).limit(1),
        sb.from('subscription_requests').select('*').order('created_at', { ascending: false }).limit(100),
        sb.from('payment_requests').select('*').order('created_at', { ascending: false }).limit(100),
      ]);
      const settings =
        !settingsRes.error && Array.isArray(settingsRes.data) && settingsRes.data.length > 0
          ? settingsRes.data[0]
          : null;
      const subscriptionRequests =
        !subReqRes.error && Array.isArray(subReqRes.data) ? subReqRes.data : [];
      const paymentRequests =
        !payReqRes.error && Array.isArray(payReqRes.data) ? payReqRes.data : [];
      res.json({ ok: true, settings, subscriptionRequests, paymentRequests });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to load app settings.' });
    }
  });

  // Protected: Update app_settings (subscription fee, duration, bKash/Nagad/Rocket phone numbers, instructions, notice toggles)
  app.post('/api/admin/supabase/app-settings', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      res.status(503).json({ ok: false, needsServiceKey: true, error: 'Service key not configured.' });
      return;
    }
    const raw = req.body || {};
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if (typeof raw.app_name === 'string') patch.app_name = raw.app_name.trim().slice(0, 120) || 'HisabNexa';
    if (typeof raw.app_tagline === 'string') patch.app_tagline = raw.app_tagline.trim().slice(0, 200);
    if (typeof raw.bkash_number === 'string') patch.bkash_number = raw.bkash_number.trim().slice(0, 40);
    if (typeof raw.nagad_number === 'string') patch.nagad_number = raw.nagad_number.trim().slice(0, 40);
    if (typeof raw.rocket_number === 'string') patch.rocket_number = raw.rocket_number.trim().slice(0, 40);
    if (typeof raw.payment_instructions === 'string') {
      patch.payment_instructions = raw.payment_instructions.trim().slice(0, 2000);
    }
    if (typeof raw.notifications_enabled === 'boolean') {
      patch.notifications_enabled = raw.notifications_enabled;
    }
    if (typeof raw.apk_download_url === 'string') {
      patch.apk_download_url = raw.apk_download_url.trim().slice(0, 500) || null;
    }
    if (typeof raw.apk_release_notes === 'string') {
      patch.apk_release_notes = raw.apk_release_notes.trim().slice(0, 2000) || null;
    }
    if (raw.subscription_price !== undefined && raw.subscription_price !== null && raw.subscription_price !== '') {
      const price = Number(raw.subscription_price);
      if (!Number.isFinite(price) || price < 0 || price > 10000000) {
        res.status(400).json({ ok: false, error: 'Invalid subscription price.' });
        return;
      }
      patch.subscription_price = price;
    }
    if (
      raw.subscription_duration_months !== undefined &&
      raw.subscription_duration_months !== null &&
      raw.subscription_duration_months !== ''
    ) {
      const months = Math.round(Number(raw.subscription_duration_months));
      if (!Number.isFinite(months) || months < 1 || months > 120) {
        res.status(400).json({ ok: false, error: 'Duration must be between 1 and 120 months.' });
        return;
      }
      patch.subscription_duration_months = months;
    }

    try {
      const existing = await sb.from('app_settings').select('id').eq('id', 1).limit(1);
      if (!existing.error && Array.isArray(existing.data) && existing.data.length > 0) {
        const upd = await sb.from('app_settings').update(patch as never).eq('id', 1).select('*').single();
        if (upd.error) {
          res.status(400).json({ ok: false, error: upd.error.message });
          return;
        }
        res.json({ ok: true, settings: upd.data });
        return;
      }
      const ins = await sb.from('app_settings').insert({ id: 1, ...patch } as never).select('*').single();
      if (ins.error) {
        res.status(400).json({ ok: false, error: ins.error.message });
        return;
      }
      res.json({ ok: true, settings: ins.data });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to save app settings.' });
    }
  });

  // Protected: Publish a new notification into the app's `notifications` table (single user OR all users/businesses)
  app.post('/api/admin/supabase/send-notification', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      res.status(503).json({ ok: false, needsServiceKey: true, error: 'Service key not configured.' });
      return;
    }
    const title = sanitizeString(req.body?.title, 180);
    const message = sanitizeString(req.body?.message, 1500);
    const type = sanitizeString(req.body?.type, 40) || 'announcement';
    const targetUserId = typeof req.body?.targetUserId === 'string' ? req.body.targetUserId.trim() : '';
    const targetBusinessId = typeof req.body?.targetBusinessId === 'string' ? req.body.targetBusinessId.trim() : '';

    if (!title || !message) {
      res.status(400).json({ ok: false, error: 'Notification title and message are required.' });
      return;
    }

    try {
      let sentCount = 0;
      if (targetUserId) {
        let bizId: string | null = targetBusinessId || null;
        if (!bizId) {
          const bq = await sb.from('businesses').select('id').eq('owner_id', targetUserId).limit(1);
          if (!bq.error && Array.isArray(bq.data) && bq.data.length > 0) {
            bizId = String((bq.data[0] as Record<string, unknown>).id || '') || null;
          }
        }
        const ins = await sb.from('notifications').insert({
          user_id: targetUserId,
          ...(bizId ? { business_id: bizId } : {}),
          type,
          title,
          message,
          is_read: false,
        } as never);
        if (ins.error) {
          res.status(400).json({ ok: false, error: ins.error.message });
          return;
        }
        sentCount = 1;
      } else {
        // Broadcast to all users/businesses so every user sees it inside the app
        const [bizRes, profRes] = await Promise.all([
          sb.from('businesses').select('id,owner_id').limit(1000),
          sb.from('profiles').select('id').limit(1000),
        ]);
        const rowsToInsert: Array<Record<string, unknown>> = [];
        const coveredOwners = new Set<string>();

        if (!bizRes.error && Array.isArray(bizRes.data)) {
          for (const b of bizRes.data as Array<{ id: string; owner_id?: string | null }>) {
            rowsToInsert.push({
              business_id: b.id,
              user_id: b.owner_id || null,
              type,
              title,
              message,
              is_read: false,
            });
            if (b.owner_id) coveredOwners.add(b.owner_id);
          }
        }
        if (!profRes.error && Array.isArray(profRes.data)) {
          for (const p of profRes.data as Array<{ id: string }>) {
            if (coveredOwners.has(p.id)) continue;
            rowsToInsert.push({
              user_id: p.id,
              type,
              title,
              message,
              is_read: false,
            });
          }
        }

        if (rowsToInsert.length > 0) {
          const ins = await sb.from('notifications').insert(rowsToInsert as never);
          if (ins.error) {
            res.status(400).json({ ok: false, error: ins.error.message });
            return;
          }
          sentCount = rowsToInsert.length;
        } else {
          const ins = await sb.from('notifications').insert({
            type,
            title,
            message,
            is_read: false,
          } as never);
          if (ins.error) {
            res.status(400).json({ ok: false, error: ins.error.message });
            return;
          }
          sentCount = 1;
        }
      }

      // Also save a copy in admin_audit_logs
      try {
        await sb.from('admin_audit_logs').insert({
          actor_email: req.adminSession?.email || null,
          target_user_id: targetUserId || null,
          action: 'Notification Sent',
          details: `${title} (${sentCount} recipient${sentCount === 1 ? '' : 's'})`,
        } as never);
      } catch {
        // Ignore audit errors
      }

      res.json({ ok: true, sentCount });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to send notification.' });
    }
  });

  // Protected: Approve or reject a subscription_requests / payment_requests row
  app.post('/api/admin/supabase/review-payment-request', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const sb = getSupabaseAdminClient();
    if (!sb) {
      res.status(503).json({ ok: false, needsServiceKey: true, error: 'Service key not configured.' });
      return;
    }
    const table = req.body?.table === 'payment_requests' ? 'payment_requests' : 'subscription_requests';
    const requestId = typeof req.body?.requestId === 'string' ? req.body.requestId.trim() : '';
    const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
    const reason = sanitizeString(req.body?.reason, 500);
    if (!requestId) {
      res.status(400).json({ ok: false, error: 'Missing requestId.' });
      return;
    }
    try {
      const patch: Record<string, unknown> =
        table === 'subscription_requests'
          ? {
              status: decision,
              reviewed_at: new Date().toISOString(),
              ...(decision === 'rejected' && reason ? { rejection_reason: reason } : {}),
            }
          : { status: decision };

      const upd = await sb.from(table).update(patch as never).eq('id', requestId).select('*').single();
      if (upd.error) {
        res.status(400).json({ ok: false, error: upd.error.message });
        return;
      }
      res.json({ ok: true, request: upd.data });
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Failed to review request.' });
    }
  });

  // ==================== Mobile Brands & Models Master Catalog ====================
  interface MobileBrandRecord {
    id: string;
    name: string;
    category: 'mobile';
    models: string[];
    isActive: boolean;
    updatedAt: string;
  }

  const MOBILE_CATALOG_FILE = path.join(STORE_DIR, 'mobile-catalog.json');

  const slugifyBrand = (name: string): string =>
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `brand-${Date.now()}`;

  const dedupeModels = (rawList: string[]): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const entry of rawList) {
      const cleaned = entry.trim().slice(0, 120);
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(cleaned);
      }
    }
    return out;
  };

  const DEFAULT_MOBILE_CATALOG: Array<{ name: string; models: string[] }> = [
    {
      name: 'Apple',
      models: [
        'iPhone 16 Pro Max', 'iPhone 16 Pro', 'iPhone 16 Plus', 'iPhone 16',
        'iPhone 15 Pro Max', 'iPhone 15 Pro', 'iPhone 15 Plus', 'iPhone 15',
        'iPhone 14 Pro Max', 'iPhone 14 Pro', 'iPhone 14 Plus', 'iPhone 14',
        'iPhone 13 Pro Max', 'iPhone 13 Pro', 'iPhone 13', 'iPhone 13 mini',
        'iPhone 12 Pro Max', 'iPhone 12', 'iPhone 11', 'iPhone SE (3rd Gen)',
      ],
    },
    {
      name: 'Samsung',
      models: [
        'Galaxy S25 Ultra', 'Galaxy S25+', 'Galaxy S25',
        'Galaxy S24 Ultra', 'Galaxy S24+', 'Galaxy S24', 'Galaxy S24 FE',
        'Galaxy S23 Ultra', 'Galaxy S23 FE', 'Galaxy Z Fold6', 'Galaxy Z Flip6',
        'Galaxy A55 5G', 'Galaxy A54 5G', 'Galaxy A35 5G', 'Galaxy A25 5G',
        'Galaxy A16 5G', 'Galaxy A15', 'Galaxy A06', 'Galaxy M55', 'Galaxy M35', 'Galaxy F15',
      ],
    },
    {
      name: 'Oppo',
      models: [
        'Reno 13 Pro', 'Reno 13', 'Reno 12 Pro', 'Reno 12 F', 'Reno 11 Pro', 'Reno 11 F',
        'Find X8 Pro', 'Find X8', 'A3 Pro', 'A3x', 'A60', 'A58', 'A38', 'A18', 'F27 Pro+', 'F25 Pro',
      ],
    },
    {
      name: 'Vivo',
      models: [
        'X200 Pro', 'X200', 'V40 Pro', 'V40', 'V40 Lite', 'V30 Pro', 'V30', 'V30e',
        'Y200', 'Y100', 'Y28s', 'Y28', 'Y18', 'Y03', 'T3 5G',
      ],
    },
    {
      name: 'Xiaomi',
      models: [
        'Xiaomi 15 Ultra', 'Xiaomi 15', 'Xiaomi 14 Ultra', 'Xiaomi 14T Pro', 'Xiaomi 14T',
        'Xiaomi 14', 'Xiaomi 13T Pro', 'Xiaomi 13T',
      ],
    },
    {
      name: 'Redmi',
      models: [
        'Redmi Note 14 Pro+', 'Redmi Note 14 Pro', 'Redmi Note 14',
        'Redmi Note 13 Pro+ 5G', 'Redmi Note 13 Pro', 'Redmi Note 13',
        'Redmi 14C', 'Redmi 13C', 'Redmi 13', 'Redmi 12', 'Redmi A3x', 'Redmi A3',
      ],
    },
    {
      name: 'POCO',
      models: [
        'POCO F6 Pro', 'POCO F6', 'POCO X7 Pro', 'POCO X6 Pro', 'POCO X6',
        'POCO M6 Pro', 'POCO M6', 'POCO C75', 'POCO C65',
      ],
    },
    {
      name: 'Realme',
      models: [
        'Realme GT 7 Pro', 'Realme GT 6T', 'Realme 14 Pro+', 'Realme 13 Pro+', 'Realme 13 Pro',
        'Realme 12+ 5G', 'Realme 12 Pro+', 'Realme C75', 'Realme C67', 'Realme C65', 'Realme C61',
        'Realme Narzo 70 Pro', 'Realme Note 60',
      ],
    },
    {
      name: 'OnePlus',
      models: [
        'OnePlus 13', 'OnePlus 13R', 'OnePlus 12', 'OnePlus 12R', 'OnePlus 11',
        'OnePlus Nord 4', 'OnePlus Nord CE4', 'OnePlus Nord CE4 Lite', 'OnePlus Nord CE3 Lite',
      ],
    },
    {
      name: 'Tecno',
      models: [
        'Camon 30 Premier', 'Camon 30 Pro', 'Camon 30', 'Camon 30S',
        'Spark 30 Pro', 'Spark 30C', 'Spark 20 Pro+', 'Spark 20C',
        'Pova 6 Pro', 'Pova 6 Neo', 'Phantom V Fold2', 'Pop 9',
      ],
    },
    {
      name: 'Infinix',
      models: [
        'GT 20 Pro', 'Zero 40 5G', 'Note 40 Pro+', 'Note 40 Pro', 'Note 40',
        'Hot 50 Pro+', 'Hot 50i', 'Hot 40 Pro', 'Hot 40i', 'Smart 9', 'Smart 8 Pro',
      ],
    },
    {
      name: 'Google Pixel',
      models: [
        'Pixel 9 Pro XL', 'Pixel 9 Pro', 'Pixel 9', 'Pixel 8a', 'Pixel 8 Pro', 'Pixel 8',
        'Pixel 7a', 'Pixel 7 Pro', 'Pixel 7',
      ],
    },
    {
      name: 'Motorola',
      models: [
        'Edge 50 Ultra', 'Edge 50 Pro', 'Edge 50 Fusion', 'Edge 50 Neo',
        'Moto G85 5G', 'Moto G64', 'Moto G45 5G', 'Moto G35', 'Razr 50 Ultra',
      ],
    },
    {
      name: 'Honor',
      models: [
        'Honor Magic6 Pro', 'Honor 200 Pro', 'Honor 200', 'Honor 200 Lite',
        'Honor X9c', 'Honor X9b', 'Honor X8b', 'Honor X7b',
      ],
    },
    {
      name: 'Nothing',
      models: ['Nothing Phone (2a) Plus', 'Nothing Phone (2a)', 'Nothing Phone (2)', 'CMF Phone 1'],
    },
    {
      name: 'Itel',
      models: ['Itel S25 Ultra', 'Itel S24', 'Itel P65', 'Itel P55 5G', 'Itel A80', 'Itel A70'],
    },
    {
      name: 'Symphony',
      models: ['Symphony Z70', 'Symphony Z60 Plus', 'Symphony Helio 50', 'Symphony Innova 30', 'Symphony Atom 5'],
    },
    {
      name: 'Walton',
      models: ['Walton NEXG N74', 'Walton NEXG N26', 'Walton Orbit Y52', 'Walton XANON X21'],
    },
    {
      name: 'Nokia',
      models: ['Nokia G42 5G', 'Nokia C32', 'Nokia HMD Crest', 'Nokia 105', 'Nokia 110'],
    },
  ];

  const loadLocalMobileCatalog = (): MobileBrandRecord[] => {
    try {
      if (fs.existsSync(MOBILE_CATALOG_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(MOBILE_CATALOG_FILE, 'utf8'));
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed as MobileBrandRecord[];
        }
      }
    } catch {
      // fall through to seed
    }
    const now = new Date().toISOString();
    const seeded: MobileBrandRecord[] = DEFAULT_MOBILE_CATALOG.map((b) => ({
      id: slugifyBrand(b.name),
      name: b.name,
      category: 'mobile',
      models: dedupeModels(b.models),
      isActive: true,
      updatedAt: now,
    }));
    try {
      fs.mkdirSync(STORE_DIR, { recursive: true });
      fs.writeFileSync(MOBILE_CATALOG_FILE, JSON.stringify(seeded, null, 2), 'utf8');
    } catch {
      // ignore disk write issues
    }
    return seeded;
  };

  const saveLocalMobileCatalog = (brands: MobileBrandRecord[]): void => {
    fs.mkdirSync(STORE_DIR, { recursive: true });
    fs.writeFileSync(MOBILE_CATALOG_FILE, JSON.stringify(brands, null, 2), 'utf8');
  };

  const MOBILE_CATALOG_BUCKET = 'catalog';
  const MOBILE_CATALOG_OBJECT = 'mobile-catalog.json';

  const getMobileCatalogStorageUrl = (): string | null => {
    const base =
      normalizeValidSupabaseUrl(process.env.SUPABASE_URL || '') ||
      normalizeValidSupabaseUrl(process.env.VITE_SUPABASE_URL || '');
    if (!base) return null;
    return `${base.replace(/\/$/, '')}/storage/v1/object/public/${MOBILE_CATALOG_BUCKET}/${MOBILE_CATALOG_OBJECT}`;
  };

  const ensureMobileCatalogBucket = async (sb: SupabaseClient): Promise<boolean> => {
    try {
      const existing = await sb.storage.getBucket(MOBILE_CATALOG_BUCKET);
      if (!existing.error && existing.data) {
        return true;
      }
      const created = await sb.storage.createBucket(MOBILE_CATALOG_BUCKET, {
        public: true,
        fileSizeLimit: 2 * 1024 * 1024,
        allowedMimeTypes: ['application/json'],
      });
      if (!created.error) return true;
      // Handle race where bucket already exists
      if (created.error.message.toLowerCase().includes('already exists')) return true;
      return false;
    } catch {
      return false;
    }
  };

  const uploadMobileCatalogToSupabaseStorage = async (
    brands: MobileBrandRecord[]
  ): Promise<boolean> => {
    const sb = getSupabaseAdminClient();
    if (!sb) return false;
    try {
      const ready = await ensureMobileCatalogBucket(sb);
      if (!ready) return false;
      const payload = JSON.stringify(
        {
          category: 'mobile',
          updatedAt: new Date().toISOString(),
          brands,
        },
        null,
        2
      );
      const up = await sb.storage
        .from(MOBILE_CATALOG_BUCKET)
        .upload(MOBILE_CATALOG_OBJECT, Buffer.from(payload, 'utf8'), {
          contentType: 'application/json',
          cacheControl: '0',
          upsert: true,
        });
      return !up.error;
    } catch {
      return false;
    }
  };

  const downloadMobileCatalogFromSupabaseStorage = async (): Promise<MobileBrandRecord[] | null> => {
    const sb = getSupabaseAdminClient();
    if (!sb) return null;
    try {
      const dl = await sb.storage.from(MOBILE_CATALOG_BUCKET).download(MOBILE_CATALOG_OBJECT);
      if (dl.error || !dl.data) return null;
      const text = await dl.data.text();
      const parsed = JSON.parse(text) as { brands?: unknown };
      if (Array.isArray(parsed?.brands) && parsed.brands.length > 0) {
        return parsed.brands as MobileBrandRecord[];
      }
      return null;
    } catch {
      return null;
    }
  };

  const trySyncBrandToSupabaseTables = async (
    brand: MobileBrandRecord,
    action: 'upsert' | 'delete'
  ): Promise<boolean> => {
    const sb = getSupabaseAdminClient();
    if (!sb) return false;
    try {
      if (action === 'delete') {
        await sb.from('mobile_models').delete().eq('brand_id', brand.id);
        const delBrand = await sb.from('mobile_brands').delete().eq('id', brand.id);
        return !delBrand.error;
      }
      const upBrand = await sb.from('mobile_brands').upsert(
        {
          id: brand.id,
          name: brand.name,
          category: brand.category,
          is_active: brand.isActive,
          updated_at: brand.updatedAt,
        } as never,
        { onConflict: 'id' }
      );
      if (upBrand.error) return false;
      await sb.from('mobile_models').delete().eq('brand_id', brand.id);
      if (brand.models.length > 0) {
        const rows = brand.models.map((m) => ({
          brand_id: brand.id,
          brand_name: brand.name,
          model_name: m,
          category: brand.category,
          is_active: brand.isActive,
          updated_at: brand.updatedAt,
        }));
        await sb.from('mobile_models').insert(rows as never);
      }
      return true;
    } catch {
      return false;
    }
  };

  const syncCatalogEverywhere = async (
    brands: MobileBrandRecord[],
    changedBrand?: { brand: MobileBrandRecord; action: 'upsert' | 'delete' }
  ): Promise<{ syncedToSupabase: boolean; supabaseTableFound: boolean; publicJsonUrl: string | null }> => {
    saveLocalMobileCatalog(brands);
    const [storageOk, tableOk] = await Promise.all([
      uploadMobileCatalogToSupabaseStorage(brands),
      changedBrand
        ? trySyncBrandToSupabaseTables(changedBrand.brand, changedBrand.action)
        : Promise.resolve(false),
    ]);
    return {
      syncedToSupabase: storageOk || tableOk,
      supabaseTableFound: storageOk || tableOk,
      publicJsonUrl: storageOk ? getMobileCatalogStorageUrl() : null,
    };
  };

  const loadBestMobileCatalog = async (): Promise<{
    brands: MobileBrandRecord[];
    syncedToSupabase: boolean;
    supabaseTableFound: boolean;
    publicJsonUrl: string | null;
  }> => {
    const hasLocalFile = fs.existsSync(MOBILE_CATALOG_FILE);
    if (!hasLocalFile) {
      const remote = await downloadMobileCatalogFromSupabaseStorage();
      if (remote && remote.length > 0) {
        saveLocalMobileCatalog(remote);
        return {
          brands: remote,
          syncedToSupabase: true,
          supabaseTableFound: true,
          publicJsonUrl: getMobileCatalogStorageUrl(),
        };
      }
    }
    const localBrands = loadLocalMobileCatalog();
    // Ensure Supabase Storage always has the latest copy automatically (zero SQL required)
    const storageOk = await uploadMobileCatalogToSupabaseStorage(localBrands);
    return {
      brands: localBrands,
      syncedToSupabase: storageOk,
      supabaseTableFound: storageOk,
      publicJsonUrl: storageOk ? getMobileCatalogStorageUrl() : null,
    };
  };

  // Public read-only endpoint so the main Hisabnexa app & website can always fetch live brands & models
  app.get('/api/public/mobile-catalog', async (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-cache');
    const result = await loadBestMobileCatalog();
    const brands = result.brands.filter((b) => b.isActive);
    res.json({
      ok: true,
      category: 'mobile',
      publicJsonUrl: result.publicJsonUrl,
      brands: brands.map((b) => ({
        id: b.id,
        name: b.name,
        models: b.models,
        updatedAt: b.updatedAt,
      })),
    });
  });

  // Protected: List all mobile brands & models
  app.get('/api/admin/mobile-catalog', requireAdminAuth, async (_req: AuthenticatedRequest, res: Response) => {
    const result = await loadBestMobileCatalog();
    res.json({ ok: true, ...result });
  });

  // Protected: Add a new mobile brand (with optional initial models)
  app.post('/api/admin/mobile-catalog/brand', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const name = sanitizeString(req.body?.name, 80);
    if (!name) {
      res.status(400).json({ ok: false, error: 'Brand name is required.' });
      return;
    }
    const rawModels: string[] = Array.isArray(req.body?.models)
      ? req.body.models.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    const brands = loadLocalMobileCatalog();
    const existing = brands.find((b) => b.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      existing.models = dedupeModels([...existing.models, ...rawModels]);
      existing.isActive = true;
      existing.updatedAt = new Date().toISOString();
      const sync = await syncCatalogEverywhere(brands, { brand: existing, action: 'upsert' });
      res.json({ ok: true, brands, ...sync });
      return;
    }
    let id = slugifyBrand(name);
    if (brands.some((b) => b.id === id)) id = `${id}-${Date.now()}`;
    const newBrand: MobileBrandRecord = {
      id,
      name,
      category: 'mobile',
      models: dedupeModels(rawModels),
      isActive: true,
      updatedAt: new Date().toISOString(),
    };
    const next = [newBrand, ...brands];
    const sync = await syncCatalogEverywhere(next, { brand: newBrand, action: 'upsert' });
    res.json({ ok: true, brands: next, ...sync });
  });

  // Protected: Update brand name, active status, or full models list
  app.put('/api/admin/mobile-catalog/brand/:id', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const id = req.params.id;
    const brands = loadLocalMobileCatalog();
    const target = brands.find((b) => b.id === id);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Brand not found.' });
      return;
    }
    if (typeof req.body?.name === 'string') {
      const cleaned = sanitizeString(req.body.name, 80);
      if (cleaned) target.name = cleaned;
    }
    if (typeof req.body?.isActive === 'boolean') {
      target.isActive = req.body.isActive;
    }
    if (Array.isArray(req.body?.models)) {
      target.models = dedupeModels(
        req.body.models.filter((x: unknown): x is string => typeof x === 'string')
      );
    }
    target.updatedAt = new Date().toISOString();
    const sync = await syncCatalogEverywhere(brands, { brand: target, action: 'upsert' });
    res.json({ ok: true, brands, ...sync });
  });

  // Protected: Delete a mobile brand
  app.delete('/api/admin/mobile-catalog/brand/:id', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const id = req.params.id;
    const brands = loadLocalMobileCatalog();
    const target = brands.find((b) => b.id === id);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Brand not found.' });
      return;
    }
    const next = brands.filter((b) => b.id !== id);
    const sync = await syncCatalogEverywhere(next, { brand: target, action: 'delete' });
    res.json({ ok: true, brands: next, ...sync });
  });

  // Protected: Add one or multiple models to an existing brand
  app.post('/api/admin/mobile-catalog/brand/:id/models', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const id = req.params.id;
    const rawModels: string[] = Array.isArray(req.body?.models)
      ? req.body.models.filter((x: unknown): x is string => typeof x === 'string')
      : [];
    const cleaned = dedupeModels(rawModels);
    if (cleaned.length === 0) {
      res.status(400).json({ ok: false, error: 'Enter at least one model name.' });
      return;
    }
    const brands = loadLocalMobileCatalog();
    const target = brands.find((b) => b.id === id);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Brand not found.' });
      return;
    }
    target.models = dedupeModels([...cleaned, ...target.models]);
    target.updatedAt = new Date().toISOString();
    const sync = await syncCatalogEverywhere(brands, { brand: target, action: 'upsert' });
    res.json({ ok: true, brands, ...sync });
  });

  // Protected: Remove a single model from a brand
  app.delete('/api/admin/mobile-catalog/brand/:id/models', requireAdminAuth, async (req: AuthenticatedRequest, res: Response) => {
    const id = req.params.id;
    const modelName = sanitizeString(req.body?.model, 120);
    if (!modelName) {
      res.status(400).json({ ok: false, error: 'Model name is required.' });
      return;
    }
    const brands = loadLocalMobileCatalog();
    const target = brands.find((b) => b.id === id);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Brand not found.' });
      return;
    }
    const needle = modelName.toLowerCase();
    target.models = target.models.filter((m) => m.toLowerCase() !== needle);
    target.updatedAt = new Date().toISOString();
    const sync = await syncCatalogEverywhere(brands, { brand: target, action: 'upsert' });
    res.json({ ok: true, brands, ...sync });
  });

  // Serve PWA manifest and service worker with proper headers in both dev and prod
  app.get('/manifest.webmanifest', (_req: Request, res: Response) => {
    const prodPath = path.resolve(process.cwd(), 'dist', 'manifest.webmanifest');
    const devPath = path.resolve(process.cwd(), 'public', 'manifest.webmanifest');
    const target = IS_PROD && fs.existsSync(prodPath) ? prodPath : devPath;
    if (!fs.existsSync(target)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(target);
  });

  app.get('/sw.js', (_req: Request, res: Response) => {
    const prodPath = path.resolve(process.cwd(), 'dist', 'sw.js');
    const devPath = path.resolve(process.cwd(), 'public', 'sw.js');
    const target = IS_PROD && fs.existsSync(prodPath) ? prodPath : devPath;
    if (!fs.existsSync(target)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Service-Worker-Allowed', '/');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(target);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const resolvedIndex = path.resolve(indexHtml);
      if (resolvedIndex.startsWith(distDir + path.sep) && fs.existsSync(resolvedIndex)) {
        res.sendFile(resolvedIndex);
        return;
      }
      res.status(404).send('Build output not found.');
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Hisabnexa Admin server listening on http://localhost:${PORT}`);
  });
}

void startServer();
