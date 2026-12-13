import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { userSessions, users } from '../db/schema.ts';
import { parseCookies, verifyCookieCsrf } from './security.ts';

export const SESSION_COOKIE_NAME = 'rexland_sid';
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

// Keep signing secret in server process memory only for legacy Bearer fallback
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env['SESSION_SECRET'] || EPHEMERAL_SECRET;
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      return resolve(false);
    }
    const [salt, keyHex] = parts;
    if (!salt || !keyHex) return resolve(false);

    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      const expectedBuffer = Buffer.from(keyHex, 'hex');
      if (expectedBuffer.length !== derivedKey.length) {
        return resolve(false);
      }
      resolve(crypto.timingSafeEqual(derivedKey, expectedBuffer));
    });
  });
}

export interface SessionPayload {
  userId: number;
  username: string;
  hideOnlineStatus?: boolean;
  exp: number;
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

interface CachedSession {
  payload: SessionPayload;
  cachedUntil: number;
}

const sessionCache = new Map<string, CachedSession>();

export async function createDbSession(userId: number, userAgent = ''): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);

  await db.insert(userSessions).values({
    userId,
    tokenHash,
    userAgent: userAgent.slice(0, 220),
    expiresAt,
  });

  return rawToken;
}

export async function resolveDbSession(rawToken: string): Promise<SessionPayload | null> {
  if (!rawToken || rawToken.length < 32) return null;
  const tokenHash = hashSessionToken(rawToken);

  const cached = sessionCache.get(tokenHash);
  if (cached && cached.cachedUntil > Date.now() && cached.payload.exp > Date.now()) {
    return cached.payload;
  }

  const rows = await db
    .select({
      userId: userSessions.userId,
      expiresAt: userSessions.expiresAt,
      username: users.username,
      hideOnlineStatus: users.hideOnlineStatus,
    })
    .from(userSessions)
    .innerJoin(users, eq(userSessions.userId, users.id))
    .where(and(eq(userSessions.tokenHash, tokenHash), gt(userSessions.expiresAt, new Date())))
    .limit(1);

  const row = rows[0];
  if (!row) {
    sessionCache.delete(tokenHash);
    return null;
  }

  const payload: SessionPayload = {
    userId: row.userId,
    username: row.username,
    hideOnlineStatus: row.hideOnlineStatus,
    exp: row.expiresAt.getTime(),
  };

  sessionCache.set(tokenHash, {
    payload,
    cachedUntil: Date.now() + 8_000,
  });
  return payload;
}

export async function revokeDbSession(rawToken: string): Promise<void> {
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  sessionCache.delete(tokenHash);
  await db.delete(userSessions).where(eq(userSessions.tokenHash, tokenHash));
}

export async function revokeAllUserSessions(userId: number): Promise<void> {
  for (const [key, entry] of sessionCache.entries()) {
    if (entry.payload.userId === userId) {
      sessionCache.delete(key);
    }
  }
  await db.delete(userSessions).where(eq(userSessions.userId, userId));
}

function isHttpsRequest(req?: Request): boolean {
  if (!req) return false;
  if (req.secure) return true;
  const fwdProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    ?.trim()
    .toLowerCase();
  if (fwdProto === 'https') return true;
  const origin = String(req.headers.origin || '');
  if (origin.startsWith('https://')) return true;
  return false;
}

export function setSessionCookie(res: Response, rawToken: string, req?: Request): void {
  const flags = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  const cookieStr = `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; ${flags}; Max-Age=${SESSION_MAX_AGE_SECONDS}`;
  res.append('Set-Cookie', cookieStr);
}

export function clearSessionCookie(res: Response, req?: Request): void {
  const flags = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  const cookieStr = `${SESSION_COOKIE_NAME}=; Path=/; ${flags}; Max-Age=0`;
  res.append('Set-Cookie', cookieStr);
}

export function signSessionToken(userId: number, username: string): string {
  const payload: SessionPayload = {
    userId,
    username,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  const payloadBase64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadBase64)
    .digest('base64url');
  return `${payloadBase64}.${signature}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadBase64, sig] = parts;
  if (!payloadBase64 || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadBase64)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(payloadBase64, 'base64url').toString('utf8'),
    ) as SessionPayload;
    if (!decoded.userId || !decoded.username || typeof decoded.exp !== 'number') {
      return null;
    }
    if (Date.now() > decoded.exp) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export interface AuthRequest extends Request {
  authUser?: SessionPayload;
  rawSessionToken?: string;
  usedCookieAuth?: boolean;
}

async function resolveAuthContext(req: Request): Promise<{
  user: SessionPayload | null;
  rawSessionToken?: string;
  usedCookieAuth: boolean;
}> {
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    const user = await resolveDbSession(cookieToken);
    if (user) {
      return { user, rawSessionToken: cookieToken, usedCookieAuth: true };
    }
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      const dbUser = await resolveDbSession(token);
      if (dbUser) {
        return { user: dbUser, rawSessionToken: token, usedCookieAuth: false };
      }
      const signed = verifySessionToken(token);
      if (signed) {
        return { user: signed, usedCookieAuth: false };
      }
    }
  }

  return { user: null, usedCookieAuth: false };
}

export async function resolveWebSocketUser(
  cookieHeader?: string,
  bearerOrQueryToken?: string,
): Promise<SessionPayload | null> {
  const cookies = parseCookies(cookieHeader);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    const user = await resolveDbSession(cookieToken);
    if (user) return user;
  }
  if (bearerOrQueryToken) {
    const dbUser = await resolveDbSession(bearerOrQueryToken);
    if (dbUser) return dbUser;
    return verifySessionToken(bearerOrQueryToken);
  }
  return null;
}

export async function optionalAuth(
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const ctx = await resolveAuthContext(req);
    req.authUser = ctx.user ?? undefined;
    req.rawSessionToken = ctx.rawSessionToken;
    req.usedCookieAuth = ctx.usedCookieAuth;
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const ctx = await resolveAuthContext(req);
    if (!ctx.user) {
      res.status(401).json({ error: 'Debes iniciar sesión para realizar esta acción.' });
      return;
    }
    if (ctx.usedCookieAuth && !verifyCookieCsrf(req)) {
      res.status(403).json({ error: 'Verificación de seguridad CSRF fallida.' });
      return;
    }
    req.authUser = ctx.user;
    req.rawSessionToken = ctx.rawSessionToken;
    req.usedCookieAuth = ctx.usedCookieAuth;
    next();
  } catch (err) {
    next(err);
  }
}
