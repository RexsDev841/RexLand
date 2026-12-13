import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Captions,
  Check,
  Image as ImageIcon,
  MessageSquare,
  Share2,
  ShieldCheck,
  Smile,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { AnnotationEditorPanel } from './AnnotationEditorPanel';
import { AvatarBox } from './AvatarBox';
import { MemeticonPicker } from './MemeticonPicker';
import { MemeticonText } from './MemeticonText';
import { RetroAudioPlayer } from './RetroAudioPlayer';
import { RetroPlayer } from './RetroPlayer';
import { SafeThumbnail } from './SafeThumbnail';
import { StarRating } from './StarRating';
import { SubtitleEditorPanel } from './SubtitleEditorPanel';
import { apiFetch, readJsonSafe } from '../lib/api';
import { formatCount, formatDuration, formatRelativeDate } from '../lib/format';
import { getLanguageLabel } from '../lib/languages';
import type {
  ContentType,
  User,
  VideoAnnotation,
  VideoComment,
  VideoDetailResponse,
  VideoSubtitleTrack,
} from '../types';

const TYPE_LABELS: Record<ContentType, string> = {
  video: 'Video Largo',
  image: 'Imagen / GIF',
  text: 'Microblog',
  audio: 'Pista de Audio',
};

interface WatchViewProps {
  videoId: number;
  currentUser: User | null;
  onRequireAuth: () => void;
  onSelectVideo: (id: number) => void;
  onSelectChannel: (username: string) => void;
  onSelectTag: (tag: string) => void;
  onBackHome: () => void;
}

