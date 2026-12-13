import fs from 'node:fs/promises';
import type { NextFunction, Request, Response } from 'express';

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

interface RateEntry {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  keyPrefix: string;
  message?: string;
}) {
  const store = new Map<string, RateEntry>();

  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of store.entries()) {
      if (v.resetAt <= now) {
        store.delete(k);
      }
    }
  }, Math.max(30_000, options.windowMs));
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return (req: Request, res: Response, next: NextFunction) => {
    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
        : undefined) ||
      req.ip ||
      'unknown';
    const userId = (req as { authUser?: { userId?: number } }).authUser?.userId;
    const key = `${options.keyPrefix}:${userId ? `u${userId}` : ip}`;
    const now = Date.now();
    const existing = store.get(key);

    if (!existing || existing.resetAt <= now) {
      store.set(key, { count: 1, resetAt: now + options.windowMs });
      return next();
    }

    existing.count += 1;
    if (existing.count > options.max) {
      res.status(429).json({
        error:
          options.message ||
          'Demasiadas solicitudes seguidas. Esperá unos segundos antes de intentar otra vez.',
      });
      return;
    }
    next();
  };
}

export function verifyCookieCsrf(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  // Allow explicit custom header sent by same-origin RexLand client
  const xRequestedWith = req.headers['x-requested-with'];
  if (typeof xRequestedWith === 'string' && xRequestedWith === 'RexLand') {
    return true;
  }

  // Check Origin / Referer host against Host / X-Forwarded-Host
  const rawHost =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0]?.trim()
      : undefined) || req.headers.host;
  if (!rawHost) return false;

  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.length > 0) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === rawHost) return true;
    } catch {
      return false;
    }
  }

  const referer = req.headers.referer;
  if (typeof referer === 'string' && referer.length > 0) {
    try {
      const refererHost = new URL(referer).host;
      if (refererHost === rawHost) return true;
    } catch {
      return false;
    }
  }

  return false;
}

export type MediaKind = 'image' | 'video' | 'audio';

function matchBytes(buf: Buffer, offset: number, expected: number[]): boolean {
  if (buf.length < offset + expected.length) return false;
  for (let i = 0; i < expected.length; i++) {
    if (buf[offset + i] !== expected[i]) return false;
  }
  return true;
}

function matchAscii(buf: Buffer, offset: number, text: string): boolean {
  if (buf.length < offset + text.length) return false;
  return buf.subarray(offset, offset + text.length).toString('ascii') === text;
}

export async function validateUploadedFileMagicBytes(
  filePath: string,
  allowedKinds: MediaKind[],
): Promise<boolean> {
  let handle: fs.FileHandle | null = null;
  try {
    handle = await fs.open(filePath, 'r');
    const buf = Buffer.alloc(512);
    const { bytesRead } = await handle.read(buf, 0, 512, 0);
    if (bytesRead < 4) return false;

    const head = buf.subarray(0, bytesRead);

    // Reject obvious script/HTML payloads disguised as media
    const headLower = head.subarray(0, 64).toString('utf8').trimStart().toLowerCase();
    if (
      headLower.startsWith('<!doctype') ||
      headLower.startsWith('<html') ||
      headLower.startsWith('<svg') ||
      headLower.startsWith('<script') ||
      headLower.startsWith('<?php')
    ) {
      return false;
    }

    const isImage =
      // JPEG
      matchBytes(head, 0, [0xff, 0xd8, 0xff]) ||
      // PNG
      matchBytes(head, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) ||
      // GIF87a / GIF89a
      matchAscii(head, 0, 'GIF87a') ||
      matchAscii(head, 0, 'GIF89a') ||
      // WebP (RIFF....WEBP)
      (matchAscii(head, 0, 'RIFF') && matchAscii(head, 8, 'WEBP'));

    const isVideo =
      // MP4 / M4V / MOV / 3GP (ISO BMFF / QuickTime container boxes)
      matchAscii(head, 4, 'ftyp') ||
      matchAscii(head, 4, 'moov') ||
      matchAscii(head, 4, 'mdat') ||
      matchAscii(head, 4, 'wide') ||
      matchAscii(head, 4, 'free') ||
      matchAscii(head, 4, 'skip') ||
      head.indexOf('ftyp') !== -1 ||
      // WebM / Matroska EBML
      matchBytes(head, 0, [0x1a, 0x45, 0xdf, 0xa3]) ||
      // AVI (RIFF....AVI )
      (matchAscii(head, 0, 'RIFF') && matchAscii(head, 8, 'AVI ')) ||
      // Ogg Theora / Opus / Vorbis
      matchAscii(head, 0, 'OggS') ||
      // MPEG-TS (0x47 sync byte every 188 bytes)
      (bytesRead >= 189 && head[0] === 0x47 && head[188] === 0x47) ||
      // MPEG-PS
      matchBytes(head, 0, [0x00, 0x00, 0x01, 0xba]);

    const isAudio =
      // MP3 with ID3v2
      matchAscii(head, 0, 'ID3') ||
      // MP3 MPEG frame sync (0xFF 0xE0 mask)
      (head[0] === 0xff && (head[1] & 0xe0) === 0xe0) ||
      // WAV (RIFF....WAVE)
      (matchAscii(head, 0, 'RIFF') && matchAscii(head, 8, 'WAVE')) ||
      // OGG
      matchAscii(head, 0, 'OggS') ||
      // FLAC
      matchAscii(head, 0, 'fLaC') ||
      // AAC ADTS
      (head[0] === 0xff && (head[1] & 0xf6) === 0xf0) ||
      // M4A / MP4 audio
      matchAscii(head, 4, 'ftyp') ||
      head.indexOf('ftyp') !== -1 ||
      // WebM audio
      matchBytes(head, 0, [0x1a, 0x45, 0xdf, 0xa3]);

    if (allowedKinds.includes('image') && isImage) return true;
    if (allowedKinds.includes('video') && isVideo) return true;
    if (allowedKinds.includes('audio') && isAudio) return true;
    return false;
  } catch {
    return false;
  } finally {
    if (handle) {
      await handle.close().catch(() => {});
    }
  }
}
