import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import dotenv from 'dotenv';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import {
  addCommentToVideo,
  createChannelBulletin,
  createUserAccount,
  createVideoAnnotation,
  createVideoRecord,
  deleteChannelBulletin,
  deleteSubtitleTrack,
  deleteVideoAnnotation,
  deleteVideoByAuthor,
  findSafeUserById,
  findSafeUserByUsername,
  findUserByUsernameWithPassword,
  getAudioTrackSummary,
  getPostMetaForNotification,
  getVideoDetailById,
  incrementVideoViews,
  listAllChannels,
  listAnnotationsForVideo,
  listAudioTracksForPicker,
  listBulletinsFeed,
  listFeedVideos,
  listMonthlyBestVideos,
  listSubtitlesForVideo,
  rateCommentStars,
  ratePostStars,
  toggleChannelSubscription,
  toggleVideoVote,
  updateChannelCustomization,
  updateUserPasswordHash,
  updateVideoAnnotation,
  upsertCommunitySubtitles,
  verifyPostExists,
  type SubtitleCueRecord,
} from './src/db/queries.ts';
import {
  clearUserNotifications,
  createBulletinNotificationsForSubscribers,
  createNotificationRecord,
  deleteUserNotification,
  getUnreadNotificationCount,
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './src/db/notificationsQueries.ts';
import {
  castModerationVote,
  createForumCategory,
  createForumReply,
  createForumThread,
  createGlobalChatMessage,
  createGroup,
  createGroupPost,
  createUserReport,
  deleteForumThread,
  getForumThreadDetail,
  getGroupDetail,
  joinGroupByInviteCode,
  joinOrRequestGroup,
  leaveGroup,
  listChatDirectory,
  listForumCategories,
  listForumThreads,
  listGlobalChatMessages,
  listGroups,
  listLeaderboardUsers,
  listModerationQueue,
  listPrivateConversation,
  listUserBadges,
  listUserReports,
  resolveUserReport,
  respondToGroupMemberRequest,
  sendPrivateMessageOrNudge,
} from './src/db/communityQueries.ts';
import {
  clearSessionCookie,
  createDbSession,
  hashPassword,
  optionalAuth,
  requireAuth,
  resolveWebSocketUser,
  revokeAllUserSessions,
  revokeDbSession,
  setSessionCookie,
  verifyPassword,
  type AuthRequest,
} from './src/lib/auth.ts';
import { assertCleanCommunityText, isUnsafeFilename } from './src/lib/contentFilter.ts';
import { normalizeCountryCode } from './src/lib/countries.ts';
import { rankDiscoveryFeed, type ContentType } from './src/lib/discovery.ts';
import { ALLOWED_LANGUAGE_CODES, normalizeContentLanguage } from './src/lib/languages.ts';
import { BADGE_CATALOG, RANK_TIERS } from './src/lib/ranks.ts';
import {
  createRateLimiter,
  validateUploadedFileMagicBytes,
  type MediaKind,
} from './src/lib/security.ts';

dotenv.config();

const PORT = 3000;
const ROOT_DIR = process.cwd();
const UPLOAD_VIDEO_DIR = path.resolve(ROOT_DIR, 'uploads', 'videos');
const UPLOAD_THUMB_DIR = path.resolve(ROOT_DIR, 'uploads', 'thumbnails');
const UPLOAD_IMAGE_DIR = path.resolve(ROOT_DIR, 'uploads', 'images');
const UPLOAD_AUDIO_DIR = path.resolve(ROOT_DIR, 'uploads', 'audio');
const UPLOAD_COMMENT_DIR = path.resolve(ROOT_DIR, 'uploads', 'comments');
const UPLOAD_CHAT_DIR = path.resolve(ROOT_DIR, 'uploads', 'chat');
const UPLOAD_PROFILE_DIR = path.resolve(ROOT_DIR, 'uploads', 'profiles');
const UPLOAD_CHUNKS_DIR = path.resolve(ROOT_DIR, 'uploads', 'chunks');
const SEED_MEDIA_DIR = path.resolve(ROOT_DIR, 'media', 'seed');

for (const dir of [
  UPLOAD_VIDEO_DIR,
  UPLOAD_THUMB_DIR,
  UPLOAD_IMAGE_DIR,
  UPLOAD_AUDIO_DIR,
  UPLOAD_COMMENT_DIR,
  UPLOAD_CHAT_DIR,
  UPLOAD_PROFILE_DIR,
  UPLOAD_CHUNKS_DIR,
  SEED_MEDIA_DIR,
]) {
  fs.mkdirSync(dir, { recursive: true });
}

// Real-time SSE & WebSocket client registries
const sseClients = new Set<express.Response>();
const wsClients = new Map<
  WebSocket,
  { userId: number | null; username: string | null; hideOnlineStatus?: boolean }
>();
const nudgeCooldowns = new Map<string, number>();

function getOnlineUserIds(): number[] {
  const ids = new Set<number>();
  for (const meta of wsClients.values()) {
    if (meta.userId !== null && !meta.hideOnlineStatus) ids.add(meta.userId);
  }
  return Array.from(ids);
}

function wsBroadcast(event: string, data: unknown): void {
  const raw = JSON.stringify({ event, data });
  for (const [sock] of wsClients) {
    if (sock.readyState === WebSocket.OPEN) {
      try {
        sock.send(raw);
      } catch {
        wsClients.delete(sock);
      }
    }
  }
}

function wsSendToUser(userId: number, event: string, data: unknown): void {
  const raw = JSON.stringify({ event, data });
  for (const [sock, meta] of wsClients) {
    if (meta.userId === userId && sock.readyState === WebSocket.OPEN) {
      try {
        sock.send(raw);
      } catch {
        wsClients.delete(sock);
      }
    }
  }
}

async function pushUserNotification(params: {
  recipientId: number;
  actorId?: number | null;
  type: string;
  title: string;
  body?: string;
  linkType?: string;
  linkId?: number | null;
  linkSlug?: string;
}): Promise<void> {
  try {
    const created = await createNotificationRecord(params);
    if (created) {
      wsSendToUser(params.recipientId, 'notification:new', created);
    }
  } catch (err) {
    console.error('Notification dispatch failed:', err);
  }
}

function broadcastEvent(event: string, data: unknown): void {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
  wsBroadcast(event, data);
}

const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/x-m4v',
  'video/mp4v-es',
  'video/webm',
  'video/ogg',
  'video/quicktime',
  'video/x-matroska',
  'video/3gpp',
  'video/3gpp2',
  'video/x-msvideo',
  'video/avi',
  'video/mpeg',
  'application/mp4',
]);

const ALLOWED_VIDEO_EXTS = new Set([
  '.mp4',
  '.m4v',
  '.mov',
  '.webm',
  '.mkv',
  '.ogv',
  '.ogg',
  '.3gp',
  '.avi',
]);

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/flac',
  'audio/webm',
]);

const ALLOWED_AUDIO_EXTS = new Set([
  '.mp3',
  '.wav',
  '.ogg',
  '.m4a',
  '.aac',
  '.flac',
  '.webm',
]);

const CHUNK_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TOTAL_UPLOAD_BYTES = 250 * 1024 * 1024;
const MAX_SINGLE_CHUNK_BYTES = 8 * 1024 * 1024;

interface ChunkSessionMeta {
  userId: number;
  contentType: 'video' | 'audio';
  totalSize: number;
  totalChunks: number;
  filename: string;
  ext: string;
  createdAt: number;
}

function resolveChunkSessionDir(uploadId: string): string | null {
  if (!CHUNK_UUID_RE.test(uploadId)) return null;
  const resolved = path.resolve(UPLOAD_CHUNKS_DIR, uploadId);
  if (!resolved.startsWith(UPLOAD_CHUNKS_DIR + path.sep)) return null;
  return resolved;
}

async function cleanupStaleUploadChunks(): Promise<void> {
  try {
    const entries = await fs.promises.readdir(UPLOAD_CHUNKS_DIR, { withFileTypes: true });
    const cutoff = Date.now() - 2 * 60 * 60 * 1000;
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const dirPath = path.resolve(UPLOAD_CHUNKS_DIR, entry.name);
      try {
        const st = await fs.promises.stat(dirPath);
        if (st.mtimeMs < cutoff) {
          await fs.promises.rm(dirPath, { recursive: true, force: true });
        }
      } catch {
        // ignore race
      }
    }
  } catch {
    // ignore
  }
}

const chunkCleanupTimer = setInterval(() => {
  void cleanupStaleUploadChunks();
}, 30 * 60_000);
if (typeof chunkCleanupTimer.unref === 'function') {
  chunkCleanupTimer.unref();
}