export const WatchView: React.FC<WatchViewProps> = ({
  videoId,
  currentUser,
  onRequireAuth,
  onSelectVideo,
  onSelectChannel,
  onSelectTag,
  onBackHome,
}) => {
  const commentFileRef = useRef<HTMLInputElement>(null);
  const commentTextareaRef = useRef<HTMLTextAreaElement>(null);

  const [detail, setDetail] = useState<VideoDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [theaterMode, setTheaterMode] = useState(false);

  const [commentBody, setCommentBody] = useState('');
  const [showMemeticonPicker, setShowMemeticonPicker] = useState(false);
  const [commentImageFile, setCommentImageFile] = useState<File | null>(null);
  const [commentImagePreview, setCommentImagePreview] = useState<string | null>(null);
  const [postingComment, setPostingComment] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const [activeTab, setActiveTab] = useState<'comments' | 'annotations' | 'subtitles'>('comments');
  const [playerTime, setPlayerTime] = useState(0);
  const [playerDuration, setPlayerDuration] = useState(0);
  const [seekToRequest, setSeekToRequest] = useState<{ time: number; seq: number } | null>(null);
  const [draftAnnotation, setDraftAnnotation] = useState<Partial<VideoAnnotation> | null>(null);

  useEffect(() => {
    return () => {
      if (commentImagePreview) URL.revokeObjectURL(commentImagePreview);
    };
  }, [commentImagePreview]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setActiveTab('comments');
    setDraftAnnotation(null);
    setPlayerTime(0);

    setActionError(null);
    apiFetch(`/api/videos/${videoId}`)
      .then(async (res) => {
        const data = await readJsonSafe<VideoDetailResponse & { error?: string }>(res);
        if (!res.ok) throw new Error(data.error || 'Publicación no encontrada.');
        return data as VideoDetailResponse;
      })
      .then((data) => {
        if (active) {
          setDetail(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Error al cargar la publicación.');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [videoId, currentUser?.id]);

  // Real-time updates via unified WebSocket event bus for ratings, comments, annotations & subtitles
  useEffect(() => {
    const onRexEvent = (evt: Event) => {
      const detailEvt = (evt as CustomEvent<{ event?: string; data?: Record<string, unknown> }>).detail;
      if (!detailEvt?.event || !detailEvt.data) return;

      if (detailEvt.event === 'post:rated') {
        const postId = Number(detailEvt.data.postId);
        const ratingSum = Number(detailEvt.data.ratingSum);
        const ratingCount = Number(detailEvt.data.ratingCount);
        if (postId === videoId && Number.isFinite(ratingSum) && Number.isFinite(ratingCount)) {
          setDetail((prev) =>
            prev
              ? { ...prev, video: { ...prev.video, ratingSum, ratingCount } }
              : prev,
          );
        }
      } else if (detailEvt.event === 'comment:created') {
        const postId = Number(detailEvt.data.postId);
        const comment = detailEvt.data.comment as VideoComment | undefined;
        if (postId === videoId && comment) {
          setDetail((prev) => {
            if (!prev) return prev;
            if (prev.comments.some((c) => c.id === comment.id)) return prev;
            return { ...prev, comments: [comment, ...prev.comments] };
          });
        }
      } else if (detailEvt.event === 'comment:rated') {
        const postId = Number(detailEvt.data.postId);
        const commentId = Number(detailEvt.data.commentId);
        const ratingSum = Number(detailEvt.data.ratingSum);
        const ratingCount = Number(detailEvt.data.ratingCount);
        if (postId === videoId && Number.isFinite(commentId)) {
          setDetail((prev) =>
            prev
              ? {
                  ...prev,
                  comments: prev.comments.map((c) =>
                    c.id === commentId ? { ...c, ratingSum, ratingCount } : c,
                  ),
                }
              : prev,
          );
        }
      } else if (detailEvt.event === 'annotation:updated') {
        const targetVideoId = Number(detailEvt.data.videoId);
        const annotations = detailEvt.data.annotations as VideoAnnotation[] | undefined;
        if (targetVideoId === videoId && Array.isArray(annotations)) {
          setDetail((prev) => (prev ? { ...prev, annotations } : prev));
        }
      } else if (detailEvt.event === 'subtitle:updated') {
        const targetVideoId = Number(detailEvt.data.videoId);
        const subtitles = detailEvt.data.subtitles as VideoSubtitleTrack[] | undefined;
        if (targetVideoId === videoId && Array.isArray(subtitles)) {
          setDetail((prev) => (prev ? { ...prev, subtitles } : prev));
        }
      }
    };

    window.addEventListener('rex:event', onRexEvent);
    return () => {
      window.removeEventListener('rex:event', onRexEvent);
    };
  }, [videoId]);

  // Count view automatically for image/text posts on open
  useEffect(() => {
    if (detail && (detail.video.contentType === 'image' || detail.video.contentType === 'text')) {
      apiFetch(`/api/videos/${videoId}/view`, { method: 'POST' }).catch(() => {});
    }
  }, [detail?.video.id]);

  const handleFirstPlay = () => {
    apiFetch(`/api/videos/${videoId}/view`, { method: 'POST' })
      .then((r) => readJsonSafe<{ views?: number }>(r))
      .then((data) => {
        if (typeof data.views === 'number') {
          setDetail((prev) =>
            prev ? { ...prev, video: { ...prev.video, views: data.views! } } : prev,
          );
        }
      })
      .catch(() => {});
  };

  const handleRatePost = async (stars: number) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setActionError(null);
    try {
      const res = await apiFetch(`/api/videos/${videoId}/rate`, {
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
        setActionError(data.error || 'No se pudo guardar la calificación.');
        return;
      }
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              userRating: data.userRating ?? stars,
              video: {
                ...prev.video,
                ratingSum: data.ratingSum ?? prev.video.ratingSum,
                ratingCount: data.ratingCount ?? prev.video.ratingCount,
                userRating: data.userRating ?? stars,
              },
            }
          : prev,
      );
    } catch {
      setActionError('Error de conexión al calificar la publicación.');
    }
  };

  const handleModeratePost = async (vote: 1 | -1) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setActionError(null);
    try {
      const res = await apiFetch(`/api/videos/${videoId}/moderate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vote }),
      });
      const data = await readJsonSafe<{
        approveVotes?: number;
        rejectVotes?: number;
        moderationStatus?: VideoDetailResponse['video']['moderationStatus'];
        userModerationVote?: number;
        error?: string;
      }>(res);
      if (!res.ok) {
        setActionError(data.error || 'No se pudo registrar tu voto de moderación.');
        return;
      }
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              userModerationVote: data.userModerationVote ?? vote,
              video: {
                ...prev.video,
                approveVotes: data.approveVotes ?? prev.video.approveVotes,
                rejectVotes: data.rejectVotes ?? prev.video.rejectVotes,
                moderationStatus: data.moderationStatus ?? prev.video.moderationStatus,
                userModerationVote: data.userModerationVote ?? vote,
              },
            }
          : prev,
      );
    } catch {
      setActionError('Error de conexión al enviar el voto.');
    }
  };

  const handleRateComment = async (commentId: number, stars: number) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setActionError(null);
    try {
      const res = await apiFetch(`/api/comments/${commentId}/rate`, {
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
        setActionError(data.error || 'No se pudo calificar el comentario.');
        return;
      }
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              comments: prev.comments.map((c) =>
                c.id === commentId
                  ? {
                      ...c,
                      ratingSum: data.ratingSum ?? c.ratingSum,
                      ratingCount: data.ratingCount ?? c.ratingCount,
                      userRating: data.userRating ?? stars,
                    }
                  : c,
              ),
            }
          : prev,
      );
    } catch {
      setActionError('Error de conexión al calificar el comentario.');
    }
  };

  const handleSubscribe = async () => {
    if (!currentUser || !detail) {
      onRequireAuth();
      return;
    }
    setActionError(null);
    try {
      const res = await apiFetch(`/api/channels/${detail.video.author.id}/subscribe`, {
        method: 'POST',
      });
      const data = await readJsonSafe<{
        isSubscribed?: boolean;
        subscriberCount?: number;
        error?: string;
      }>(res);
      if (!res.ok) {
        setActionError(data.error || 'No se pudo actualizar la suscripción.');
        return;
      }
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              isSubscribed: Boolean(data.isSubscribed),
              video: {
                ...prev.video,
                author: {
                  ...prev.video.author,
                  subscriberCount: data.subscriberCount ?? prev.video.author.subscriberCount,
                },
              },
            }
          : prev,
      );
    } catch {
      setActionError('Error de conexión al actualizar la suscripción.');
    }
  };

  const handleSelectCommentFile = (file: File | null) => {
    if (!file) return;
    setCommentImageFile(file);
    setCommentImagePreview(URL.createObjectURL(file));
    setCommentError(null);
  };

  const clearCommentImage = () => {
    setCommentImageFile(null);
    setCommentImagePreview(null);
    if (commentFileRef.current) {
      commentFileRef.current.value = '';
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const trimmed = commentBody.trim();
    if (!trimmed && !commentImageFile) return;

    setPostingComment(true);
    setCommentError(null);
    try {
      let res: Response;
      if (commentImageFile) {
        const fd = new FormData();
        fd.append('body', trimmed);
        fd.append('commentImage', commentImageFile);
        res = await apiFetch(`/api/videos/${videoId}/comments`, {
          method: 'POST',
          body: fd,
        });
      } else {
        res = await apiFetch(`/api/videos/${videoId}/comments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body: trimmed }),
        });
      }

      const data = await readJsonSafe<{ comment?: VideoComment; error?: string }>(res);
      if (!res.ok || !data.comment) {
        setCommentError(data.error || 'No se pudo publicar el comentario.');
        return;
      }

      const createdComment = data.comment;
      setDetail((prev) => {
        if (!prev) return prev;
        if (prev.comments.some((c) => c.id === createdComment.id)) {
          return prev;
        }
        return { ...prev, comments: [createdComment, ...prev.comments] };
      });
      setCommentBody('');
      setShowMemeticonPicker(false);
      clearCommentImage();
    } catch {
      setCommentError('Error de red al enviar el comentario.');
    } finally {
      setPostingComment(false);
    }
  };

  const handleInsertMemeticon = (code: string) => {
    const tokenText = `[meme:${code}]`;
    const el = commentTextareaRef.current;
    if (!el) {
      setCommentBody((prev) => (prev ? `${prev} ${tokenText} ` : `${tokenText} `));
      return;
    }
    const start = el.selectionStart ?? commentBody.length;
    const end = el.selectionEnd ?? commentBody.length;
    const before = commentBody.slice(0, start);
    const after = commentBody.slice(end);
    const padLeft = before && !before.endsWith(' ') ? ' ' : '';
    const padRight = after && !after.startsWith(' ') ? ' ' : ' ';
    const nextVal = `${before}${padLeft}${tokenText}${padRight}${after}`;
    setCommentBody(nextVal);
    requestAnimationFrame(() => {
      el.focus();
      const cursorPos = before.length + padLeft.length + tokenText.length + padRight.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const handleDeleteVideo = async () => {
    if (!currentUser || !detail) return;
    setActionError(null);
    try {
      const res = await apiFetch(`/api/videos/${detail.video.id}`, {
        method: 'DELETE',
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setActionError(data.error || 'No se pudo eliminar la publicación.');
        return;
      }
      onBackHome();
    } catch {
      setActionError('Error de conexión al eliminar la publicación.');
    }
  };

  const handleCopyLink = () => {
    const shareUrl = `${window.location.origin}/?v=${videoId}`;
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  if (loading) {
    return (
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 space-y-4">
        <div className="aspect-video w-full max-w-4xl rex-themed-surface animate-pulse" />
        <div className="h-6 w-2/3 rex-themed-surface animate-pulse" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-10">
        <div className="p-6 rex-themed-surface rex-bevel max-w-lg">
          <p className="text-sm text-[#fca5a5] mb-4">{error || 'Publicación no disponible.'}</p>
          <button
            type="button"
            onClick={onBackHome}
            className="px-4 py-2 text-xs font-medium rex-themed-border rex-dark-btn rounded-[2px] cursor-pointer"
          >
            Volver a portada
          </button>
        </div>
      </div>
    );
  }

  const { video, comments, annotations = [], subtitles = [], isSubscribed, related } = detail;
  const isOwner = currentUser?.id === video.author.id;

  const triggerSeek = (sec: number) => {
    setSeekToRequest({ time: sec, seq: Date.now() });
  };

  const renderPrimaryMedia = () => {
    if (video.contentType === 'video') {
      return (
        <RetroPlayer
          src={video.videoUrl}
          poster={video.thumbnailUrl}
          title={video.title}
          theaterMode={theaterMode}
          annotations={annotations}
          draftAnnotation={activeTab === 'annotations' ? draftAnnotation : null}
          subtitles={subtitles}
          seekToRequest={seekToRequest}
          onToggleTheater={() => setTheaterMode((v) => !v)}
          onFirstPlay={handleFirstPlay}
          onTimeUpdateSeconds={(sec, dur) => {
            setPlayerTime(sec);
            setPlayerDuration(dur);
          }}
          onSelectLinkedVideo={onSelectVideo}
          onUpdateDraftPosition={(xPct, yPct) =>
            setDraftAnnotation((prev) => (prev ? { ...prev, xPct, yPct } : prev))
          }
        />
      );
    }

    if (video.contentType === 'audio') {
      return (
        <RetroAudioPlayer
          src={video.videoUrl}
          coverUrl={video.thumbnailUrl}
          title={video.title}
          artist={video.author.displayName}
          onFirstPlay={handleFirstPlay}
        />
      );
    }

    if (video.contentType === 'image') {
      return (
        <div className="rex-themed-surface overflow-hidden rex-bevel">
          <div className="px-3 py-1.5 rex-subpanel border-b rex-divider text-xs font-mono-nums rex-accent-text">
            REXVISOR · IMAGEN / GIF
          </div>
          <div className="bg-black flex items-center justify-center max-h-[75vh] overflow-hidden">
            <img
              src={video.videoUrl || video.thumbnailUrl}
              alt={video.title}
              referrerPolicy="no-referrer"
              className="max-h-[75vh] w-auto object-contain"
            />
          </div>
        </div>
      );
    }

    if (video.thumbnailUrl) {
      return (
        <div className="rex-themed-surface overflow-hidden rex-bevel">
          <div className="bg-black flex items-center justify-center max-h-[60vh] overflow-hidden">
            <img
              src={video.thumbnailUrl}
              alt={video.title}
              referrerPolicy="no-referrer"
              className="max-h-[60vh] w-auto object-contain"
            />
          </div>
        </div>
      );
    }

    return null;
  };

  const mediaNode = renderPrimaryMedia();

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 text-xs font-medium opacity-75 hover:opacity-100 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Volver a la portada</span>
        </button>
      </div>

      {theaterMode && video.contentType === 'video' && <div className="w-full">{mediaNode}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Column */}
        <div className="lg:col-span-8 space-y-4">
          {!(theaterMode && video.contentType === 'video') && mediaNode}

          {/* Title, 5-Star Rating & Metadata */}
          <div className="rex-themed-surface p-4 rex-bevel space-y-3">
            {actionError && (
              <div className="p-2.5 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
                {actionError}
              </div>
            )}
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <span className="text-[11px] font-mono-nums rex-accent-text">
                  {TYPE_LABELS[video.contentType]} · {video.category}
                  {video.language && video.language !== 'es'
                    ? ` · Idioma: ${getLanguageLabel(video.language)}`
                    : ''}
                </span>
                <h1 className="text-xl sm:text-2xl font-bold leading-snug">
                  {video.title}
                </h1>
              </div>
              {isOwner && (
                <button
                  type="button"
                  onClick={handleDeleteVideo}
                  title="Eliminar publicación"
                  className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#fca5a5] bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] hover:bg-[#3f1616] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Eliminar</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t rex-divider">
              <div className="flex flex-wrap items-center gap-2 text-xs opacity-80">
                <span className="font-mono-nums font-medium">
                  {formatCount(video.views)} visitas
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatRelativeDate(video.createdAt)}</span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="px-2.5 py-1 rex-subpanel rex-themed-border">
                  <StarRating
                    size="md"
                    ratingSum={video.ratingSum}
                    ratingCount={video.ratingCount}
                    userRating={detail.userRating}
                    onRate={handleRatePost}
                  />
                </div>

                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rex-themed-border rex-dark-btn hover:opacity-100 cursor-pointer"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 rex-accent-text" />
                      <span className="rex-accent-text">Enlace copiado</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Compartir</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Channel row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t rex-divider">
              <button
                type="button"
                onClick={() => onSelectChannel(video.author.username)}
                className="flex items-center gap-3 text-left group cursor-pointer"
              >
                <AvatarBox
                  displayName={video.author.displayName}
                  avatarColor={video.author.avatarColor}
                  avatarUrl={video.author.avatarUrl}
                  countryCode={video.author.countryCode}
                  roundedFull
                  sizeClass="w-10 h-10"
                  textClass="text-sm"
                  badgeSize={15}
                />
                <div>
                  <div className="text-sm font-bold group-hover:opacity-80 transition-opacity">
                    {video.author.displayName}
                  </div>
                  <div className="text-xs font-mono-nums opacity-70">
                    @{video.author.username} · {formatCount(video.author.subscriberCount)} suscriptores
                    {video.author.level ? ` · Nv.${video.author.level} ${video.author.rankTitle || ''}` : ''}
                  </div>
                </div>
              </button>

              {!isOwner && (
                <button
                  type="button"
                  onClick={handleSubscribe}
                  className={`px-4 py-2 text-xs font-bold rounded-[2px] border cursor-pointer ${
                    isSubscribed
                      ? 'rex-themed-border rex-dark-btn opacity-85'
                      : 'border-white/25 rex-green-btn'
                  }`}
                >
                  {isSubscribed ? 'Suscrito' : 'Suscribirse'}
                </button>
              )}
            </div>

            {/* Community Moderation Status & Quick Vote Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t rex-divider text-xs">
              <div className="inline-flex items-center gap-1.5 font-mono-nums opacity-80">
                <ShieldCheck className="w-3.5 h-3.5 rex-accent-text" />
                <span>
                  Moderación:{' '}
                  {video.moderationStatus === 'approved'
                    ? 'Aprobado por la comunidad'
                    : video.moderationStatus === 'rejected'
                      ? 'Rechazado'
                      : 'En revisión'}
                  {' · '}
                  {video.approveVotes} a favor / {video.rejectVotes} en contra
                </span>
              </div>

              {!isOwner && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleModeratePost(1)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-[2px] border cursor-pointer ${
                      video.userModerationVote === 1
                        ? 'rex-green-btn border-white/30'
                        : 'rex-dark-btn rex-themed-border rex-accent-text'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                    <span>Aprobar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeratePost(-1)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-[2px] border cursor-pointer ${
                      video.userModerationVote === -1
                        ? 'bg-[#dc2626] text-white border-[#fca5a5]'
                        : 'rex-dark-btn rex-themed-border text-[#ef4444]'
                    }`}
                  >
                    <X className="w-3 h-3" />
                    <span>Rechazar</span>
                  </button>
                </div>
              )}
            </div>

            {/* Description & clickable tags */}
            {video.description && (
              <div className="pt-3 border-t rex-divider space-y-2.5">
                <div className="text-sm opacity-90 whitespace-pre-line leading-relaxed max-w-[75ch] break-words">
                  <MemeticonText text={video.description} />
                </div>
                {video.tags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    <span className="opacity-70">Etiquetas:</span>
                    {video.tags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => onSelectTag(tag)}
                        className="rex-accent-text hover:underline font-mono-nums cursor-pointer"
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Workspace Card: Comments | Floating Annotations | Community Subtitles */}
          <div className="rex-themed-surface p-4 rex-bevel space-y-4">
            {video.contentType === 'video' ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b rex-divider pb-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('comments');
                      setDraftAnnotation(null);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-[2px] border cursor-pointer whitespace-nowrap ${
                      activeTab === 'comments'
                        ? 'rex-accent-fill border-white/20'
                        : 'rex-dark-btn rex-themed-border opacity-80 hover:opacity-100'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Comentarios ({comments.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('annotations')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-[2px] border cursor-pointer whitespace-nowrap ${
                      activeTab === 'annotations'
                        ? 'rex-accent-fill border-white/20'
                        : 'rex-dark-btn rex-themed-border opacity-80 hover:opacity-100'
                    }`}
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                    <span>Anotaciones ({annotations.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('subtitles');
                      setDraftAnnotation(null);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-[2px] border cursor-pointer whitespace-nowrap ${
                      activeTab === 'subtitles'
                        ? 'rex-accent-fill border-white/20'
                        : 'rex-dark-btn rex-themed-border opacity-80 hover:opacity-100'
                    }`}
                  >
                    <Captions className="w-3.5 h-3.5" />
                    <span>Subtítulos CC ({subtitles.length})</span>
                  </button>
                </div>

                <span className="text-[11px] opacity-65 font-mono-nums">
                  Pausa el video y usa las flechas ↑↓←→ para Snake
                </span>
              </div>
            ) : (
              <div className="flex items-center justify-between border-b rex-divider pb-2.5">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 rex-accent-text" />
                  <h2 className="text-sm font-bold">
                    Comentarios ({comments.length})
                  </h2>
                </div>
                <span className="text-[11px] opacity-70">
                  Califica cada comentario de 1 a 5 estrellas
                </span>
              </div>
            )}

            {activeTab === 'annotations' && video.contentType === 'video' ? (
              <AnnotationEditorPanel
                videoId={video.id}
                videoAuthorId={video.author.id}
                currentUserId={currentUser?.id ?? null}
                currentTime={playerTime}
                duration={playerDuration || video.durationSeconds}
                annotations={annotations}
                relatedVideos={related}
                draftAnnotation={draftAnnotation}
                onDraftChange={setDraftAnnotation}
                onAnnotationsChanged={(next) =>
                  setDetail((prev) => (prev ? { ...prev, annotations: next } : prev))
                }
                onSeekTo={triggerSeek}
                onRequireAuth={onRequireAuth}
              />
            ) : activeTab === 'subtitles' && video.contentType === 'video' ? (
              <SubtitleEditorPanel
                videoId={video.id}
                videoTitle={video.title}
                isAuthenticated={Boolean(currentUser)}
                currentTime={playerTime}
                subtitles={subtitles}
                onSubtitlesChanged={(next) =>
                  setDetail((prev) => (prev ? { ...prev, subtitles: next } : prev))
                }
                onSeekTo={triggerSeek}
                onRequireAuth={onRequireAuth}
              />
            ) : (
              <>
                <form onSubmit={handlePostComment} className="space-y-2.5">
                  {commentError && (
                    <div className="p-2.5 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
                      {commentError}
                    </div>
                  )}

                  <textarea
                    ref={commentTextareaRef}
                    rows={2}
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder={
                      currentUser
                        ? `Comenta como ${currentUser.displayName} (usa Memeticones o adjunta una imagen/GIF)...`
                        : 'Inicia sesión para comentar con Memeticones o adjuntar una imagen/GIF...'
                    }
                    className="w-full px-3 py-2 rex-input text-sm focus:outline-none resize-none"
                  />

                  {showMemeticonPicker && (
                    <MemeticonPicker
                      onSelect={(meme) => handleInsertMemeticon(meme.code)}
                      onClose={() => setShowMemeticonPicker(false)}
                    />
                  )}

                  {commentImagePreview && (
                    <div className="relative inline-block rex-themed-border bg-black overflow-hidden">
                      <img
                        src={commentImagePreview}
                        alt="Adjunto de comentario"
                        className="max-h-36 w-auto object-contain"
                      />
                      <button
                        type="button"
                        onClick={clearCommentImage}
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
                        ref={commentFileRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(e) => handleSelectCommentFile(e.target.files?.[0] ?? null)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!currentUser) {
                            onRequireAuth();
                            return;
                          }
                          commentFileRef.current?.click();
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rex-themed-border rex-dark-btn hover:opacity-100 cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5 rex-accent-text" />
                        <span>Adjuntar Imagen / GIF</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (!currentUser) {
                            onRequireAuth();
                            return;
                          }
                          setShowMemeticonPicker((v) => !v);
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rex-themed-border cursor-pointer ${
                          showMemeticonPicker
                            ? 'rex-accent-fill font-bold'
                            : 'rex-dark-btn hover:opacity-100'
                        }`}
                      >
                        <Smile className="w-3.5 h-3.5" />
                        <span>Memeticones</span>
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={postingComment || (!commentBody.trim() && !commentImageFile)}
                      className="px-4 py-1.5 text-xs font-bold border border-white/20 rex-green-btn rounded-[2px] disabled:opacity-50 cursor-pointer"
                    >
                      {postingComment ? 'Publicando...' : 'Publicar comentario'}
                    </button>
                  </div>
                </form>

                {comments.length === 0 ? (
                  <p className="text-xs opacity-70 py-2">
                    Todavía no hay comentarios. Sé el primero en opinar con un Memeticón o GIF.
                  </p>
                ) : (
                  <div className="divide-y rex-divider">
                    {comments.map((comment) => (
                      <div key={comment.id} className="py-3.5 flex gap-3">
                        <AvatarBox
                          displayName={comment.author.displayName}
                          avatarColor={comment.author.avatarColor}
                          avatarUrl={comment.author.avatarUrl}
                          countryCode={comment.author.countryCode}
                          roundedFull
                          sizeClass="w-8 h-8"
                          textClass="text-xs"
                          badgeSize={13}
                        />
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() => onSelectChannel(comment.author.username)}
                                className="font-bold hover:opacity-80 cursor-pointer"
                              >
                                {comment.author.displayName}
                              </button>
                              <span aria-hidden="true" className="opacity-50">·</span>
                              <span className="opacity-65">{formatRelativeDate(comment.createdAt)}</span>
                            </div>

                            <StarRating
                              size="sm"
                              ratingSum={comment.ratingSum}
                              ratingCount={comment.ratingCount}
                              userRating={comment.userRating}
                              onRate={(stars) => handleRateComment(comment.id, stars)}
                            />
                          </div>

                          {comment.body && (
                            <div className="text-sm opacity-95 leading-relaxed break-words">
                              <MemeticonText text={comment.body} />
                            </div>
                          )}

                          {comment.imageUrl && (
                            <div className="pt-1">
                              <img
                                src={comment.imageUrl}
                                alt="Imagen o GIF en comentario"
                                referrerPolicy="no-referrer"
                                className="max-h-60 w-auto rounded-[2px] rex-themed-border bg-black object-contain"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Related Queue Column */}
        <aside className="lg:col-span-4 space-y-3">
          <div className="rex-themed-surface p-3 rex-bevel">
            <h2 className="text-xs font-bold uppercase tracking-wider opacity-75 pb-2.5 mb-2.5 border-b rex-divider">
              A continuación en RexLand
            </h2>

            <div className="space-y-3">
              {related.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectVideo(item.id)}
                  className="w-full flex gap-2.5 text-left group cursor-pointer"
                >
                  <div className="relative w-32 aspect-video bg-black rex-themed-border overflow-hidden shrink-0">
                    <SafeThumbnail
                      src={item.thumbnailUrl}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-150"
                    />
                    {item.durationSeconds > 0 && (
                      <span className="absolute bottom-1 right-1 px-1 py-0.5 bg-black/85 text-[10px] font-mono-nums text-white rounded-[1px]">
                        {formatDuration(item.durationSeconds)}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="text-xs font-semibold group-hover:opacity-80 line-clamp-2 leading-snug">
                      {item.title}
                    </h3>
                    <div className="text-[11px] opacity-70 truncate">
                      {item.author.displayName} · {TYPE_LABELS[item.contentType]}
                    </div>
                    <div className="text-[11px] font-mono-nums opacity-65">
                      {item.ratingCount > 0
                        ? `${(item.ratingSum / item.ratingCount).toFixed(1)} ★ (${item.ratingCount})`
                        : 'Sin votos'}{' '}
                      · {formatCount(item.views)} vistas
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
