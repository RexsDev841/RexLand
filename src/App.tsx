import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  FileText,
  Film,
  Globe,
  HelpCircle,
  History,
  Image as ImageIcon,
  LogOut,
  Mail,
  MessageCircle,
  MessageSquare,
  Music,
  Palette,
  Play,
  Search,
  ShieldCheck,
  Smile,
  Trophy,
  Upload,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { AboutView } from './components/AboutView';
import { AuthModal } from './components/AuthModal';
import { AvatarBox } from './components/AvatarBox';
import { BulletinsView } from './components/BulletinsView';
import { ChangelogView } from './components/ChangelogView';
import { ChannelView } from './components/ChannelView';
import { ChatView } from './components/ChatView';
import { ForumView } from './components/ForumView';
import { GroupsView } from './components/GroupsView';
import { MemeticonPicker } from './components/MemeticonPicker';
import { MemeticonText } from './components/MemeticonText';
import { ModerationView } from './components/ModerationView';
import { NotificationsView } from './components/NotificationsView';
import { RanksView } from './components/RanksView';
import { RetroAudioPlayer } from './components/RetroAudioPlayer';
import { RulesView } from './components/RulesView';
import { SafeThumbnail } from './components/SafeThumbnail';
import { StarRating } from './components/StarRating';
import { ThemeCustomizerModal } from './components/ThemeCustomizerModal';
import { UploadModal } from './components/UploadModal';
import { WatchView } from './components/WatchView';
import { apiFetch, readJsonSafe } from './lib/api';
import { formatCount, formatDuration, formatRelativeDate } from './lib/format';
import {
  CONTENT_LANGUAGES,
  NON_SPANISH_LANGUAGES,
  getLanguageLabel,
  getLanguageShortCode,
} from './lib/languages';
import { playNudgeSound, playSoftMessageChime } from './lib/nudgeAudio';
import { DEFAULT_THEME, buildThemeCssVars } from './lib/theme';
import type {
  ContentType,
  FeedMode,
  FeedVideo,
  GlobalChatMessage,
  NotificationItem,
  PrivateMessage,
  ThemeConfig,
  User,
  UserBadge,
} from './types';

type HomeSection = 'all' | ContentType | 'languages';

type ActiveRoute =
  | { view: 'home'; section: HomeSection }
  | { view: 'channels' }
  | { view: 'bulletins' }
  | { view: 'forum' }
  | { view: 'groups' }
  | { view: 'chat'; initialMode?: 'global' | 'private'; initialPeerId?: number | null }
  | { view: 'moderation' }
  | { view: 'notifications' }
  | { view: 'ranks' }
  | { view: 'about' }
  | { view: 'rules' }
  | { view: 'changelog' }
  | { view: 'watch'; videoId: number }
  | { view: 'channel'; username: string };

const CATEGORIES = [
  'Todas',
  'Hardware',
  'Programación',
  'Música',
  'Documentales',
  'Cine y Ensayo',
  'Tecnología',
  'Videojuegos',
];

const FEED_MODE_OPTIONS: { id: FeedMode; label: string }[] = [
  { id: 'discover', label: 'Portada Mixta' },
  { id: 'emerging', label: 'Creadores Pequeños' },
  { id: 'recent', label: 'Más Nuevos' },
  { id: 'popular', label: 'Populares' },
];

const SECTION_META: Record<
  HomeSection,
  { title: string; subtitle: string; ctaLabel: string; uploadType: ContentType }
> = {
  all: {
    title: 'Portada RexLand',
    subtitle:
      'Publicaciones recientes y canales nuevos junto a los más valorados por la comunidad.',
    ctaLabel: 'Publicar contenido',
    uploadType: 'video',
  },
  video: {
    title: 'Videos Largos',
    subtitle: 'Documentales, tutoriales extensos, charlas y grabaciones completas.',
    ctaLabel: 'Subir Video Largo',
    uploadType: 'video',
  },
  image: {
    title: 'Imágenes y Memes',
    subtitle: 'Capturas, memes, ilustraciones y GIFs animados subidos desde tu dispositivo.',
    ctaLabel: 'Subir Imagen o GIF',
    uploadType: 'image',
  },
  text: {
    title: 'Microblogging RexLand',
    subtitle: 'Notas rápidas, bitácoras y publicaciones cortas con Memeticones o GIF opcional.',
    ctaLabel: 'Publicar Texto',
    uploadType: 'text',
  },
  audio: {
    title: 'Pistas de Audio',
    subtitle: 'Música independiente, grabaciones, mezclas y audio para perfiles de canal.',
    ctaLabel: 'Subir Pista de Audio',
    uploadType: 'audio',
  },
  languages: {
    title: 'Otros Idiomas',
    subtitle:
      'Videos, imágenes, textos y audios publicados en inglés, portugués, francés, japonés y más idiomas.',
    ctaLabel: 'Subir en otro idioma',
    uploadType: 'video',
  },
};

const CONTENT_BADGE_LABEL: Record<ContentType, string> = {
  video: 'Video Largo',
  image: 'Imagen / GIF',
  text: 'Microblog',
  audio: 'Pista de Audio',
};

const AERO_BUBBLES = [
  { className: 'top-[8%] left-[5%] w-28 h-28', delay: '0s' },
  { className: 'top-[18%] right-[8%] w-40 h-40', delay: '1.2s' },
  { className: 'top-[46%] left-[12%] w-20 h-20', delay: '2.5s' },
  { className: 'top-[58%] right-[16%] w-32 h-32', delay: '0.7s' },
  { className: 'bottom-[14%] left-[24%] w-24 h-24', delay: '3.1s' },
  { className: 'bottom-[8%] right-[6%] w-44 h-44', delay: '1.8s' },
  { className: 'top-[32%] left-[55%] w-16 h-16', delay: '4.0s' },
];

