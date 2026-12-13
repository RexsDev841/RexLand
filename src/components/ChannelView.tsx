import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  FileText,
  Flag,
  Image as ImageIcon,
  Mail,
  MessageCircle,
  Music,
  Palette,
  Pause,
  Play,
  Send,
  Smile,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AvatarBox } from './AvatarBox';
import { MemeticonPicker } from './MemeticonPicker';
import { MemeticonText } from './MemeticonText';
import { SafeThumbnail } from './SafeThumbnail';
import { StarRating } from './StarRating';
import { apiFetch, readJsonSafe } from '../lib/api';
import { getCountryName } from '../lib/countries';
import { formatCount, formatDuration, formatRelativeDate } from '../lib/format';
import { buildThemeCssVars, extractThemeFromUser } from '../lib/theme';
import type {
  AudioTrackOption,
  ChannelBulletin,
  ContentType,
  FeedVideo,
  User,
  UserBadge,
} from '../types';

const TYPE_LABELS: Record<ContentType, string> = {
  video: 'Video Largo',
  image: 'Imagen / GIF',
  text: 'Texto',
  audio: 'Audio',
};

const REPORT_REASONS = [
  'Gore o violencia extrema',
  'Contenido sexual explícito (XXX)',
  'Acoso, amenazas o suplantación',
  'Spam o enlaces maliciosos',
  'Otro motivo grave',
];

interface ChannelViewProps {
  username: string;
  currentUser: User | null;
  onRequireAuth: () => void;
  onOpenCustomizer: () => void;
  onOpenPrivateChat?: (peerUserId: number) => void;
  onSelectVideo: (id: number) => void;
  onBackHome: () => void;
}