const storage = multer.diskStorage({
  destination: (_req, file, cb) => {
    if (file.fieldname === 'video') {
      cb(null, UPLOAD_VIDEO_DIR);
    } else if (file.fieldname === 'audio') {
      cb(null, UPLOAD_AUDIO_DIR);
    } else if (file.fieldname === 'image') {
      cb(null, UPLOAD_IMAGE_DIR);
    } else if (file.fieldname === 'commentImage') {
      cb(null, UPLOAD_COMMENT_DIR);
    } else if (file.fieldname === 'chatImage') {
      cb(null, UPLOAD_CHAT_DIR);
    } else if (file.fieldname === 'avatar' || file.fieldname === 'banner') {
      cb(null, UPLOAD_PROFILE_DIR);
    } else {
      cb(null, UPLOAD_THUMB_DIR);
    }
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '');
    const fallbackExt =
      file.fieldname === 'video'
        ? '.mp4'
        : file.fieldname === 'audio'
          ? '.mp3'
          : file.mimetype === 'image/gif'
            ? '.gif'
            : '.jpg';
    cb(null, `${crypto.randomUUID()}${ext || fallbackExt}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_TOTAL_UPLOAD_BYTES, // 250 MB max
  },
  fileFilter: (_req, file, cb) => {
    if (isUnsafeFilename(file.originalname)) {
      return cb(new Error('El nombre del archivo contiene términos bloqueados por seguridad.'));
    }
    if (file.fieldname === 'video') {
      const ext = path.extname(file.originalname).toLowerCase();
      const validMime = ALLOWED_VIDEO_MIMES.has(file.mimetype);
      const validExtFallback =
        ALLOWED_VIDEO_EXTS.has(ext) &&
        (!file.mimetype || file.mimetype === 'application/octet-stream' || file.mimetype.startsWith('video/'));
      if (validMime || validExtFallback) return cb(null, true);
      return cb(new Error('Formato de video no soportado. Usa MP4, WebM, MOV, MKV, M4V u OGG.'));
    }
    if (file.fieldname === 'audio') {
      const ext = path.extname(file.originalname).toLowerCase();
      const validMime = ALLOWED_AUDIO_MIMES.has(file.mimetype);
      const validExtFallback =
        ALLOWED_AUDIO_EXTS.has(ext) &&
        (!file.mimetype || file.mimetype === 'application/octet-stream' || file.mimetype.startsWith('audio/'));
      if (validMime || validExtFallback) return cb(null, true);
      return cb(new Error('Formato de audio no soportado. Usa MP3, WAV, OGG, M4A o FLAC.'));
    }
    if (
      file.fieldname === 'thumbnail' ||
      file.fieldname === 'image' ||
      file.fieldname === 'commentImage' ||
      file.fieldname === 'chatImage' ||
      file.fieldname === 'avatar' ||
      file.fieldname === 'banner'
    ) {
      if (ALLOWED_IMAGE_MIMES.has(file.mimetype)) return cb(null, true);
      return cb(new Error('Formato de imagen no soportado. Usa JPG, PNG, WebP o GIF animado.'));
    }
    cb(new Error('Campo de archivo no permitido.'));
  },
});

const chunkUpload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, cb) => {
      const sessionDir = (req as express.Request & { chunkSessionDir?: string }).chunkSessionDir;
      if (!sessionDir) {
        return cb(new Error('Sesión de subida inválida.'), '');
      }
      cb(null, sessionDir);
    },
    filename: (req, _file, cb) => {
      const idx = (req as express.Request & { chunkIndex?: number }).chunkIndex;
      if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0) {
        return cb(new Error('Índice de fragmento inválido.'), '');
      }
      cb(null, `part_${idx}`);
    },
  }),
  limits: {
    fileSize: MAX_SINGLE_CHUNK_BYTES,
  },
});

function handleMulterError(err: unknown, res: express.Response): void {
  if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ error: 'El archivo excede el tamaño máximo permitido (250 MB).' });
    return;
  }
  res.status(400).json({ error: err instanceof Error ? err.message : 'Error al subir archivo.' });
}

function safeUnlink(filePath?: string | null) {
  if (!filePath) return;
  fs.promises.unlink(filePath).catch(() => {});
}

async function verifyUploadedFiles(
  entries: Array<{ file?: Express.Multer.File; kinds: MediaKind[]; label: string }>,
): Promise<string | null> {
  const present = entries.filter((e): e is { file: Express.Multer.File; kinds: MediaKind[]; label: string } => Boolean(e.file));
  for (const item of present) {
    const ok = await validateUploadedFileMagicBytes(item.file.path, item.kinds);
    if (!ok) {
      for (const cleanup of present) safeUnlink(cleanup.file.path);
      return `El archivo "${item.label}" no coincide con un formato multimedia válido o seguro.`;
    }
  }
  return null;
}

function resolveSafeFile(baseDir: string, filename: string): string | null {
  if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
    return null;
  }
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved)) {
    return null;
  }
  return resolved;
}

function getContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.mp4':
    case '.m4v':
    case '.mov':
      return 'video/mp4';
    case '.webm':
      return 'video/webm';
    case '.ogg':
    case '.ogv':
      return 'video/ogg';
    case '.mkv':
      return 'video/x-matroska';
    case '.3gp':
      return 'video/3gpp';
    case '.avi':
      return 'video/x-msvideo';
    case '.mp3':
      return 'audio/mpeg';
    case '.wav':
      return 'audio/wav';
    case '.m4a':
      return 'audio/mp4';
    case '.aac':
      return 'audio/aac';
    case '.flac':
      return 'audio/flac';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    default:
      return 'application/octet-stream';
  }
}

function streamMediaFile(req: express.Request, res: express.Response, filePath: string): void {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    res.status(404).json({ error: 'Archivo no encontrado.' });
    return;
  }
  if (!stat.isFile()) {
    res.status(404).json({ error: 'Archivo no encontrado.' });
    return;
  }
  const fileSize = stat.size;
  const contentType = getContentType(filePath);
  const range = req.headers.range;

  if (fileSize === 0) {
    res.writeHead(200, {
      'Content-Length': 0,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Cache-Control': 'public, max-age=86400',
    });
    res.end();
    return;
  }

  if (range) {
    const cleanRange = range.replace(/^bytes=/i, '').split(',')[0]?.trim() ?? '';
    const [rawStart = '', rawEnd = ''] = cleanRange.split('-');
    let start: number;
    let end: number;

    if (rawStart === '' && rawEnd !== '') {
      // Suffix range: bytes=-N
      const suffixLen = Number.parseInt(rawEnd, 10);
      if (Number.isNaN(suffixLen) || suffixLen <= 0) {
        res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      start = Math.max(0, fileSize - suffixLen);
      end = fileSize - 1;
    } else {
      start = Number.parseInt(rawStart, 10);
      const parsedEnd = rawEnd ? Number.parseInt(rawEnd, 10) : fileSize - 1;
      end = Number.isNaN(parsedEnd) ? fileSize - 1 : Math.min(fileSize - 1, parsedEnd);
    }

    if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= fileSize || start > end) {
      res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
      return;
    }

    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Cache-Control': 'public, max-age=86400',
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath, { start, end });
    res.on('close', () => stream.destroy());
    stream.on('error', () => {
      if (!res.headersSent) res.status(500);
      res.end();
    });
    stream.pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Cache-Control': 'public, max-age=86400',
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath);
    res.on('close', () => stream.destroy());
    stream.on('error', () => {
      if (!res.headersSent) res.status(500);
      res.end();
    });
    stream.pipe(res);
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '2mb' }));

  const authLimiter = createRateLimiter({
    windowMs: 10 * 60_000,
    max: 35,
    keyPrefix: 'auth',
    message: 'Demasiados intentos de autenticación. Espera unos minutos.',
  });
  const chatLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 45,
    keyPrefix: 'chat',
    message: 'Estás enviando mensajes demasiado rápido. Pausa un momento.',
  });
  const uploadLimiter = createRateLimiter({
    windowMs: 10 * 60_000,
    max: 30,
    keyPrefix: 'upload',
    message: 'Límite temporal de subidas alcanzado. Intenta de nuevo en unos minutos.',
  });
  const chunkLimiter = createRateLimiter({
    windowMs: 10 * 60_000,
    max: 450,
    keyPrefix: 'chunk',
    message: 'Demasiados fragmentos enviados. Espera un momento.',
  });
  const reportLimiter = createRateLimiter({
    windowMs: 15 * 60_000,
    max: 15,
    keyPrefix: 'report',
    message: 'Has enviado muchos reportes seguidos. Espera unos minutos.',
  });

  // Real-time Server-Sent Events stream
  app.get('/api/events', (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.write('event: connected\ndata: {"ok":true}\n\n');
    sseClients.add(res);

    const keepalive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepalive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepalive);
      sseClients.delete(res);
    });
  });

  // Media streaming endpoints with Range support and strict path confinement
  const mediaRoutes: Array<[string, string]> = [
    ['/api/media/seed/:filename', SEED_MEDIA_DIR],
    ['/api/media/videos/:filename', UPLOAD_VIDEO_DIR],
    ['/api/media/thumbnails/:filename', UPLOAD_THUMB_DIR],
    ['/api/media/images/:filename', UPLOAD_IMAGE_DIR],
    ['/api/media/audio/:filename', UPLOAD_AUDIO_DIR],
    ['/api/media/comments/:filename', UPLOAD_COMMENT_DIR],
    ['/api/media/chat/:filename', UPLOAD_CHAT_DIR],
    ['/api/media/profiles/:filename', UPLOAD_PROFILE_DIR],
  ];

  for (const [routePath, dir] of mediaRoutes) {
    app.get(routePath, (req, res) => {
      const resolved = resolveSafeFile(dir, req.params.filename);
      if (!resolved) {
        res.status(404).json({ error: 'Archivo no encontrado.' });
        return;
      }
      streamMediaFile(req, res, resolved);
    });
  }

  // Authentication endpoints (PostgreSQL users + scrypt + persistent HttpOnly DB sessions)
  app.post('/api/auth/register', authLimiter, async (req, res) => {
    try {
      const rawUsername = String(req.body?.username ?? '').trim().toLowerCase();
      const displayName = String(req.body?.displayName ?? '').trim();
      const password = String(req.body?.password ?? '');
      const bio = String(req.body?.bio ?? '').trim().slice(0, 300);
      const countryCode = normalizeCountryCode(req.body?.countryCode);

      if (!/^[a-z0-9_]{3,24}$/.test(rawUsername)) {
        res.status(400).json({
          error: 'El usuario debe tener entre 3 y 24 caracteres (letras, números o guion bajo).',
        });
        return;
      }

      if (displayName.length < 2 || displayName.length > 40) {
        res.status(400).json({ error: 'El nombre del canal debe tener entre 2 y 40 caracteres.' });
        return;
      }

      if (password.length < 6 || password.length > 100) {
        res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
        return;
      }

      const safetyError = assertCleanCommunityText([
        { label: 'Usuario', value: rawUsername },
        { label: 'Nombre del canal', value: displayName },
        { label: 'Biografía', value: bio },
      ]);
      if (safetyError) {
        res.status(400).json({ error: safetyError });
        return;
      }

      const existing = await findUserByUsernameWithPassword(rawUsername);
      if (existing) {
        res.status(409).json({ error: 'Ese nombre de usuario ya está registrado en RexLand.' });
        return;
      }

      const palette = ['#16a34a', '#22c55e', '#15803d', '#059669', '#4ade80'];
      const avatarColor = palette[Math.floor(Math.random() * palette.length)] ?? '#16a34a';
      const passwordHash = await hashPassword(password);

      const user = await createUserAccount({
        username: rawUsername,
        displayName,
        passwordHash,
        bio,
        avatarColor,
        countryCode,
      });

      const sessionToken = await createDbSession(user.id, req.headers['user-agent'] || '');
      setSessionCookie(res, sessionToken, req);
      res.status(201).json({ user });
    } catch (error) {
      console.error('Register error:', error);
      res.status(500).json({ error: 'No se pudo completar el registro.' });
    }
  });

  app.post('/api/auth/login', authLimiter, async (req, res) => {
    try {
      const rawUsername = String(req.body?.username ?? '').trim().toLowerCase();
      const password = String(req.body?.password ?? '');

      if (!rawUsername || !password) {
        res.status(400).json({ error: 'Ingresa tu usuario y contraseña.' });
        return;
      }

      const userRecord = await findUserByUsernameWithPassword(rawUsername);
      if (!userRecord) {
        res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
        return;
      }

      const valid = await verifyPassword(password, userRecord.passwordHash);
      if (!valid) {
        res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
        return;
      }

      const sessionToken = await createDbSession(userRecord.id, req.headers['user-agent'] || '');
      setSessionCookie(res, sessionToken, req);
      const safeUser = await findSafeUserById(userRecord.id);
      res.json({ user: safeUser });
    } catch (error) {
      console.error('Login error:', error);
      res.status(500).json({ error: 'No se pudo iniciar sesión.' });
    }
  });

  app.post('/api/auth/logout', optionalAuth, async (req: AuthRequest, res) => {
    try {
      if (req.rawSessionToken) {
        await revokeDbSession(req.rawSessionToken);
      }
      clearSessionCookie(res, req);
      res.json({ ok: true });
    } catch (error) {
      console.error('Logout error:', error);
      clearSessionCookie(res, req);
      res.json({ ok: true });
    }
  });

  app.post('/api/auth/logout-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      await revokeAllUserSessions(req.authUser!.userId);
      clearSessionCookie(res, req);
      res.json({ ok: true });
    } catch (error) {
      console.error('Logout all error:', error);
      res.status(500).json({ error: 'No se pudieron cerrar todas las sesiones.' });
    }
  });

  app.post('/api/auth/change-password', requireAuth, authLimiter, async (req: AuthRequest, res) => {
    try {
      const currentPassword = String(req.body?.currentPassword ?? '');
      const newPassword = String(req.body?.newPassword ?? '');
      if (newPassword.length < 6 || newPassword.length > 100) {
        res.status(400).json({ error: 'La nueva contraseña debe tener entre 6 y 100 caracteres.' });
        return;
      }
      const userRecord = await findUserByUsernameWithPassword(req.authUser!.username);
      if (!userRecord) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const valid = await verifyPassword(currentPassword, userRecord.passwordHash);
      if (!valid) {
        res.status(401).json({ error: 'La contraseña actual no es correcta.' });
        return;
      }
      const nextHash = await hashPassword(newPassword);
      await updateUserPasswordHash(userRecord.id, nextHash);
      await revokeAllUserSessions(userRecord.id);
      const freshToken = await createDbSession(userRecord.id, req.headers['user-agent'] || '');
      setSessionCookie(res, freshToken, req);
      res.json({ ok: true });
    } catch (error) {
      console.error('Change password error:', error);
      res.status(500).json({ error: 'No se pudo cambiar la contraseña.' });
    }
  });

  app.get('/api/auth/me', optionalAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.authUser) {
        res.json({ user: null, badges: [] });
        return;
      }
      const user = await findSafeUserById(req.authUser.userId);
      if (!user) {
        clearSessionCookie(res, req);
        res.json({ user: null, badges: [] });
        return;
      }
      const badges = await listUserBadges(user.id);
      res.json({ user, badges });
    } catch (error) {
      console.error('Auth/me error:', error);
      res.status(500).json({ error: 'Error al validar la sesión.' });
    }
  });

  app.get('/api/ranks/leaderboard', async (_req, res) => {
    try {
      const leaderboard = await listLeaderboardUsers(30);
      res.json({
        leaderboard,
        tiers: RANK_TIERS,
        badgeCatalog: Object.values(BADGE_CATALOG),
      });
    } catch (error) {
      console.error('Leaderboard error:', error);
      res.status(500).json({ error: 'No se pudo cargar la tabla de rangos y medallas.' });
    }
  });

  app.get('/api/rankings/monthly-videos', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const rawType = typeof req.query.type === 'string' ? req.query.type : 'video';
      const contentType: ContentType | 'all' =
        rawType === 'all' ||
        rawType === 'video' ||
        rawType === 'image' ||
        rawType === 'text' ||
        rawType === 'audio'
          ? rawType
          : 'video';
      const videos = await listMonthlyBestVideos({
        contentType,
        limit: 25,
        viewerUserId: req.authUser?.userId,
      });
      res.json({ videos, contentType });
    } catch (error) {
      console.error('Monthly videos ranking error:', error);
      res.status(500).json({ error: 'No se pudo cargar el ranking mensual.' });
    }
  });

  // Discovery Feed & Section Queries
  app.get('/api/videos', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const search = typeof req.query.q === 'string' ? req.query.q : undefined;
      const category = typeof req.query.category === 'string' ? req.query.category : undefined;
      const tag = typeof req.query.tag === 'string' ? req.query.tag : undefined;
      const rawType = typeof req.query.type === 'string' ? req.query.type : 'all';
      const contentType: ContentType | 'all' =
        rawType === 'video' || rawType === 'image' || rawType === 'text' || rawType === 'audio'
          ? rawType
          : 'all';

      const rawMode = typeof req.query.mode === 'string' ? req.query.mode : 'discover';
      const mode =
        rawMode === 'recent' || rawMode === 'emerging' || rawMode === 'popular'
          ? rawMode
          : 'discover';

      const rawLang = typeof req.query.language === 'string' ? req.query.language.trim().toLowerCase() : 'all';
      const language =
        rawLang === 'all' || rawLang === 'non-es' || ALLOWED_LANGUAGE_CODES.has(rawLang)
          ? rawLang
          : 'all';

      const rows = await listFeedVideos({
        search,
        category,
        language,
        tag,
        contentType,
        viewerUserId: req.authUser?.userId,
      });
      const ranked = rankDiscoveryFeed(rows, mode);

      res.json({ videos: ranked, mode, contentType, language });
    } catch (error) {
      console.error('Feed error:', error);
      res.status(500).json({ error: 'No se pudo cargar el contenido de RexLand.' });
    }
  });

  // Channels list & profile
  app.get('/api/channels', async (_req, res) => {
    try {
      const channels = await listAllChannels();
      res.json({ channels });
    } catch (error) {
      console.error('Channels error:', error);
      res.status(500).json({ error: 'No se pudieron cargar los canales.' });
    }
  });

  app.get('/api/audio-tracks', async (_req, res) => {
    try {
      const tracks = await listAudioTracksForPicker();
      res.json({ tracks });
    } catch (error) {
      console.error('Audio tracks error:', error);
      res.status(500).json({ error: 'No se pudieron cargar las pistas de audio.' });
    }
  });

  app.patch(
    '/api/channels/me/customize',
    requireAuth,
    (req, res, next) => {
      const contentTypeHeader = req.headers['content-type'] || '';
      if (contentTypeHeader.includes('multipart/form-data')) {
        upload.fields([
          { name: 'avatar', maxCount: 1 },
          { name: 'banner', maxCount: 1 },
        ])(req, res, (err) => {
          if (err) {
            handleMulterError(err, res);
            return;
          }
          next();
        });
      } else {
        next();
      }
    },
    async (req: AuthRequest, res) => {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const avatarFile = files?.['avatar']?.[0];
      const bannerFile = files?.['banner']?.[0];
      try {

        const magicErr = await verifyUploadedFiles([
          { file: avatarFile, kinds: ['image'], label: 'Avatar' },
          { file: bannerFile, kinds: ['image'], label: 'Banner' },
        ]);
        if (magicErr) {
          res.status(400).json({ error: magicErr });
          return;
        }

        const isHex = (v: unknown): v is string =>
          typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim());

        const ALLOWED_BORDERS = new Set(['solid', 'dashed', 'double', 'ridge', 'none']);
        const ALLOWED_FONTS = new Set(['sans', 'mono', 'serif', 'retro', 'typewriter', 'system']);
        const ALLOWED_PATTERNS = new Set([
          'none',
          'grid',
          'scanlines',
          'dots',
          'stripes',
          'aero-bubbles',
          'paint-lite',
        ]);

        const updates: Parameters<typeof updateChannelCustomization>[1] = {};

        if (typeof req.body?.displayName === 'string') {
          const dn = req.body.displayName.trim();
          if (dn.length >= 2 && dn.length <= 40) {
            updates.displayName = dn;
          }
        }
        if (typeof req.body?.bio === 'string') {
          updates.bio = req.body.bio.trim().slice(0, 300);
        }

        const safetyError = assertCleanCommunityText([
          { label: 'Nombre del canal', value: updates.displayName },
          { label: 'Biografía', value: updates.bio },
        ]);
        if (safetyError) {
          safeUnlink(avatarFile?.path);
          safeUnlink(bannerFile?.path);
          res.status(400).json({ error: safetyError });
          return;
        }

        if (req.body?.countryCode !== undefined) {
          updates.countryCode = normalizeCountryCode(req.body.countryCode);
        }

        if (req.body?.hideOnlineStatus !== undefined) {
          updates.hideOnlineStatus =
            req.body.hideOnlineStatus === true || req.body.hideOnlineStatus === 'true';
        }

        if (req.body?.allowPrivateChat !== undefined) {
          updates.allowPrivateChat =
            req.body.allowPrivateChat === true || req.body.allowPrivateChat === 'true';
        }

        if (avatarFile) {
          updates.avatarUrl = `/api/media/profiles/${avatarFile.filename}`;
        } else if (req.body?.clearAvatar === 'true') {
          updates.avatarUrl = '';
        }

        if (bannerFile) {
          updates.bannerUrl = `/api/media/profiles/${bannerFile.filename}`;
        } else if (req.body?.clearBanner === 'true') {
          updates.bannerUrl = '';
        }

        if (isHex(req.body?.bgColor)) updates.bgColor = req.body.bgColor.trim();
        if (isHex(req.body?.surfaceColor)) updates.surfaceColor = req.body.surfaceColor.trim();
        if (isHex(req.body?.accentColor)) updates.accentColor = req.body.accentColor.trim();
        if (isHex(req.body?.textColor)) updates.textColor = req.body.textColor.trim();
        if (isHex(req.body?.borderColor)) updates.borderColor = req.body.borderColor.trim();

        if (typeof req.body?.borderStyle === 'string' && ALLOWED_BORDERS.has(req.body.borderStyle)) {
          updates.borderStyle = req.body.borderStyle;
        }

        if (req.body?.borderWidth !== undefined) {
          const bw = Number.parseInt(String(req.body.borderWidth), 10);
          if (!Number.isNaN(bw) && bw >= 0 && bw <= 4) {
            updates.borderWidth = bw;
          }
        }

        if (req.body?.borderRadius !== undefined) {
          const br = Number.parseInt(String(req.body.borderRadius), 10);
          if (!Number.isNaN(br) && br >= 0 && br <= 16) {
            updates.borderRadius = br;
          }
        }

        if (typeof req.body?.fontFamily === 'string' && ALLOWED_FONTS.has(req.body.fontFamily)) {
          updates.fontFamily = req.body.fontFamily;
        }

        if (typeof req.body?.bgPattern === 'string' && ALLOWED_PATTERNS.has(req.body.bgPattern)) {
          updates.bgPattern = req.body.bgPattern;
        }

        if (req.body?.profileAudioId !== undefined) {
          const rawAudioId = String(req.body.profileAudioId).trim();
          if (rawAudioId === '' || rawAudioId === 'null' || rawAudioId === '0') {
            updates.profileAudioId = null;
          } else {
            const parsedId = Number.parseInt(rawAudioId, 10);
            if (!Number.isNaN(parsedId) && parsedId > 0) {
              const validTrack = await getAudioTrackSummary(parsedId);
              if (!validTrack) {
                safeUnlink(avatarFile?.path);
                safeUnlink(bannerFile?.path);
                res.status(400).json({ error: 'La pista de audio seleccionada no existe.' });
                return;
              }
              updates.profileAudioId = parsedId;
            }
          }
        }

        if (req.body?.profileAudioAutoplay !== undefined) {
          updates.profileAudioAutoplay =
            req.body.profileAudioAutoplay === true || req.body.profileAudioAutoplay === 'true';
        }

        const updatedUser = await updateChannelCustomization(req.authUser!.userId, updates);
        res.json({ user: updatedUser });
      } catch (error) {
        safeUnlink(avatarFile?.path);
        safeUnlink(bannerFile?.path);
        console.error('Customize channel error:', error);
        res.status(500).json({ error: 'No se pudo guardar la personalización.' });
      }
    },
  );

  app.get('/api/channels/:username', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const channel = await findSafeUserByUsername(req.params.username.toLowerCase());
      if (!channel) {
        res.status(404).json({ error: 'Canal no encontrado.' });
        return;
      }
      const channelVideos = await listFeedVideos({
        authorId: channel.id,
        viewerUserId: req.authUser?.userId,
      });
      const ranked = rankDiscoveryFeed(channelVideos, 'recent');
      const profileAudio = channel.profileAudioId
        ? await getAudioTrackSummary(channel.profileAudioId)
        : null;
      const bulletinsData = await listBulletinsFeed(req.authUser?.userId, channel.id);
      const badges = await listUserBadges(channel.id);
      res.json({ channel, videos: ranked, profileAudio, bulletins: bulletinsData.allRecent, badges });
    } catch (error) {
      console.error('Channel detail error:', error);
      res.status(500).json({ error: 'No se pudo cargar el canal.' });
    }
  });

  // Post detail (Video / Image / Text / Audio)
  app.get('/api/videos/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const videoId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(videoId) || videoId <= 0) {
        res.status(400).json({ error: 'Identificador inválido.' });
        return;
      }

      const detail = await getVideoDetailById(videoId, req.authUser?.userId);
      if (!detail) {
        res.status(404).json({ error: 'Publicación no encontrada.' });
        return;
      }

      const allItems = await listFeedVideos({ viewerUserId: req.authUser?.userId });
      const related = rankDiscoveryFeed(
        allItems.filter((v) => v.id !== videoId),
        'discover',
      ).slice(0, 6);

      res.json({ ...detail, related });
    } catch (error) {
      console.error('Post detail error:', error);
      res.status(500).json({ error: 'No se pudo cargar la publicación.' });
    }
  });

  // Unified Multipart Upload for all 4 Content Types
  app.post(
    '/api/videos',
    requireAuth,
    uploadLimiter,
    (req, res, next) => {
      upload.fields([
        { name: 'video', maxCount: 1 },
        { name: 'audio', maxCount: 1 },
        { name: 'image', maxCount: 1 },
        { name: 'thumbnail', maxCount: 1 },
      ])(req, res, (err) => {
        if (err) {
          handleMulterError(err, res);
          return;
        }
        next();
      });
    },
    async (req: AuthRequest, res) => {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const videoFile = files?.['video']?.[0];
      const audioFile = files?.['audio']?.[0];
      const imageFile = files?.['image']?.[0];
      const thumbFile = files?.['thumbnail']?.[0];
      const cleanupAll = () => {
        safeUnlink(videoFile?.path);
        safeUnlink(audioFile?.path);
        safeUnlink(imageFile?.path);
        safeUnlink(thumbFile?.path);
      };
      try {
        const magicErr = await verifyUploadedFiles([
          { file: videoFile, kinds: ['video'], label: 'Video' },
          { file: audioFile, kinds: ['audio'], label: 'Audio' },
          { file: imageFile, kinds: ['image'], label: 'Imagen / GIF' },
          { file: thumbFile, kinds: ['image'], label: 'Miniatura' },
        ]);
        if (magicErr) {
          res.status(400).json({ error: magicErr });
          return;
        }

        const rawType = String(req.body?.contentType ?? 'video').trim().toLowerCase();
        const contentType: ContentType =
          rawType === 'image' || rawType === 'text' || rawType === 'audio' ? rawType : 'video';

        const title = String(req.body?.title ?? '').trim();
        const description = String(req.body?.description ?? '').trim();
        const category = String(req.body?.category ?? 'Tecnología').trim() || 'Tecnología';
        const language = normalizeContentLanguage(req.body?.language);
        const rawTags = String(req.body?.tags ?? '');
        const durationSeconds = Math.max(
          0,
          Number.parseInt(String(req.body?.durationSeconds ?? '0'), 10) || 0,
        );

        const safetyError = assertCleanCommunityText([
          { label: 'Título', value: title },
          { label: 'Descripción', value: description },
          { label: 'Etiquetas', value: rawTags },
          { label: 'Categoría', value: category },
        ]);
        if (safetyError) {
          cleanupAll();
          res.status(400).json({ error: safetyError });
          return;
        }

        if (title.length < 2 || title.length > 160) {
          cleanupAll();
          res.status(400).json({ error: 'El título debe tener entre 2 y 160 caracteres.' });
          return;
        }

        let mediaUrl = '';
        let thumbnailUrl = '';

        if (contentType === 'video') {
          if (!videoFile) {
            cleanupAll();
            res.status(400).json({ error: 'Debes adjuntar un archivo de video válido.' });
            return;
          }
          mediaUrl = `/api/media/videos/${videoFile.filename}`;
          thumbnailUrl = thumbFile ? `/api/media/thumbnails/${thumbFile.filename}` : '';
        } else if (contentType === 'image') {
          const uploadedImg = imageFile ?? thumbFile;
          if (!uploadedImg) {
            cleanupAll();
            res.status(400).json({ error: 'Debes seleccionar una imagen o GIF animado.' });
            return;
          }
          const imgPrefix = imageFile ? '/api/media/images/' : '/api/media/thumbnails/';
          mediaUrl = `${imgPrefix}${uploadedImg.filename}`;
          thumbnailUrl = mediaUrl;
        } else if (contentType === 'audio') {
          if (!audioFile) {
            cleanupAll();
            res.status(400).json({ error: 'Debes adjuntar una pista de audio (MP3, WAV, OGG, M4A o FLAC).' });
            return;
          }
          mediaUrl = `/api/media/audio/${audioFile.filename}`;
          const cover = thumbFile ?? imageFile;
          thumbnailUrl = cover
            ? `${thumbFile ? '/api/media/thumbnails/' : '/api/media/images/'}${cover.filename}`
            : '';
        } else {
          // Microblogging text post (image or GIF attachment optional)
          if (description.length < 3) {
            cleanupAll();
            res.status(400).json({ error: 'Escribe el contenido de tu publicación de texto.' });
            return;
          }
          const attached = imageFile ?? thumbFile;
          if (attached) {
            const prefix = imageFile ? '/api/media/images/' : '/api/media/thumbnails/';
            mediaUrl = `${prefix}${attached.filename}`;
            thumbnailUrl = mediaUrl;
          }
        }

        const tags = rawTags
          .split(',')
          .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
          .filter((t) => t.length > 0 && t.length <= 28)
          .slice(0, 8);

        const created = await createVideoRecord({
          authorId: req.authUser!.userId,
          contentType,
          title,
          description: description || 'Publicado en RexLand.',
          category,
          language,
          tags,
          videoUrl: mediaUrl,
          thumbnailUrl,
          durationSeconds: contentType === 'video' ? Math.max(1, durationSeconds) : durationSeconds,
        });

        broadcastEvent('post:created', { id: created.id, contentType });
        res.status(201).json({ video: created });
      } catch (error) {
        cleanupAll();
        console.error('Post upload error:', error);
        res.status(500).json({ error: 'No se pudo publicar el contenido.' });
      }
    },
  );

  // Chunked Large Video/Audio Upload Endpoints (avoids proxy single-request body limits)
  app.post('/api/videos/chunk-init', requireAuth, uploadLimiter, async (req: AuthRequest, res) => {
    try {
      void cleanupStaleUploadChunks();
      const rawType = String(req.body?.contentType ?? 'video').trim().toLowerCase();
      const contentType: 'video' | 'audio' = rawType === 'audio' ? 'audio' : 'video';
      const totalSize = Number(req.body?.totalSize ?? 0);
      const totalChunks = Number(req.body?.totalChunks ?? 0);
      const filename = String(req.body?.filename ?? '').trim();
      const mimeType = String(req.body?.mimeType ?? '').trim().toLowerCase();

      if (!filename || isUnsafeFilename(filename)) {
        res.status(400).json({ error: 'El nombre del archivo contiene términos bloqueados o es inválido.' });
        return;
      }
      if (!Number.isInteger(totalSize) || totalSize <= 0 || totalSize > MAX_TOTAL_UPLOAD_BYTES) {
        res.status(413).json({ error: 'El tamaño del archivo debe estar entre 1 byte y 250 MB.' });
        return;
      }
      if (!Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 70) {
        res.status(400).json({ error: 'Cantidad de fragmentos inválida.' });
        return;
      }

      const rawExt = path.extname(filename).toLowerCase().replace(/[^a-z0-9.]/g, '');
      if (contentType === 'video') {
        const okMime = ALLOWED_VIDEO_MIMES.has(mimeType);
        const okExt =
          ALLOWED_VIDEO_EXTS.has(rawExt) &&
          (!mimeType || mimeType === 'application/octet-stream' || mimeType.startsWith('video/'));
        if (!okMime && !okExt) {
          res.status(400).json({ error: 'Formato de video no soportado. Usa MP4, WebM, MOV, MKV, M4V u OGG.' });
          return;
        }
      } else {
        const okMime = ALLOWED_AUDIO_MIMES.has(mimeType);
        const okExt =
          ALLOWED_AUDIO_EXTS.has(rawExt) &&
          (!mimeType || mimeType === 'application/octet-stream' || mimeType.startsWith('audio/'));
        if (!okMime && !okExt) {
          res.status(400).json({ error: 'Formato de audio no soportado. Usa MP3, WAV, OGG, M4A o FLAC.' });
          return;
        }
      }

      const uploadId = crypto.randomUUID();
      const sessionDir = resolveChunkSessionDir(uploadId);
      if (!sessionDir) {
        res.status(500).json({ error: 'No se pudo inicializar la sesión de subida.' });
        return;
      }
      await fs.promises.mkdir(sessionDir, { recursive: true });
      const meta: ChunkSessionMeta = {
        userId: req.authUser!.userId,
        contentType,
        totalSize,
        totalChunks,
        filename: filename.slice(0, 180),
        ext: rawExt || (contentType === 'video' ? '.mp4' : '.mp3'),
        createdAt: Date.now(),
      };
      await fs.promises.writeFile(path.join(sessionDir, 'meta.json'), JSON.stringify(meta), 'utf8');
      res.status(201).json({ uploadId });
    } catch (error) {
      console.error('Chunk init error:', error);
      res.status(500).json({ error: 'No se pudo preparar la subida por partes.' });
    }
  });

  app.post(
    '/api/videos/chunk/:uploadId/:chunkIndex',
    requireAuth,
    chunkLimiter,
    async (req: AuthRequest, res, next) => {
      try {
        const sessionDir = resolveChunkSessionDir(req.params.uploadId);
        const chunkIndex = Number.parseInt(req.params.chunkIndex, 10);
        if (!sessionDir || Number.isNaN(chunkIndex) || chunkIndex < 0 || chunkIndex >= 70) {
          res.status(400).json({ error: 'Parámetros de fragmento inválidos.' });
          return;
        }
        const metaRaw = await fs.promises.readFile(path.join(sessionDir, 'meta.json'), 'utf8').catch(() => null);
        if (!metaRaw) {
          res.status(404).json({ error: 'Sesión de subida no encontrada o expirada.' });
          return;
        }
        const meta = JSON.parse(metaRaw) as ChunkSessionMeta;
        if (meta.userId !== req.authUser!.userId) {
          res.status(403).json({ error: 'No tienes permiso para escribir en esta sesión de subida.' });
          return;
        }
        if (chunkIndex >= meta.totalChunks) {
          res.status(400).json({ error: 'Índice de fragmento fuera de rango.' });
          return;
        }
        const reqExt = req as AuthRequest & { chunkSessionDir?: string; chunkIndex?: number };
        reqExt.chunkSessionDir = sessionDir;
        reqExt.chunkIndex = chunkIndex;
        next();
      } catch {
        res.status(500).json({ error: 'Error validando el fragmento.' });
      }
    },
    (req, res, next) => {
      chunkUpload.single('chunk')(req, res, (err) => {
        if (err) {
          handleMulterError(err, res);
          return;
        }
        next();
      });
    },
    (req: AuthRequest, res) => {
      if (!req.file) {
        res.status(400).json({ error: 'Fragmento vacío.' });
        return;
      }
      res.json({ ok: true, size: req.file.size });
    },
  );

  app.post(
    '/api/videos/chunk-complete',
    requireAuth,
    (req, res, next) => {
      const ct = req.headers['content-type'] || '';
      if (ct.includes('multipart/form-data')) {
        upload.fields([
          { name: 'thumbnail', maxCount: 1 },
          { name: 'image', maxCount: 1 },
        ])(req, res, (err) => {
          if (err) {
            handleMulterError(err, res);
            return;
          }
          next();
        });
      } else {
        next();
      }
    },
    async (req: AuthRequest, res) => {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const thumbFile = files?.['thumbnail']?.[0];
      const imageFile = files?.['image']?.[0];
      let sessionDir: string | null = null;
      let assembledPath: string | null = null;
      const cleanupFailure = async () => {
        safeUnlink(thumbFile?.path);
        safeUnlink(imageFile?.path);
        safeUnlink(assembledPath);
        if (sessionDir) {
          await fs.promises.rm(sessionDir, { recursive: true, force: true }).catch(() => {});
        }
      };

      try {
        const uploadId = String(req.body?.uploadId ?? '').trim();
        sessionDir = resolveChunkSessionDir(uploadId);
        if (!sessionDir) {
          await cleanupFailure();
          res.status(400).json({ error: 'Identificador de subida inválido.' });
          return;
        }

        const metaRaw = await fs.promises.readFile(path.join(sessionDir, 'meta.json'), 'utf8').catch(() => null);
        if (!metaRaw) {
          await cleanupFailure();
          res.status(404).json({ error: 'Sesión de subida no encontrada o expirada.' });
          return;
        }
        const meta = JSON.parse(metaRaw) as ChunkSessionMeta;
        if (meta.userId !== req.authUser!.userId) {
          await cleanupFailure();
          res.status(403).json({ error: 'No tienes permiso para finalizar esta subida.' });
          return;
        }

        const thumbErr = await verifyUploadedFiles([
          { file: thumbFile, kinds: ['image'], label: 'Miniatura' },
          { file: imageFile, kinds: ['image'], label: 'Carátula' },
        ]);
        if (thumbErr) {
          safeUnlink(assembledPath);
          if (sessionDir) await fs.promises.rm(sessionDir, { recursive: true, force: true }).catch(() => {});
          res.status(400).json({ error: thumbErr });
          return;
        }

        const title = String(req.body?.title ?? '').trim();
        const description = String(req.body?.description ?? '').trim();
        const category = String(req.body?.category ?? 'Tecnología').trim() || 'Tecnología';
        const language = normalizeContentLanguage(req.body?.language);
        const rawTags = String(req.body?.tags ?? '');
        const durationSeconds = Math.max(
          0,
          Number.parseInt(String(req.body?.durationSeconds ?? '0'), 10) || 0,
        );

        const safetyError = assertCleanCommunityText([
          { label: 'Título', value: title },
          { label: 'Descripción', value: description },
          { label: 'Etiquetas', value: rawTags },
          { label: 'Categoría', value: category },
        ]);
        if (safetyError) {
          await cleanupFailure();
          res.status(400).json({ error: safetyError });
          return;
        }

        if (title.length < 2 || title.length > 160) {
          await cleanupFailure();
          res.status(400).json({ error: 'El título debe tener entre 2 y 160 caracteres.' });
          return;
        }

        // Verify all parts exist and total size stays within bounds
        let assembledSize = 0;
        for (let i = 0; i < meta.totalChunks; i++) {
          const partPath = path.join(sessionDir, `part_${i}`);
          const st = await fs.promises.stat(partPath).catch(() => null);
          if (!st || !st.isFile()) {
            await cleanupFailure();
            res.status(400).json({ error: `Falta el fragmento ${i + 1} de ${meta.totalChunks}. Intenta subir de nuevo.` });
            return;
          }
          assembledSize += st.size;
        }
        if (assembledSize <= 0 || assembledSize > MAX_TOTAL_UPLOAD_BYTES || assembledSize !== meta.totalSize) {
          await cleanupFailure();
          res.status(400).json({ error: 'El tamaño ensamblado no coincide con el archivo original.' });
          return;
        }

        const targetDir = meta.contentType === 'audio' ? UPLOAD_AUDIO_DIR : UPLOAD_VIDEO_DIR;
        const finalFilename = `${crypto.randomUUID()}${meta.ext}`;
        assembledPath = path.join(targetDir, finalFilename);

        const writeStream = fs.createWriteStream(assembledPath);
        await new Promise<void>((resolve, reject) => {
          writeStream.on('error', reject);
          writeStream.on('finish', resolve);
          (async () => {
            try {
              for (let i = 0; i < meta.totalChunks; i++) {
                const partPath = path.join(sessionDir!, `part_${i}`);
                await new Promise<void>((resPart, rejPart) => {
                  const rs = fs.createReadStream(partPath);
                  rs.on('error', rejPart);
                  rs.on('end', resPart);
                  rs.pipe(writeStream, { end: false });
                });
              }
              writeStream.end();
            } catch (e) {
              reject(e);
            }
          })();
        });

        const mediaValid = await validateUploadedFileMagicBytes(
          assembledPath,
          meta.contentType === 'audio' ? ['audio'] : ['video'],
        );
        if (!mediaValid) {
          await cleanupFailure();
          res.status(400).json({ error: 'El archivo subido no coincide con un formato multimedia válido o seguro.' });
          return;
        }

        const mediaUrl =
          meta.contentType === 'audio'
            ? `/api/media/audio/${finalFilename}`
            : `/api/media/videos/${finalFilename}`;
        const cover = thumbFile ?? imageFile;
        const thumbnailUrl = cover
          ? `${thumbFile ? '/api/media/thumbnails/' : '/api/media/images/'}${cover.filename}`
          : '';

        const tags = rawTags
          .split(',')
          .map((t) => t.trim().toLowerCase().replace(/^#/, ''))
          .filter((t) => t.length > 0 && t.length <= 28)
          .slice(0, 8);

        const created = await createVideoRecord({
          authorId: req.authUser!.userId,
          contentType: meta.contentType,
          title,
          description: description || 'Publicado en RexLand.',
          category,
          language,
          tags,
          videoUrl: mediaUrl,
          thumbnailUrl,
          durationSeconds: meta.contentType === 'video' ? Math.max(1, durationSeconds) : durationSeconds,
        });

        await fs.promises.rm(sessionDir, { recursive: true, force: true }).catch(() => {});
        broadcastEvent('post:created', { id: created.id, contentType: meta.contentType });
        res.status(201).json({ video: created });
      } catch (error) {
        await cleanupFailure();
        console.error('Chunk complete error:', error);
        res.status(500).json({ error: 'No se pudo ensamblar y publicar el archivo.' });
      }
    },
  );

  app.delete('/api/videos/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const videoId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(videoId) || videoId <= 0) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const deleted = await deleteVideoByAuthor(videoId, req.authUser!.userId);
      if (!deleted) {
        res.status(403).json({ error: 'No tienes permiso para eliminar esta publicación.' });
        return;
      }
      res.json({ deleted: true });
    } catch (error) {
      console.error('Delete post error:', error);
      res.status(500).json({ error: 'No se pudo eliminar la publicación.' });
    }
  });

  // View counter
  app.post('/api/videos/:id/view', async (req, res) => {
    try {
      const videoId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(videoId) || videoId <= 0) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const views = await incrementVideoViews(videoId);
      if (views === null) {
        res.status(404).json({ error: 'Publicación no encontrada.' });
        return;
      }
      res.json({ views });
    } catch (error) {
      console.error('Increment view error:', error);
      res.status(500).json({ error: 'No se pudo actualizar el contador de vistas.' });
    }
  });

  // Legacy like / dislike support
  app.post('/api/videos/:id/vote', requireAuth, async (req: AuthRequest, res) => {
    try {
      const videoId = Number.parseInt(req.params.id, 10);
      const vote = req.body?.vote === -1 ? -1 : req.body?.vote === 1 ? 1 : 0;
      if (Number.isNaN(videoId) || videoId <= 0 || vote === 0) {
        res.status(400).json({ error: 'Solicitud de voto inválida.' });
        return;
      }
      const result = await toggleVideoVote(req.authUser!.userId, videoId, vote);
      res.json(result);
    } catch (error) {
      console.error('Vote error:', error);
      res.status(500).json({ error: 'No se pudo registrar tu voto.' });
    }
  });

  // Real-time 1 to 5 star rating on ANY post (video, image, text, audio)
  app.post('/api/videos/:id/rate', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = Number.parseInt(req.params.id, 10);
      const stars = Number.parseInt(String(req.body?.stars ?? '0'), 10);
      if (Number.isNaN(postId) || postId <= 0 || Number.isNaN(stars) || stars < 1 || stars > 5) {
        res.status(400).json({ error: 'La calificación debe ser entre 1 y 5 estrellas.' });
        return;
      }
      const result = await ratePostStars(req.authUser!.userId, postId, stars);
      broadcastEvent('post:rated', {
        postId: result.postId,
        ratingSum: result.ratingSum,
        ratingCount: result.ratingCount,
      });
      if (result.authorId && result.authorId !== req.authUser!.userId) {
        const actor = await findSafeUserById(req.authUser!.userId);
        void pushUserNotification({
          recipientId: result.authorId,
          actorId: req.authUser!.userId,
          type: 'post_rating',
          title: `${actor?.displayName || req.authUser!.username} calificó tu publicación con ${stars}★`,
          body: result.title,
          linkType: 'video',
          linkId: result.postId,
        });
      }
      res.json(result);
    } catch (error) {
      console.error('Post star rating error:', error);
      res.status(500).json({ error: 'No se pudo guardar la calificación.' });
    }
  });

  // Comments with optional image/GIF attachment uploaded from user device
  app.post(
    '/api/videos/:id/comments',
    requireAuth,
    (req, res, next) => {
      const contentTypeHeader = req.headers['content-type'] || '';
      if (contentTypeHeader.includes('multipart/form-data')) {
        upload.single('commentImage')(req, res, (err) => {
          if (err) {
            handleMulterError(err, res);
            return;
          }
          next();
        });
      } else {
        next();
      }
    },
    async (req: AuthRequest, res) => {
      try {
        const videoId = Number.parseInt(req.params.id, 10);
        const body = String(req.body?.body ?? '').trim();
        const file = req.file;

        const magicErr = await verifyUploadedFiles([
          { file, kinds: ['image'], label: 'Imagen del comentario' },
        ]);
        if (magicErr) {
          res.status(400).json({ error: magicErr });
          return;
        }

        const safetyError = assertCleanCommunityText([{ label: 'Comentario', value: body }]);
        if (safetyError) {
          safeUnlink(file?.path);
          res.status(400).json({ error: safetyError });
          return;
        }

        if (Number.isNaN(videoId) || videoId <= 0) {
          safeUnlink(file?.path);
          res.status(400).json({ error: 'ID inválido.' });
          return;
        }
        if (!file && body.length < 1) {
          res.status(400).json({ error: 'Escribe un comentario o adjunta una imagen/GIF.' });
          return;
        }
        if (body.length > 1000) {
          safeUnlink(file?.path);
          res.status(400).json({ error: 'El comentario no puede superar los 1000 caracteres.' });
          return;
        }

        const imageUrl = file ? `/api/media/comments/${file.filename}` : null;
        const comment = await addCommentToVideo(videoId, req.authUser!.userId, body, imageUrl);

        broadcastEvent('comment:created', { postId: videoId, comment });
        const postMeta = await getPostMetaForNotification(videoId);
        if (postMeta && postMeta.authorId !== req.authUser!.userId) {
          void pushUserNotification({
            recipientId: postMeta.authorId,
            actorId: req.authUser!.userId,
            type: 'comment',
            title: `${comment.author.displayName} comentó en "${postMeta.title}"`,
            body: body || 'Adjuntó una imagen o GIF en tu publicación.',
            linkType: 'video',
            linkId: videoId,
          });
        }
        res.status(201).json({ comment });
      } catch (error) {
        safeUnlink(req.file?.path);
        console.error('Comment error:', error);
        res.status(500).json({ error: 'No se pudo publicar el comentario.' });
      }
    },
  );

  // Real-time 1 to 5 star rating on ANY comment
  app.post('/api/comments/:id/rate', requireAuth, async (req: AuthRequest, res) => {
    try {
      const commentId = Number.parseInt(req.params.id, 10);
      const stars = Number.parseInt(String(req.body?.stars ?? '0'), 10);
      if (Number.isNaN(commentId) || commentId <= 0 || Number.isNaN(stars) || stars < 1 || stars > 5) {
        res.status(400).json({ error: 'La calificación debe ser entre 1 y 5 estrellas.' });
        return;
      }
      const result = await rateCommentStars(req.authUser!.userId, commentId, stars);
      broadcastEvent('comment:rated', {
        commentId: result.commentId,
        postId: result.postId,
        ratingSum: result.ratingSum,
        ratingCount: result.ratingCount,
      });
      if (result.authorId && result.authorId !== req.authUser!.userId) {
        const actor = await findSafeUserById(req.authUser!.userId);
        void pushUserNotification({
          recipientId: result.authorId,
          actorId: req.authUser!.userId,
          type: 'comment_rating',
          title: `${actor?.displayName || req.authUser!.username} calificó tu comentario con ${stars}★`,
          linkType: 'video',
          linkId: result.postId,
        });
      }
      res.json(result);
    } catch (error) {
      console.error('Comment star rating error:', error);
      res.status(500).json({ error: 'No se pudo calificar el comentario.' });
    }
  });

  // Subscriptions
  app.post('/api/channels/:id/subscribe', requireAuth, async (req: AuthRequest, res) => {
    try {
      const channelId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(channelId) || channelId <= 0) {
        res.status(400).json({ error: 'Canal inválido.' });
        return;
      }
      if (channelId === req.authUser!.userId) {
        res.status(400).json({ error: 'No puedes suscribirte a tu propio canal.' });
        return;
      }
      const result = await toggleChannelSubscription(req.authUser!.userId, channelId);
      if (result.isSubscribed) {
        const actor = await findSafeUserById(req.authUser!.userId);
        void pushUserNotification({
          recipientId: channelId,
          actorId: req.authUser!.userId,
          type: 'subscribe',
          title: `${actor?.displayName || req.authUser!.username} se suscribió a tu canal`,
          body: `Ahora tienes ${result.subscriberCount} suscriptores.`,
          linkType: 'channel',
          linkSlug: actor?.username || req.authUser!.username,
        });
      }
      res.json(result);
    } catch (error) {
      console.error('Subscribe error:', error);
      res.status(500).json({ error: 'No se pudo actualizar la suscripción.' });
    }
  });

  // Floating Video Annotations Editor endpoints
  const ALLOWED_ANNOTATION_STYLES = new Set(['note', 'speech', 'spotlight', 'title']);
  const isValidHexColor = (val: unknown): val is string =>
    typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());

  app.get('/api/videos/:id/annotations', async (req, res) => {
    try {
      const videoId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(videoId) || videoId <= 0) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const annotations = await listAnnotationsForVideo(videoId);
      res.json({ annotations });
    } catch (error) {
      console.error('Annotations list error:', error);
      res.status(500).json({ error: 'No se pudieron cargar las anotaciones.' });
    }
  });

  app.post('/api/videos/:id/annotations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const videoId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(videoId) || videoId <= 0 || !(await verifyPostExists(videoId))) {
        res.status(404).json({ error: 'Video no encontrado.' });
        return;
      }

      const text = String(req.body?.text ?? '').trim();
      if (text.length < 1 || text.length > 240) {
        res.status(400).json({ error: 'El texto de la anotación debe tener entre 1 y 240 caracteres.' });
        return;
      }
      const safetyError = assertCleanCommunityText([{ label: 'Anotación', value: text }]);
      if (safetyError) {
        res.status(400).json({ error: safetyError });
        return;
      }

      const rawStyle = String(req.body?.style ?? 'note');
      const style = ALLOWED_ANNOTATION_STYLES.has(rawStyle) ? rawStyle : 'note';
      const bgColor = isValidHexColor(req.body?.bgColor) ? req.body.bgColor.trim() : '#14532d';
      const textColor = isValidHexColor(req.body?.textColor) ? req.body.textColor.trim() : '#f0fdf4';
      const xPct = Math.min(85, Math.max(2, Number.parseInt(String(req.body?.xPct ?? '12'), 10) || 12));
      const yPct = Math.min(85, Math.max(2, Number.parseInt(String(req.body?.yPct ?? '12'), 10) || 12));
      const startSec = Math.max(0, Number.parseInt(String(req.body?.startSec ?? '0'), 10) || 0);
      const endSec = Math.max(
        startSec + 1,
        Number.parseInt(String(req.body?.endSec ?? String(startSec + 6)), 10) || startSec + 6,
      );

      let linkVideoId: number | null = null;
      if (req.body?.linkVideoId !== undefined && req.body.linkVideoId !== null && String(req.body.linkVideoId).trim() !== '') {
        const parsedLink = Number.parseInt(String(req.body.linkVideoId), 10);
        if (Number.isNaN(parsedLink) || parsedLink <= 0 || !(await verifyPostExists(parsedLink))) {
          res.status(400).json({ error: 'El video enlazado no existe en RexLand.' });
          return;
        }
        linkVideoId = parsedLink;
      }

      await createVideoAnnotation({
        videoId,
        authorId: req.authUser!.userId,
        text,
        style,
        bgColor,
        textColor,
        xPct,
        yPct,
        startSec,
        endSec,
        linkVideoId,
      });

      const annotations = await listAnnotationsForVideo(videoId);
      broadcastEvent('annotation:updated', { videoId, annotations });
      res.status(201).json({ annotations });
    } catch (error) {
      console.error('Create annotation error:', error);
      res.status(500).json({ error: 'No se pudo guardar la anotación.' });
    }
  });

  app.patch('/api/annotations/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const annotationId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(annotationId) || annotationId <= 0) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }

      const updates: Parameters<typeof updateVideoAnnotation>[2] = {};
      if (typeof req.body?.text === 'string') {
        const t = req.body.text.trim();
        if (t.length < 1 || t.length > 240) {
          res.status(400).json({ error: 'El texto debe tener entre 1 y 240 caracteres.' });
          return;
        }
        updates.text = t;
      }
      if (typeof req.body?.style === 'string' && ALLOWED_ANNOTATION_STYLES.has(req.body.style)) {
        updates.style = req.body.style;
      }
      if (isValidHexColor(req.body?.bgColor)) updates.bgColor = req.body.bgColor.trim();
      if (isValidHexColor(req.body?.textColor)) updates.textColor = req.body.textColor.trim();
      if (req.body?.xPct !== undefined) {
        updates.xPct = Math.min(85, Math.max(2, Number.parseInt(String(req.body.xPct), 10) || 12));
      }
      if (req.body?.yPct !== undefined) {
        updates.yPct = Math.min(85, Math.max(2, Number.parseInt(String(req.body.yPct), 10) || 12));
      }
      if (req.body?.startSec !== undefined) {
        updates.startSec = Math.max(0, Number.parseInt(String(req.body.startSec), 10) || 0);
      }
      if (req.body?.endSec !== undefined) {
        updates.endSec = Math.max(1, Number.parseInt(String(req.body.endSec), 10) || 1);
      }
      if (req.body?.linkVideoId !== undefined) {
        const rawLink = String(req.body.linkVideoId ?? '').trim();
        if (rawLink === '' || rawLink === 'null') {
          updates.linkVideoId = null;
        } else {
          const parsed = Number.parseInt(rawLink, 10);
          if (Number.isNaN(parsed) || parsed <= 0 || !(await verifyPostExists(parsed))) {
            res.status(400).json({ error: 'El video enlazado no existe.' });
            return;
          }
          updates.linkVideoId = parsed;
        }
      }

      const result = await updateVideoAnnotation(annotationId, req.authUser!.userId, updates);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Anotación no encontrada.' });
        return;
      }
      if (result.status === 'forbidden') {
        res.status(403).json({ error: 'No tienes permiso para editar esta anotación.' });
        return;
      }

      const annotations = await listAnnotationsForVideo(result.annotation.videoId);
      broadcastEvent('annotation:updated', { videoId: result.annotation.videoId, annotations });
      res.json({ annotations });
    } catch (error) {
      console.error('Update annotation error:', error);
      res.status(500).json({ error: 'No se pudo actualizar la anotación.' });
    }
  });

  app.delete('/api/annotations/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const annotationId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(annotationId) || annotationId <= 0) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const result = await deleteVideoAnnotation(annotationId, req.authUser!.userId);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Anotación no encontrada.' });
        return;
      }
      if (result.status === 'forbidden') {
        res.status(403).json({ error: 'No tienes permiso para eliminar esta anotación.' });
        return;
      }

      const annotations = await listAnnotationsForVideo(result.videoId);
      broadcastEvent('annotation:updated', { videoId: result.videoId, annotations });
      res.json({ annotations });
    } catch (error) {
      console.error('Delete annotation error:', error);
      res.status(500).json({ error: 'No se pudo eliminar la anotación.' });
    }
  });

  // Community Subtitles endpoints (anyone logged in can create/edit subtitles for any video)
  app.get('/api/videos/:id/subtitles', async (req, res) => {
    try {
      const videoId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(videoId) || videoId <= 0) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const subtitles = await listSubtitlesForVideo(videoId);
      res.json({ subtitles });
    } catch (error) {
      console.error('Subtitles list error:', error);
      res.status(500).json({ error: 'No se pudieron cargar los subtítulos.' });
    }
  });

  app.put('/api/videos/:id/subtitles', requireAuth, async (req: AuthRequest, res) => {
    try {
      const videoId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(videoId) || videoId <= 0 || !(await verifyPostExists(videoId))) {
        res.status(404).json({ error: 'Video no encontrado.' });
        return;
      }

      const langCode = String(req.body?.langCode ?? 'es').trim().toLowerCase();
      const langLabel = String(req.body?.langLabel ?? 'Español').trim().slice(0, 40) || 'Español';
      if (!/^[a-z]{2,5}$/.test(langCode)) {
        res.status(400).json({ error: 'Código de idioma inválido (ej: es, en, pt, fr).' });
        return;
      }

      const rawCues = Array.isArray(req.body?.cues) ? req.body.cues : [];
      if (rawCues.length === 0 || rawCues.length > 300) {
        res.status(400).json({ error: 'Agrega entre 1 y 300 líneas de subtítulos.' });
        return;
      }

      const sanitizedCues: SubtitleCueRecord[] = [];
      for (let i = 0; i < rawCues.length; i++) {
        const item = rawCues[i];
        const text = String(item?.text ?? '').trim().slice(0, 280);
        const startSec = Math.max(0, Number.parseFloat(String(item?.startSec ?? 0)) || 0);
        const endSec = Math.max(startSec + 0.5, Number.parseFloat(String(item?.endSec ?? startSec + 3)) || startSec + 3);
        if (!text) continue;
        const cueErr = assertCleanCommunityText([{ label: 'Subtítulo', value: text }]);
        if (cueErr) {
          res.status(400).json({ error: cueErr });
          return;
        }
        sanitizedCues.push({
          id: String(item?.id || `cue_${i + 1}_${Date.now()}`).slice(0, 40),
          startSec: Math.round(startSec * 10) / 10,
          endSec: Math.round(endSec * 10) / 10,
          text,
        });
      }

      if (sanitizedCues.length === 0) {
        res.status(400).json({ error: 'Debes escribir al menos una línea de subtítulo válida.' });
        return;
      }

      const subtitles = await upsertCommunitySubtitles({
        videoId,
        langCode,
        langLabel,
        editorUserId: req.authUser!.userId,
        cues: sanitizedCues,
      });

      broadcastEvent('subtitle:updated', { videoId, subtitles });
      res.json({ subtitles });
    } catch (error) {
      console.error('Upsert subtitles error:', error);
      res.status(500).json({ error: 'No se pudieron guardar los subtítulos comunitarios.' });
    }
  });

  app.delete('/api/subtitles/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const subtitleId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(subtitleId) || subtitleId <= 0) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const result = await deleteSubtitleTrack(subtitleId, req.authUser!.userId);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Pista de subtítulos no encontrada.' });
        return;
      }
      if (result.status === 'forbidden') {
        res.status(403).json({ error: 'Solo quien creó la pista o el autor del video puede borrarla.' });
        return;
      }
      const subtitles = await listSubtitlesForVideo(result.videoId);
      broadcastEvent('subtitle:updated', { videoId: result.videoId, subtitles });
      res.json({ subtitles });
    } catch (error) {
      console.error('Delete subtitle error:', error);
      res.status(500).json({ error: 'No se pudo eliminar la pista de subtítulos.' });
    }
  });

  // Creator Bulletins sent to Subscribers
  app.get('/api/bulletins', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const data = await listBulletinsFeed(req.authUser?.userId);
      res.json(data);
    } catch (error) {
      console.error('Bulletins list error:', error);
      res.status(500).json({ error: 'No se pudieron cargar los boletines.' });
    }
  });

  app.post('/api/bulletins', requireAuth, async (req: AuthRequest, res) => {
    try {
      const subject = String(req.body?.subject ?? '').trim();
      const body = String(req.body?.body ?? '').trim();

      const safetyError = assertCleanCommunityText([
        { label: 'Asunto del boletín', value: subject },
        { label: 'Mensaje del boletín', value: body },
      ]);
      if (safetyError) {
        res.status(400).json({ error: safetyError });
        return;
      }

      if (subject.length < 2 || subject.length > 140) {
        res.status(400).json({ error: 'El asunto del boletín debe tener entre 2 y 140 caracteres.' });
        return;
      }
      if (body.length < 3 || body.length > 2000) {
        res.status(400).json({ error: 'El mensaje del boletín debe tener entre 3 y 2000 caracteres.' });
        return;
      }

      let attachedVideoId: number | null = null;
      if (
        req.body?.attachedVideoId !== undefined &&
        req.body.attachedVideoId !== null &&
        String(req.body.attachedVideoId).trim() !== ''
      ) {
        const parsedId = Number.parseInt(String(req.body.attachedVideoId), 10);
        if (Number.isNaN(parsedId) || parsedId <= 0 || !(await verifyPostExists(parsedId))) {
          res.status(400).json({ error: 'La publicación adjunta no existe.' });
          return;
        }
        attachedVideoId = parsedId;
      }

      const bulletin = await createChannelBulletin({
        authorId: req.authUser!.userId,
        subject,
        body,
        attachedVideoId,
      });

      broadcastEvent('bulletin:created', { bulletin });
      void createBulletinNotificationsForSubscribers({
        authorId: req.authUser!.userId,
        authorDisplayName: bulletin.author.displayName,
        authorUsername: bulletin.author.username,
        subject,
        attachedVideoId,
      })
        .then((items) => {
          for (const item of items) {
            wsSendToUser(item.notification.recipientId, 'notification:new', item);
          }
        })
        .catch(() => {});
      res.status(201).json({ bulletin });
    } catch (error) {
      console.error('Create bulletin error:', error);
      res.status(500).json({ error: 'No se pudo enviar el boletín a tus suscriptores.' });
    }
  });

  app.delete('/api/bulletins/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const bulletinId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(bulletinId) || bulletinId <= 0) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const deleted = await deleteChannelBulletin(bulletinId, req.authUser!.userId);
      if (!deleted) {
        res.status(403).json({ error: 'No tienes permiso para eliminar este boletín.' });
        return;
      }
      res.json({ deleted: true });
    } catch (error) {
      console.error('Delete bulletin error:', error);
      res.status(500).json({ error: 'No se pudo eliminar el boletín.' });
    }
  });

  // ==========================================
  // Community Moderation (Vote to Approve/Reject)
  // ==========================================
  app.get('/api/moderation', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const rawStatus = typeof req.query.status === 'string' ? req.query.status : 'pending';
      const statusFilter =
        rawStatus === 'all' || rawStatus === 'approved' || rawStatus === 'rejected'
          ? rawStatus
          : 'pending';
      const items = await listModerationQueue(statusFilter, req.authUser?.userId);
      res.json({ items, status: statusFilter });
    } catch (error) {
      console.error('Moderation queue error:', error);
      res.status(500).json({ error: 'No se pudo cargar la cola de moderación.' });
    }
  });

  app.post('/api/videos/:id/moderate', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = Number.parseInt(req.params.id, 10);
      const vote = req.body?.vote === -1 ? -1 : req.body?.vote === 1 ? 1 : 0;
      if (Number.isNaN(postId) || postId <= 0 || vote === 0) {
        res.status(400).json({ error: 'Voto de moderación inválido.' });
        return;
      }

      const result = await castModerationVote(req.authUser!.userId, postId, vote);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Publicación no encontrada.' });
        return;
      }
      if (result.status === 'self_vote') {
        res.status(400).json({ error: 'No puedes moderar tus propias publicaciones.' });
        return;
      }

      broadcastEvent('moderation:updated', {
        postId: result.postId,
        approveVotes: result.approveVotes,
        rejectVotes: result.rejectVotes,
        moderationStatus: result.moderationStatus,
      });
      if (
        result.prevStatus !== result.moderationStatus &&
        (result.moderationStatus === 'approved' || result.moderationStatus === 'rejected')
      ) {
        void pushUserNotification({
          recipientId: result.authorId,
          actorId: req.authUser!.userId,
          type: 'moderation',
          title:
            result.moderationStatus === 'approved'
              ? '¡Tu publicación fue aprobada en moderación!'
              : 'Tu publicación fue rechazada por la comunidad',
          body: result.title,
          linkType: 'video',
          linkId: result.postId,
        });
      }
      res.json(result);
    } catch (error) {
      console.error('Moderate post error:', error);
      res.status(500).json({ error: 'No se pudo registrar el voto de moderación.' });
    }
  });

  // User Reporting & Moderation Reports Queue
  app.post('/api/users/:id/report', requireAuth, reportLimiter, async (req: AuthRequest, res) => {
    try {
      const reportedUserId = Number.parseInt(req.params.id, 10);
      const reason = String(req.body?.reason ?? '').trim();
      const details = String(req.body?.details ?? '').trim().slice(0, 800);
      const context = String(req.body?.context ?? 'profile').trim().slice(0, 40) || 'profile';

      if (Number.isNaN(reportedUserId) || reportedUserId <= 0) {
        res.status(400).json({ error: 'Usuario inválido.' });
        return;
      }
      if (reason.length < 3 || reason.length > 120) {
        res.status(400).json({ error: 'Selecciona o describe el motivo del reporte.' });
        return;
      }
      const safetyError = assertCleanCommunityText([
        { label: 'Motivo', value: reason },
        { label: 'Detalles', value: details },
      ]);
      if (safetyError) {
        res.status(400).json({ error: safetyError });
        return;
      }

      const result = await createUserReport({
        reporterId: req.authUser!.userId,
        reportedUserId,
        reason,
        details,
        context,
      });

      if (result.status === 'self_report') {
        res.status(400).json({ error: 'No puedes reportar tu propia cuenta.' });
        return;
      }
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'El usuario reportado no existe.' });
        return;
      }
      if (result.status === 'duplicate_pending') {
        res.status(409).json({ error: 'Ya tienes un reporte pendiente contra este usuario.' });
        return;
      }

      broadcastEvent('report:created', { reportId: result.report.id, reportedUserId });
      res.status(201).json({ report: result.report });
    } catch (error) {
      console.error('Create user report error:', error);
      res.status(500).json({ error: 'No se pudo enviar el reporte.' });
    }
  });

  app.get('/api/moderation/reports', optionalAuth, async (req, res) => {
    try {
      const rawStatus = typeof req.query.status === 'string' ? req.query.status : 'pending';
      const statusFilter =
        rawStatus === 'all' || rawStatus === 'reviewed' || rawStatus === 'dismissed'
          ? rawStatus
          : 'pending';
      const reports = await listUserReports(statusFilter);
      res.json({ reports, status: statusFilter });
    } catch (error) {
      console.error('List user reports error:', error);
      res.status(500).json({ error: 'No se pudieron cargar los reportes de usuarios.' });
    }
  });

  app.post('/api/moderation/reports/:id/resolve', requireAuth, async (req: AuthRequest, res) => {
    try {
      const reportId = Number.parseInt(req.params.id, 10);
      const status = req.body?.status === 'dismissed' ? 'dismissed' : 'reviewed';
      const resolutionNote = String(req.body?.resolutionNote ?? '').trim().slice(0, 400);
      if (Number.isNaN(reportId) || reportId <= 0) {
        res.status(400).json({ error: 'ID de reporte inválido.' });
        return;
      }
      const result = await resolveUserReport({
        reportId,
        resolverId: req.authUser!.userId,
        status,
        resolutionNote,
      });
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Reporte no encontrado.' });
        return;
      }
      broadcastEvent('report:updated', { reportId, status });
      res.json(result);
    } catch (error) {
      console.error('Resolve user report error:', error);
      res.status(500).json({ error: 'No se pudo actualizar el reporte.' });
    }
  });

  // ==========================================
  // Forum (Categories, Threads, Replies)
  // ==========================================
  app.get('/api/forum/categories', async (_req, res) => {
    try {
      const categories = await listForumCategories();
      res.json({ categories });
    } catch (error) {
      console.error('Forum categories error:', error);
      res.status(500).json({ error: 'No se pudieron cargar las categorías del foro.' });
    }
  });

  app.post('/api/forum/categories', requireAuth, async (req: AuthRequest, res) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      const description = String(req.body?.description ?? '').trim().slice(0, 200);
      const safetyError = assertCleanCommunityText([
        { label: 'Nombre de la categoría', value: name },
        { label: 'Descripción', value: description },
      ]);
      if (safetyError) {
        res.status(400).json({ error: safetyError });
        return;
      }
      if (name.length < 2 || name.length > 50) {
        res.status(400).json({ error: 'El nombre de la categoría debe tener entre 2 y 50 caracteres.' });
        return;
      }
      const category = await createForumCategory({
        name,
        description: description || 'Categoría creada por la comunidad.',
      });
      res.status(201).json({ category });
    } catch (error) {
      console.error('Create forum category error:', error);
      res.status(500).json({ error: 'No se pudo crear la categoría.' });
    }
  });

  app.get('/api/forum/threads', async (req, res) => {
    try {
      const rawCat = typeof req.query.categoryId === 'string' ? Number.parseInt(req.query.categoryId, 10) : undefined;
      const categoryId = rawCat && !Number.isNaN(rawCat) && rawCat > 0 ? rawCat : undefined;
      const search = typeof req.query.q === 'string' ? req.query.q : undefined;
      const threads = await listForumThreads(categoryId, search);
      res.json({ threads });
    } catch (error) {
      console.error('Forum threads error:', error);
      res.status(500).json({ error: 'No se pudieron cargar los hilos del foro.' });
    }
  });

  app.post(
    '/api/forum/threads',
    requireAuth,
    (req, res, next) => {
      const ct = req.headers['content-type'] || '';
      if (ct.includes('multipart/form-data')) {
        upload.single('image')(req, res, (err) => {
          if (err) {
            handleMulterError(err, res);
            return;
          }
          next();
        });
      } else {
        next();
      }
    },
    async (req: AuthRequest, res) => {
      try {
        const categoryId = Number.parseInt(String(req.body?.categoryId ?? '0'), 10);
        const title = String(req.body?.title ?? '').trim();
        const body = String(req.body?.body ?? '').trim();

        const magicErr = await verifyUploadedFiles([
          { file: req.file, kinds: ['image'], label: 'Imagen del hilo' },
        ]);
        if (magicErr) {
          res.status(400).json({ error: magicErr });
          return;
        }

        const safetyError = assertCleanCommunityText([
          { label: 'Título del hilo', value: title },
          { label: 'Contenido del hilo', value: body },
        ]);
        if (safetyError) {
          safeUnlink(req.file?.path);
          res.status(400).json({ error: safetyError });
          return;
        }

        if (Number.isNaN(categoryId) || categoryId <= 0) {
          safeUnlink(req.file?.path);
          res.status(400).json({ error: 'Selecciona una categoría válida.' });
          return;
        }
        if (title.length < 3 || title.length > 160) {
          safeUnlink(req.file?.path);
          res.status(400).json({ error: 'El título del hilo debe tener entre 3 y 160 caracteres.' });
          return;
        }
        if (body.length < 3 || body.length > 5000) {
          safeUnlink(req.file?.path);
          res.status(400).json({ error: 'El contenido del hilo debe tener entre 3 y 5000 caracteres.' });
          return;
        }

        const imageUrl = req.file ? `/api/media/images/${req.file.filename}` : null;
        const thread = await createForumThread({
          categoryId,
          authorId: req.authUser!.userId,
          title,
          body,
          imageUrl,
        });
        if (!thread) {
          safeUnlink(req.file?.path);
          res.status(404).json({ error: 'La categoría seleccionada no existe.' });
          return;
        }
        broadcastEvent('forum:updated', { threadId: thread.id, categoryId });
        res.status(201).json({ thread });
      } catch (error) {
        safeUnlink(req.file?.path);
        console.error('Create forum thread error:', error);
        res.status(500).json({ error: 'No se pudo publicar el hilo en el foro.' });
      }
    },
  );

  app.get('/api/forum/threads/:id', async (req, res) => {
    try {
      const threadId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(threadId) || threadId <= 0) {
        res.status(400).json({ error: 'Hilo inválido.' });
        return;
      }
      const detail = await getForumThreadDetail(threadId);
      if (!detail) {
        res.status(404).json({ error: 'Hilo no encontrado.' });
        return;
      }
      res.json(detail);
    } catch (error) {
      console.error('Forum thread detail error:', error);
      res.status(500).json({ error: 'No se pudo cargar el hilo.' });
    }
  });

  app.post(
    '/api/forum/threads/:id/replies',
    requireAuth,
    (req, res, next) => {
      const ct = req.headers['content-type'] || '';
      if (ct.includes('multipart/form-data')) {
        upload.single('image')(req, res, (err) => {
          if (err) {
            handleMulterError(err, res);
            return;
          }
          next();
        });
      } else {
        next();
      }
    },
    async (req: AuthRequest, res) => {
      try {
        const threadId = Number.parseInt(req.params.id, 10);
        const body = String(req.body?.body ?? '').trim();
        const magicErr = await verifyUploadedFiles([
          { file: req.file, kinds: ['image'], label: 'Imagen de respuesta' },
        ]);
        if (magicErr) {
          res.status(400).json({ error: magicErr });
          return;
        }
        const safetyError = assertCleanCommunityText([{ label: 'Respuesta', value: body }]);
        if (safetyError) {
          safeUnlink(req.file?.path);
          res.status(400).json({ error: safetyError });
          return;
        }
        if (Number.isNaN(threadId) || threadId <= 0) {
          safeUnlink(req.file?.path);
          res.status(400).json({ error: 'Hilo inválido.' });
          return;
        }
        if (!req.file && body.length < 1) {
          res.status(400).json({ error: 'Escribe una respuesta o adjunta una imagen/GIF.' });
          return;
        }
        if (body.length > 3000) {
          safeUnlink(req.file?.path);
          res.status(400).json({ error: 'La respuesta no puede superar 3000 caracteres.' });
          return;
        }

        const imageUrl = req.file ? `/api/media/images/${req.file.filename}` : null;
        const result = await createForumReply({
          threadId,
          authorId: req.authUser!.userId,
          body,
          imageUrl,
        });
        if (result.status === 'not_found') {
          safeUnlink(req.file?.path);
          res.status(404).json({ error: 'Hilo no encontrado.' });
          return;
        }
        if (result.status === 'locked') {
          safeUnlink(req.file?.path);
          res.status(403).json({ error: 'Este hilo está cerrado.' });
          return;
        }
        broadcastEvent('forum:reply_created', { threadId, reply: result.reply });
        if (result.threadAuthorId !== req.authUser!.userId) {
          void pushUserNotification({
            recipientId: result.threadAuthorId,
            actorId: req.authUser!.userId,
            type: 'forum_reply',
            title: `${result.reply.author.displayName} respondió en tu hilo del foro`,
            body: result.threadTitle,
            linkType: 'forum',
            linkId: threadId,
          });
        }
        res.status(201).json({ reply: result.reply });
      } catch (error) {
        safeUnlink(req.file?.path);
        console.error('Create forum reply error:', error);
        res.status(500).json({ error: 'No se pudo publicar la respuesta.' });
      }
    },
  );

  app.delete('/api/forum/threads/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const threadId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(threadId) || threadId <= 0) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const deleted = await deleteForumThread(threadId, req.authUser!.userId);
      if (!deleted) {
        res.status(403).json({ error: 'Solo el autor puede eliminar este hilo.' });
        return;
      }
      res.json({ deleted: true });
    } catch (error) {
      console.error('Delete forum thread error:', error);
      res.status(500).json({ error: 'No se pudo eliminar el hilo.' });
    }
  });

  // ==========================================
  // Public & Private Groups
  // ==========================================
  app.get('/api/groups', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const rawPrivacy = typeof req.query.privacy === 'string' ? req.query.privacy : 'all';
      const privacy =
        rawPrivacy === 'public' || rawPrivacy === 'private' ? rawPrivacy : 'all';
      const groupsList = await listGroups(req.authUser?.userId, privacy);
      res.json({ groups: groupsList });
    } catch (error) {
      console.error('Groups list error:', error);
      res.status(500).json({ error: 'No se pudieron cargar los grupos.' });
    }
  });

  app.post(
    '/api/groups',
    requireAuth,
    (req, res, next) => {
      const ct = req.headers['content-type'] || '';
      if (ct.includes('multipart/form-data')) {
        upload.single('avatar')(req, res, (err) => {
          if (err) {
            handleMulterError(err, res);
            return;
          }
          next();
        });
      } else {
        next();
      }
    },
    async (req: AuthRequest, res) => {
      try {
        const name = String(req.body?.name ?? '').trim();
        const description = String(req.body?.description ?? '').trim().slice(0, 500);
        const privacy = req.body?.privacy === 'private' ? 'private' : 'public';

        const magicErr = await verifyUploadedFiles([
          { file: req.file, kinds: ['image'], label: 'Imagen del grupo' },
        ]);
        if (magicErr) {
          res.status(400).json({ error: magicErr });
          return;
        }
        const safetyError = assertCleanCommunityText([
          { label: 'Nombre del grupo', value: name },
          { label: 'Descripción', value: description },
        ]);
        if (safetyError) {
          safeUnlink(req.file?.path);
          res.status(400).json({ error: safetyError });
          return;
        }

        if (name.length < 3 || name.length > 60) {
          safeUnlink(req.file?.path);
          res.status(400).json({ error: 'El nombre del grupo debe tener entre 3 y 60 caracteres.' });
          return;
        }
        const avatarUrl = req.file ? `/api/media/profiles/${req.file.filename}` : '';
        const group = await createGroup({
          ownerId: req.authUser!.userId,
          name,
          description: description || 'Grupo de comunidad en RexLand.',
          privacy,
          avatarUrl,
        });
        res.status(201).json({ group });
      } catch (error) {
        safeUnlink(req.file?.path);
        console.error('Create group error:', error);
        res.status(500).json({ error: 'No se pudo crear el grupo.' });
      }
    },
  );

  app.post('/api/groups/join-code', requireAuth, async (req: AuthRequest, res) => {
    try {
      const inviteCode = String(req.body?.inviteCode ?? '').trim();
      if (inviteCode.length < 4) {
        res.status(400).json({ error: 'Ingresa un código de invitación válido.' });
        return;
      }
      const result = await joinGroupByInviteCode(inviteCode, req.authUser!.userId);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Código de invitación inválido o grupo inexistente.' });
        return;
      }
      res.json(result);
    } catch (error) {
      console.error('Join by code error:', error);
      res.status(500).json({ error: 'No se pudo procesar el código de invitación.' });
    }
  });

  app.get('/api/groups/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const groupId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(groupId) || groupId <= 0) {
        res.status(400).json({ error: 'ID de grupo inválido.' });
        return;
      }
      const detail = await getGroupDetail(groupId, req.authUser?.userId);
      if (!detail) {
        res.status(404).json({ error: 'Grupo no encontrado.' });
        return;
      }
      res.json(detail);
    } catch (error) {
      console.error('Group detail error:', error);
      res.status(500).json({ error: 'No se pudo cargar el grupo.' });
    }
  });

  app.post('/api/groups/:id/join', requireAuth, async (req: AuthRequest, res) => {
    try {
      const groupId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(groupId) || groupId <= 0) {
        res.status(400).json({ error: 'ID de grupo inválido.' });
        return;
      }
      const result = await joinOrRequestGroup(groupId, req.authUser!.userId);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Grupo no encontrado.' });
        return;
      }
      if (
        result.status === 'ok' &&
        result.membershipStatus === 'pending' &&
        result.ownerId !== req.authUser!.userId
      ) {
        const actor = await findSafeUserById(req.authUser!.userId);
        void pushUserNotification({
          recipientId: result.ownerId,
          actorId: req.authUser!.userId,
          type: 'group_request',
          title: `${actor?.displayName || req.authUser!.username} pidió entrar a tu grupo privado`,
          body: result.groupName,
          linkType: 'group',
          linkId: groupId,
        });
      }
      res.json(result);
    } catch (error) {
      console.error('Join group error:', error);
      res.status(500).json({ error: 'No se pudo procesar la solicitud.' });
    }
  });

  app.post('/api/groups/:id/requests/:userId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const groupId = Number.parseInt(req.params.id, 10);
      const targetUserId = Number.parseInt(req.params.userId, 10);
      const approve = Boolean(req.body?.approve);
      if (Number.isNaN(groupId) || groupId <= 0 || Number.isNaN(targetUserId) || targetUserId <= 0) {
        res.status(400).json({ error: 'Parámetros inválidos.' });
        return;
      }
      const result = await respondToGroupMemberRequest(
        groupId,
        req.authUser!.userId,
        targetUserId,
        approve,
      );
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Grupo no encontrado.' });
        return;
      }
      if (result.status === 'forbidden') {
        res.status(403).json({ error: 'Solo el creador del grupo puede gestionar solicitudes.' });
        return;
      }
      if (approve) {
        void pushUserNotification({
          recipientId: targetUserId,
          actorId: req.authUser!.userId,
          type: 'group_approved',
          title: '¡Te aceptaron en el grupo!',
          body: result.groupName,
          linkType: 'group',
          linkId: groupId,
        });
      }
      res.json(result);
    } catch (error) {
      console.error('Respond group request error:', error);
      res.status(500).json({ error: 'No se pudo actualizar la solicitud.' });
    }
  });

  app.post('/api/groups/:id/leave', requireAuth, async (req: AuthRequest, res) => {
    try {
      const groupId = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(groupId) || groupId <= 0) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const result = await leaveGroup(groupId, req.authUser!.userId);
      if (result.status === 'owner_cannot_leave') {
        res.status(400).json({ error: 'El fundador no puede abandonar su propio grupo.' });
        return;
      }
      if (result.status === 'not_member') {
        res.status(404).json({ error: 'No eres miembro de este grupo.' });
        return;
      }
      res.json(result);
    } catch (error) {
      console.error('Leave group error:', error);
      res.status(500).json({ error: 'No se pudo salir del grupo.' });
    }
  });

  app.post(
    '/api/groups/:id/posts',
    requireAuth,
    (req, res, next) => {
      const ct = req.headers['content-type'] || '';
      if (ct.includes('multipart/form-data')) {
        upload.single('image')(req, res, (err) => {
          if (err) {
            handleMulterError(err, res);
            return;
          }
          next();
        });
      } else {
        next();
      }
    },
    async (req: AuthRequest, res) => {
      try {
        const groupId = Number.parseInt(req.params.id, 10);
        const body = String(req.body?.body ?? '').trim();
        const magicErr = await verifyUploadedFiles([
          { file: req.file, kinds: ['image'], label: 'Imagen del muro' },
        ]);
        if (magicErr) {
          res.status(400).json({ error: magicErr });
          return;
        }
        const safetyError = assertCleanCommunityText([{ label: 'Publicación en grupo', value: body }]);
        if (safetyError) {
          safeUnlink(req.file?.path);
          res.status(400).json({ error: safetyError });
          return;
        }
        if (Number.isNaN(groupId) || groupId <= 0) {
          safeUnlink(req.file?.path);
          res.status(400).json({ error: 'ID de grupo inválido.' });
          return;
        }
        if (!req.file && body.length < 1) {
          res.status(400).json({ error: 'Escribe un mensaje o adjunta una imagen/GIF.' });
          return;
        }
        let attachedVideoId: number | null = null;
        if (req.body?.attachedVideoId !== undefined && String(req.body.attachedVideoId).trim() !== '') {
          const vid = Number.parseInt(String(req.body.attachedVideoId), 10);
          if (!Number.isNaN(vid) && vid > 0 && (await verifyPostExists(vid))) {
            attachedVideoId = vid;
          }
        }
        const imageUrl = req.file ? `/api/media/images/${req.file.filename}` : null;
        const result = await createGroupPost({
          groupId,
          authorId: req.authUser!.userId,
          body,
          imageUrl,
          attachedVideoId,
        });
        if (result.status === 'forbidden') {
          safeUnlink(req.file?.path);
          res.status(403).json({ error: 'Debes ser miembro activo del grupo para publicar.' });
          return;
        }
        res.status(201).json({ post: result.post });
      } catch (error) {
        safeUnlink(req.file?.path);
        console.error('Create group post error:', error);
        res.status(500).json({ error: 'No se pudo publicar en el muro del grupo.' });
      }
    },
  );

  // ==========================================
  // Real-Time Global Chat & Private Chat + Zumbido + Images/GIFs
  // (Zumbido is strictly restricted to Private Chat!)
  // ==========================================
  app.get('/api/chat/global', async (_req, res) => {
    try {
      const messages = await listGlobalChatMessages(80);
      res.json({ messages, onlineUserIds: getOnlineUserIds() });
    } catch (error) {
      console.error('Global chat list error:', error);
      res.status(500).json({ error: 'No se pudo cargar el chat global.' });
    }
  });

  app.post(
    '/api/chat/global',
    requireAuth,
    chatLimiter,
    (req, res, next) => {
      const ct = req.headers['content-type'] || '';
      if (ct.includes('multipart/form-data')) {
        upload.single('chatImage')(req, res, (err) => {
          if (err) {
            handleMulterError(err, res);
            return;
          }
          next();
        });
      } else {
        next();
      }
    },
    async (req: AuthRequest, res) => {
      try {
        const body = String(req.body?.body ?? '').trim();
        const file = req.file;

        const magicErr = await verifyUploadedFiles([
          { file, kinds: ['image'], label: 'Imagen del chat' },
        ]);
        if (magicErr) {
          res.status(400).json({ error: magicErr });
          return;
        }

        const safetyError = assertCleanCommunityText([{ label: 'Chat global', value: body }]);
        if (safetyError) {
          safeUnlink(file?.path);
          res.status(400).json({ error: safetyError });
          return;
        }

        if (!file && body.length < 1) {
          res.status(400).json({ error: 'Escribe un mensaje o adjunta una imagen/GIF.' });
          return;
        }
        if (body.length > 600) {
          safeUnlink(file?.path);
          res.status(400).json({ error: 'El mensaje no puede superar los 600 caracteres.' });
          return;
        }

        const imageUrl = file ? `/api/media/chat/${file.filename}` : null;
        const message = await createGlobalChatMessage(req.authUser!.userId, body, imageUrl);
        broadcastEvent('global_chat:message', { message });
        res.status(201).json({ message });
      } catch (error) {
        safeUnlink(req.file?.path);
        console.error('Global chat send error:', error);
        res.status(500).json({ error: 'No se pudo enviar el mensaje global.' });
      }
    },
  );

  app.get('/api/chat/directory', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const usersList = await listChatDirectory(req.authUser?.userId);
      res.json({ users: usersList, onlineUserIds: getOnlineUserIds() });
    } catch (error) {
      console.error('Chat directory error:', error);
      res.status(500).json({ error: 'No se pudo cargar la lista de usuarios.' });
    }
  });

  app.get('/api/chat/private/:userId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const peerId = Number.parseInt(req.params.userId, 10);
      if (Number.isNaN(peerId) || peerId <= 0 || peerId === req.authUser!.userId) {
        res.status(400).json({ error: 'Destinatario inválido.' });
        return;
      }
      const peer = await findSafeUserById(peerId);
      if (!peer) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      const messages = await listPrivateConversation(req.authUser!.userId, peerId, 100);
      res.json({ peer, messages });
    } catch (error) {
      console.error('Private chat list error:', error);
      res.status(500).json({ error: 'No se pudo cargar el chat privado.' });
    }
  });

  app.post(
    '/api/chat/private/:userId',
    requireAuth,
    chatLimiter,
    (req, res, next) => {
      const ct = req.headers['content-type'] || '';
      if (ct.includes('multipart/form-data')) {
        upload.single('chatImage')(req, res, (err) => {
          if (err) {
            handleMulterError(err, res);
            return;
          }
          next();
        });
      } else {
        next();
      }
    },
    async (req: AuthRequest, res) => {
      try {
        const peerId = Number.parseInt(req.params.userId, 10);
        const body = String(req.body?.body ?? '').trim();
        const file = req.file;

        const magicErr = await verifyUploadedFiles([
          { file, kinds: ['image'], label: 'Imagen del chat privado' },
        ]);
        if (magicErr) {
          res.status(400).json({ error: magicErr });
          return;
        }

        const safetyError = assertCleanCommunityText([{ label: 'Mensaje privado', value: body }]);
        if (safetyError) {
          safeUnlink(file?.path);
          res.status(400).json({ error: safetyError });
          return;
        }

        if (Number.isNaN(peerId) || peerId <= 0 || peerId === req.authUser!.userId) {
          safeUnlink(file?.path);
          res.status(400).json({ error: 'Destinatario inválido.' });
          return;
        }
        if (!file && body.length < 1) {
          res.status(400).json({ error: 'Escribe un mensaje o adjunta una imagen/GIF.' });
          return;
        }
        if (body.length > 1000) {
          safeUnlink(file?.path);
          res.status(400).json({ error: 'El mensaje no puede superar 1000 caracteres.' });
          return;
        }

        const imageUrl = file ? `/api/media/chat/${file.filename}` : null;
        const result = await sendPrivateMessageOrNudge({
          senderId: req.authUser!.userId,
          recipientId: peerId,
          body,
          imageUrl,
          isNudge: false,
        });
        if (result.status === 'not_found') {
          safeUnlink(file?.path);
          res.status(404).json({ error: 'Usuario destinatario no encontrado.' });
          return;
        }
        if (result.status === 'blocked_by_privacy') {
          safeUnlink(file?.path);
          res.status(403).json({
            error: 'Este usuario desactivó los mensajes privados en su configuración de privacidad.',
          });
          return;
        }

        wsSendToUser(req.authUser!.userId, 'private_chat:message', { message: result.message });
        wsSendToUser(peerId, 'private_chat:message', { message: result.message });
        void pushUserNotification({
          recipientId: peerId,
          actorId: req.authUser!.userId,
          type: 'private_message',
          title: `${result.message.sender.displayName} te envió un mensaje privado`,
          body: body || 'Adjuntó una imagen o GIF en el chat privado.',
          linkType: 'chat',
          linkId: req.authUser!.userId,
          linkSlug: result.message.sender.username,
        });
        res.status(201).json({ message: result.message });
      } catch (error) {
        safeUnlink(req.file?.path);
        console.error('Private chat send error:', error);
        res.status(500).json({ error: 'No se pudo enviar el mensaje privado.' });
      }
    },
  );

  app.post('/api/chat/private/:userId/nudge', requireAuth, chatLimiter, async (req: AuthRequest, res) => {
    try {
      const peerId = Number.parseInt(req.params.userId, 10);
      if (Number.isNaN(peerId) || peerId <= 0 || peerId === req.authUser!.userId) {
        res.status(400).json({ error: 'Destinatario inválido para el zumbido.' });
        return;
      }

      const pairKey = `${req.authUser!.userId}:${peerId}`;
      const lastSent = nudgeCooldowns.get(pairKey) ?? 0;
      const now = Date.now();
      if (now - lastSent < 5000) {
        const waitSec = Math.ceil((5000 - (now - lastSent)) / 1000);
        res.status(429).json({ error: `Espera ${waitSec}s antes de enviar otro zumbido.` });
        return;
      }
      nudgeCooldowns.set(pairKey, now);

      const sender = await findSafeUserById(req.authUser!.userId);
      const result = await sendPrivateMessageOrNudge({
        senderId: req.authUser!.userId,
        recipientId: peerId,
        body: `¡${sender?.displayName || req.authUser!.username} ha enviado un ZUMBIDO!`,
        isNudge: true,
      });
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Usuario destinatario no encontrado.' });
        return;
      }
      if (result.status === 'blocked_by_privacy') {
        res.status(403).json({
          error: 'Este usuario desactivó los mensajes privados en su configuración de privacidad.',
        });
        return;
      }

      wsSendToUser(req.authUser!.userId, 'private_chat:message', { message: result.message });
      wsSendToUser(peerId, 'private_chat:message', { message: result.message });
      wsSendToUser(peerId, 'private_chat:nudge', {
        fromUserId: req.authUser!.userId,
        fromDisplayName: sender?.displayName || req.authUser!.username,
        fromUsername: sender?.username || req.authUser!.username,
        message: result.message,
      });
      void pushUserNotification({
        recipientId: peerId,
        actorId: req.authUser!.userId,
        type: 'nudge',
        title: `¡${sender?.displayName || req.authUser!.username} te envió un ZUMBIDO!`,
        body: 'Entra al chat privado para responderle.',
        linkType: 'chat',
        linkId: req.authUser!.userId,
        linkSlug: sender?.username || req.authUser!.username,
      });

      res.status(201).json({ message: result.message });
    } catch (error) {
      console.error('Private chat nudge error:', error);
      res.status(500).json({ error: 'No se pudo enviar el zumbido.' });
    }
  });

  // ==========================================
  // Real-Time Notifications Center API
  // ==========================================
  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rawFilter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
      const allowed = new Set(['all', 'unread', 'interactions', 'chat', 'community']);
      const filter = allowed.has(rawFilter) ? rawFilter : 'all';
      const data = await listUserNotifications(req.authUser!.userId, { filter, limit: 80 });
      res.json(data);
    } catch (error) {
      console.error('List notifications error:', error);
      res.status(500).json({ error: 'No se pudieron cargar tus notificaciones.' });
    }
  });

  app.get('/api/notifications/unread-count', requireAuth, async (req: AuthRequest, res) => {
    try {
      const unreadCount = await getUnreadNotificationCount(req.authUser!.userId);
      res.json({ unreadCount });
    } catch (error) {
      console.error('Unread notification count error:', error);
      res.status(500).json({ error: 'No se pudo consultar el contador.' });
    }
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      const result = await markAllNotificationsRead(req.authUser!.userId);
      res.json(result);
    } catch (error) {
      console.error('Mark all notifications read error:', error);
      res.status(500).json({ error: 'No se pudieron marcar como leídas.' });
    }
  });

  app.post('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(id) || id <= 0) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const result = await markNotificationRead(id, req.authUser!.userId);
      if (!result.ok) {
        res.status(404).json({ error: 'Notificación no encontrada.' });
        return;
      }
      res.json(result);
    } catch (error) {
      console.error('Mark notification read error:', error);
      res.status(500).json({ error: 'No se pudo marcar la notificación.' });
    }
  });

  app.delete('/api/notifications/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number.parseInt(req.params.id, 10);
      if (Number.isNaN(id) || id <= 0) {
        res.status(400).json({ error: 'ID inválido.' });
        return;
      }
      const result = await deleteUserNotification(id, req.authUser!.userId);
      if (!result.ok) {
        res.status(404).json({ error: 'Notificación no encontrada.' });
        return;
      }
      res.json(result);
    } catch (error) {
      console.error('Delete notification error:', error);
      res.status(500).json({ error: 'No se pudo eliminar la notificación.' });
    }
  });

  app.delete('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const onlyRead = req.query.scope !== 'all';
      const result = await clearUserNotifications(req.authUser!.userId, onlyRead);
      res.json(result);
    } catch (error) {
      console.error('Clear notifications error:', error);
      res.status(500).json({ error: 'No se pudieron limpiar las notificaciones.' });
    }
  });

  // Vite integration in development / static serving in production
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // HTTP server + real WebSockets for Global Chat, Private Chat, Zumbido & Presence
  const httpServer = http.createServer(app);
  httpServer.requestTimeout = 0;
  httpServer.headersTimeout = 120_000;
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    wsClients.set(ws, { userId: null, username: null });
    try {
      const resolved = await resolveWebSocketUser(req.headers.cookie);
      if (resolved && ws.readyState === WebSocket.OPEN) {
        wsClients.set(ws, {
          userId: resolved.userId,
          username: resolved.username,
          hideOnlineStatus: resolved.hideOnlineStatus,
        });
        wsBroadcast('presence:update', { onlineUserIds: getOnlineUserIds() });
      } else {
        ws.send(JSON.stringify({ event: 'presence:update', data: { onlineUserIds: getOnlineUserIds() } }));
      }
    } catch {
      ws.send(JSON.stringify({ event: 'presence:update', data: { onlineUserIds: getOnlineUserIds() } }));
    }

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.type === 'auth' && typeof msg.token === 'string') {
          const verified = await resolveWebSocketUser(req.headers.cookie, msg.token);
          if (verified) {
            wsClients.set(ws, {
              userId: verified.userId,
              username: verified.username,
              hideOnlineStatus: verified.hideOnlineStatus,
            });
            wsBroadcast('presence:update', { onlineUserIds: getOnlineUserIds() });
          }
        } else if (msg?.type === 'logout') {
          wsClients.set(ws, { userId: null, username: null });
          wsBroadcast('presence:update', { onlineUserIds: getOnlineUserIds() });
        } else if (msg?.type === 'ping') {
          ws.send(JSON.stringify({ event: 'pong', data: {} }));
        }
      } catch {
        // ignore malformed ws frame
      }
    });

    ws.on('close', () => {
      const meta = wsClients.get(ws);
      wsClients.delete(ws);
      if (meta?.userId) {
        wsBroadcast('presence:update', { onlineUserIds: getOnlineUserIds() });
      }
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`RexLand server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