export default function App() {
  const [route, setRoute] = useState<ActiveRoute>(() => {
    const params = new URLSearchParams(window.location.search);
    const vParam = params.get('v');
    if (vParam) {
      const id = Number.parseInt(vParam, 10);
      if (!Number.isNaN(id) && id > 0) {
        return { view: 'watch', videoId: id };
      }
    }
    return { view: 'home', section: 'all' };
  });

  // Persistent HttpOnly cookie-backed user state restored via /api/auth/me
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [myBadges, setMyBadges] = useState<UserBadge[]>([]);

  // Real-time WebSocket state (Global Chat, Private Chat, Zumbido, Notifications, Online Presence)
  const wsRef = useRef<WebSocket | null>(null);
  const [onlineUserIds, setOnlineUserIds] = useState<number[]>([]);
  const [latestGlobalMessage, setLatestGlobalMessage] = useState<GlobalChatMessage | null>(null);
  const [latestPrivateMessage, setLatestPrivateMessage] = useState<PrivateMessage | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [latestNotification, setLatestNotification] = useState<{
    notification: NotificationItem;
    unreadCount: number;
  } | null>(null);
  const [nudgeShakeActive, setNudgeShakeActive] = useState(false);
  const [nudgeBanner, setNudgeBanner] = useState<{ fromUserId?: number; text: string } | null>(null);

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authInitialTab, setAuthInitialTab] = useState<'login' | 'register'>('login');
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadInitialType, setUploadInitialType] = useState<ContentType>('video');

  const [uiTheme, setUiTheme] = useState<ThemeConfig>(() => {
    try {
      const saved = localStorage.getItem('rexland_ui_theme');
      if (saved) {
        return { ...DEFAULT_THEME, ...JSON.parse(saved) };
      }
    } catch {
      // ignore invalid stored preference
    }
    return DEFAULT_THEME;
  });
  const [showCustomizerModal, setShowCustomizerModal] = useState(false);
  const [customizerTab, setCustomizerTab] = useState<'ui' | 'channel'>('ui');

  const handleApplyUiTheme = (nextTheme: ThemeConfig) => {
    setUiTheme(nextTheme);
    try {
      localStorage.setItem('rexland_ui_theme', JSON.stringify(nextTheme));
    } catch {
      // ignore storage quota errors
    }
  };

  const [videos, setVideos] = useState<FeedVideo[]>([]);
  const [channels, setChannels] = useState<User[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);

  const [feedMode, setFeedMode] = useState<FeedMode>('discover');
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  const [selectedLanguage, setSelectedLanguage] = useState<string>('all');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');

  // Inline Microblog composer state
  const microblogFileRef = useRef<HTMLInputElement>(null);
  const microBodyRef = useRef<HTMLTextAreaElement>(null);
  const [microTitle, setMicroTitle] = useState('');
  const [microBody, setMicroBody] = useState('');
  const [showMicroMemes, setShowMicroMemes] = useState(false);
  const [microTags, setMicroTags] = useState('');
  const [microLanguage, setMicroLanguage] = useState('es');
  const [microFile, setMicroFile] = useState<File | null>(null);
  const [microPreview, setMicroPreview] = useState<string | null>(null);
  const [microPosting, setMicroPosting] = useState(false);
  const [microError, setMicroError] = useState<string | null>(null);

  const activeSection: HomeSection = route.view === 'home' ? route.section : 'all';

  const loadFeed = useCallback(async () => {
    setLoadingFeed(true);
    setFeedError(null);
    try {
      const params = new URLSearchParams();
      params.set('mode', feedMode);
      if (activeSection === 'languages') {
        params.set('type', 'all');
        const effectiveLang =
          selectedLanguage === 'all' || selectedLanguage === 'es' ? 'non-es' : selectedLanguage;
        params.set('language', effectiveLang);
      } else {
        params.set('type', activeSection);
        if (selectedLanguage !== 'all') {
          params.set('language', selectedLanguage);
        }
      }
      if (selectedCategory !== 'Todas') params.set('category', selectedCategory);
      if (activeTag) params.set('tag', activeTag);
      if (submittedSearch.trim()) params.set('q', submittedSearch.trim());

      const res = await apiFetch(`/api/videos?${params.toString()}`);
      const data = await readJsonSafe<{ videos?: FeedVideo[]; error?: string }>(res);
      if (!res.ok) throw new Error(data.error || 'Error al cargar la portada.');
      setVideos(data.videos || []);
    } catch (err) {
      setFeedError(err instanceof Error ? err.message : 'No se pudo cargar RexLand.');
    } finally {
      setLoadingFeed(false);
    }
  }, [feedMode, activeSection, selectedCategory, selectedLanguage, activeTag, submittedSearch, currentUser?.id]);

  useEffect(() => {
    if (route.view === 'home') {
      loadFeed();
    }
  }, [loadFeed, route.view]);

  useEffect(() => {
    if (route.view === 'channels') {
      apiFetch('/api/channels')
        .then(async (r) => {
          const data = await readJsonSafe<{ channels?: User[] }>(r);
          if (r.ok) setChannels(data.channels || []);
        })
        .catch(() => {});
    }
  }, [route.view]);

  useEffect(() => {
    return () => {
      if (microPreview) URL.revokeObjectURL(microPreview);
    };
  }, [microPreview]);

  const refreshCurrentUser = useCallback(async () => {
    try {
      const res = await apiFetch('/api/auth/me');
      if (res.ok) {
        const data = await readJsonSafe<{ user?: User | null; badges?: UserBadge[] }>(res);
        setCurrentUser(data.user || null);
        setMyBadges(Array.isArray(data.badges) ? data.badges : []);
        if (data.user) {
          const countRes = await apiFetch('/api/notifications/unread-count');
          if (countRes.ok) {
            const countData = await readJsonSafe<{ unreadCount?: number }>(countRes);
            if (typeof countData.unreadCount === 'number') {
              setUnreadNotifications(countData.unreadCount);
            }
          }
        } else {
          setUnreadNotifications(0);
          setLatestNotification(null);
        }
      }
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    refreshCurrentUser();
  }, [refreshCurrentUser]);

  const triggerNudgeEffect = useCallback((text: string, fromUserId?: number) => {
    setNudgeShakeActive(false);
    requestAnimationFrame(() => setNudgeShakeActive(true));
    setNudgeBanner({ text, fromUserId });
    setTimeout(() => setNudgeShakeActive(false), 750);
  }, []);

  // Persistent WebSocket connection for Real-Time Chat, Zumbido, Notifications, and Online Presence
  useEffect(() => {
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const sock = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = sock;

      sock.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data);
          window.dispatchEvent(new CustomEvent('rex:event', { detail: parsed }));
          if (parsed.event === 'presence:update' && Array.isArray(parsed.data?.onlineUserIds)) {
            setOnlineUserIds(parsed.data.onlineUserIds);
          } else if (parsed.event === 'global_chat:message' && parsed.data?.message) {
            setLatestGlobalMessage(parsed.data.message);
          } else if (parsed.event === 'private_chat:message' && parsed.data?.message) {
            setLatestPrivateMessage(parsed.data.message);
            if (
              currentUser &&
              parsed.data.message.senderId !== currentUser.id &&
              !parsed.data.message.isNudge
            ) {
              playSoftMessageChime();
            }
          } else if (parsed.event === 'private_chat:nudge' && parsed.data) {
            playNudgeSound();
            triggerNudgeEffect(
              `¡${parsed.data.fromDisplayName || 'Un usuario'} te envió un Zumbido!`,
              parsed.data.fromUserId,
            );
          } else if (parsed.event === 'notification:new' && parsed.data?.notification) {
            setLatestNotification(parsed.data);
            if (typeof parsed.data.unreadCount === 'number') {
              setUnreadNotifications(parsed.data.unreadCount);
            } else {
              setUnreadNotifications((c) => c + 1);
            }
            if (
              parsed.data.notification.type !== 'nudge' &&
              parsed.data.notification.type !== 'private_message'
            ) {
              playSoftMessageChime();
            }
          }
        } catch {
          // ignore malformed ws frame
        }
      };

      sock.onclose = () => {
        if (!closed) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [currentUser?.id, currentUser?.hideOnlineStatus, triggerNudgeEffect]);

  // Real-time listener via unified WebSocket bus for live 1-5 star ratings and newly published posts
  useEffect(() => {
    const onRexEvent = (evt: Event) => {
      const detail = (evt as CustomEvent<{ event?: string; data?: Record<string, unknown> }>).detail;
      if (!detail?.event) return;
      if (detail.event === 'post:rated' && detail.data) {
        const postId = Number(detail.data.postId);
        const ratingSum = Number(detail.data.ratingSum);
        const ratingCount = Number(detail.data.ratingCount);
        if (Number.isFinite(postId) && Number.isFinite(ratingSum) && Number.isFinite(ratingCount)) {
          setVideos((prev) =>
            prev.map((v) => (v.id === postId ? { ...v, ratingSum, ratingCount } : v)),
          );
        }
      } else if (detail.event === 'post:created' || detail.event === 'moderation:updated') {
        if (route.view === 'home') {
          loadFeed();
        }
      }
    };

    window.addEventListener('rex:event', onRexEvent);
    return () => {
      window.removeEventListener('rex:event', onRexEvent);
    };
  }, [route.view, loadFeed]);

  const navigateRoute = (next: ActiveRoute) => {
    window.history.replaceState({}, '', '/');
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openWatch = (videoId: number) => {
    window.history.replaceState({}, '', `/?v=${videoId}`);
    setRoute({ view: 'watch', videoId });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openChannel = (username: string) => {
    navigateRoute({ view: 'channel', username });
  };

  const openSection = (section: HomeSection, mode?: FeedMode) => {
    if (mode) setFeedMode(mode);
    if (section === 'languages') {
      setSelectedLanguage((prev) => (prev === 'all' || prev === 'es' ? 'non-es' : prev));
    } else if (activeSection === 'languages') {
      setSelectedLanguage('all');
    }
    navigateRoute({ view: 'home', section });
  };

  const handleOpenUpload = (type: ContentType = 'video') => {
    if (!currentUser) {
      setAuthInitialTab('login');
      setShowAuthModal(true);
      return;
    }
    setUploadInitialType(type);
    setShowUploadModal(true);
  };

  const handleSelectTag = (tag: string) => {
    setActiveTag(tag);
    setSelectedCategory('Todas');
    setFeedMode('discover');
    openSection('all', 'discover');
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittedSearch(searchInput);
    if (route.view !== 'home') {
      openSection('all');
    }
  };

  const handleRateCard = async (postId: number, stars: number) => {
    if (!currentUser) {
      setAuthInitialTab('login');
      setShowAuthModal(true);
      return;
    }
    try {
      const res = await apiFetch(`/api/videos/${postId}/rate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stars }),
      });
      const data = await readJsonSafe<{
        ratingSum?: number;
        ratingCount?: number;
        userRating?: number;
        error?: string;
      }>(res);
      if (!res.ok) {
        setFeedError(data.error || 'No se pudo guardar la calificación.');
        return;
      }
      setVideos((prev) =>
        prev.map((v) =>
          v.id === postId
            ? {
                ...v,
                ratingSum: data.ratingSum ?? v.ratingSum,
                ratingCount: data.ratingCount ?? v.ratingCount,
                userRating: data.userRating ?? stars,
              }
            : v,
        ),
      );
    } catch {
      setFeedError('Error de conexión al guardar la calificación.');
    }
  };

  const handleInsertMicroMeme = (code: string) => {
    const tokenText = `[meme:${code}]`;
    const el = microBodyRef.current;
    if (!el) {
      setMicroBody((prev) => (prev ? `${prev} ${tokenText} ` : `${tokenText} `));
      return;
    }
    const start = el.selectionStart ?? microBody.length;
    const end = el.selectionEnd ?? microBody.length;
    const before = microBody.slice(0, start);
    const after = microBody.slice(end);
    const padLeft = before && !before.endsWith(' ') ? ' ' : '';
    const padRight = after && !after.startsWith(' ') ? ' ' : ' ';
    const nextVal = `${before}${padLeft}${tokenText}${padRight}${after}`;
    setMicroBody(nextVal);
    requestAnimationFrame(() => {
      el.focus();
      const cursorPos = before.length + padLeft.length + tokenText.length + padRight.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const handleMicroblogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      setAuthInitialTab('login');
      setShowAuthModal(true);
      return;
    }
    if (microTitle.trim().length < 2 || microBody.trim().length < 3) {
      setMicroError('Escribe un título breve y el texto de tu publicación.');
      return;
    }

    setMicroPosting(true);
    setMicroError(null);
    try {
      const fd = new FormData();
      fd.append('contentType', 'text');
      fd.append('title', microTitle.trim());
      fd.append('description', microBody.trim());
      fd.append('category', selectedCategory !== 'Todas' ? selectedCategory : 'Tecnología');
      fd.append('language', microLanguage);
      fd.append('tags', microTags);
      if (microFile) {
        fd.append('image', microFile);
      }

      const res = await apiFetch('/api/videos', {
        method: 'POST',
        body: fd,
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setMicroError(data.error || 'No se pudo publicar el texto.');
        return;
      }

      setMicroTitle('');
      setMicroBody('');
      setShowMicroMemes(false);
      setMicroTags('');
      setMicroFile(null);
      setMicroPreview(null);
      if (microblogFileRef.current) microblogFileRef.current.value = '';
      loadFeed();
      refreshCurrentUser();
    } catch {
      setMicroError('Error de conexión al publicar.');
    } finally {
      setMicroPosting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore network error
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'logout' }));
    }
    setCurrentUser(null);
    setMyBadges([]);
    setUnreadNotifications(0);
    setLatestNotification(null);
  };

  const sectionInfo = SECTION_META[activeSection];

  const spotlightVideo =
    route.view === 'home' &&
    activeSection === 'all' &&
    feedMode === 'discover' &&
    selectedCategory === 'Todas' &&
    !activeTag &&
    !submittedSearch &&
    videos.length > 0
      ? videos[0]
      : null;

  const gridVideos = spotlightVideo ? videos.slice(1) : videos;
  const isAero = uiTheme.bgPattern === 'aero-bubbles';
  const isPaintLite = uiTheme.bgPattern === 'paint-lite';

  return (
    <div
      style={buildThemeCssVars(uiTheme)}
      className={`relative min-h-screen flex flex-col overflow-x-hidden ${
        isPaintLite ? 'rex-paint-active' : 'transition-colors duration-200'
      } ${isAero ? 'rex-aero-active' : ''} ${nudgeShakeActive ? 'rex-nudge-active' : ''}`}
    >
      {/* Frutiger Aero Floating Bubbles Background Layer */}
      {isAero && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
          {AERO_BUBBLES.map((bubble, idx) => (
            <div
              key={idx}
              style={{ animationDelay: bubble.delay }}
              className={`rex-aero-bubble absolute ${bubble.className}`}
            />
          ))}
        </div>
      )}

      {/* Incoming Zumbido Global Alert Banner */}
      {nudgeBanner && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm p-3.5 bg-[#292208] border-2 border-[#eab308] text-[#fef08a] rounded-[3px] rex-bevel flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold">
            <Zap className="w-4 h-4 fill-current text-[#facc15] shrink-0" />
            <span>{nudgeBanner.text}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {nudgeBanner.fromUserId && (
              <button
                type="button"
                onClick={() => {
                  const uid = nudgeBanner.fromUserId;
                  setNudgeBanner(null);
                  navigateRoute({ view: 'chat', initialMode: 'private', initialPeerId: uid });
                }}
                className="px-2 py-1 text-[11px] font-bold bg-[#eab308] text-[#1a1402] rounded-[2px] cursor-pointer"
              >
                Abrir chat
              </button>
            )}
            <button
              type="button"
              onClick={() => setNudgeBanner(null)}
              aria-label="Cerrar alerta"
              className="p-1 opacity-80 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Classic 2008-2010 / Cuánto Cabrón / Aero Navigation Bar */}
      <header className="sticky top-0 z-40 rex-themed-header">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {/* Zone 1: User-Provided RexLand Logo */}
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('Todas');
              setSelectedLanguage('all');
              setActiveTag(null);
              setSearchInput('');
              setSubmittedSearch('');
              openSection('all', 'discover');
            }}
            aria-label="Inicio de RexLand"
            className="flex items-center whitespace-nowrap shrink-0 cursor-pointer group"
          >
            <img
              src="/assets/aistudio/Polish_20261212_151718367_c8793e22.jpg"
              alt="RexLand"
              className="h-9 w-auto rounded-[3px] bg-white px-1.5 py-0.5 border border-black/25 object-contain group-hover:brightness-105 transition-all"
            />
          </button>

          {/* Zone 2: Primary Top-Bar Links */}
          <nav className="hidden md:flex items-center gap-5 text-sm font-medium">
            <button
              type="button"
              onClick={() => openSection('all', 'discover')}
              style={
                route.view === 'home'
                  ? { color: 'var(--rex-accent)', textDecorationColor: 'var(--rex-accent)' }
                  : undefined
              }
              className={`whitespace-nowrap shrink-0 hover:opacity-100 transition-colors cursor-pointer ${
                route.view === 'home'
                  ? 'underline underline-offset-8 decoration-2 font-bold'
                  : 'opacity-85'
              }`}
            >
              Portada
            </button>

            <button
              type="button"
              onClick={() => navigateRoute({ view: 'forum' })}
              style={
                route.view === 'forum'
                  ? { color: 'var(--rex-accent)', textDecorationColor: 'var(--rex-accent)' }
                  : undefined
              }
              className={`whitespace-nowrap shrink-0 hover:opacity-100 transition-colors cursor-pointer ${
                route.view === 'forum'
                  ? 'underline underline-offset-8 decoration-2 font-bold'
                  : 'opacity-85'
              }`}
            >
              Foro
            </button>

            <button
              type="button"
              onClick={() => navigateRoute({ view: 'groups' })}
              style={
                route.view === 'groups'
                  ? { color: 'var(--rex-accent)', textDecorationColor: 'var(--rex-accent)' }
                  : undefined
              }
              className={`whitespace-nowrap shrink-0 hover:opacity-100 transition-colors cursor-pointer ${
                route.view === 'groups'
                  ? 'underline underline-offset-8 decoration-2 font-bold'
                  : 'opacity-85'
              }`}
            >
              Grupos
            </button>

            <button
              type="button"
              onClick={() => navigateRoute({ view: 'chat', initialMode: 'global' })}
              style={
                route.view === 'chat'
                  ? { color: 'var(--rex-accent)', textDecorationColor: 'var(--rex-accent)' }
                  : undefined
              }
              className={`whitespace-nowrap shrink-0 hover:opacity-100 transition-colors cursor-pointer ${
                route.view === 'chat'
                  ? 'underline underline-offset-8 decoration-2 font-bold'
                  : 'opacity-85'
              }`}
            >
              Chat
            </button>

            <button
              type="button"
              onClick={() => navigateRoute({ view: 'moderation' })}
              style={
                route.view === 'moderation'
                  ? { color: 'var(--rex-accent)', textDecorationColor: 'var(--rex-accent)' }
                  : undefined
              }
              className={`whitespace-nowrap shrink-0 hover:opacity-100 transition-colors cursor-pointer ${
                route.view === 'moderation'
                  ? 'underline underline-offset-8 decoration-2 font-bold'
                  : 'opacity-85'
              }`}
            >
              Moderación
            </button>
          </nav>

          {/* Zone 3: Rankings + Notifications Bell + Personalization & Account Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigateRoute({ view: 'ranks' })}
              title="Mejores Videos del Mes, Ranking Memedroid y Medallas"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono-nums border rex-dark-btn rex-themed-border whitespace-nowrap shrink-0 cursor-pointer hover:opacity-90"
            >
              <Trophy className="w-3.5 h-3.5 rex-accent-text" />
              <span>
                {currentUser ? `Nv.${currentUser.level} · ${currentUser.points} pts` : 'Rankings'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigateRoute({ view: 'notifications' })}
              title="Centro de Notificaciones"
              aria-label="Centro de Notificaciones"
              className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border rex-themed-border whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'notifications' ? 'rex-accent-fill font-bold' : 'rex-dark-btn'
              }`}
            >
              <Bell className={`w-3.5 h-3.5 ${route.view === 'notifications' ? '' : 'rex-accent-text'}`} />
              <span className="hidden lg:inline">Alertas</span>
              {currentUser && unreadNotifications > 0 && (
                <span className="px-1.5 py-0.2 text-[10px] font-mono-nums font-bold bg-[#dc2626] text-white rounded-[2px]">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setCustomizerTab(currentUser ? 'channel' : 'ui');
                setShowCustomizerModal(true);
              }}
              title="Personalización visual, privacidad y seguridad"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border rex-dark-btn rex-themed-border whitespace-nowrap shrink-0 cursor-pointer hover:opacity-90"
            >
              <Palette className="w-3.5 h-3.5 rex-accent-text" />
              <span className="hidden sm:inline">Personalizar</span>
            </button>

            {currentUser ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openChannel(currentUser.username)}
                  className="inline-flex items-center gap-2 px-2.5 py-1 text-xs font-semibold rex-dark-btn rex-themed-border whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <AvatarBox
                    displayName={currentUser.displayName}
                    avatarColor={currentUser.avatarColor}
                    avatarUrl={currentUser.avatarUrl}
                    countryCode={currentUser.countryCode}
                    roundedFull
                    sizeClass="w-5 h-5"
                    textClass="text-[9px]"
                    badgeSize={10}
                  />
                  <span className="max-w-[100px] truncate">{currentUser.displayName}</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Cerrar sesión"
                  aria-label="Cerrar sesión"
                  className="p-1.5 opacity-85 hover:opacity-100 rex-dark-btn rex-themed-border cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthInitialTab('login');
                  setShowAuthModal(true);
                }}
                className="px-4 py-1.5 text-xs font-bold border border-white/25 rex-green-btn rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Iniciar sesión
              </button>
            )}
          </div>
        </div>

        {/* Secondary Content-Type & Community Sub-Bar */}
        <div className="border-t rex-divider rex-themed-subbar">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-1.5 flex items-center gap-2 overflow-x-auto text-xs">
            <button
              type="button"
              onClick={() => openSection('all', 'discover')}
              className={`px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'home' && route.section === 'all'
                  ? 'rex-accent-fill font-bold'
                  : 'opacity-85 hover:opacity-100'
              }`}
            >
              Últimos / Mixto
            </button>
            <button
              type="button"
              onClick={() => openSection('video')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'home' && route.section === 'video'
                  ? 'rex-accent-fill font-bold'
                  : 'opacity-85 hover:opacity-100'
              }`}
            >
              <Film className="w-3 h-3" />
              <span>Videos Largos</span>
            </button>
            <button
              type="button"
              onClick={() => openSection('image')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'home' && route.section === 'image'
                  ? 'rex-accent-fill font-bold'
                  : 'opacity-85 hover:opacity-100'
              }`}
            >
              <ImageIcon className="w-3 h-3" />
              <span>Imágenes/Memes</span>
            </button>
            <button
              type="button"
              onClick={() => openSection('text')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'home' && route.section === 'text'
                  ? 'rex-accent-fill font-bold'
                  : 'opacity-85 hover:opacity-100'
              }`}
            >
              <FileText className="w-3 h-3" />
              <span>Microblog</span>
            </button>
            <button
              type="button"
              onClick={() => openSection('audio')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'home' && route.section === 'audio'
                  ? 'rex-accent-fill font-bold'
                  : 'opacity-85 hover:opacity-100'
              }`}
            >
              <Music className="w-3 h-3" />
              <span>Pistas de Audio</span>
            </button>
            <button
              type="button"
              onClick={() => openSection('languages')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'home' && route.section === 'languages'
                  ? 'rex-accent-fill font-bold'
                  : 'opacity-85 hover:opacity-100'
              }`}
            >
              <Globe className="w-3 h-3" />
              <span>Otros Idiomas</span>
            </button>
            <button
              type="button"
              onClick={() => navigateRoute({ view: 'channels' })}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'channels'
                  ? 'rex-accent-fill font-bold'
                  : 'opacity-85 hover:opacity-100'
              }`}
            >
              <Users className="w-3 h-3" />
              <span>Creadores</span>
            </button>
            <button
              type="button"
              onClick={() => navigateRoute({ view: 'bulletins' })}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'bulletins'
                  ? 'rex-accent-fill font-bold'
                  : 'opacity-85 hover:opacity-100'
              }`}
            >
              <Mail className="w-3 h-3" />
              <span>Boletines</span>
            </button>
            <button
              type="button"
              onClick={() => navigateRoute({ view: 'forum' })}
              className={`md:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'forum' ? 'rex-accent-fill font-bold' : 'opacity-85 hover:opacity-100'
              }`}
            >
              <MessageSquare className="w-3 h-3" />
              <span>Foro</span>
            </button>
            <button
              type="button"
              onClick={() => navigateRoute({ view: 'groups' })}
              className={`md:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'groups' ? 'rex-accent-fill font-bold' : 'opacity-85 hover:opacity-100'
              }`}
            >
              <Users className="w-3 h-3" />
              <span>Grupos</span>
            </button>
            <button
              type="button"
              onClick={() => navigateRoute({ view: 'chat', initialMode: 'global' })}
              className={`md:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'chat' ? 'rex-accent-fill font-bold' : 'opacity-85 hover:opacity-100'
              }`}
            >
              <MessageCircle className="w-3 h-3" />
              <span>Chat</span>
            </button>
            <button
              type="button"
              onClick={() => navigateRoute({ view: 'moderation' })}
              className={`md:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'moderation' ? 'rex-accent-fill font-bold' : 'opacity-85 hover:opacity-100'
              }`}
            >
              <ShieldCheck className="w-3 h-3" />
              <span>Moderación</span>
            </button>
            <button
              type="button"
              onClick={() => navigateRoute({ view: 'ranks' })}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'ranks' ? 'rex-accent-fill font-bold' : 'opacity-85 hover:opacity-100'
              }`}
            >
              <Award className="w-3 h-3" />
              <span>Top Mes & Rankings</span>
            </button>
            <button
              type="button"
              onClick={() => navigateRoute({ view: 'notifications' })}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'notifications'
                  ? 'rex-accent-fill font-bold'
                  : 'opacity-85 hover:opacity-100'
              }`}
            >
              <Bell className="w-3 h-3" />
              <span>
                Notificaciones{currentUser && unreadNotifications > 0 ? ` (${unreadNotifications})` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigateRoute({ view: 'about' })}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'about' ? 'rex-accent-fill font-bold' : 'opacity-85 hover:opacity-100'
              }`}
            >
              <HelpCircle className="w-3 h-3" />
              <span>¿De qué trata?</span>
            </button>
            <button
              type="button"
              onClick={() => navigateRoute({ view: 'rules' })}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'rules' ? 'rex-accent-fill font-bold' : 'opacity-85 hover:opacity-100'
              }`}
            >
              <BookOpen className="w-3 h-3" />
              <span>Reglas</span>
            </button>
            <button
              type="button"
              onClick={() => navigateRoute({ view: 'changelog' })}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer ${
                route.view === 'changelog' ? 'rex-accent-fill font-bold' : 'opacity-85 hover:opacity-100'
              }`}
            >
              <History className="w-3 h-3" />
              <span>Changelog</span>
            </button>
          </div>
        </div>
      </header>

      {/* Sub-header Search, Section Publish Action & Category Deck */}
      {(route.view === 'home' || route.view === 'channels') && (
        <div className="relative z-10 rex-themed-header">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-3 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <form onSubmit={handleSearchSubmit} className="flex flex-1 max-w-2xl">
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Buscar videos, memes, textos, pistas de audio o canales..."
                  className="flex-1 min-w-0 px-3 py-1.5 rex-input rounded-r-none text-sm focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-4 py-1.5 rex-dark-btn rex-themed-border border-l-0 rounded-l-none text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Search className="w-3.5 h-3.5 rex-accent-text" />
                  <span>Buscar</span>
                </button>
              </form>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setCustomizerTab('ui');
                    setShowCustomizerModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rex-dark-btn rex-themed-border cursor-pointer whitespace-nowrap"
                >
                  <Palette className="w-3.5 h-3.5 rex-accent-text" />
                  <span>Tema Visual</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenUpload(sectionInfo.uploadType)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold border border-white/25 rex-green-btn rounded-[2px] cursor-pointer whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{sectionInfo.ctaLabel}</span>
                </button>
              </div>
            </div>

            {route.view === 'home' && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    style={
                      selectedCategory === cat
                        ? {
                            borderColor: 'var(--rex-accent)',
                            color: 'var(--rex-accent)',
                          }
                        : undefined
                    }
                    className={`px-3 py-1 text-xs font-medium rex-themed-border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      selectedCategory === cat
                        ? 'rex-subpanel font-bold'
                        : 'opacity-80 hover:opacity-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="relative z-10 flex-1">
        {route.view === 'watch' && (
          <WatchView
            videoId={route.videoId}
            currentUser={currentUser}
            onRequireAuth={() => {
              setAuthInitialTab('login');
              setShowAuthModal(true);
            }}
            onSelectVideo={openWatch}
            onSelectChannel={openChannel}
            onSelectTag={handleSelectTag}
            onBackHome={() => openSection('all')}
          />
        )}

        {route.view === 'channel' && (
          <ChannelView
            username={route.username}
            currentUser={currentUser}
            onRequireAuth={() => {
              setAuthInitialTab('login');
              setShowAuthModal(true);
            }}
            onOpenCustomizer={() => {
              setCustomizerTab('channel');
              setShowCustomizerModal(true);
            }}
            onOpenPrivateChat={(peerUserId) => {
              navigateRoute({ view: 'chat', initialMode: 'private', initialPeerId: peerUserId });
            }}
            onSelectVideo={openWatch}
            onBackHome={() => openSection('all')}
          />
        )}

        {route.view === 'bulletins' && (
          <BulletinsView
            currentUser={currentUser}
            onRequireAuth={() => {
              setAuthInitialTab('login');
              setShowAuthModal(true);
            }}
            onSelectChannel={openChannel}
            onSelectVideo={openWatch}
          />
        )}

        {route.view === 'forum' && (
          <ForumView
            currentUser={currentUser}
            onRequireAuth={() => {
              setAuthInitialTab('login');
              setShowAuthModal(true);
            }}
            onSelectChannel={openChannel}
            onRefreshUser={refreshCurrentUser}
          />
        )}

        {route.view === 'groups' && (
          <GroupsView
            currentUser={currentUser}
            onRequireAuth={() => {
              setAuthInitialTab('login');
              setShowAuthModal(true);
            }}
            onSelectChannel={openChannel}
            onSelectVideo={openWatch}
            onRefreshUser={refreshCurrentUser}
          />
        )}

        {route.view === 'chat' && (
          <ChatView
            currentUser={currentUser}
            initialMode={route.initialMode || 'global'}
            initialPeerId={route.initialPeerId ?? null}
            onlineUserIds={onlineUserIds}
            latestGlobalMessage={latestGlobalMessage}
            latestPrivateMessage={latestPrivateMessage}
            onRequireAuth={() => {
              setAuthInitialTab('login');
              setShowAuthModal(true);
            }}
            onSelectChannel={openChannel}
            onTriggerLocalNudgeShake={(txt) => triggerNudgeEffect(txt)}
            onRefreshUser={refreshCurrentUser}
          />
        )}

        {route.view === 'moderation' && (
          <ModerationView
            currentUser={currentUser}
            onRequireAuth={() => {
              setAuthInitialTab('login');
              setShowAuthModal(true);
            }}
            onSelectVideo={openWatch}
            onSelectChannel={openChannel}
            onRefreshUser={refreshCurrentUser}
          />
        )}

        {route.view === 'notifications' && (
          <NotificationsView
            currentUser={currentUser}
            unreadCount={unreadNotifications}
            latestNotification={latestNotification}
            onUnreadCountChange={setUnreadNotifications}
            onRequireAuth={() => {
              setAuthInitialTab('login');
              setShowAuthModal(true);
            }}
            onNavigateFromNotification={(item) => {
              if (item.linkType === 'video' && item.linkId) {
                openWatch(item.linkId);
              } else if (item.linkType === 'channel' && item.linkSlug) {
                openChannel(item.linkSlug);
              } else if (item.linkType === 'chat') {
                navigateRoute({
                  view: 'chat',
                  initialMode: 'private',
                  initialPeerId: item.linkId ?? null,
                });
              } else if (item.linkType === 'forum') {
                navigateRoute({ view: 'forum' });
              } else if (item.linkType === 'group') {
                navigateRoute({ view: 'groups' });
              } else if (item.linkType === 'bulletins') {
                navigateRoute({ view: 'bulletins' });
              } else if (item.linkType === 'ranks') {
                navigateRoute({ view: 'ranks' });
              } else if (item.linkType === 'moderation') {
                navigateRoute({ view: 'moderation' });
              } else {
                openSection('all');
              }
            }}
            onBackHome={() => openSection('all')}
          />
        )}

        {route.view === 'ranks' && (
          <RanksView
            currentUser={currentUser}
            myBadges={myBadges}
            onSelectChannel={openChannel}
            onSelectVideo={openWatch}
          />
        )}

        {route.view === 'about' && (
          <AboutView
            onBackHome={() => openSection('all')}
            onOpenRegister={() => {
              setAuthInitialTab('register');
              setShowAuthModal(true);
            }}
            onOpenUpload={() => handleOpenUpload('video')}
            onOpenCustomizer={() => {
              setCustomizerTab('ui');
              setShowCustomizerModal(true);
            }}
          />
        )}

        {route.view === 'rules' && (
          <RulesView
            onBackHome={() => openSection('all')}
            onOpenModeration={() => navigateRoute({ view: 'moderation' })}
          />
        )}

        {route.view === 'changelog' && (
          <ChangelogView onBackHome={() => openSection('all')} />
        )}

        {route.view === 'channels' && (
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b rex-divider pb-3">
              <div>
                <h1 className="text-xl font-bold">Directorio de Creadores</h1>
                <p className="text-xs opacity-75">
                  Canales registrados en RexLand ordenados para dar visibilidad a creadores nuevos.
                </p>
              </div>
              <span className="text-xs font-mono-nums rex-accent-text">
                {channels.length} canales registrados
              </span>
            </div>

            {channels.length === 0 ? (
              <div className="p-10 rex-themed-surface rex-bevel text-center space-y-3">
                <Users className="w-8 h-8 rex-accent-text mx-auto" />
                <h2 className="text-base font-bold">Aún no hay canales registrados</h2>
                <p className="text-xs opacity-75 max-w-md mx-auto">
                  Crea una cuenta para estrenar el primer canal personalizado en RexLand.
                </p>
                {!currentUser && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthInitialTab('register');
                      setShowAuthModal(true);
                    }}
                    className="px-4 py-2 text-xs font-bold rex-green-btn rounded-[2px] cursor-pointer"
                  >
                    Crear mi canal
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {channels.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => openChannel(ch.username)}
                    className="text-left p-4 rex-themed-surface rex-bevel flex items-start gap-3.5 group cursor-pointer transition-transform hover:-translate-y-0.5"
                  >
                    <AvatarBox
                      displayName={ch.displayName}
                      avatarColor={ch.avatarColor}
                      avatarUrl={ch.avatarUrl}
                      countryCode={ch.countryCode}
                      roundedFull
                      sizeClass="w-12 h-12"
                      textClass="text-sm"
                      badgeSize={15}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-sm font-bold group-hover:opacity-80 truncate">
                        {ch.displayName}
                      </div>
                      <div className="text-xs font-mono-nums opacity-70">
                        @{ch.username} · {formatCount(ch.subscriberCount)} subs · Nv.{ch.level}
                      </div>
                      <p className="text-xs opacity-80 line-clamp-2 pt-0.5">
                        {ch.bio || 'Canal en RexLand.'}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {route.view === 'home' && (
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 space-y-6">
            {/* Section Title & Discovery Mode Switch */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rex-themed-surface px-4 py-3 rex-bevel">
              <div className="space-y-0.5">
                <h1 className="text-base font-bold">{sectionInfo.title}</h1>
                <p className="text-xs opacity-75">{sectionInfo.subtitle}</p>
              </div>

              <div className="flex items-center gap-1 p-0.5 rex-subpanel rex-themed-border overflow-x-auto shrink-0">
                {FEED_MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFeedMode(opt.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-[2px] whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      feedMode === opt.id
                        ? 'rex-accent-fill font-bold'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Dedicated Language Filter Strip inside Otros Idiomas */}
            {activeSection === 'languages' && (
              <section className="rex-themed-surface p-3.5 rex-bevel space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold rex-accent-text">
                    <Globe className="w-4 h-4" />
                    <span>Filtrar contenido publicado en otros idiomas</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenUpload('video')}
                    className="px-3 py-1 text-[11px] font-bold rex-green-btn rounded-[2px] border border-white/20 cursor-pointer"
                  >
                    + Subir en otro idioma
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedLanguage('non-es')}
                    className={`px-2.5 py-1 text-xs rounded-[2px] rex-themed-border cursor-pointer ${
                      selectedLanguage === 'non-es' || selectedLanguage === 'all'
                        ? 'rex-accent-fill font-bold'
                        : 'rex-dark-btn opacity-80 hover:opacity-100'
                    }`}
                  >
                    Todos (excepto Español)
                  </button>
                  {NON_SPANISH_LANGUAGES.map((lang) => (
                    <button
                      key={lang.code}
                      type="button"
                      onClick={() => setSelectedLanguage(lang.code)}
                      className={`px-2.5 py-1 text-xs rounded-[2px] rex-themed-border cursor-pointer ${
                        selectedLanguage === lang.code
                          ? 'rex-accent-fill font-bold'
                          : 'rex-dark-btn opacity-80 hover:opacity-100'
                      }`}
                    >
                      {lang.shortCode} · {lang.label}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Inline Microblogging Composer inside the Microblog section */}
            {activeSection === 'text' && (
              <section className="rex-themed-surface p-4 rex-bevel space-y-3">
                <div className="flex items-center justify-between border-b rex-divider pb-2">
                  <div className="flex items-center gap-2 text-xs font-bold rex-accent-text">
                    <FileText className="w-4 h-4" />
                    <span>Nueva publicación rápida de texto (con Memeticones e imagen/GIF opcional)</span>
                  </div>
                </div>

                {microError && (
                  <div className="p-2.5 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
                    {microError}
                  </div>
                )}

                <form onSubmit={handleMicroblogSubmit} className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      value={microTitle}
                      onChange={(e) => setMicroTitle(e.target.value)}
                      placeholder="Título o asunto breve..."
                      className="px-3 py-2 rex-input text-sm focus:outline-none"
                    />
                    <select
                      value={microLanguage}
                      onChange={(e) => setMicroLanguage(e.target.value)}
                      aria-label="Idioma del texto"
                      className="px-3 py-2 rex-input text-sm focus:outline-none"
                    >
                      {CONTENT_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          Idioma: {lang.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={microTags}
                      onChange={(e) => setMicroTags(e.target.value)}
                      placeholder="Etiquetas: microblog, dev, ideas"
                      className="px-3 py-2 rex-input text-sm focus:outline-none"
                    />
                  </div>
                  <textarea
                    ref={microBodyRef}
                    rows={3}
                    value={microBody}
                    onChange={(e) => setMicroBody(e.target.value)}
                    placeholder={
                      currentUser
                        ? `¿Qué estás construyendo o pensando, ${currentUser.displayName}? Puedes usar Memeticones...`
                        : 'Inicia sesión para publicar un texto con Memeticones o GIF...'
                    }
                    className="w-full px-3 py-2 rex-input text-sm focus:outline-none resize-none"
                  />

                  {showMicroMemes && (
                    <MemeticonPicker
                      onSelect={(m) => handleInsertMicroMeme(m.code)}
                      onClose={() => setShowMicroMemes(false)}
                    />
                  )}

                  {microPreview && (
                    <div className="relative inline-block rex-themed-border bg-black rounded-[2px] overflow-hidden">
                      <img
                        src={microPreview}
                        alt="Vista previa adjunta"
                        className="max-h-40 w-auto object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setMicroFile(null);
                          URL.revokeObjectURL(microPreview);
                          setMicroPreview(null);
                          if (microblogFileRef.current) microblogFileRef.current.value = '';
                        }}
                        aria-label="Quitar imagen adjunta"
                        className="absolute top-1 right-1 p-1 bg-black/85 text-white border border-white/20 rounded-[2px] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={microblogFileRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null;
                          if (f) {
                            setMicroFile(f);
                            setMicroPreview(URL.createObjectURL(f));
                          }
                        }}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!currentUser) {
                            setAuthInitialTab('login');
                            setShowAuthModal(true);
                            return;
                          }
                          microblogFileRef.current?.click();
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rex-themed-border rex-dark-btn hover:opacity-100 cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5 rex-accent-text" />
                        <span>Subir Imagen / GIF</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (!currentUser) {
                            setAuthInitialTab('login');
                            setShowAuthModal(true);
                            return;
                          }
                          setShowMicroMemes((v) => !v);
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rex-themed-border cursor-pointer ${
                          showMicroMemes ? 'rex-accent-fill font-bold' : 'rex-dark-btn'
                        }`}
                      >
                        <Smile className="w-3.5 h-3.5" />
                        <span>Memeticones</span>
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={microPosting}
                      className="px-4 py-1.5 text-xs font-bold border border-white/25 rex-green-btn rounded-[2px] disabled:opacity-50 cursor-pointer"
                    >
                      {microPosting ? 'Publicando...' : 'Publicar en Microblog'}
                    </button>
                  </div>
                </form>
              </section>
            )}

            {(activeTag || submittedSearch) && (
              <div className="flex flex-wrap items-center gap-3 text-xs">
                {submittedSearch && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rex-themed-surface rex-themed-border">
                    Búsqueda: <strong className="rex-accent-text">{submittedSearch}</strong>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInput('');
                        setSubmittedSearch('');
                      }}
                      aria-label="Limpiar búsqueda"
                      className="opacity-75 hover:opacity-100 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                )}
                {activeTag && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rex-themed-surface rex-themed-border">
                    Etiqueta: <strong className="rex-accent-text font-mono-nums">#{activeTag}</strong>
                    <button
                      type="button"
                      onClick={() => setActiveTag(null)}
                      aria-label="Quitar etiqueta"
                      className="opacity-75 hover:opacity-100 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                )}
              </div>
            )}

            {feedError && (
              <div className="p-4 bg-[#2a1212] border border-[#7f1d1d] rounded-[3px] flex items-center justify-between gap-4">
                <p className="text-xs text-[#fca5a5]">{feedError}</p>
                <button
                  type="button"
                  onClick={loadFeed}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-[#7f1d1d] rounded-[2px] cursor-pointer"
                >
                  Reintentar
                </button>
              </div>
            )}

            {/* Spotlight Hero Feature (only on Portada All-Types view) */}
            {!loadingFeed && spotlightVideo && (
              <section className="grid grid-cols-1 lg:grid-cols-12 rex-themed-surface overflow-hidden rex-bevel items-stretch">
                <button
                  type="button"
                  onClick={() => openWatch(spotlightVideo.id)}
                  className="lg:col-span-7 relative aspect-video lg:aspect-auto min-h-[260px] bg-black overflow-hidden group cursor-pointer text-left"
                >
                  <SafeThumbnail
                    src={spotlightVideo.thumbnailUrl}
                    alt={spotlightVideo.title}
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                  {spotlightVideo.durationSeconds > 0 && (
                    <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 bg-black/85 border border-white/20 text-xs font-mono-nums text-[#4ade80] rounded-[2px]">
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{formatDuration(spotlightVideo.durationSeconds)}</span>
                    </span>
                  )}
                </button>

                <div className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    <div className="text-xs font-medium rex-accent-text">
                      Destacado en portada · {CONTENT_BADGE_LABEL[spotlightVideo.contentType]} ·{' '}
                      {spotlightVideo.discoveryLabel}
                      {spotlightVideo.language && spotlightVideo.language !== 'es'
                        ? ` · ${getLanguageLabel(spotlightVideo.language)}`
                        : ''}
                    </div>
                    <h2
                      onClick={() => openWatch(spotlightVideo.id)}
                      className="text-xl sm:text-2xl font-bold hover:opacity-80 leading-snug cursor-pointer"
                    >
                      {spotlightVideo.title}
                    </h2>
                    <div className="text-sm opacity-80 line-clamp-3 leading-relaxed break-words">
                      <MemeticonText text={spotlightVideo.description} />
                    </div>
                  </div>

                  <div className="space-y-3 pt-3 border-t rex-divider">
                    <StarRating
                      size="md"
                      ratingSum={spotlightVideo.ratingSum}
                      ratingCount={spotlightVideo.ratingCount}
                      userRating={spotlightVideo.userRating}
                      onRate={(stars) => handleRateCard(spotlightVideo.id, stars)}
                    />

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => openChannel(spotlightVideo.author.username)}
                        className="flex items-center gap-2 hover:opacity-80 cursor-pointer"
                      >
                        <AvatarBox
                          displayName={spotlightVideo.author.displayName}
                          avatarColor={spotlightVideo.author.avatarColor}
                          avatarUrl={spotlightVideo.author.avatarUrl}
                          countryCode={spotlightVideo.author.countryCode}
                          roundedFull
                          sizeClass="w-6 h-6"
                          textClass="text-[10px]"
                          badgeSize={11}
                        />
                        <span className="font-semibold">
                          {spotlightVideo.author.displayName}
                        </span>
                      </button>
                      <span className="font-mono-nums opacity-70">
                        {formatCount(spotlightVideo.author.subscriberCount)} subs ·{' '}
                        {formatCount(spotlightVideo.views)} visitas
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => openWatch(spotlightVideo.id)}
                        className="px-5 py-2 text-xs font-bold border border-white/25 rex-green-btn rounded-[2px] inline-flex items-center gap-2 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Abrir publicación</span>
                      </button>
                      <span className="text-xs opacity-65">
                        {formatRelativeDate(spotlightVideo.createdAt)}
                      </span>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Main Catalog / Section Grid */}
            {loadingFeed ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="rex-themed-surface overflow-hidden"
                  >
                    <div className="aspect-video rex-subpanel animate-pulse" />
                    <div className="p-3.5 space-y-2">
                      <div className="h-4 w-5/6 rex-subpanel animate-pulse rounded-[2px]" />
                      <div className="h-3 w-1/2 rex-subpanel animate-pulse rounded-[2px]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : gridVideos.length === 0 && !spotlightVideo ? (
              <div className="p-10 rex-themed-surface rex-bevel text-center space-y-3">
                <Film className="w-8 h-8 rex-accent-text mx-auto" />
                <h2 className="text-base font-bold">
                  Todavía no hay publicaciones aquí
                </h2>
                <p className="text-xs opacity-75 max-w-md mx-auto">
                  {activeTag || submittedSearch || selectedCategory !== 'Todas'
                    ? 'No hay resultados con los filtros actuales. Prueba limpiando los filtros o sube algo nuevo.'
                    : 'Este espacio está listo para estrenarse. Regístrate y sube el primer video, imagen, texto o pista de audio.'}
                </p>
                <div className="pt-1 flex items-center justify-center gap-2">
                  {(activeTag || submittedSearch || selectedCategory !== 'Todas') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategory('Todas');
                        setActiveTag(null);
                        setSearchInput('');
                        setSubmittedSearch('');
                        setFeedMode('discover');
                      }}
                      className="px-4 py-2 text-xs font-medium rex-dark-btn rex-themed-border cursor-pointer"
                    >
                      Restablecer filtros
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleOpenUpload(sectionInfo.uploadType)}
                    className="px-4 py-2 text-xs font-bold border border-white/25 rex-green-btn rounded-[2px] cursor-pointer"
                  >
                    {sectionInfo.ctaLabel}
                  </button>
                </div>
              </div>
            ) : activeSection === 'audio' ? (
              /* Dedicated Audio Tracks Section Layout with Inline Playable Decks */
              <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {gridVideos.map((item) => (
                  <article
                    key={item.id}
                    className="rex-themed-surface p-4 rex-bevel flex flex-col justify-between gap-3 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-mono-nums">
                        <span className="rex-accent-text">
                          {item.discoveryLabel || item.category}
                          {item.language && item.language !== 'es'
                            ? ` · ${getLanguageShortCode(item.language)}`
                            : ''}
                        </span>
                        <span className="opacity-65">{formatRelativeDate(item.createdAt)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openWatch(item.id)}
                        className="text-left text-base font-bold hover:opacity-80 leading-snug cursor-pointer"
                      >
                        {item.title}
                      </button>
                      {item.description && (
                        <div className="text-xs opacity-75 line-clamp-2 break-words">
                          <MemeticonText text={item.description} />
                        </div>
                      )}
                    </div>

                    <RetroAudioPlayer
                      compact
                      src={item.videoUrl}
                      coverUrl={item.thumbnailUrl}
                      title={item.title}
                      artist={item.author.displayName}
                      onFirstPlay={() => {
                        apiFetch(`/api/videos/${item.id}/view`, { method: 'POST' }).catch(() => {});
                      }}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t rex-divider">
                      <StarRating
                        size="sm"
                        ratingSum={item.ratingSum}
                        ratingCount={item.ratingCount}
                        userRating={item.userRating}
                        onRate={(stars) => handleRateCard(item.id, stars)}
                      />

                      <div className="flex items-center gap-3 text-xs">
                        <button
                          type="button"
                          onClick={() => openChannel(item.author.username)}
                          className="opacity-85 hover:opacity-100 cursor-pointer"
                        >
                          {item.author.displayName}
                        </button>
                        <button
                          type="button"
                          onClick={() => openWatch(item.id)}
                          className="rex-accent-text hover:underline font-mono-nums cursor-pointer"
                        >
                          Comentarios →
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </section>
            ) : activeSection === 'text' ? (
              /* Dedicated Microblogging Stream Layout */
              <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {gridVideos.map((item) => (
                  <article
                    key={item.id}
                    className="rex-themed-surface p-4 rex-bevel flex flex-col justify-between gap-3 transition-colors"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openChannel(item.author.username)}
                          className="flex items-center gap-2 hover:opacity-80 cursor-pointer"
                        >
                          <AvatarBox
                            displayName={item.author.displayName}
                            avatarColor={item.author.avatarColor}
                            avatarUrl={item.author.avatarUrl}
                            countryCode={item.author.countryCode}
                            roundedFull
                            sizeClass="w-7 h-7"
                            textClass="text-[10px]"
                            badgeSize={12}
                          />
                          <div className="text-left">
                            <div className="text-xs font-bold">
                              {item.author.displayName}
                            </div>
                            <div className="text-[11px] font-mono-nums opacity-65">
                              @{item.author.username} · {formatCount(item.author.subscriberCount)} subs
                            </div>
                          </div>
                        </button>
                        <span className="text-[11px] rex-accent-text">
                          {item.discoveryLabel || item.category}
                          {item.language && item.language !== 'es'
                            ? ` · ${getLanguageShortCode(item.language)}`
                            : ''}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => openWatch(item.id)}
                        className="text-left text-base font-bold hover:opacity-80 leading-snug cursor-pointer"
                      >
                        {item.title}
                      </button>

                      <div
                        onClick={() => openWatch(item.id)}
                        className="text-sm opacity-90 whitespace-pre-line leading-relaxed cursor-pointer break-words"
                      >
                        <MemeticonText text={item.description} />
                      </div>

                      {item.thumbnailUrl && (
                        <button
                          type="button"
                          onClick={() => openWatch(item.id)}
                          className="block w-full bg-black rex-themed-border overflow-hidden cursor-pointer"
                        >
                          <img
                            src={item.thumbnailUrl}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="max-h-72 w-full object-contain"
                          />
                        </button>
                      )}
                    </div>

                    <div className="pt-2.5 border-t rex-divider space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <StarRating
                          size="sm"
                          ratingSum={item.ratingSum}
                          ratingCount={item.ratingCount}
                          userRating={item.userRating}
                          onRate={(stars) => handleRateCard(item.id, stars)}
                        />
                        <button
                          type="button"
                          onClick={() => openWatch(item.id)}
                          className="text-xs rex-accent-text hover:underline font-mono-nums cursor-pointer"
                        >
                          Abrir hilo y comentarios →
                        </button>
                      </div>

                      {item.tags.length > 0 && (
                        <div className="flex flex-wrap gap-x-2 text-[11px] font-mono-nums">
                          {item.tags.slice(0, 4).map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => handleSelectTag(tag)}
                              className="opacity-70 hover:opacity-100 rex-accent-text cursor-pointer"
                            >
                              #{tag}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </section>
            ) : (
              /* Unified Grid for Portada, Videos Largos, and Imágenes/Memes */
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {gridVideos.map((video) => (
                  <article
                    key={video.id}
                    className="rex-themed-surface overflow-hidden rex-bevel flex flex-col transition-transform hover:-translate-y-0.5"
                  >
                    {video.thumbnailUrl || video.contentType !== 'text' ? (
                      <button
                        type="button"
                        onClick={() => openWatch(video.id)}
                        className="relative aspect-video bg-black overflow-hidden group cursor-pointer text-left"
                      >
                        <SafeThumbnail
                          src={video.thumbnailUrl}
                          alt={video.title}
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-150"
                        />
                        {video.durationSeconds > 0 && (
                          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 bg-black/85 border border-white/10 text-[11px] font-mono-nums text-white rounded-[1px]">
                            {formatDuration(video.durationSeconds)}
                          </span>
                        )}
                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <span className="w-11 h-8 flex items-center justify-center rex-green-btn rounded-[2px]">
                            {video.contentType === 'audio' ? (
                              <Music className="w-4 h-4" />
                            ) : video.contentType === 'image' ? (
                              <ImageIcon className="w-4 h-4" />
                            ) : (
                              <Play className="w-4 h-4 fill-current" />
                            )}
                          </span>
                        </div>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openWatch(video.id)}
                        className="p-4 rex-subpanel border-b rex-divider text-left space-y-1.5 cursor-pointer group"
                      >
                        <div className="flex items-center gap-1.5 text-[11px] font-mono-nums rex-accent-text">
                          <FileText className="w-3.5 h-3.5" />
                          <span>MICROBLOG</span>
                        </div>
                        <div className="text-xs opacity-85 line-clamp-3 leading-relaxed break-words">
                          <MemeticonText text={video.description} />
                        </div>
                      </button>
                    )}

                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-medium rex-accent-text">
                          {CONTENT_BADGE_LABEL[video.contentType]} ·{' '}
                          {video.discoveryLabel || video.category}
                          {video.language && video.language !== 'es'
                            ? ` · ${getLanguageShortCode(video.language)}`
                            : ''}
                        </div>
                        <button
                          type="button"
                          onClick={() => openWatch(video.id)}
                          className="text-left text-sm font-bold hover:opacity-80 line-clamp-2 leading-snug cursor-pointer"
                        >
                          {video.title}
                        </button>
                      </div>

                      <div className="space-y-2 pt-2 border-t rex-divider">
                        <StarRating
                          size="sm"
                          ratingSum={video.ratingSum}
                          ratingCount={video.ratingCount}
                          userRating={video.userRating}
                          onRate={(stars) => handleRateCard(video.id, stars)}
                        />

                        <div className="flex items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => openChannel(video.author.username)}
                            className="flex items-center gap-2 min-w-0 hover:opacity-80 cursor-pointer"
                          >
                            <AvatarBox
                              displayName={video.author.displayName}
                              avatarColor={video.author.avatarColor}
                              avatarUrl={video.author.avatarUrl}
                              countryCode={video.author.countryCode}
                              roundedFull
                              sizeClass="w-5 h-5"
                              textClass="text-[9px]"
                              badgeSize={10}
                            />
                            <span className="font-medium truncate">
                              {video.author.displayName}
                            </span>
                          </button>
                          <span className="font-mono-nums text-[11px] opacity-65 shrink-0">
                            {formatCount(video.author.subscriberCount)} subs
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono-nums opacity-65">
                          <span>{formatCount(video.views)} vistas</span>
                          <span>{formatRelativeDate(video.createdAt)}</span>
                        </div>

                        {video.tags.length > 0 && (
                          <div className="flex flex-wrap gap-x-2 gap-y-1 text-[11px] font-mono-nums">
                            {video.tags.slice(0, 3).map((tag) => (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => handleSelectTag(tag)}
                                className="opacity-65 hover:opacity-100 cursor-pointer"
                              >
                                #{tag}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </section>
            )}
          </div>
        )}
      </main>

      {/* Clean Retro Footer */}
      <footer className="relative z-10 mt-12 rex-themed-footer">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs opacity-80">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/Polish_20261212_151718367_c8793e22.jpg"
              alt="RexLand"
              className="h-6 w-auto rounded-[2px] bg-white px-1 py-0.5 object-contain border border-black/20"
            />
            <span aria-hidden="true">·</span>
            <span>Videos largos, imágenes, microblog y audio sin enterrar creadores</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => navigateRoute({ view: 'about' })}
              className="inline-flex items-center gap-1 hover:opacity-100 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>¿De qué trata?</span>
            </button>
            <button
              type="button"
              onClick={() => openSection('all', 'emerging')}
              className="hover:opacity-100 cursor-pointer"
            >
              Creadores pequeños
            </button>
            <button
              type="button"
              onClick={() => openSection('languages')}
              className="hover:opacity-100 cursor-pointer"
            >
              Otros Idiomas
            </button>
            <button
              type="button"
              onClick={() => navigateRoute({ view: 'rules' })}
              className="inline-flex items-center gap-1 hover:opacity-100 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Reglas</span>
            </button>
            <button
              type="button"
              onClick={() => navigateRoute({ view: 'changelog' })}
              className="inline-flex items-center gap-1 hover:opacity-100 cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
              <span>Changelog</span>
            </button>
            <button
              type="button"
              onClick={() => navigateRoute({ view: 'channels' })}
              className="inline-flex items-center gap-1 hover:opacity-100 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              <span>Canales</span>
            </button>
          </div>
        </div>
      </footer>

      {showAuthModal && (
        <AuthModal
          initialTab={authInitialTab}
          onClose={() => setShowAuthModal(false)}
          onAuthenticated={(newUser) => {
            setCurrentUser(newUser);
            refreshCurrentUser();
          }}
        />
      )}

      {showUploadModal && currentUser && (
        <UploadModal
          initialType={uploadInitialType}
          initialLanguage={
            activeSection === 'languages'
              ? selectedLanguage !== 'non-es' && selectedLanguage !== 'all' && selectedLanguage !== 'es'
                ? selectedLanguage
                : 'en'
              : 'es'
          }
          categories={CATEGORIES}
          onClose={() => setShowUploadModal(false)}
          onUploaded={(newPostId, uploadedType) => {
            if (uploadedType === 'text') {
              openSection('text');
            } else {
              openWatch(newPostId);
            }
          }}
        />
      )}

      {showCustomizerModal && (
        <ThemeCustomizerModal
          initialTab={customizerTab}
          uiTheme={uiTheme}
          currentUser={currentUser}
          onApplyUiTheme={handleApplyUiTheme}
          onChannelUpdated={(updatedUser) => setCurrentUser(updatedUser)}
          onLoggedOutAll={() => {
            setCurrentUser(null);
            setMyBadges([]);
            setUnreadNotifications(0);
            setLatestNotification(null);
            setShowCustomizerModal(false);
          }}
          onRequireAuth={() => {
            setShowCustomizerModal(false);
            setAuthInitialTab('login');
            setShowAuthModal(true);
          }}
          onClose={() => setShowCustomizerModal(false)}
        />
      )}
    </div>
  );
}
