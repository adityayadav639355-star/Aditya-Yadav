import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import {
  type AdminCredential,
  computeDbStats,
  defaultImageForType,
  escapeLike,
  getAdminCredentialRecord,
  getSqliteDb,
  getUpiPaymentSettings,
  insertBooking,
  insertVehicle,
  listAdminMobileRequests,
  mapBookingRow,
  mapInquiryRow,
  mapVehicleRow,
  saveAdminCredentialRecord,
  saveUpiPaymentSettings,
  withTransaction,
} from './server/db.ts';
import { calculateCarFare } from './src/constants/travelData.ts';
import type {
  Booking,
  BookingStatus,
  CarTripType,
  ContactInquiry,
  PaymentMethod,
  TransportType,
  Vehicle,
} from './src/types/travel.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Cryptographic signing key: uses SESSION_SECRET env var if configured, else ephemeral CSPRNG fallback
const SIGNING_SECRET: Buffer = process.env.SESSION_SECRET
  ? crypto.createHash('sha256').update(process.env.SESSION_SECRET).digest()
  : crypto.randomBytes(32);

const RECEIPT_COOKIE_NAME = 'safargo_receipts';
const ADMIN_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const app = express();
app.set('trust proxy', 1);
const defaultJsonParser = express.json({ limit: '256kb' });
const paymentSettingsJsonParser = express.json({ limit: '1mb' });
app.use((req, res, next) => {
  if (req.path === '/api/admin/payment-settings') {
    paymentSettingsJsonParser(req, res, next);
    return;
  }
  defaultJsonParser(req, res, next);
});
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

// --- Security & Validation Helpers ---

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function signPayload(data: string): string {
  return crypto.createHmac('sha256', SIGNING_SECRET).update(data).digest('base64url');
}

function verifySignedToken(token: string): string | null {
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = signPayload(payload);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  return payload;
}

function getEnvFingerprint(envPass: string | undefined): string {
  const trimmed = envPass?.trim() ?? '';
  if (!trimmed) return '';
  return crypto.createHash('sha256').update(trimmed).digest('hex');
}

function resolveAdminAuth(db?: DatabaseSync) {
  const envPass = process.env.ADMIN_PASSCODE?.trim() || '';
  const envFp = getEnvFingerprint(envPass);
  const cred = getAdminCredentialRecord(db);
  const hasDbPassword = Boolean(cred && cred.salt && cred.hash);
  const dbOverridesEnv = Boolean(envPass && hasDbPassword && cred?.envFingerprint === envFp);
  const envActive = Boolean(envPass && !dbOverridesEnv);
  const mode: 'unclaimed' | 'env' | 'claimed' = envActive
    ? 'env'
    : hasDbPassword
    ? 'claimed'
    : 'unclaimed';
  const version = envActive
    ? `env:${envFp.slice(0, 12)}`
    : hasDbPassword
    ? cred!.claimedAt
    : 'unclaimed';
  return {
    mode,
    envConfigured: Boolean(envPass),
    envPass,
    envFp,
    cred,
    hasDbPassword,
    dbOverridesEnv,
    version,
    hasRecoveryCode: Boolean(cred?.recoverySalt && cred?.recoveryHash),
    recoveryCreatedAt: cred?.recoveryCreatedAt ?? null,
    envRecoveryKeyConfigured: Boolean(process.env.ADMIN_RECOVERY_KEY?.trim()),
    mobileRecoveryAvailable: Boolean(
      (cred?.recoveryMobileSalt && cred?.recoveryMobileHash) ||
        normalizeMobile(process.env.ADMIN_MOBILE ?? '')
    ),
  };
}

function resolveRegisteredAdminMobile(cred: AdminCredential | null) {
  const envMobile = normalizeMobile(process.env.ADMIN_MOBILE ?? '');
  const hasPortalMobile = Boolean(cred?.recoveryMobileSalt && cred?.recoveryMobileHash);
  const mobileSource: 'portal' | 'env' | 'none' = hasPortalMobile
    ? 'portal'
    : envMobile
    ? 'env'
    : 'none';
  const mobileHint = hasPortalMobile
    ? cred?.recoveryMobileHint || '••••••'
    : envMobile
    ? `••••••${envMobile.slice(-4)}`
    : '';

  return {
    mobileConfigured: mobileSource !== 'none',
    mobileSource,
    mobileHint,
    verify(digits: string): boolean {
      const matchedPortal =
        hasPortalMobile &&
        verifyScryptSecret(digits, cred!.recoveryMobileSalt!, cred!.recoveryMobileHash!);
      const matchedEnv = envMobile !== null && timingSafeSha256Equal(digits, envMobile);
      return matchedPortal || matchedEnv;
    },
  };
}

function preserveMobileFields(cred: AdminCredential | null) {
  return {
    recoveryMobileSalt: cred?.recoveryMobileSalt,
    recoveryMobileHash: cred?.recoveryMobileHash,
    recoveryMobileHint: cred?.recoveryMobileHint,
    recoveryMobileEnc: cred?.recoveryMobileEnc,
    recoveryMobileUpdatedAt: cred?.recoveryMobileUpdatedAt,
  };
}

let cachedFieldEncKey: Buffer | null = null;
function getFieldEncryptionKey(): Buffer {
  if (cachedFieldEncKey) return cachedFieldEncKey;
  if (process.env.SESSION_SECRET?.trim()) {
    cachedFieldEncKey = crypto
      .createHash('sha256')
      .update(`safargo-field-enc:${process.env.SESSION_SECRET.trim()}`)
      .digest();
    return cachedFieldEncKey;
  }
  const keyFile = path.resolve(process.cwd(), 'data', '.field-key');
  try {
    if (fs.existsSync(keyFile)) {
      const hex = fs.readFileSync(keyFile, 'utf8').trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) {
        cachedFieldEncKey = Buffer.from(hex, 'hex');
        return cachedFieldEncKey;
      }
    }
    const dir = path.dirname(keyFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const generated = crypto.randomBytes(32);
    fs.writeFileSync(keyFile, generated.toString('hex'), { mode: 0o600 });
    cachedFieldEncKey = generated;
    return cachedFieldEncKey;
  } catch {
    cachedFieldEncKey = SIGNING_SECRET;
    return cachedFieldEncKey;
  }
}

function encryptSensitiveField(plaintext: string): string {
  const key = getFieldEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decryptSensitiveField(payload: string | null | undefined): string | null {
  if (!payload || typeof payload !== 'string') return null;
  const parts = payload.split('.');
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const data = Buffer.from(parts[2], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getFieldEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

function resolveRegisteredMobileNumber(cred: AdminCredential | null): string | null {
  const portalPlain = normalizeMobile(decryptSensitiveField(cred?.recoveryMobileEnc));
  if (portalPlain) return portalPlain;
  return normalizeMobile(process.env.ADMIN_MOBILE ?? '');
}

function isSmsGatewayConfigured(): boolean {
  if (process.env.FAST2SMS_API_KEY?.trim()) return true;
  if (
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
    process.env.TWILIO_AUTH_TOKEN?.trim() &&
    process.env.TWILIO_FROM_NUMBER?.trim()
  ) {
    return true;
  }
  if (process.env.ADMIN_OTP_WEBHOOK_URL?.trim()) return true;
  return false;
}

interface OtpDeliveryResult {
  smsDispatched: boolean;
  smsGatewayConfigured: boolean;
  channel: 'fast2sms' | 'twilio' | 'webhook' | 'portal';
  mobileHint: string;
  message: string;
}

async function sendAdminOtpToMobile(
  mobileDigits: string | null,
  code: string,
  purpose: 'portal_password_reset' | 'forgot_approval' | 'mobile_request'
): Promise<OtpDeliveryResult> {
  const mobileHint = mobileDigits ? `••••••${mobileDigits.slice(-4)}` : 'registered mobile';
  const fast2SmsKey = process.env.FAST2SMS_API_KEY?.trim();
  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twilioFrom = process.env.TWILIO_FROM_NUMBER?.trim();
  const webhookUrl = process.env.ADMIN_OTP_WEBHOOK_URL?.trim();

  if (!mobileDigits) {
    return {
      smsDispatched: false,
      smsGatewayConfigured: isSmsGatewayConfigured(),
      channel: 'portal',
      mobileHint,
      message: 'No plaintext mobile number is available for SMS dispatch; OTP generated inside Admin Portal.',
    };
  }

  if (fast2SmsKey) {
    try {
      const resp = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: fast2SmsKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          route: 'otp',
          variables_values: code,
          numbers: mobileDigits,
        }),
      });
      if (resp.ok) {
        return {
          smsDispatched: true,
          smsGatewayConfigured: true,
          channel: 'fast2sms',
          mobileHint,
          message: `6-digit OTP sent via SMS to ${mobileHint}.`,
        };
      }
    } catch {
      // fall through to failure report
    }
    return {
      smsDispatched: false,
      smsGatewayConfigured: true,
      channel: 'fast2sms',
      mobileHint,
      message: `SMS dispatch via Fast2SMS failed for ${mobileHint}. Check FAST2SMS_API_KEY in Secrets or use the fallback code below.`,
    };
  }

  if (twilioSid && twilioToken && twilioFrom) {
    try {
      const form = new URLSearchParams({
        To: `+91${mobileDigits}`,
        From: twilioFrom,
        Body: `SafarGo Travels Admin OTP: ${code}. Valid for 15 minutes. Do not share this code.`,
      });
      const authHeader = Buffer.from(`${twilioSid}:${twilioToken}`, 'utf8').toString('base64');
      const resp = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        }
      );
      if (resp.ok) {
        return {
          smsDispatched: true,
          smsGatewayConfigured: true,
          channel: 'twilio',
          mobileHint,
          message: `6-digit OTP sent via SMS to ${mobileHint}.`,
        };
      }
    } catch {
      // fall through to failure report
    }
    return {
      smsDispatched: false,
      smsGatewayConfigured: true,
      channel: 'twilio',
      mobileHint,
      message: `SMS dispatch via Twilio failed for ${mobileHint}. Check Twilio Secrets or use the fallback code below.`,
    };
  }

  if (webhookUrl) {
    try {
      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobile: `+91${mobileDigits}`,
          mobileDigits,
          otp: code,
          verificationCode: code,
          purpose,
          app: 'SafarGo Travels',
          expiresInMinutes: 15,
        }),
      });
      if (resp.ok) {
        return {
          smsDispatched: true,
          smsGatewayConfigured: true,
          channel: 'webhook',
          mobileHint,
          message: `6-digit OTP sent to ${mobileHint} via configured OTP gateway.`,
        };
      }
    } catch {
      // fall through to failure report
    }
    return {
      smsDispatched: false,
      smsGatewayConfigured: true,
      channel: 'webhook',
      mobileHint,
      message: `OTP gateway webhook failed for ${mobileHint}. Check ADMIN_OTP_WEBHOOK_URL or use the fallback code below.`,
    };
  }

  return {
    smsDispatched: false,
    smsGatewayConfigured: false,
    channel: 'portal',
    mobileHint,
    message: `6-digit OTP generated for ${mobileHint}. Configure FAST2SMS_API_KEY, TWILIO_*, or ADMIN_OTP_WEBHOOK_URL in Settings → Secrets to deliver via real SMS.`,
  };
}

function currentCredVersion(): string {
  return resolveAdminAuth().version;
}

function issueAdminToken(credVersion?: string): string {
  const claims = {
    role: 'admin',
    exp: Date.now() + ADMIN_TOKEN_TTL_MS,
    cred: credVersion ?? currentCredVersion(),
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  return `${encoded}.${signPayload(encoded)}`;
}

function isValidAdminToken(token: string): boolean {
  const payload = verifySignedToken(token);
  if (!payload) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
      cred?: string;
    };
    return (
      parsed.role === 'admin' &&
      typeof parsed.exp === 'number' &&
      parsed.exp > Date.now() &&
      parsed.cred === currentCredVersion()
    );
  } catch {
    return false;
  }
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Administrator authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!isValidAdminToken(token)) {
    res.status(401).json({ error: 'Admin session is invalid or expired. Please sign in again.' });
    return;
  }
  next();
}