export const ChannelView: React.FC<ChannelViewProps> = ({
  username,
  currentUser,
  onRequireAuth,
  onOpenCustomizer,
  onOpenPrivateChat,
  onSelectVideo,
  onBackHome,
}) => {
  const profileAudioRef = useRef<HTMLAudioElement>(null);

  const [channel, setChannel] = useState<User | null>(null);
  const [videos, setVideos] = useState<FeedVideo[]>([]);
  const [bulletins, setBulletins] = useState<ChannelBulletin[]>([]);
  const [badges, setBadges] = useState<UserBadge[]>([]);
  const [profileAudio, setProfileAudio] = useState<AudioTrackOption | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [bulletinSubject, setBulletinSubject] = useState('');
  const [bulletinBody, setBulletinBody] = useState('');
  const [bulletinVideoId, setBulletinVideoId] = useState('');
  const [showBulletinMemes, setShowBulletinMemes] = useState(false);
  const [sendingBulletin, setSendingBulletin] = useState(false);

  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  // Report modal state
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]!);
  const [reportDetails, setReportDetails] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setActionError(null);
    setAudioPlaying(false);
    setAutoplayBlocked(false);

    apiFetch(`/api/channels/${encodeURIComponent(username)}`)
      .then(async (res) => {
        const data = await readJsonSafe<{
          channel?: User;
          videos?: FeedVideo[];
          bulletins?: ChannelBulletin[];
          badges?: UserBadge[];
          profileAudio?: AudioTrackOption | null;
          error?: string;
        }>(res);
        if (!res.ok || !data.channel) throw new Error(data.error || 'Canal no encontrado.');
        return data;
      })
      .then((data) => {
        if (active) {
          setChannel(data.channel!);
          setVideos(data.videos || []);
          setBulletins(data.bulletins || []);
          setBadges(data.badges || []);
          setProfileAudio(data.profileAudio || null);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Error al cargar el canal.');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [username, currentUser?.id]);

  // Ensure profile audio stops reliably whenever switching channels or unmounting
  useEffect(() => {
    const audio = profileAudioRef.current;
    return () => {
      if (audio) {
        audio.pause();
      }
      setAudioPlaying(false);
    };
  }, [profileAudio?.videoUrl, channel?.id]);

  // Attempt automatic playback when entering a channel that has profileAudioAutoplay enabled
  useEffect(() => {
    const audio = profileAudioRef.current;
    if (!audio || !profileAudio || !channel?.profileAudioAutoplay) return;

    audio.volume = 0.6;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          setAudioPlaying(true);
          setAutoplayBlocked(false);
        })
        .catch(() => {
          setAudioPlaying(false);
          setAutoplayBlocked(true);
        });
    }
  }, [profileAudio?.videoUrl, channel?.id, channel?.profileAudioAutoplay]);

  const toggleProfileAudio = () => {
    const audio = profileAudioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio
        .play()
        .then(() => {
          setAudioPlaying(true);
          setAutoplayBlocked(false);
        })
        .catch(() => {});
    } else {
      audio.pause();
      setAudioPlaying(false);
    }
  };

  const handleSubscribe = async () => {
    if (!currentUser || !channel) {
      onRequireAuth();
      return;
    }
    setActionError(null);
    try {
      const res = await apiFetch(`/api/channels/${channel.id}/subscribe`, {
        method: 'POST',
      });
      const data = await readJsonSafe<{ subscriberCount?: number; error?: string }>(res);
      if (!res.ok) {
        setActionError(data.error || 'No se pudo actualizar la suscripción.');
        return;
      }
      if (typeof data.subscriberCount === 'number') {
        setChannel((prev) =>
          prev ? { ...prev, subscriberCount: data.subscriberCount! } : prev,
        );
      }
    } catch {
      setActionError('Error de conexión al suscribirse al canal.');
    }
  };

  const handleRate = async (postId: number, stars: number) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setActionError(null);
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
        setActionError(data.error || 'No se pudo guardar tu calificación.');
        return;
      }
      setVideos((prev) =>
        prev.map((v) =>
          v.id === postId
            ? {
                ...v,
                ratingSum: data.ratingSum ?? v.ratingSum,
                ratingCount: data.ratingCount ?? v.ratingCount,
                userRating: data.userRating ?? v.userRating,
              }
            : v,
        ),
      );
    } catch {
      setActionError('Error de conexión al calificar la publicación.');
    }
  };

  const handleSendChannelBulletin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (bulletinSubject.trim().length < 2 || bulletinBody.trim().length < 3) return;
    setSendingBulletin(true);
    setActionError(null);
    try {
      const res = await apiFetch('/api/bulletins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: bulletinSubject.trim(),
          body: bulletinBody.trim(),
          attachedVideoId: bulletinVideoId ? Number.parseInt(bulletinVideoId, 10) : null,
        }),
      });
      const data = await readJsonSafe<{ bulletin?: ChannelBulletin; error?: string }>(res);
      if (!res.ok || !data.bulletin) {
        setActionError(data.error || 'No se pudo enviar el boletín.');
        return;
      }
      setBulletins((prev) => [data.bulletin!, ...prev]);
      setBulletinSubject('');
      setBulletinBody('');
      setBulletinVideoId('');
      setShowBulletinMemes(false);
    } catch {
      setActionError('Error de conexión al enviar el boletín.');
    } finally {
      setSendingBulletin(false);
    }
  };

  const handleDeleteBulletin = async (bulletinId: number) => {
    if (!currentUser) return;
    setActionError(null);
    try {
      const res = await apiFetch(`/api/bulletins/${bulletinId}`, { method: 'DELETE' });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setActionError(data.error || 'No se pudo eliminar el boletín.');
        return;
      }
      setBulletins((prev) => prev.filter((b) => b.id !== bulletinId));
    } catch {
      setActionError('Error de conexión al eliminar el boletín.');
    }
  };

  const handleReportChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !channel) {
      onRequireAuth();
      return;
    }
    setReporting(true);
    setReportFeedback(null);
    try {
      const res = await apiFetch(`/api/users/${channel.id}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: reportReason,
          details: reportDetails.trim(),
          context: 'profile',
        }),
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setReportFeedback(data.error || 'No se pudo enviar el reporte.');
        return;
      }
      setReportDetails('');
      setShowReportModal(false);
      setReportFeedback(`Reporte contra @${channel.username} enviado a Moderación.`);
    } catch {
      setReportFeedback('Error de conexión al enviar el reporte.');
    } finally {
      setReporting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-8">
        <div className="h-44 rex-themed-surface animate-pulse" />
      </div>
    );
  }

  if (error || !channel) {
    return (
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-8">
        <p className="text-sm text-[#fca5a5] mb-4">{error || 'Canal no encontrado.'}</p>
        <button
          type="button"
          onClick={onBackHome}
          className="px-4 py-2 text-xs font-medium rex-dark-btn rex-themed-border cursor-pointer"
        >
          Volver a portada
        </button>
      </div>
    );
  }

  const isOwnChannel = currentUser?.id === channel.id;
  const channelCssVars = buildThemeCssVars(extractThemeFromUser(channel));
  const countryName = getCountryName(channel.countryCode);

  return (
    <div style={channelCssVars} className="min-h-[75vh] transition-colors duration-200">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-xs font-medium opacity-80 hover:opacity-100 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver a portada</span>
          </button>

          {isOwnChannel && (
            <button
              type="button"
              onClick={onOpenCustomizer}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] cursor-pointer"
            >
              <Palette className="w-3.5 h-3.5" />
              <span>Personalizar mi canal</span>
            </button>
          )}
        </div>

        {actionError && (
          <div className="p-2.5 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
            {actionError}
          </div>
        )}
        {reportFeedback && !showReportModal && (
          <div className="p-2.5 bg-[#0f2916] border border-[#22c55e]/60 rounded-[2px] text-xs text-[#86efac]">
            {reportFeedback}
          </div>
        )}

        {/* Channel Banner + Profile Identity */}
        <div className="rex-themed-surface rex-bevel overflow-hidden">
          {channel.bannerUrl && (
            <div className="w-full h-44 sm:h-56 bg-black border-b rex-divider overflow-hidden relative">
              <img
                src={channel.bannerUrl}
                alt={`Banner de ${channel.displayName}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <AvatarBox
                displayName={channel.displayName}
                avatarColor={channel.avatarColor}
                avatarUrl={channel.avatarUrl}
                countryCode={channel.countryCode}
                roundedFull
                sizeClass="w-20 h-20"
                textClass="text-2xl"
                badgeSize={22}
              />
              <div className="space-y-1">
                <h1 className="text-2xl font-bold">{channel.displayName}</h1>
                <div className="text-xs font-mono-nums opacity-75">
                  @{channel.username}
                  {countryName ? ` · ${countryName}` : ''} ·{' '}
                  {formatCount(channel.subscriberCount)} suscriptores · {videos.length} publicaciones
                </div>
                <div className="text-xs font-mono-nums rex-accent-text font-semibold">
                  Nivel {channel.level} · {channel.rankTitle} · {formatCount(channel.points)} puntos
                </div>
                {badges.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                    {badges.map((b) => (
                      <span
                        key={b.id}
                        title={b.badgeDesc}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rex-subpanel rex-themed-border font-mono-nums"
                      >
                        <Award className="w-3 h-3 rex-accent-text" />
                        <span>{b.badgeName}</span>
                      </span>
                    ))}
                  </div>
                )}
                {channel.bio && (
                  <div className="text-sm opacity-90 pt-1 max-w-2xl break-words">
                    <MemeticonText text={channel.bio} size="sm" />
                  </div>
                )}
              </div>
            </div>

            {!isOwnChannel && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!currentUser) {
                      onRequireAuth();
                      return;
                    }
                    setReportFeedback(null);
                    setShowReportModal(true);
                  }}
                  title="Reportar usuario"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-[#2a1212] border border-[#7f1d1d] text-[#fca5a5] rounded-[2px] cursor-pointer hover:brightness-110"
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>Reportar</span>
                </button>

                {onOpenPrivateChat && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!currentUser) {
                        onRequireAuth();
                        return;
                      }
                      onOpenPrivateChat(channel.id);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rex-dark-btn rex-themed-border cursor-pointer"
                  >
                    <MessageCircle className="w-3.5 h-3.5 rex-accent-text" />
                    <span>Chat privado / Zumbido</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleSubscribe}
                  className="px-5 py-2 text-xs font-bold rex-green-btn rounded-[2px] shrink-0 cursor-pointer"
                >
                  Suscribirse al canal
                </button>
              </div>
            )}
          </div>

          {/* Auto-Playing Channel Profile Music Bar */}
          {profileAudio && (
            <div className="px-5 py-3 border-t rex-divider rex-subpanel flex flex-wrap items-center justify-between gap-3">
              <audio
                ref={profileAudioRef}
                src={profileAudio.videoUrl}
                loop
                onPlay={() => setAudioPlaying(true)}
                onPause={() => setAudioPlaying(false)}
              />

              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={toggleProfileAudio}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] cursor-pointer shrink-0"
                >
                  {audioPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pausar tema</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>
                        {autoplayBlocked ? 'Activar música del canal' : 'Reproducir tema'}
                      </span>
                    </>
                  )}
                </button>

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold truncate">
                    <Music className="w-3.5 h-3.5 rex-accent-text shrink-0" />
                    <span className="truncate">{profileAudio.title}</span>
                  </div>
                  <div className="text-[11px] font-mono-nums opacity-70 truncate">
                    Música del perfil · {profileAudio.authorName}
                    {channel.profileAudioAutoplay ? ' · Auto-reproducción' : ''}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const audio = profileAudioRef.current;
                  if (!audio) return;
                  audio.muted = !audioMuted;
                  setAudioMuted(!audioMuted);
                }}
                aria-label={audioMuted ? 'Activar sonido del perfil' : 'Silenciar música del perfil'}
                className="p-1.5 rex-themed-border rex-dark-btn opacity-80 hover:opacity-100 cursor-pointer"
              >
                {audioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          )}
        </div>

        {/* Posts Grid */}
        <div className="space-y-3">
          <h2 className="text-sm font-bold border-b rex-divider pb-2">
            Publicaciones del canal ({videos.length})
          </h2>

          {videos.length === 0 ? (
            <div className="p-8 rex-themed-surface text-center">
              <p className="text-sm opacity-80">Este canal todavía no tiene publicaciones.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {videos.map((v) => (
                <article
                  key={v.id}
                  onClick={() => onSelectVideo(v.id)}
                  className="text-left rex-themed-surface rex-bevel overflow-hidden group transition-transform hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between"
                >
                  <div>
                    {v.thumbnailUrl ? (
                      <div className="relative aspect-video bg-black overflow-hidden">
                        <SafeThumbnail
                          src={v.thumbnailUrl}
                          alt={v.title}
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-150"
                        />
                        {v.durationSeconds > 0 && (
                          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 bg-black/85 border border-white/10 text-[11px] font-mono-nums text-white rounded-[1px]">
                            {formatDuration(v.durationSeconds)}
                          </span>
                        )}
                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <span className="w-10 h-8 flex items-center justify-center rex-green-btn rounded-[2px]">
                            {v.contentType === 'audio' ? (
                              <Music className="w-4 h-4" />
                            ) : v.contentType === 'image' ? (
                              <ImageIcon className="w-4 h-4" />
                            ) : (
                              <Play className="w-4 h-4 fill-current" />
                            )}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="p-4 rex-subpanel border-b rex-divider flex items-center gap-2 text-xs rex-accent-text">
                        <FileText className="w-4 h-4" />
                        <span>Publicación de texto</span>
                      </div>
                    )}

                    <div className="p-3.5 space-y-1.5">
                      <div className="text-[11px] font-mono-nums rex-accent-text font-bold">
                        {TYPE_LABELS[v.contentType]}
                      </div>
                      <h3 className="text-sm font-bold line-clamp-2 leading-snug">
                        {v.title}
                      </h3>
                      {v.contentType === 'text' && (
                        <div className="text-xs opacity-80 line-clamp-3">
                          <MemeticonText text={v.description} size="sm" />
                        </div>
                      )}
                    </div>
                  </div>

                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="px-3.5 pb-3.5 pt-2 border-t rex-divider space-y-2"
                  >
                    <StarRating
                      size="sm"
                      ratingSum={v.ratingSum}
                      ratingCount={v.ratingCount}
                      userRating={v.userRating}
                      onRate={(stars) => handleRate(v.id, stars)}
                    />
                    <div className="text-xs font-mono-nums opacity-70">
                      {formatCount(v.views)} vistas · {formatRelativeDate(v.createdAt)}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        {/* Channel Bulletins Section */}
        <section className="space-y-3">
          <div className="flex items-center justify-between border-b rex-divider pb-2">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 rex-accent-text" />
              <h2 className="text-sm font-bold">
                Boletines del canal a suscriptores ({bulletins.length})
              </h2>
            </div>
          </div>

          {isOwnChannel && (
            <form
              onSubmit={handleSendChannelBulletin}
              className="rex-themed-surface p-4 rex-bevel space-y-2.5"
            >
              <div className="text-xs font-bold rex-accent-text">
                Enviar nuevo boletín a tus {formatCount(channel.subscriberCount)} suscriptores
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  maxLength={140}
                  value={bulletinSubject}
                  onChange={(e) => setBulletinSubject(e.target.value)}
                  placeholder="Asunto del boletín..."
                  className="px-3 py-1.5 rex-input text-xs focus:outline-none"
                />
                <select
                  value={bulletinVideoId}
                  onChange={(e) => setBulletinVideoId(e.target.value)}
                  className="px-2.5 py-1.5 rex-input text-xs"
                >
                  <option value="">Adjuntar publicación (opcional)</option>
                  {videos.map((v) => (
                    <option key={v.id} value={String(v.id)}>
                      {v.title}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={2}
                maxLength={2000}
                value={bulletinBody}
                onChange={(e) => setBulletinBody(e.target.value)}
                placeholder="Escribe tu mensaje para los suscriptores (admite Memeticones)..."
                className="w-full px-3 py-1.5 rex-input text-xs focus:outline-none resize-none"
              />
              {showBulletinMemes && (
                <MemeticonPicker
                  onSelect={(m) =>
                    setBulletinBody((prev) => (prev ? `${prev} [meme:${m.code}] ` : `[meme:${m.code}] `))
                  }
                  onClose={() => setShowBulletinMemes(false)}
                />
              )}
              <div className="flex justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowBulletinMemes((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rex-themed-border cursor-pointer ${
                    showBulletinMemes ? 'rex-accent-fill font-bold' : 'rex-dark-btn'
                  }`}
                >
                  <Smile className="w-3.5 h-3.5" />
                  <span>Memeticones</span>
                </button>
                <button
                  type="submit"
                  disabled={
                    sendingBulletin ||
                    bulletinSubject.trim().length < 2 ||
                    bulletinBody.trim().length < 3
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] border border-white/25 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sendingBulletin ? 'Enviando...' : 'Enviar boletín'}</span>
                </button>
              </div>
            </form>
          )}

          {bulletins.length === 0 ? (
            <div className="p-5 rex-themed-surface text-xs opacity-75">
              Este canal aún no ha enviado boletines a sus suscriptores.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {bulletins.map((b) => (
                <article key={b.id} className="rex-themed-surface p-4 rex-bevel space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold rex-accent-text">{b.subject}</h3>
                      <div className="text-[11px] font-mono-nums opacity-65">
                        {formatRelativeDate(b.createdAt)} · {formatCount(b.recipientCount)} suscriptores
                      </div>
                    </div>
                    {isOwnChannel && (
                      <button
                        type="button"
                        onClick={() => handleDeleteBulletin(b.id)}
                        aria-label="Eliminar boletín"
                        className="p-1 bg-[#2a1212] border border-[#7f1d1d] text-[#fca5a5] rounded-[2px] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <div className="text-xs opacity-90 whitespace-pre-line leading-relaxed break-words">
                    <MemeticonText text={b.body} size="sm" />
                  </div>
                  {b.attachedVideoId && b.attachedVideoTitle && (
                    <button
                      type="button"
                      onClick={() => onSelectVideo(b.attachedVideoId!)}
                      className="inline-flex items-center gap-1.5 text-xs rex-accent-text hover:underline cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Ver: {b.attachedVideoTitle}</span>
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Report Channel Modal */}
      {showReportModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md rex-themed-surface rex-bevel overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 rex-subpanel border-b rex-divider">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Flag className="w-4 h-4 text-[#f87171]" />
                <span>Reportar canal @{channel.username}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="p-1 opacity-75 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleReportChannel} className="p-4 space-y-3">
              {reportFeedback && (
                <div className="p-2.5 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
                  {reportFeedback}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium opacity-85 mb-1">Motivo</label>
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="w-full px-2.5 py-2 rex-input text-xs"
                >
                  {REPORT_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium opacity-85 mb-1">
                  Detalles (opcional)
                </label>
                <textarea
                  rows={3}
                  maxLength={800}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Explica por qué reportas este canal o usuario..."
                  className="w-full px-3 py-2 rex-input text-xs resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowReportModal(false)}
                  className="px-3 py-1.5 text-xs rex-dark-btn rex-themed-border cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={reporting}
                  className="px-4 py-1.5 text-xs font-bold bg-[#dc2626] text-white border border-[#fca5a5]/50 rounded-[2px] cursor-pointer disabled:opacity-50"
                >
                  {reporting ? 'Enviando...' : 'Enviar reporte'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