function readReceiptBookingIds(req: Request): string[] {
  const cookies = parseCookies(req);
  const raw = cookies[RECEIPT_COOKIE_NAME];
  if (!raw) return [];
  const payload = verifySignedToken(raw);
  if (!payload) return [];
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((id): id is string => typeof id === 'string' && /^(SFG|SG)-[A-Z0-9-]+$/.test(id))
      .slice(0, 50);
  } catch {
    return [];
  }
}

function setReceiptCookie(req: Request, res: Response, bookingIds: string[]): void {
  const uniqueIds = Array.from(new Set(bookingIds)).slice(-30);
  const encoded = Buffer.from(JSON.stringify(uniqueIds), 'utf8').toString('base64url');
  const signed = `${encoded}.${signPayload(encoded)}`;
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';

  const parts = [
    `${RECEIPT_COOKIE_NAME}=${encodeURIComponent(signed)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${60 * 60 * 24 * 30}`,
  ];

  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.setHeader('Set-Cookie', parts.join('; '));
}

function normalizeMobile(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let digits = raw.replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return digits;
}

function cleanText(raw: unknown, min: number, max: number): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (trimmed.length < min || trimmed.length > max) return null;
  return trimmed;
}

function sanitizeImageUrl(raw: unknown, type: TransportType): string {
  if (typeof raw !== 'string') return defaultImageForType(type);
  const trimmed = raw.trim();
  if (!trimmed) return defaultImageForType(type);
  if (trimmed.startsWith('/src/assets/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return trimmed;
  } catch {
    // ignore invalid URL
  }
  return defaultImageForType(type);
}

function timingSafeSha256Equal(input: string, target: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(target).digest();
  return crypto.timingSafeEqual(a, b);
}

function verifyScryptSecret(input: string, salt: string, hashHex: string): boolean {
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(input, salt, 64);
  const stored = Buffer.from(hashHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function verifyActiveAdminPassword(
  input: string,
  auth: ReturnType<typeof resolveAdminAuth>
): boolean {
  if (auth.mode === 'env') {
    return timingSafeSha256Equal(input, auth.envPass);
  }
  if (auth.mode === 'claimed' && auth.cred) {
    return verifyScryptSecret(input, auth.cred.salt, auth.cred.hash);
  }
  return false;
}

const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000;
const AUTH_RATE_MAX_FAILURES = 15;
const authFailureStore = new Map<string, { count: number; resetAt: number }>();

function getAuthRateKey(req: Request, scope: string): string {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  return `${scope}:${ip}`;
}

function isAuthRateLimited(req: Request, scope: string): boolean {
  const key = getAuthRateKey(req, scope);
  const entry = authFailureStore.get(key);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    authFailureStore.delete(key);
    return false;
  }
  return entry.count >= AUTH_RATE_MAX_FAILURES;
}

function recordAuthFailure(req: Request, scope: string): void {
  const key = getAuthRateKey(req, scope);
  const now = Date.now();
  const entry = authFailureStore.get(key);
  if (!entry || now > entry.resetAt) {
    authFailureStore.set(key, { count: 1, resetAt: now + AUTH_RATE_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearAuthFailures(req: Request, scope: string): void {
  authFailureStore.delete(getAuthRateKey(req, scope));
}

function generateBookingId(db: DatabaseSync): string {
  const year = new Date().getFullYear();
  const checkStmt = db.prepare('SELECT 1 FROM bookings WHERE id = ?');
  for (let i = 0; i < 30; i++) {
    const num = crypto.randomInt(1000, 9999);
    const candidate = `SG-${year}-${num}`;
    if (!checkStmt.get(candidate)) return candidate;
  }
  return `SG-${year}-${Date.now().toString().slice(-4)}`;
}

function generateVerificationCode(bookingId: string, vehicleId: string, journeyDate: string): string {
  return signPayload(`${bookingId}|${vehicleId}|${journeyDate}`)
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 12)
    .toUpperCase();
}

function buildSeatLabels(capacity: number): string[] {
  const labels: string[] = [];
  const cols = ['A', 'B', 'C', 'D'];
  for (let i = 0; i < capacity; i++) {
    const row = Math.floor(i / 4) + 1;
    const col = cols[i % 4];
    labels.push(`${row}${col}`);
  }
  return labels;
}

function getBookedBusSeatsSql(
  db: DatabaseSync,
  vehicleId: string,
  journeyDate: string,
  excludeBookingId?: string
): Set<string> {
  const rows = excludeBookingId
    ? (db
        .prepare(
          `SELECT seat_numbers_json FROM bookings
           WHERE vehicle_id = ? AND journey_date = ? AND status IN ('Pending', 'Confirmed') AND id != ?`
        )
        .all(vehicleId, journeyDate, excludeBookingId) as Array<{ seat_numbers_json: string }>)
    : (db
        .prepare(
          `SELECT seat_numbers_json FROM bookings
           WHERE vehicle_id = ? AND journey_date = ? AND status IN ('Pending', 'Confirmed')`
        )
        .all(vehicleId, journeyDate) as Array<{ seat_numbers_json: string }>);

  const taken = new Set<string>();
  for (const r of rows) {
    try {
      const seats = JSON.parse(r.seat_numbers_json) as unknown;
      if (Array.isArray(seats)) {
        for (const s of seats) {
          if (typeof s === 'string') taken.add(s);
        }
      }
    } catch {
      // ignore malformed JSON
    }
  }
  return taken;
}

function allocateBusSeats(
  db: DatabaseSync,
  vehicle: Vehicle,
  journeyDate: string,
  count: number,
  excludeBookingId?: string
): string[] {
  const taken = getBookedBusSeatsSql(db, vehicle.id, journeyDate, excludeBookingId);
  const allSeats = buildSeatLabels(vehicle.capacity);
  const available = allSeats.filter((s) => !taken.has(s));
  if (available.length >= count) {
    return available.slice(0, count);
  }
  const fallback: string[] = [];
  for (let i = 1; fallback.length < count && i <= Math.max(vehicle.capacity, count) + 20; i++) {
    const label = `S${i}`;
    if (!taken.has(label)) fallback.push(label);
  }
  return fallback;
}

// --- Public API Routes ---

app.get('/api/health', (_req, res) => {
  const db = getSqliteDb();
  db.prepare('SELECT 1 AS ok').get();
  res.json({ status: 'ok', service: 'SafarGo Travels API', database: 'sqlite' });
});

app.get('/api/vehicles', (req, res) => {
  const db = getSqliteDb();
  const typeFilter = typeof req.query.type === 'string' ? req.query.type.toLowerCase() : '';
  const fromFilter = typeof req.query.from === 'string' ? req.query.from.trim().toLowerCase() : '';
  const toFilter = typeof req.query.to === 'string' ? req.query.to.trim().toLowerCase() : '';
  const qFilter = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

  const clauses: string[] = ['active = 1'];
  const params: Array<string | number> = [];

  if (typeFilter && typeFilter !== 'all' && (typeFilter === 'bus' || typeFilter === 'car' || typeFilter === 'auto')) {
    clauses.push('type = ?');
    params.push(typeFilter);
  }
  if (fromFilter) {
    clauses.push("LOWER(from_location) LIKE ? ESCAPE '\\'");
    params.push(`%${escapeLike(fromFilter)}%`);
  }
  if (toFilter) {
    clauses.push("LOWER(to_location) LIKE ? ESCAPE '\\'");
    params.push(`%${escapeLike(toFilter)}%`);
  }
  if (qFilter) {
    const pat = `%${escapeLike(qFilter)}%`;
    clauses.push(
      "(LOWER(name) LIKE ? ESCAPE '\\' OR LOWER(COALESCE(registration_number, '')) LIKE ? ESCAPE '\\' OR LOWER(from_location) LIKE ? ESCAPE '\\' OR LOWER(to_location) LIKE ? ESCAPE '\\' OR LOWER(subtitle_or_model) LIKE ? ESCAPE '\\')"
    );
    params.push(pat, pat, pat, pat, pat);
  }

  const rows = db
    .prepare(`SELECT * FROM vehicles WHERE ${clauses.join(' AND ')} ORDER BY created_at DESC`)
    .all(...params) as Array<Record<string, unknown>>;

  const publicVehicles = rows
    .map(mapVehicleRow)
    .map(({ driverContact: _omitContact, ...publicVehicle }) => publicVehicle);

  res.json({ vehicles: publicVehicles });
});

app.get('/api/vehicles/:id/seats', (req, res) => {
  const vehicleId = cleanText(req.params.id, 2, 64);
  if (!vehicleId) {
    res.status(400).json({ error: 'Invalid vehicle ID.' });
    return;
  }

  const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date().toISOString().slice(0, 10);

  const db = getSqliteDb();
  const row = db
    .prepare('SELECT * FROM vehicles WHERE id = ? AND active = 1')
    .get(vehicleId) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Vehicle not found or inactive.' });
    return;
  }

  const vehicle = mapVehicleRow(row);
  const seatLabels = vehicle.type === 'bus' ? buildSeatLabels(vehicle.capacity) : [];
  const bookedSeats =
    vehicle.type === 'bus'
      ? Array.from(getBookedBusSeatsSql(db, vehicle.id, date))
      : [];

  res.json({
    vehicleId: vehicle.id,
    date,
    capacity: vehicle.capacity,
    availableSeats: vehicle.availableSeats,
    seatLabels,
    bookedSeats,
  });
});

app.post('/api/bookings', (req, res, next) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const vehicleId = cleanText(body.vehicleId, 2, 64);
  const passengerName = cleanText(body.passengerName, 2, 80);
  const mobileNumber = normalizeMobile(body.mobileNumber);
  const from = cleanText(body.from, 2, 80);
  const to = cleanText(body.to, 2, 80);
  const journeyDate = cleanText(body.journeyDate, 10, 10);
  const journeyTime = cleanText(body.journeyTime, 2, 40);
  const paymentMethod = body.paymentMethod;
  const passengerCount = Number(body.passengerCount);
  const idempotencyKey =
    typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim()
      ? cleanText(body.idempotencyKey, 8, 64)
      : null;

  if (typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim() && !idempotencyKey) {
    res.status(400).json({ error: 'Invalid booking submission token.' });
    return;
  }

  // Validate required inputs before opening a write transaction (except idempotency lookup)
  if (!vehicleId) {
    res.status(400).json({ error: 'Please select a valid vehicle.' });
    return;
  }
  if (!passengerName) {
    res.status(400).json({ error: 'Please enter the passenger full name (2-80 characters).' });
    return;
  }
  if (!mobileNumber) {
    res.status(400).json({
      error: 'Please enter a valid 10-digit Indian mobile number (starting with 6-9).',
    });
    return;
  }
  if (!from || !to) {
    res.status(400).json({ error: 'Please enter valid pickup and destination locations.' });
    return;
  }
  if (!journeyDate || !/^\d{4}-\d{2}-\d{2}$/.test(journeyDate)) {
    res.status(400).json({ error: 'Please choose a valid journey date (YYYY-MM-DD).' });
    return;
  }
  // Allow any calendar date that is "today" in at least one timezone (down to UTC-12)
  const earliestGlobalTodayStr = new Date(Date.now() - 12 * 3600_000).toISOString().slice(0, 10);
  if (journeyDate < earliestGlobalTodayStr) {
    res.status(400).json({ error: 'Journey date cannot be in the past.' });
    return;
  }
  if (!journeyTime) {
    res.status(400).json({ error: 'Please specify the journey time.' });
    return;
  }
  if (!Number.isInteger(passengerCount) || passengerCount < 1 || passengerCount > 12) {
    res.status(400).json({ error: 'Number of passengers must be between 1 and 12.' });
    return;
  }
  if (paymentMethod !== 'Cash' && paymentMethod !== 'UPI' && paymentMethod !== 'Demo Payment') {
    res.status(400).json({ error: 'Please select Cash, UPI, or Demo Payment.' });
    return;
  }

  let upiReference: string | undefined;
  if (
    paymentMethod === 'UPI' &&
    typeof body.upiReference === 'string' &&
    body.upiReference.trim()
  ) {
    const cleanedRef = cleanText(body.upiReference, 3, 64);
    if (!cleanedRef || !/^[a-zA-Z0-9.@_-]+$/.test(cleanedRef)) {
      res.status(400).json({
        error: 'Enter a valid UPI ID or transaction reference (3-64 characters).',
      });
      return;
    }
    upiReference = cleanedRef;
  }

  try {
    const result = withTransaction((db) => {
      if (idempotencyKey) {
        const existingRow = db
          .prepare('SELECT * FROM bookings WHERE idempotency_key = ?')
          .get(idempotencyKey) as Record<string, unknown> | undefined;
        if (existingRow) {
          return { booking: mapBookingRow(existingRow), deduplicated: true };
        }
      }

      // Duplicate booking protection for rapid double-submits without matching idempotency key
      const fifteenSecondsAgo = new Date(Date.now() - 15_000).toISOString();
      const recentDuplicate = db
        .prepare(
          `SELECT id FROM bookings
           WHERE vehicle_id = ? AND mobile_number = ? AND journey_date = ? AND journey_time = ?
             AND passenger_count = ? AND status IN ('Pending', 'Confirmed') AND created_at >= ?
           LIMIT 1`
        )
        .get(
          vehicleId,
          mobileNumber,
          journeyDate,
          journeyTime,
          passengerCount,
          fifteenSecondsAgo
        ) as { id: string } | undefined;

      if (recentDuplicate) {
        throw new HttpError(
          409,
          `A booking (${recentDuplicate.id}) for this passenger and journey was just created. Check My Bookings to view your ticket.`
        );
      }

      const vehicleRow = db
        .prepare('SELECT * FROM vehicles WHERE id = ? AND active = 1')
        .get(vehicleId) as Record<string, unknown> | undefined;
      if (!vehicleRow) {
        throw new HttpError(404, 'Selected vehicle is unavailable or inactive.');
      }

      const vehicle = mapVehicleRow(vehicleRow);
      let seatNumbers: string[] = [];

      if (vehicle.type === 'bus') {
        if (vehicle.availableSeats < passengerCount) {
          throw new HttpError(
            409,
            vehicle.availableSeats === 0
              ? 'This bus is currently sold out.'
              : `Only ${vehicle.availableSeats} seat(s) left on this bus.`
          );
        }

        const taken = getBookedBusSeatsSql(db, vehicle.id, journeyDate);
        const validSeatLabels = new Set(buildSeatLabels(vehicle.capacity));
        const rawSelected = body.selectedSeats;

        if (Array.isArray(rawSelected) && rawSelected.length > 0) {
          const cleanedSeats = Array.from(
            new Set(
              rawSelected
                .map((s) => (typeof s === 'string' ? s.trim().toUpperCase() : ''))
                .filter(Boolean)
            )
          );
          if (cleanedSeats.length !== passengerCount) {
            throw new HttpError(
              400,
              `Please select exactly ${passengerCount} seat(s) to match your passenger count.`
            );
          }
          for (const s of cleanedSeats) {
            if (!validSeatLabels.has(s)) {
              throw new HttpError(400, `Seat ${s} is not valid for this bus.`);
            }
            if (taken.has(s)) {
              throw new HttpError(
                409,
                `Seat ${s} was just reserved for ${journeyDate}. Please pick another seat.`
              );
            }
          }
          seatNumbers = cleanedSeats;
        } else {
          seatNumbers = allocateBusSeats(db, vehicle, journeyDate, passengerCount);
          if (seatNumbers.length < passengerCount) {
            throw new HttpError(409, 'Not enough seats remaining on this bus for the selected date.');
          }
        }
      } else if (passengerCount > vehicle.capacity) {
        throw new HttpError(
          400,
          `This ${vehicle.type} accommodates up to ${vehicle.capacity} passengers.`
        );
      }

      let tripType: CarTripType | undefined;
      let totalFare = vehicle.fare;
      if (vehicle.type === 'bus') {
        totalFare = vehicle.fare * passengerCount;
      } else if (vehicle.type === 'car') {
        const rawTripType = body.tripType;
        if (
          rawTripType !== undefined &&
          rawTripType !== 'One Way' &&
          rawTripType !== 'Round Trip' &&
          rawTripType !== 'Local'
        ) {
          throw new HttpError(400, 'Car trip type must be One Way, Round Trip, or Local.');
        }
        tripType = (rawTripType as CarTripType | undefined) ?? 'One Way';
        totalFare = calculateCarFare(vehicle.fare, tripType);
      }

      const now = new Date().toISOString();

      // Atomic conditional seat decrement inside SQLite transaction
      if (vehicle.type === 'bus') {
        const updateRes = db
          .prepare(
            `UPDATE vehicles
             SET available_seats = available_seats - ?, updated_at = ?
             WHERE id = ? AND active = 1 AND available_seats >= ?`
          )
          .run(passengerCount, now, vehicle.id, passengerCount);
        if (updateRes.changes !== 1) {
          throw new HttpError(
            409,
            'Seats are no longer available for this bus. Please refresh and try again.'
          );
        }
      }

      const initialStatus: BookingStatus =
        paymentMethod === 'Cash' && vehicle.type !== 'bus' ? 'Pending' : 'Confirmed';
      const bookingId = generateBookingId(db);
      const verificationCode = generateVerificationCode(bookingId, vehicle.id, journeyDate);

      const newBooking: Booking = {
        id: bookingId,
        vehicleId: vehicle.id,
        vehicleType: vehicle.type,
        vehicleName: vehicle.name,
        vehicleSubLabel: vehicle.subtitleOrModel,
        vehicleNumber: vehicle.registrationNumber || undefined,
        passengerName,
        mobileNumber,
        from,
        to,
        journeyDate,
        journeyTime,
        passengerCount,
        seatNumbers,
        tripType,
        farePerUnit: vehicle.fare,
        totalFare: Math.round(totalFare),
        paymentMethod: paymentMethod as PaymentMethod,
        upiReference,
        status: initialStatus,
        verificationCode,
        idempotencyKey: idempotencyKey ?? undefined,
        createdAt: now,
      };

      insertBooking(newBooking, db);
      return { booking: newBooking, deduplicated: false };
    });

    const existingCookieIds = readReceiptBookingIds(req);
    setReceiptCookie(req, res, [...existingCookieIds, result.booking.id]);

    if (result.deduplicated) {
      res.status(200).json({ booking: result.booking, deduplicated: true });
      return;
    }
    res.status(201).json({ booking: result.booking });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

// Passenger-scoped bookings from signed HttpOnly receipt cookie
app.get('/api/my-bookings', (req, res) => {
  const receiptIds = readReceiptBookingIds(req);
  if (receiptIds.length === 0) {
    res.json({ bookings: [] });
    return;
  }
  const db = getSqliteDb();
  const placeholders = receiptIds.map(() => '?').join(', ');
  const rows = db
    .prepare(`SELECT * FROM bookings WHERE id IN (${placeholders}) ORDER BY created_at DESC`)
    .all(...receiptIds) as Array<Record<string, unknown>>;

  res.json({ bookings: rows.map(mapBookingRow) });
});

// Secure ticket lookup requiring BOTH Booking ID and Mobile Number
app.post('/api/bookings/lookup', (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const bookingId = cleanText(body.bookingId, 4, 32)?.toUpperCase();
  const mobileNumber = normalizeMobile(body.mobileNumber);

  if (!bookingId || !mobileNumber) {
    res
      .status(400)
      .json({ error: 'Enter both your Booking ID and 10-digit registered mobile number.' });
    return;
  }

  const db = getSqliteDb();
  const row = db
    .prepare('SELECT * FROM bookings WHERE id = ? AND mobile_number = ?')
    .get(bookingId, mobileNumber) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'No booking found matching that Booking ID and mobile number.' });
    return;
  }

  const match = mapBookingRow(row);
  const existingCookieIds = readReceiptBookingIds(req);
  setReceiptCookie(req, res, [...existingCookieIds, match.id]);
  res.json({ booking: match });
});

// Passenger self-cancellation (verified by signed receipt cookie OR matching mobile number)
app.post('/api/my-bookings/:id/cancel', (req, res, next) => {
  const bookingId = cleanText(req.params.id, 4, 32)?.toUpperCase();
  if (!bookingId) {
    res.status(400).json({ error: 'Invalid Booking ID.' });
    return;
  }

  const receiptIds = new Set(readReceiptBookingIds(req));
  const body = (req.body ?? {}) as Record<string, unknown>;
  const mobileNumber = normalizeMobile(body.mobileNumber);

  try {
    const updatedBooking = withTransaction((db) => {
      const row = db
        .prepare('SELECT * FROM bookings WHERE id = ?')
        .get(bookingId) as Record<string, unknown> | undefined;
      if (!row) {
        throw new HttpError(404, 'Booking not found.');
      }

      const booking = mapBookingRow(row);
      const authorized =
        receiptIds.has(booking.id) ||
        (mobileNumber !== null && booking.mobileNumber === mobileNumber);
      if (!authorized) {
        throw new HttpError(403, 'Provide the registered mobile number to cancel this ticket.');
      }

      if (booking.status === 'Cancelled') {
        return booking;
      }
      if (booking.status === 'Completed') {
        throw new HttpError(409, 'Completed journeys cannot be cancelled.');
      }

      db.prepare("UPDATE bookings SET status = 'Cancelled' WHERE id = ?").run(booking.id);

      if (booking.vehicleType === 'bus') {
        db.prepare(
          `UPDATE vehicles
           SET available_seats = MIN(capacity, available_seats + ?), updated_at = ?
           WHERE id = ?`
        ).run(booking.passengerCount, new Date().toISOString(), booking.vehicleId);
      }

      return { ...booking, status: 'Cancelled' as BookingStatus };
    });

    res.json({ booking: updatedBooking });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.post('/api/inquiries', (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const name = cleanText(body.name, 2, 80);
  const contact = cleanText(body.contact, 5, 100);
  const topic = cleanText(body.topic, 2, 80);
  const message = cleanText(body.message, 8, 1000);

  if (!name || !contact || !topic || !message) {
    res
      .status(400)
      .json({ error: 'Please complete all fields (message must be at least 8 characters).' });
    return;
  }

  const db = getSqliteDb();
  const inquiry: ContactInquiry = {
    id: `INQ-${crypto.randomInt(10000, 99999)}`,
    name,
    contact,
    topic,
    message,
    createdAt: new Date().toISOString(),
  };

  db.prepare(
    'INSERT INTO inquiries (id, name, contact, topic, message, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(
    inquiry.id,
    inquiry.name,
    inquiry.contact,
    inquiry.topic,
    inquiry.message,
    inquiry.createdAt
  );

  res.status(201).json({ inquiry });
});

// --- Admin Authentication & Dashboard Routes ---

app.get('/api/admin/status', (_req, res) => {
  const auth = resolveAdminAuth();
  res.json({
    mode: auth.mode,
    configured: auth.mode !== 'unclaimed',
    envConfigured: auth.envConfigured,
    hasRecoveryCode: auth.hasRecoveryCode,
    recoveryCreatedAt: auth.recoveryCreatedAt,
    envRecoveryKeyConfigured: auth.envRecoveryKeyConfigured,
    mobileRecoveryAvailable: auth.mobileRecoveryAvailable,
  });
});

app.post('/api/admin/bootstrap', (req, res, next) => {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    res.status(409).json({ error: 'Admin passcode is managed via server environment settings.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
  if (passcode.length < 8 || passcode.length > 64) {
    res.status(400).json({ error: 'Passcode must be between 8 and 64 characters.' });
    return;
  }

  try {
    const claimedAt = withTransaction((db) => {
      const existingCred = getAdminCredentialRecord(db);
      if (existingCred && existingCred.salt && existingCred.hash) {
        throw new HttpError(409, 'Admin access has already been claimed. Please sign in.');
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
      const now = new Date().toISOString();

      saveAdminCredentialRecord(
        {
          salt,
          hash,
          claimedAt: now,
          envFingerprint: '',
          recoverySalt: existingCred?.recoverySalt,
          recoveryHash: existingCred?.recoveryHash,
          recoveryCreatedAt: existingCred?.recoveryCreatedAt,
          ...preserveMobileFields(existingCred),
        },
        db
      );
      return now;
    });

    const token = issueAdminToken(claimedAt);
    res.status(201).json({ token });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.post('/api/admin/login', (req, res) => {
  if (isAuthRateLimited(req, 'login')) {
    res.status(429).json({ error: 'Too many failed sign-in attempts. Please wait 15 minutes.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
  if (!passcode) {
    res.status(400).json({ error: 'Please enter the administrator passcode.' });
    return;
  }

  const auth = resolveAdminAuth();
  if (auth.mode === 'unclaimed') {
    res.status(409).json({ error: 'Admin passcode has not been set up yet.' });
    return;
  }

  if (!verifyActiveAdminPassword(passcode, auth)) {
    recordAuthFailure(req, 'login');
    res.status(401).json({ error: 'Incorrect administrator passcode.' });
    return;
  }

  clearAuthFailures(req, 'login');
  const token = issueAdminToken(auth.version);
  res.json({ token });
});

app.post('/api/admin/change-password', requireAdmin, (req, res, next) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const currentPassword =
    typeof body.currentPassword === 'string' ? body.currentPassword.trim() : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword.trim() : '';

  if (!currentPassword) {
    res.status(400).json({ error: 'Please enter your current admin password.' });
    return;
  }
  if (newPassword.length < 8 || newPassword.length > 64) {
    res.status(400).json({ error: 'New password must be between 8 and 64 characters.' });
    return;
  }
  if (currentPassword === newPassword) {
    res.status(400).json({ error: 'New password must be different from your current password.' });
    return;
  }

  try {
    const claimedAt = withTransaction((db) => {
      const auth = resolveAdminAuth(db);
      if (auth.mode === 'unclaimed') {
        throw new HttpError(409, 'Admin credential is not initialized.');
      }
      if (!verifyActiveAdminPassword(currentPassword, auth)) {
        throw new HttpError(401, 'Current admin password is incorrect.');
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.scryptSync(newPassword, salt, 64).toString('hex');
      const now = new Date().toISOString();

      saveAdminCredentialRecord(
        {
          salt,
          hash,
          claimedAt: now,
          envFingerprint: auth.envFp,
          recoverySalt: auth.cred?.recoverySalt,
          recoveryHash: auth.cred?.recoveryHash,
          recoveryCreatedAt: auth.cred?.recoveryCreatedAt,
          ...preserveMobileFields(auth.cred),
        },
        db
      );
      return now;
    });

    clearAuthFailures(req, 'login');
    const token = issueAdminToken(claimedAt);
    res.json({ token, message: 'Admin password updated successfully.' });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.post('/api/admin/rotate-passcode', (req, res, next) => {
  if (isAuthRateLimited(req, 'rotate_passcode') || isAuthRateLimited(req, 'login')) {
    res.status(429).json({ error: 'Too many failed passcode attempts. Please wait 15 minutes.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const currentPasscode =
    typeof body.currentPasscode === 'string' ? body.currentPasscode.trim() : '';
  const newPasscode = typeof body.newPasscode === 'string' ? body.newPasscode.trim() : '';

  if (!currentPasscode) {
    res.status(400).json({ error: 'Please enter your current administrator passcode.' });
    return;
  }
  if (newPasscode.length < 8 || newPasscode.length > 64) {
    res.status(400).json({ error: 'New passcode must be between 8 and 64 characters.' });
    return;
  }
  if (currentPasscode === newPasscode) {
    res.status(400).json({ error: 'New passcode must be different from your current passcode.' });
    return;
  }

  try {
    const outcome = withTransaction((db) => {
      const auth = resolveAdminAuth(db);
      if (auth.mode === 'unclaimed') {
        return {
          ok: false as const,
          status: 409,
          error: 'Admin passcode has not been initialized yet.',
        };
      }
      if (!verifyActiveAdminPassword(currentPasscode, auth)) {
        return {
          ok: false as const,
          status: 401,
          error: 'Current administrator passcode is incorrect.',
        };
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.scryptSync(newPasscode, salt, 64).toString('hex');
      const now = new Date().toISOString();

      saveAdminCredentialRecord(
        {
          salt,
          hash,
          claimedAt: now,
          envFingerprint: auth.envFp,
          recoverySalt: auth.cred?.recoverySalt,
          recoveryHash: auth.cred?.recoveryHash,
          recoveryCreatedAt: auth.cred?.recoveryCreatedAt,
          ...preserveMobileFields(auth.cred),
        },
        db
      );

      return { ok: true as const };
    });

    if (!outcome.ok) {
      if (outcome.status === 401) {
        recordAuthFailure(req, 'rotate_passcode');
        recordAuthFailure(req, 'login');
      }
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    clearAuthFailures(req, 'rotate_passcode');
    clearAuthFailures(req, 'login');
    res.json({
      ok: true,
      message: 'Admin passcode updated! Please sign in below using your new passcode.',
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/admin/recovery-code', requireAdmin, (_req, res, next) => {
  try {
    const payload = withTransaction((db) => {
      const existing = getAdminCredentialRecord(db);
      const rawHex = crypto.randomBytes(6).toString('hex').toUpperCase();
      const recoveryCode = `SFG-${rawHex.slice(0, 4)}-${rawHex.slice(4, 8)}-${rawHex.slice(8, 12)}`;
      const recoverySalt = crypto.randomBytes(16).toString('hex');
      const recoveryHash = crypto.scryptSync(recoveryCode, recoverySalt, 64).toString('hex');
      const now = new Date().toISOString();

      saveAdminCredentialRecord(
        {
          salt: existing?.salt ?? '',
          hash: existing?.hash ?? '',
          claimedAt: existing?.claimedAt ?? now,
          envFingerprint: existing?.envFingerprint,
          recoverySalt,
          recoveryHash,
          recoveryCreatedAt: now,
          ...preserveMobileFields(existing),
        },
        db
      );

      return { recoveryCode, createdAt: now };
    });

    res.json(payload);
  } catch (err) {
    next(err);
  }
});

app.post('/api/admin/recover', (req, res, next) => {
  if (isAuthRateLimited(req, 'recover')) {
    res.status(429).json({ error: 'Too many failed recovery attempts. Please wait 15 minutes.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const rawKey = typeof body.recoveryKey === 'string' ? body.recoveryKey.trim() : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword.trim() : '';

  if (!rawKey) {
    res.status(400).json({ error: 'Please enter a Backup Recovery Code or Server Recovery Key.' });
    return;
  }
  if (newPassword.length < 8 || newPassword.length > 64) {
    res.status(400).json({ error: 'New password must be between 8 and 64 characters.' });
    return;
  }

  try {
    const result = withTransaction((db) => {
      const auth = resolveAdminAuth(db);
      const envRecoveryKey = process.env.ADMIN_RECOVERY_KEY?.trim() || '';
      const normalizedBackupCode = rawKey.toUpperCase();

      const matchedEnvKey =
        Boolean(envRecoveryKey) && timingSafeSha256Equal(rawKey, envRecoveryKey);
      const matchedDbCode =
        Boolean(auth.cred?.recoverySalt && auth.cred?.recoveryHash) &&
        verifyScryptSecret(
          normalizedBackupCode,
          auth.cred!.recoverySalt!,
          auth.cred!.recoveryHash!
        );

      if (!matchedEnvKey && !matchedDbCode) {
        throw new HttpError(401, 'Invalid recovery code or recovery key.');
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.scryptSync(newPassword, salt, 64).toString('hex');
      const now = new Date().toISOString();

      saveAdminCredentialRecord(
        {
          salt,
          hash,
          claimedAt: now,
          envFingerprint: auth.envFp,
          recoverySalt: matchedDbCode ? undefined : auth.cred?.recoverySalt,
          recoveryHash: matchedDbCode ? undefined : auth.cred?.recoveryHash,
          recoveryCreatedAt: matchedDbCode ? undefined : auth.cred?.recoveryCreatedAt,
          ...preserveMobileFields(auth.cred),
        },
        db
      );

      return { claimedAt: now, recoveryCodeConsumed: matchedDbCode };
    });

    clearAuthFailures(req, 'recover');
    clearAuthFailures(req, 'login');
    const token = issueAdminToken(result.claimedAt);
    res.json({
      token,
      recoveryCodeConsumed: result.recoveryCodeConsumed,
      message: 'Admin password has been reset successfully.',
    });
  } catch (err) {
    if (err instanceof HttpError) {
      if (err.status === 401) recordAuthFailure(req, 'recover');
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.get('/api/admin/security', requireAdmin, (_req, res) => {
  const db = getSqliteDb();
  const cred = getAdminCredentialRecord(db);
  const mobileInfo = resolveRegisteredAdminMobile(cred);
  const pendingRequests = listAdminMobileRequests(db);
  res.json({
    mobileConfigured: mobileInfo.mobileConfigured,
    mobileHint: mobileInfo.mobileHint,
    mobileSource: mobileInfo.mobileSource,
    smsGatewayConfigured: isSmsGatewayConfigured(),
    updatedAt: cred?.recoveryMobileUpdatedAt ?? null,
    pendingRequests,
  });
});

app.put('/api/admin/recovery-mobile', requireAdmin, (req, res, next) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const rawMobile = typeof body.mobileNumber === 'string' ? body.mobileNumber.trim() : '';

  if (rawMobile === '') {
    try {
      const result = withTransaction((db) => {
        const existing = getAdminCredentialRecord(db);
        if (existing) {
          saveAdminCredentialRecord(
            {
              salt: existing.salt,
              hash: existing.hash,
              claimedAt: existing.claimedAt,
              envFingerprint: existing.envFingerprint,
              recoverySalt: existing.recoverySalt,
              recoveryHash: existing.recoveryHash,
              recoveryCreatedAt: existing.recoveryCreatedAt,
            },
            db
          );
        }
        return resolveRegisteredAdminMobile(getAdminCredentialRecord(db));
      });
      res.json({
        mobileConfigured: result.mobileConfigured,
        mobileHint: result.mobileHint,
        mobileSource: result.mobileSource,
        updatedAt: null,
        message: 'Portal recovery mobile number removed.',
      });
    } catch (err) {
      next(err);
    }
    return;
  }

  const normalized = normalizeMobile(rawMobile);
  if (!normalized) {
    res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number (starting with 6–9).' });
    return;
  }

  try {
    const payload = withTransaction((db) => {
      const existing = getAdminCredentialRecord(db);
      const now = new Date().toISOString();
      const mobileSalt = crypto.randomBytes(16).toString('hex');
      const mobileHash = crypto.scryptSync(normalized, mobileSalt, 64).toString('hex');
      const mobileHint = `••••••${normalized.slice(-4)}`;
      const mobileEnc = encryptSensitiveField(normalized);

      saveAdminCredentialRecord(
        {
          salt: existing?.salt ?? '',
          hash: existing?.hash ?? '',
          claimedAt: existing?.claimedAt ?? now,
          envFingerprint: existing?.envFingerprint,
          recoverySalt: existing?.recoverySalt,
          recoveryHash: existing?.recoveryHash,
          recoveryCreatedAt: existing?.recoveryCreatedAt,
          recoveryMobileSalt: mobileSalt,
          recoveryMobileHash: mobileHash,
          recoveryMobileHint: mobileHint,
          recoveryMobileEnc: mobileEnc,
          recoveryMobileUpdatedAt: now,
        },
        db
      );

      return {
        mobileConfigured: true,
        mobileHint,
        mobileSource: 'portal' as const,
        updatedAt: now,
        message: `Authorized recovery mobile updated (${mobileHint}).`,
      };
    });

    res.json(payload);
  } catch (err) {
    next(err);
  }
});

app.post('/api/admin/portal-reset-otp', requireAdmin, async (req, res, next) => {
  if (isAuthRateLimited(req, 'portal_reset')) {
    res.status(429).json({ error: 'Too many OTP reset attempts. Please wait 15 minutes.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const rawMobile = typeof body.mobileNumber === 'string' ? body.mobileNumber.trim() : '';

  try {
    const prep = withTransaction((db) => {
      const cred = getAdminCredentialRecord(db);
      const mobileInfo = resolveRegisteredAdminMobile(cred);
      let targetMobile: string | null = null;

      if (rawMobile) {
        const normalized = normalizeMobile(rawMobile);
        if (!normalized) {
          throw new HttpError(400, 'Enter a valid 10-digit Indian mobile number (starting with 6–9).');
        }
        if (mobileInfo.mobileConfigured && !mobileInfo.verify(normalized)) {
          throw new HttpError(
            403,
            `Entered mobile does not match the authorized recovery mobile (${mobileInfo.mobileHint}).`
          );
        }
        targetMobile = normalized;
        if (!mobileInfo.mobileConfigured) {
          const now = new Date().toISOString();
          const mobileSalt = crypto.randomBytes(16).toString('hex');
          const mobileHash = crypto.scryptSync(normalized, mobileSalt, 64).toString('hex');
          saveAdminCredentialRecord(
            {
              salt: cred?.salt ?? '',
              hash: cred?.hash ?? '',
              claimedAt: cred?.claimedAt ?? now,
              envFingerprint: cred?.envFingerprint,
              recoverySalt: cred?.recoverySalt,
              recoveryHash: cred?.recoveryHash,
              recoveryCreatedAt: cred?.recoveryCreatedAt,
              recoveryMobileSalt: mobileSalt,
              recoveryMobileHash: mobileHash,
              recoveryMobileHint: `••••••${normalized.slice(-4)}`,
              recoveryMobileEnc: encryptSensitiveField(normalized),
              recoveryMobileUpdatedAt: now,
            },
            db
          );
        } else if (cred?.recoveryMobileSalt && !cred.recoveryMobileEnc) {
          saveAdminCredentialRecord(
            {
              ...cred,
              recoveryMobileEnc: encryptSensitiveField(normalized),
            },
            db
          );
        }
      } else {
        targetMobile = resolveRegisteredMobileNumber(cred);
        if (!targetMobile) {
          throw new HttpError(
            400,
            'Please enter the 10-digit mobile number to send the password-reset OTP.'
          );
        }
      }

      const code = String(crypto.randomInt(100000, 1000000));
      const otpSalt = crypto.randomBytes(16).toString('hex');
      const otpHash = crypto.scryptSync(code, otpSalt, 64).toString('hex');
      const requestId = `REQ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const nowIso = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      const mobileHint = `••••••${targetMobile.slice(-4)}`;

      db.prepare(
        `INSERT INTO admin_mobile_requests (
           id, mobile_hint, mobile_enc, action_type, requested_password_salt, requested_password_hash,
           otp_salt, otp_hash, otp_attempts, status, expires_at, created_at, approved_at
         ) VALUES (?, ?, ?, 'password_change', NULL, NULL, ?, ?, 0, 'Approved', ?, ?, ?)`
      ).run(
        requestId,
        mobileHint,
        encryptSensitiveField(targetMobile),
        otpSalt,
        otpHash,
        expiresAt,
        nowIso,
        nowIso
      );

      return { requestId, targetMobile, mobileHint, code, expiresAt };
    });

    const otpDelivery = await sendAdminOtpToMobile(
      prep.targetMobile,
      prep.code,
      'portal_password_reset'
    );

    res.json({
      requestId: prep.requestId,
      mobileHint: prep.mobileHint,
      expiresAt: prep.expiresAt,
      otpDelivery,
      fallbackOtp: otpDelivery.smsDispatched ? undefined : prep.code,
    });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.post('/api/admin/portal-reset-confirm', requireAdmin, (req, res, next) => {
  if (isAuthRateLimited(req, 'portal_reset')) {
    res.status(429).json({ error: 'Too many failed OTP attempts. Please wait 15 minutes.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const requestId = typeof body.requestId === 'string' ? body.requestId.trim() : '';
  const otpCode = typeof body.otpCode === 'string' ? body.otpCode.trim() : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword.trim() : '';

  if (!/^\d{6}$/.test(otpCode)) {
    res.status(400).json({ error: 'Please enter the 6-digit OTP sent to your mobile number.' });
    return;
  }
  if (newPassword.length < 8 || newPassword.length > 64) {
    res.status(400).json({ error: 'New password must be between 8 and 64 characters.' });
    return;
  }

  try {
    const outcome = withTransaction((db) => {
      const nowIso = new Date().toISOString();
      const candidates = requestId
        ? (db
            .prepare(
              `SELECT id, otp_salt, otp_hash, otp_attempts
               FROM admin_mobile_requests
               WHERE id = ? AND action_type = 'password_change' AND status = 'Approved' AND expires_at > ?`
            )
            .all(requestId, nowIso) as Array<{
            id: string;
            otp_salt?: string | null;
            otp_hash?: string | null;
            otp_attempts: number;
          }>)
        : (db
            .prepare(
              `SELECT id, otp_salt, otp_hash, otp_attempts
               FROM admin_mobile_requests
               WHERE action_type = 'password_change' AND status = 'Approved' AND expires_at > ?
               ORDER BY approved_at DESC, created_at DESC
               LIMIT 5`
            )
            .all(nowIso) as Array<{
            id: string;
            otp_salt?: string | null;
            otp_hash?: string | null;
            otp_attempts: number;
          }>);

      const matched = candidates.find(
        (c) => c.otp_salt && c.otp_hash && verifyScryptSecret(otpCode, c.otp_salt, c.otp_hash)
      );

      if (!matched) {
        if (candidates[0]) {
          const nextAttempts = Number(candidates[0].otp_attempts ?? 0) + 1;
          db.prepare(
            `UPDATE admin_mobile_requests
             SET otp_attempts = ?, status = CASE WHEN ? >= 5 THEN 'Dismissed' ELSE status END
             WHERE id = ?`
          ).run(nextAttempts, nextAttempts, candidates[0].id);
        }
        return { ok: false as const, status: 401, error: 'Invalid or expired 6-digit OTP.' };
      }

      const auth = resolveAdminAuth(db);
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.scryptSync(newPassword, salt, 64).toString('hex');

      saveAdminCredentialRecord(
        {
          salt,
          hash,
          claimedAt: nowIso,
          envFingerprint: auth.envFp,
          recoverySalt: auth.cred?.recoverySalt,
          recoveryHash: auth.cred?.recoveryHash,
          recoveryCreatedAt: auth.cred?.recoveryCreatedAt,
          ...preserveMobileFields(auth.cred),
        },
        db
      );

      db.prepare(`UPDATE admin_mobile_requests SET status = 'Consumed' WHERE id = ?`).run(matched.id);

      return { ok: true as const, claimedAt: nowIso };
    });

    if (!outcome.ok) {
      recordAuthFailure(req, 'portal_reset');
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    clearAuthFailures(req, 'portal_reset');
    clearAuthFailures(req, 'login');
    const token = issueAdminToken(outcome.claimedAt);
    res.json({
      token,
      message: 'Admin password reset via mobile OTP! You can now log in with your new password.',
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/admin/mobile-requests/:id/approve', requireAdmin, async (req, res, next) => {
  const id = String(req.params.id || '').trim();
  if (!/^REQ-[A-Z0-9]+$/.test(id)) {
    res.status(400).json({ error: 'Invalid mobile request ID.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const applyImmediately = body.applyImmediately === true;

  try {
    const outcome = withTransaction((db) => {
      const nowIso = new Date().toISOString();
      const row = db
        .prepare(
          `SELECT id, mobile_hint, mobile_enc, action_type, requested_password_salt, requested_password_hash, status, expires_at
           FROM admin_mobile_requests WHERE id = ?`
        )
        .get(id) as
        | {
            id: string;
            mobile_hint: string;
            mobile_enc?: string | null;
            action_type: 'access' | 'password_change';
            requested_password_salt?: string | null;
            requested_password_hash?: string | null;
            status: string;
            expires_at: string;
          }
        | undefined;

      if (!row || (row.status !== 'Pending' && row.status !== 'Approved') || row.expires_at <= nowIso) {
        throw new HttpError(404, 'Mobile recovery request not found or already expired.');
      }

      if (applyImmediately) {
        if (
          row.action_type !== 'password_change' ||
          !row.requested_password_salt ||
          !row.requested_password_hash
        ) {
          throw new HttpError(400, 'This request does not contain a forwarded new password to apply.');
        }
        const auth = resolveAdminAuth(db);
        saveAdminCredentialRecord(
          {
            salt: row.requested_password_salt,
            hash: row.requested_password_hash,
            claimedAt: nowIso,
            envFingerprint: auth.envFp,
            recoverySalt: auth.cred?.recoverySalt,
            recoveryHash: auth.cred?.recoveryHash,
            recoveryCreatedAt: auth.cred?.recoveryCreatedAt,
            ...preserveMobileFields(auth.cred),
          },
          db
        );
        db.prepare(`UPDATE admin_mobile_requests SET status = 'Consumed', approved_at = ? WHERE id = ?`).run(
          nowIso,
          id
        );
        return {
          applied: true as const,
          tokenVersion: nowIso,
          pendingRequests: listAdminMobileRequests(db),
        };
      }

      const cred = getAdminCredentialRecord(db);
      const targetMobile =
        normalizeMobile(decryptSensitiveField(row.mobile_enc)) ??
        resolveRegisteredMobileNumber(cred);

      const code = String(crypto.randomInt(100000, 1000000));
      const otpSalt = crypto.randomBytes(16).toString('hex');
      const otpHash = crypto.scryptSync(code, otpSalt, 64).toString('hex');
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      db.prepare(
        `UPDATE admin_mobile_requests
         SET otp_salt = ?, otp_hash = ?, otp_attempts = 0, status = 'Approved', expires_at = ?, approved_at = ?
         WHERE id = ?`
      ).run(otpSalt, otpHash, expiresAt, nowIso, id);

      return {
        applied: false as const,
        verificationCode: code,
        targetMobile,
        expiresAt,
        pendingRequests: listAdminMobileRequests(db),
      };
    });

    if (outcome.applied) {
      const token = issueAdminToken(outcome.tokenVersion);
      res.json({
        applied: true,
        token,
        pendingRequests: outcome.pendingRequests,
        message: 'Forwarded password change applied to Admin Portal.',
      });
      return;
    }

    const otpDelivery = await sendAdminOtpToMobile(
      outcome.targetMobile,
      outcome.verificationCode,
      'forgot_approval'
    );

    res.json({
      applied: false,
      verificationCode: otpDelivery.smsDispatched ? undefined : outcome.verificationCode,
      otpDelivery,
      expiresAt: outcome.expiresAt,
      pendingRequests: outcome.pendingRequests,
    });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.post('/api/admin/mobile-requests/:id/dismiss', requireAdmin, (req, res, next) => {
  const id = String(req.params.id || '').trim();
  if (!/^REQ-[A-Z0-9]+$/.test(id)) {
    res.status(400).json({ error: 'Invalid mobile request ID.' });
    return;
  }
  try {
    const db = getSqliteDb();
    db.prepare(
      `UPDATE admin_mobile_requests SET status = 'Dismissed' WHERE id = ? AND status IN ('Pending', 'Approved')`
    ).run(id);
    res.json({ ok: true, pendingRequests: listAdminMobileRequests(db) });
  } catch (err) {
    next(err);
  }
});

app.post('/api/admin/mobile-request', async (req, res, next) => {
  if (isAuthRateLimited(req, 'mobile_req')) {
    res.status(429).json({ error: 'Too many mobile recovery requests. Please wait 15 minutes.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const normalized = normalizeMobile(body.mobileNumber);
  if (!normalized) {
    res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
    return;
  }

  const actionType: 'access' | 'password_change' =
    body.actionType === 'password_change' ? 'password_change' : 'access';
  const rawNewPassword = typeof body.newPassword === 'string' ? body.newPassword.trim() : '';

  if (rawNewPassword && (rawNewPassword.length < 8 || rawNewPassword.length > 64)) {
    res.status(400).json({ error: 'New password must be between 8 and 64 characters.' });
    return;
  }

  try {
    const db = getSqliteDb();
    const cred = getAdminCredentialRecord(db);
    const mobileInfo = resolveRegisteredAdminMobile(cred);

    if (!mobileInfo.mobileConfigured || !mobileInfo.verify(normalized)) {
      recordAuthFailure(req, 'mobile_req');
      res.json({
        forwarded: true,
        message:
          'If this mobile number is registered with SafarGo Admin, your request has been forwarded to the Admin Portal for verification.',
      });
      return;
    }

    let reqPwdSalt: string | null = null;
    let reqPwdHash: string | null = null;
    if (actionType === 'password_change' && rawNewPassword) {
      reqPwdSalt = crypto.randomBytes(16).toString('hex');
      reqPwdHash = crypto.scryptSync(rawNewPassword, reqPwdSalt, 64).toString('hex');
    }

    const requestId = `REQ-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const mobileHint = `••••••${normalized.slice(-4)}`;
    const mobileEnc = encryptSensitiveField(normalized);

    if (isSmsGatewayConfigured()) {
      const code = String(crypto.randomInt(100000, 1000000));
      const otpSalt = crypto.randomBytes(16).toString('hex');
      const otpHash = crypto.scryptSync(code, otpSalt, 64).toString('hex');

      db.prepare(
        `INSERT INTO admin_mobile_requests (
           id, mobile_hint, mobile_enc, action_type, requested_password_salt, requested_password_hash,
           otp_salt, otp_hash, otp_attempts, status, expires_at, created_at, approved_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'Approved', ?, ?, ?)`
      ).run(
        requestId,
        mobileHint,
        mobileEnc,
        actionType,
        reqPwdSalt,
        reqPwdHash,
        otpSalt,
        otpHash,
        expiresAt,
        nowIso,
        nowIso
      );

      void sendAdminOtpToMobile(normalized, code, 'mobile_request');
    } else {
      db.prepare(
        `INSERT INTO admin_mobile_requests (
           id, mobile_hint, mobile_enc, action_type, requested_password_salt, requested_password_hash,
           otp_salt, otp_hash, otp_attempts, status, expires_at, created_at, approved_at
         ) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, 0, 'Pending', ?, ?, NULL)`
      ).run(
        requestId,
        mobileHint,
        mobileEnc,
        actionType,
        reqPwdSalt,
        reqPwdHash,
        expiresAt,
        nowIso
      );
    }

    res.json({
      forwarded: true,
      message:
        'If this mobile number is registered with SafarGo Admin, your request has been forwarded to the Admin Portal for verification.',
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/admin/mobile-verify', (req, res, next) => {
  if (isAuthRateLimited(req, 'mobile_verify')) {
    res.status(429).json({ error: 'Too many failed verification attempts. Please wait 15 minutes.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const normalized = normalizeMobile(body.mobileNumber);
  if (!normalized) {
    res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
    return;
  }

  const code = typeof body.verificationCode === 'string' ? body.verificationCode.trim() : '';
  if (!/^\d{6}$/.test(code)) {
    res.status(400).json({ error: 'Please enter the 6-digit verification code.' });
    return;
  }

  const mode: 'access' | 'change_password' =
    body.mode === 'change_password' ? 'change_password' : 'access';
  const rawNewPassword = typeof body.newPassword === 'string' ? body.newPassword.trim() : '';

  if (mode === 'change_password' && rawNewPassword && (rawNewPassword.length < 8 || rawNewPassword.length > 64)) {
    res.status(400).json({ error: 'New password must be between 8 and 64 characters.' });
    return;
  }

  try {
    const outcome = withTransaction((db) => {
      const nowIso = new Date().toISOString();
      const auth = resolveAdminAuth(db);
      const mobileInfo = resolveRegisteredAdminMobile(auth.cred);

      if (!mobileInfo.mobileConfigured || !mobileInfo.verify(normalized)) {
        return { ok: false as const, status: 401, error: 'Invalid mobile number or verification code.' };
      }

      const candidates = db
        .prepare(
          `SELECT id, action_type, requested_password_salt, requested_password_hash, otp_salt, otp_hash, otp_attempts
           FROM admin_mobile_requests
           WHERE status = 'Approved' AND expires_at > ?
           ORDER BY approved_at DESC, created_at DESC
           LIMIT 5`
        )
        .all(nowIso) as Array<{
        id: string;
        action_type: 'access' | 'password_change';
        requested_password_salt?: string | null;
        requested_password_hash?: string | null;
        otp_salt?: string | null;
        otp_hash?: string | null;
        otp_attempts: number;
      }>;

      const matched = candidates.find(
        (c) => c.otp_salt && c.otp_hash && verifyScryptSecret(code, c.otp_salt, c.otp_hash)
      );

      if (!matched) {
        if (candidates[0]) {
          const nextAttempts = Number(candidates[0].otp_attempts ?? 0) + 1;
          db.prepare(
            `UPDATE admin_mobile_requests
             SET otp_attempts = ?, status = CASE WHEN ? >= 5 THEN 'Dismissed' ELSE status END
             WHERE id = ?`
          ).run(nextAttempts, nextAttempts, candidates[0].id);
        }
        return { ok: false as const, status: 401, error: 'Invalid or expired verification code.' };
      }

      let passwordUpdated = false;
      let tokenVersion = auth.version;

      if (mode === 'change_password') {
        let nextSalt = '';
        let nextHash = '';
        if (rawNewPassword) {
          nextSalt = crypto.randomBytes(16).toString('hex');
          nextHash = crypto.scryptSync(rawNewPassword, nextSalt, 64).toString('hex');
        } else if (matched.requested_password_salt && matched.requested_password_hash) {
          nextSalt = matched.requested_password_salt;
          nextHash = matched.requested_password_hash;
        } else {
          return {
            ok: false as const,
            status: 400,
            error: 'Please enter a new password (8–64 characters).',
          };
        }

        saveAdminCredentialRecord(
          {
            salt: nextSalt,
            hash: nextHash,
            claimedAt: nowIso,
            envFingerprint: auth.envFp,
            recoverySalt: auth.cred?.recoverySalt,
            recoveryHash: auth.cred?.recoveryHash,
            recoveryCreatedAt: auth.cred?.recoveryCreatedAt,
            ...preserveMobileFields(auth.cred),
          },
          db
        );
        passwordUpdated = true;
        tokenVersion = nowIso;
      }

      db.prepare(`UPDATE admin_mobile_requests SET status = 'Consumed' WHERE id = ?`).run(matched.id);

      return {
        ok: true as const,
        tokenVersion,
        passwordUpdated,
      };
    });

    if (!outcome.ok) {
      if (outcome.status === 401) {
        recordAuthFailure(req, 'mobile_verify');
      }
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }

    clearAuthFailures(req, 'mobile_verify');
    clearAuthFailures(req, 'login');
    const token = issueAdminToken(outcome.tokenVersion);
    res.json({
      token,
      passwordUpdated: outcome.passwordUpdated,
      message: outcome.passwordUpdated
        ? 'Admin password updated and signed in via mobile verification.'
        : 'Signed in to Admin Portal via mobile verification.',
    });
  } catch (err) {
    next(err);
  }
});

app.get('/api/admin/bookings', requireAdmin, (req, res) => {
  const db = getSqliteDb();
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const status = typeof req.query.status === 'string' ? req.query.status : 'All';
  const type = typeof req.query.type === 'string' ? req.query.type : 'all';
  const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';

  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (
    status !== 'All' &&
    (status === 'Pending' || status === 'Confirmed' || status === 'Cancelled' || status === 'Completed')
  ) {
    clauses.push('status = ?');
    params.push(status);
  }
  if (type !== 'all' && (type === 'bus' || type === 'car' || type === 'auto')) {
    clauses.push('vehicle_type = ?');
    params.push(type);
  }
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    clauses.push('journey_date = ?');
    params.push(date);
  }
  if (q) {
    const pat = `%${escapeLike(q)}%`;
    const digitsOnly = q.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    if (digitsOnly.length >= 3) {
      const mobilePat = `%${escapeLike(digitsOnly)}%`;
      clauses.push(
        "(LOWER(id) LIKE ? ESCAPE '\\' OR LOWER(passenger_name) LIKE ? ESCAPE '\\' OR LOWER(mobile_number) LIKE ? ESCAPE '\\' OR mobile_number LIKE ? ESCAPE '\\' OR LOWER(vehicle_name) LIKE ? ESCAPE '\\' OR LOWER(from_location) LIKE ? ESCAPE '\\' OR LOWER(to_location) LIKE ? ESCAPE '\\')"
      );
      params.push(pat, pat, pat, mobilePat, pat, pat, pat);
    } else {
      clauses.push(
        "(LOWER(id) LIKE ? ESCAPE '\\' OR LOWER(passenger_name) LIKE ? ESCAPE '\\' OR LOWER(mobile_number) LIKE ? ESCAPE '\\' OR LOWER(vehicle_name) LIKE ? ESCAPE '\\' OR LOWER(from_location) LIKE ? ESCAPE '\\' OR LOWER(to_location) LIKE ? ESCAPE '\\')"
      );
      params.push(pat, pat, pat, pat, pat, pat);
    }
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM bookings ${whereSql} ORDER BY created_at DESC`)
    .all(...params) as Array<Record<string, unknown>>;

  res.json({
    bookings: rows.map(mapBookingRow),
    stats: computeDbStats(db),
  });
});

app.patch('/api/admin/bookings/:id/status', requireAdmin, (req, res, next) => {
  const bookingId = cleanText(req.params.id, 4, 32)?.toUpperCase();
  if (!bookingId) {
    res.status(400).json({ error: 'Invalid Booking ID.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const nextStatus = body.status;
  if (
    nextStatus !== 'Pending' &&
    nextStatus !== 'Confirmed' &&
    nextStatus !== 'Cancelled' &&
    nextStatus !== 'Completed'
  ) {
    res.status(400).json({ error: 'Status must be Pending, Confirmed, Cancelled, or Completed.' });
    return;
  }

  try {
    const payload = withTransaction((db) => {
      const row = db
        .prepare('SELECT * FROM bookings WHERE id = ?')
        .get(bookingId) as Record<string, unknown> | undefined;
      if (!row) {
        throw new HttpError(404, 'Booking not found.');
      }

      const existing = mapBookingRow(row);
      if (existing.status === nextStatus) {
        return { booking: existing, stats: computeDbStats(db) };
      }

      const wasHoldingSeats = existing.status === 'Pending' || existing.status === 'Confirmed';
      const willHoldSeats = nextStatus === 'Pending' || nextStatus === 'Confirmed';

      if (existing.vehicleType === 'bus') {
        const vRow = db
          .prepare('SELECT * FROM vehicles WHERE id = ?')
          .get(existing.vehicleId) as Record<string, unknown> | undefined;

        if (vRow) {
          const v = mapVehicleRow(vRow);
          if (wasHoldingSeats && nextStatus === 'Cancelled') {
            db.prepare(
              `UPDATE vehicles
               SET available_seats = MIN(capacity, available_seats + ?), updated_at = ?
               WHERE id = ?`
            ).run(existing.passengerCount, new Date().toISOString(), v.id);
          } else if (existing.status === 'Cancelled' && willHoldSeats) {
            const updateRes = db
              .prepare(
                `UPDATE vehicles
                 SET available_seats = available_seats - ?, updated_at = ?
                 WHERE id = ? AND available_seats >= ?`
              )
              .run(existing.passengerCount, new Date().toISOString(), v.id, existing.passengerCount);

            if (updateRes.changes !== 1) {
              throw new HttpError(
                409,
                `Cannot reinstate booking: only ${v.availableSeats} seat(s) remain on ${v.name}.`
              );
            }
          }
        }
      }

      db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run(nextStatus, bookingId);
      const updatedBooking: Booking = { ...existing, status: nextStatus };
      return { booking: updatedBooking, stats: computeDbStats(db) };
    });

    res.json(payload);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.patch('/api/admin/bookings/:id/cancel', requireAdmin, (req, res, next) => {
  const bookingId = cleanText(req.params.id, 4, 32)?.toUpperCase();
  if (!bookingId) {
    res.status(400).json({ error: 'Invalid Booking ID.' });
    return;
  }

  try {
    const payload = withTransaction((db) => {
      const row = db
        .prepare('SELECT * FROM bookings WHERE id = ?')
        .get(bookingId) as Record<string, unknown> | undefined;
      if (!row) {
        throw new HttpError(404, 'Booking not found.');
      }

      const existing = mapBookingRow(row);
      if (existing.status === 'Cancelled') {
        return { booking: existing, stats: computeDbStats(db) };
      }

      db.prepare("UPDATE bookings SET status = 'Cancelled' WHERE id = ?").run(bookingId);

      if (
        existing.vehicleType === 'bus' &&
        (existing.status === 'Pending' || existing.status === 'Confirmed')
      ) {
        db.prepare(
          `UPDATE vehicles
           SET available_seats = MIN(capacity, available_seats + ?), updated_at = ?
           WHERE id = ?`
        ).run(existing.passengerCount, new Date().toISOString(), existing.vehicleId);
      }

      const updatedBooking: Booking = { ...existing, status: 'Cancelled' };
      return { booking: updatedBooking, stats: computeDbStats(db) };
    });

    res.json(payload);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.put('/api/admin/bookings/:id', requireAdmin, (req, res, next) => {
  const bookingId = cleanText(req.params.id, 4, 32)?.toUpperCase();
  if (!bookingId) {
    res.status(400).json({ error: 'Invalid Booking ID.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const passengerName = cleanText(body.passengerName, 2, 80);
  const mobileNumber = normalizeMobile(body.mobileNumber);
  const from = cleanText(body.from, 2, 80);
  const to = cleanText(body.to, 2, 80);
  const journeyDate = cleanText(body.journeyDate, 10, 10);
  const journeyTime = cleanText(body.journeyTime, 2, 40);
  const passengerCount = Number(body.passengerCount);
  const paymentMethod = body.paymentMethod as PaymentMethod;
  const nextStatus = body.status as BookingStatus;

  if (!passengerName) {
    res.status(400).json({ error: 'Passenger full name must be 2–80 characters.' });
    return;
  }
  if (!mobileNumber) {
    res.status(400).json({
      error: 'Please enter a valid 10-digit Indian mobile number (starting with 6–9).',
    });
    return;
  }
  if (!from || !to) {
    res.status(400).json({ error: 'Please enter valid From and To locations.' });
    return;
  }
  if (!journeyDate || !/^\d{4}-\d{2}-\d{2}$/.test(journeyDate)) {
    res.status(400).json({ error: 'Please choose a valid journey date (YYYY-MM-DD).' });
    return;
  }
  if (!journeyTime) {
    res.status(400).json({ error: 'Please specify the departure/pickup time.' });
    return;
  }
  if (!Number.isInteger(passengerCount) || passengerCount < 1 || passengerCount > 12) {
    res.status(400).json({ error: 'Passenger count must be between 1 and 12.' });
    return;
  }
  if (paymentMethod !== 'Cash' && paymentMethod !== 'UPI' && paymentMethod !== 'Demo Payment') {
    res.status(400).json({ error: 'Payment method must be Cash, UPI, or Demo Payment.' });
    return;
  }
  if (
    nextStatus !== 'Pending' &&
    nextStatus !== 'Confirmed' &&
    nextStatus !== 'Cancelled' &&
    nextStatus !== 'Completed'
  ) {
    res.status(400).json({ error: 'Status must be Pending, Confirmed, Cancelled, or Completed.' });
    return;
  }

  try {
    const payload = withTransaction((db) => {
      const row = db
        .prepare('SELECT * FROM bookings WHERE id = ?')
        .get(bookingId) as Record<string, unknown> | undefined;
      if (!row) {
        throw new HttpError(404, 'Booking not found.');
      }

      const existing = mapBookingRow(row);
      let nextTripType: CarTripType | undefined = existing.tripType;
      if (existing.vehicleType === 'car') {
        const rawTrip = body.tripType;
        if (rawTrip === 'One Way' || rawTrip === 'Round Trip' || rawTrip === 'Local') {
          nextTripType = rawTrip;
        } else if (!nextTripType) {
          nextTripType = 'One Way';
        }
      }

      const vRow = db
        .prepare('SELECT * FROM vehicles WHERE id = ?')
        .get(existing.vehicleId) as Record<string, unknown> | undefined;
      const linkedVehicle = vRow ? mapVehicleRow(vRow) : null;

      if (linkedVehicle && existing.vehicleType !== 'bus' && passengerCount > linkedVehicle.capacity) {
        throw new HttpError(
          400,
          `${linkedVehicle.name} accommodates up to ${linkedVehicle.capacity} passengers.`
        );
      }

      let nextSeatNumbers = existing.seatNumbers;
      const wasHoldingSeats = existing.status === 'Pending' || existing.status === 'Confirmed';
      const willHoldSeats = nextStatus === 'Pending' || nextStatus === 'Confirmed';

      if (existing.vehicleType === 'bus' && linkedVehicle) {
        const seatsDelta =
          (willHoldSeats ? passengerCount : 0) - (wasHoldingSeats ? existing.passengerCount : 0);

        if (seatsDelta > 0 && linkedVehicle.availableSeats < seatsDelta) {
          throw new HttpError(
            409,
            `Only ${linkedVehicle.availableSeats} additional seat(s) available on ${linkedVehicle.name}.`
          );
        }

        if (Array.isArray(body.seatNumbers)) {
          const requestedSeats = Array.from(
            new Set(
              body.seatNumbers
                .map((s) => (typeof s === 'string' ? s.trim().toUpperCase() : ''))
                .filter(Boolean)
            )
          );
          if (requestedSeats.length > 0) {
            if (requestedSeats.length !== passengerCount) {
              throw new HttpError(
                400,
                `Please provide exactly ${passengerCount} seat number(s) to match passenger count.`
              );
            }
            const taken = getBookedBusSeatsSql(db, linkedVehicle.id, journeyDate, existing.id);
            const conflict = requestedSeats.find((s) => taken.has(s));
            if (conflict && willHoldSeats) {
              throw new HttpError(409, `Seat ${conflict} is already assigned to another booking.`);
            }
            nextSeatNumbers = requestedSeats;
          }
        } else if (passengerCount !== existing.passengerCount || journeyDate !== existing.journeyDate) {
          nextSeatNumbers = allocateBusSeats(
            db,
            linkedVehicle,
            journeyDate,
            passengerCount,
            existing.id
          );
        }

        if (seatsDelta > 0) {
          const upd = db
            .prepare(
              `UPDATE vehicles
               SET available_seats = available_seats - ?, updated_at = ?
               WHERE id = ? AND available_seats >= ?`
            )
            .run(seatsDelta, new Date().toISOString(), linkedVehicle.id, seatsDelta);
          if (upd.changes !== 1) {
            throw new HttpError(
              409,
              `Not enough available seats on ${linkedVehicle.name} for this update.`
            );
          }
        } else if (seatsDelta < 0) {
          db.prepare(
            `UPDATE vehicles
             SET available_seats = MIN(capacity, available_seats + ?), updated_at = ?
             WHERE id = ?`
          ).run(Math.abs(seatsDelta), new Date().toISOString(), linkedVehicle.id);
        }
      }

      let nextTotalFare = existing.totalFare;
      if (existing.vehicleType === 'bus') {
        nextTotalFare = existing.farePerUnit * passengerCount;
      } else if (existing.vehicleType === 'car') {
        nextTotalFare = calculateCarFare(existing.farePerUnit, nextTripType || 'One Way');
      } else {
        nextTotalFare = existing.farePerUnit;
      }

      const verificationCode =
        existing.verificationCode && journeyDate === existing.journeyDate
          ? existing.verificationCode
          : generateVerificationCode(existing.id, existing.vehicleId, journeyDate);

      db.prepare(
        `UPDATE bookings SET
           passenger_name = ?,
           mobile_number = ?,
           from_location = ?,
           to_location = ?,
           journey_date = ?,
           journey_time = ?,
           passenger_count = ?,
           seat_numbers_json = ?,
           trip_type = ?,
           total_fare = ?,
           payment_method = ?,
           status = ?,
           verification_code = ?
         WHERE id = ?`
      ).run(
        passengerName,
        mobileNumber,
        from,
        to,
        journeyDate,
        journeyTime,
        passengerCount,
        JSON.stringify(nextSeatNumbers),
        nextTripType ?? null,
        Math.round(nextTotalFare),
        paymentMethod,
        nextStatus,
        verificationCode ?? null,
        existing.id
      );

      const updatedBooking: Booking = {
        ...existing,
        passengerName,
        mobileNumber,
        from,
        to,
        journeyDate,
        journeyTime,
        passengerCount,
        seatNumbers: nextSeatNumbers,
        tripType: nextTripType,
        totalFare: Math.round(nextTotalFare),
        paymentMethod,
        status: nextStatus,
        verificationCode,
      };

      return { booking: updatedBooking, stats: computeDbStats(db) };
    });

    res.json(payload);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.delete('/api/admin/bookings/:id', requireAdmin, (req, res, next) => {
  const bookingId = cleanText(req.params.id, 4, 32)?.toUpperCase();
  if (!bookingId) {
    res.status(400).json({ error: 'Invalid Booking ID.' });
    return;
  }

  try {
    const payload = withTransaction((db) => {
      const row = db
        .prepare('SELECT * FROM bookings WHERE id = ?')
        .get(bookingId) as Record<string, unknown> | undefined;
      if (!row) {
        throw new HttpError(404, 'Booking not found.');
      }

      const existing = mapBookingRow(row);
      if (
        existing.vehicleType === 'bus' &&
        (existing.status === 'Pending' || existing.status === 'Confirmed')
      ) {
        db.prepare(
          `UPDATE vehicles
           SET available_seats = MIN(capacity, available_seats + ?), updated_at = ?
           WHERE id = ?`
        ).run(existing.passengerCount, new Date().toISOString(), existing.vehicleId);
      }

      db.prepare('DELETE FROM bookings WHERE id = ?').run(bookingId);
      return { deletedId: bookingId, stats: computeDbStats(db) };
    });

    res.json(payload);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.get('/api/admin/vehicles', requireAdmin, (_req, res) => {
  const db = getSqliteDb();
  const rows = db
    .prepare('SELECT * FROM vehicles ORDER BY created_at DESC')
    .all() as Array<Record<string, unknown>>;
  res.json({ vehicles: rows.map(mapVehicleRow), stats: computeDbStats(db) });
});

app.post('/api/admin/vehicles', requireAdmin, (req, res, next) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const type = body.type;
  if (type !== 'bus' && type !== 'car' && type !== 'auto') {
    res.status(400).json({ error: 'Vehicle type must be bus, car, or auto.' });
    return;
  }

  const name = cleanText(body.name, 2, 100);
  const subtitleOrModel = cleanText(body.subtitleOrModel, 2, 100);
  const from = cleanText(body.from, 2, 80);
  const to = cleanText(body.to, 2, 80);
  const departureTime = cleanText(body.departureTime, 2, 40);
  const arrivalTime = cleanText(body.arrivalTime, 2, 40);
  const capacity = Number(body.capacity);
  const availableSeats = Number(body.availableSeats);
  const fare = Number(body.fare);

  const rawReg =
    typeof body.registrationNumber === 'string'
      ? body.registrationNumber.trim().toUpperCase()
      : '';
  if (type === 'bus' && (rawReg.length < 3 || rawReg.length > 32)) {
    res
      .status(400)
      .json({ error: 'Please enter a valid Bus Number / Registration Number (3-32 characters).' });
    return;
  }

  const scheduleDays =
    cleanText(body.scheduleDays, 2, 60) || (type === 'bus' ? 'Daily' : undefined);
  const driverName =
    typeof body.driverName === 'string' && body.driverName.trim()
      ? cleanText(body.driverName, 2, 80)
      : undefined;
  if (typeof body.driverName === 'string' && body.driverName.trim() && !driverName) {
    res.status(400).json({ error: 'Driver name must be between 2 and 80 characters.' });
    return;
  }

  let driverContact: string | undefined;
  if (typeof body.driverContact === 'string' && body.driverContact.trim()) {
    const normalized = normalizeMobile(body.driverContact);
    if (!normalized) {
      res.status(400).json({ error: 'Driver contact must be a valid 10-digit Indian mobile number.' });
      return;
    }
    driverContact = normalized;
  }

  if (!name || !subtitleOrModel || !from || !to || !departureTime || !arrivalTime) {
    res.status(400).json({ error: 'Please complete all vehicle and route fields.' });
    return;
  }
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 80) {
    res.status(400).json({ error: 'Capacity must be an integer between 1 and 80.' });
    return;
  }
  if (!Number.isInteger(availableSeats) || availableSeats < 0 || availableSeats > capacity) {
    res.status(400).json({ error: 'Available seats must be between 0 and total capacity.' });
    return;
  }
  if (!Number.isFinite(fare) || fare < 20 || fare > 100000) {
    res.status(400).json({ error: 'Fare must be between ₹20 and ₹100,000.' });
    return;
  }

  const rawAmenities = Array.isArray(body.amenities) ? body.amenities : [];
  const amenities = rawAmenities
    .map((a) => cleanText(a, 1, 32))
    .filter((a): a is string => a !== null)
    .slice(0, 8);

  try {
    const payload = withTransaction((db) => {
      const prefix = type.toUpperCase();
      const checkStmt = db.prepare('SELECT 1 FROM vehicles WHERE id = ?');
      let newId = `${prefix}-${crypto.randomInt(400, 999)}`;
      while (checkStmt.get(newId)) {
        newId = `${prefix}-${crypto.randomInt(1000, 9999)}`;
      }

      const now = new Date().toISOString();
      const vehicle: Vehicle = {
        id: newId,
        type,
        name,
        registrationNumber: rawReg || undefined,
        subtitleOrModel,
        from,
        to,
        departureTime,
        arrivalTime,
        scheduleDays,
        capacity,
        availableSeats,
        fare: Math.round(fare),
        imageUrl: sanitizeImageUrl(body.imageUrl, type),
        amenities: amenities.length > 0 ? amenities : ['GPS Tracked', 'Verified Driver'],
        driverName: driverName ?? undefined,
        driverContact,
        active: body.active !== false,
        createdAt: now,
        updatedAt: now,
      };

      insertVehicle(vehicle, db);
      return { vehicle, stats: computeDbStats(db) };
    });

    res.status(201).json(payload);
  } catch (err) {
    next(err);
  }
});

app.put('/api/admin/vehicles/:id', requireAdmin, (req, res, next) => {
  const id = cleanText(req.params.id, 2, 64);
  if (!id) {
    res.status(400).json({ error: 'Invalid vehicle ID.' });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;

  try {
    const payload = withTransaction((db) => {
      const row = db
        .prepare('SELECT * FROM vehicles WHERE id = ?')
        .get(id) as Record<string, unknown> | undefined;
      if (!row) {
        throw new HttpError(404, 'Vehicle not found.');
      }

      const existing = mapVehicleRow(row);
      const type =
        body.type === 'bus' || body.type === 'car' || body.type === 'auto'
          ? body.type
          : existing.type;
      const name = cleanText(body.name, 2, 100);
      const subtitleOrModel = cleanText(body.subtitleOrModel, 2, 100);
      const from = cleanText(body.from, 2, 80);
      const to = cleanText(body.to, 2, 80);
      const departureTime = cleanText(body.departureTime, 2, 40);
      const arrivalTime = cleanText(body.arrivalTime, 2, 40);
      const capacity = Number(body.capacity);
      const availableSeats = Number(body.availableSeats);
      const fare = Number(body.fare);

      const rawReg =
        typeof body.registrationNumber === 'string'
          ? body.registrationNumber.trim().toUpperCase()
          : existing.registrationNumber ?? '';
      if (type === 'bus' && (rawReg.length < 3 || rawReg.length > 32)) {
        throw new HttpError(
          400,
          'Please enter a valid Bus Number / Registration Number (3-32 characters).'
        );
      }

      const scheduleDays =
        typeof body.scheduleDays === 'string' && body.scheduleDays.trim()
          ? cleanText(body.scheduleDays, 2, 60)
          : existing.scheduleDays;

      let driverName: string | undefined = existing.driverName;
      if (typeof body.driverName === 'string') {
        if (body.driverName.trim()) {
          const cleaned = cleanText(body.driverName, 2, 80);
          if (!cleaned) {
            throw new HttpError(400, 'Driver name must be between 2 and 80 characters.');
          }
          driverName = cleaned;
        } else {
          driverName = undefined;
        }
      }

      let driverContact: string | undefined = existing.driverContact;
      if (typeof body.driverContact === 'string') {
        if (body.driverContact.trim()) {
          const normalized = normalizeMobile(body.driverContact);
          if (!normalized) {
            throw new HttpError(
              400,
              'Driver contact must be a valid 10-digit Indian mobile number.'
            );
          }
          driverContact = normalized;
        } else {
          driverContact = undefined;
        }
      }

      if (!name || !subtitleOrModel || !from || !to || !departureTime || !arrivalTime) {
        throw new HttpError(400, 'Please complete all vehicle and route fields.');
      }
      if (!Number.isInteger(capacity) || capacity < 1 || capacity > 80) {
        throw new HttpError(400, 'Capacity must be an integer between 1 and 80.');
      }
      if (!Number.isInteger(availableSeats) || availableSeats < 0 || availableSeats > capacity) {
        throw new HttpError(400, 'Available seats must be between 0 and total capacity.');
      }
      if (!Number.isFinite(fare) || fare < 20 || fare > 100000) {
        throw new HttpError(400, 'Fare must be between ₹20 and ₹100,000.');
      }

      const rawAmenities = Array.isArray(body.amenities) ? body.amenities : existing.amenities;
      const amenities = rawAmenities
        .map((a) => cleanText(a, 1, 32))
        .filter((a): a is string => a !== null)
        .slice(0, 8);

      const finalAmenities = amenities.length > 0 ? amenities : existing.amenities;
      const finalImage = sanitizeImageUrl(body.imageUrl, type);
      const finalActive = typeof body.active === 'boolean' ? body.active : existing.active;
      const now = new Date().toISOString();

      db.prepare(
        `UPDATE vehicles SET
           type = ?, name = ?, registration_number = ?, subtitle_or_model = ?,
           from_location = ?, to_location = ?, departure_time = ?, arrival_time = ?,
           schedule_days = ?, fare = ?, capacity = ?, available_seats = ?,
           image_url = ?, amenities_json = ?, driver_name = ?, driver_contact = ?,
           active = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        type,
        name,
        rawReg || null,
        subtitleOrModel,
        from,
        to,
        departureTime,
        arrivalTime,
        scheduleDays ?? null,
        Math.round(fare),
        capacity,
        availableSeats,
        finalImage,
        JSON.stringify(finalAmenities),
        driverName ?? null,
        driverContact ?? null,
        finalActive ? 1 : 0,
        now,
        id
      );

      const updated: Vehicle = {
        ...existing,
        type,
        name,
        registrationNumber: rawReg || undefined,
        subtitleOrModel,
        from,
        to,
        departureTime,
        arrivalTime,
        scheduleDays: scheduleDays ?? undefined,
        capacity,
        availableSeats,
        fare: Math.round(fare),
        imageUrl: finalImage,
        amenities: finalAmenities,
        driverName,
        driverContact,
        active: finalActive,
        updatedAt: now,
      };

      return { vehicle: updated, stats: computeDbStats(db) };
    });

    res.json(payload);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.delete('/api/admin/vehicles/:id', requireAdmin, (req, res, next) => {
  const id = cleanText(req.params.id, 2, 64);
  if (!id) {
    res.status(400).json({ error: 'Invalid vehicle ID.' });
    return;
  }

  try {
    const payload = withTransaction((db) => {
      const del = db.prepare('DELETE FROM vehicles WHERE id = ?').run(id);
      if (del.changes === 0) {
        throw new HttpError(404, 'Vehicle not found.');
      }
      return { deletedId: id, stats: computeDbStats(db) };
    });

    res.json(payload);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    next(err);
  }
});

app.get('/api/admin/inquiries', requireAdmin, (_req, res) => {
  const db = getSqliteDb();
  const rows = db
    .prepare('SELECT * FROM inquiries ORDER BY created_at DESC LIMIT 200')
    .all() as Array<Record<string, unknown>>;
  res.json({ inquiries: rows.map(mapInquiryRow) });
});

app.get('/api/payment-settings', (_req, res) => {
  res.json({ settings: getUpiPaymentSettings() });
});

app.put('/api/admin/payment-settings', requireAdmin, (req, res, next) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  let rawUpiId = typeof body.upiId === 'string' ? body.upiId.trim() : '';
  let rawPayeeName = typeof body.payeeName === 'string' ? body.payeeName.trim() : '';
  const rawQr = typeof body.qrImageUrl === 'string' ? body.qrImageUrl.trim() : '';

  if (/^upi:\/\/pay/i.test(rawUpiId)) {
    try {
      const parsedUpi = new URL(rawUpiId);
      const pa = parsedUpi.searchParams.get('pa')?.trim() || '';
      const pn = parsedUpi.searchParams.get('pn')?.trim() || '';
      if (pa) rawUpiId = pa;
      if (pn && (!rawPayeeName || rawPayeeName === 'SafarGo Travels')) {
        rawPayeeName = pn;
      }
    } catch {
      // fall through to VPA validation error
    }
  } else {
    rawUpiId = rawUpiId.replace(/\s+/g, '');
  }

  if (rawUpiId && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/.test(rawUpiId)) {
    res.status(400).json({ error: 'Please enter a valid Merchant UPI ID (e.g., name@okaxis).' });
    return;
  }

  let payeeName = 'SafarGo Travels';
  if (rawPayeeName) {
    const cleanedPayee = cleanText(rawPayeeName, 2, 80);
    if (!cleanedPayee) {
      res.status(400).json({ error: 'Payee / Business Name must be between 2 and 80 characters.' });
      return;
    }
    payeeName = cleanedPayee;
  } else if (rawUpiId) {
    const localPart = rawUpiId.split('@')[0] || '';
    const alphaOnly = localPart.replace(/[^a-zA-Z]/g, '');
    if (alphaOnly.length >= 3) {
      const words = localPart
        .split(/[._-]+/)
        .map((w) => w.replace(/\d+$/g, '').trim())
        .filter((w) => w.length >= 2);
      if (words.length > 0) {
        const derived = words
          .slice(0, 4)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(' ')
          .slice(0, 80);
        if (derived.length >= 2) payeeName = derived;
      }
    }
  }

  if (rawQr) {
    const isSafeDataUrl = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(rawQr);
    let isSafeHttps = false;
    if (!isSafeDataUrl) {
      try {
        const parsed = new URL(rawQr);
        isSafeHttps = parsed.protocol === 'https:' && rawQr.length <= 2048;
      } catch {
        isSafeHttps = false;
      }
    }
    if (!isSafeHttps && (!isSafeDataUrl || rawQr.length > 800_000)) {
      res.status(400).json({
        error: 'QR code must be a PNG/JPG/WebP image (under 500 KB) or a valid HTTPS image URL.',
      });
      return;
    }
  }

  try {
    const settings = saveUpiPaymentSettings({
      upiId: rawUpiId,
      payeeName,
      qrImageUrl: rawQr,
    });
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

// Global API error handler (prevents leaking stack traces)
app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error('Unhandled API error:', err);
  res.status(500).json({ error: 'An internal server error occurred. Please try again.' });
});

// --- Frontend Serving (Vite Dev Middleware or Production Static) ---

async function startServer() {
  const bootDb = getSqliteDb();
  const bootCred = getAdminCredentialRecord(bootDb);
  if (bootCred && bootCred.salt && bootCred.hash && bootCred.envFingerprint === 'PENDING_ENV_SYNC') {
    saveAdminCredentialRecord(
      {
        ...bootCred,
        envFingerprint: getEnvFingerprint(process.env.ADMIN_PASSCODE?.trim() || ''),
      },
      bootDb
    );
  }

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SafarGo Travels server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
