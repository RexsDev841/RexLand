import React, { useCallback, useEffect, useState } from 'react';
import { Check, Flag, Play, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { AvatarBox } from './AvatarBox';
import { SafeThumbnail } from './SafeThumbnail';
import { apiFetch, readJsonSafe } from '../lib/api';
import { formatRelativeDate } from '../lib/format';
import type { FeedVideo, ModerationStatus, User, UserReportItem } from '../types';

interface ModerationViewProps {
  currentUser: User | null;
  onRequireAuth: () => void;
  onSelectVideo: (id: number) => void;
  onSelectChannel: (username: string) => void;
  onRefreshUser?: () => void;
}

const STATUS_LABELS: Record<ModerationStatus, string> = {
  pending: 'En revisión comunitaria',
  approved: 'Aprobado por la comunidad',
  rejected: 'Rechazado y oculto',
};

export const ModerationView: React.FC<ModerationViewProps> = ({
  currentUser,
  onRequireAuth,
  onSelectVideo,
  onSelectChannel,
  onRefreshUser,
}) => {
  const [sectionTab, setSectionTab] = useState<'posts' | 'reports'>('posts');
  const [statusFilter, setStatusFilter] = useState<'pending' | 'all' | 'approved' | 'rejected'>(
    'pending',
  );
  const [reportFilter, setReportFilter] = useState<'pending' | 'reviewed' | 'dismissed' | 'all'>(
    'pending',
  );

  const [items, setItems] = useState<FeedVideo[]>([]);
  const [reports, setReports] = useState<UserReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [voteError, setVoteError] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      if (sectionTab === 'posts') {
        const res = await apiFetch(`/api/moderation?status=${statusFilter}`);
        const data = await readJsonSafe<{ items?: FeedVideo[]; error?: string }>(res);
        if (!res.ok) throw new Error(data.error || 'No se pudo cargar la cola.');
        setItems(data.items || []);
      } else {
        const res = await apiFetch(`/api/moderation/reports?status=${reportFilter}`);
        const data = await readJsonSafe<{ reports?: UserReportItem[]; error?: string }>(res);
        if (!res.ok) throw new Error(data.error || 'No se pudieron cargar los reportes.');
        setReports(data.reports || []);
      }
    } catch (err) {
      setVoteError(err instanceof Error ? err.message : 'Error de conexión.');
    } finally {
      setLoading(false);
    }
  }, [sectionTab, statusFilter, reportFilter]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    const onRexEvent = (evt: Event) => {
      const detailEvt = (evt as CustomEvent<{ event?: string }>).detail;
      if (!detailEvt?.event) return;
      if (
        detailEvt.event === 'moderation:updated' ||
        detailEvt.event === 'post:created' ||
        detailEvt.event === 'report:created' ||
        detailEvt.event === 'report:updated'
      ) {
        loadQueue();
      }
    };
    window.addEventListener('rex:event', onRexEvent);
    return () => window.removeEventListener('rex:event', onRexEvent);
  }, [loadQueue]);

  const handleModerate = async (postId: number, vote: 1 | -1) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setVoteError(null);
    try {
      const res = await apiFetch(`/api/videos/${postId}/moderate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vote }),
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setVoteError(data.error || 'No se pudo registrar tu voto.');
        return;
      }
      await loadQueue();
      onRefreshUser?.();
    } catch {
      setVoteError('Error de conexión al enviar tu voto.');
    }
  };

  const handleResolveReport = async (reportId: number, status: 'reviewed' | 'dismissed') => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setVoteError(null);
    try {
      const res = await apiFetch(`/api/moderation/reports/${reportId}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setVoteError(data.error || 'No se pudo actualizar el reporte.');
        return;
      }
      await loadQueue();
    } catch {
      setVoteError('Error de conexión al actualizar el reporte.');
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      <div className="rex-themed-surface rex-bevel p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold">Moderación Comunitaria y Reportes</h1>
            <p className="text-xs opacity-75">
              Vota para aprobar o rechazar publicaciones nuevas (+5 pts por voto) o revisa reportes enviados por los usuarios.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSectionTab('posts')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rex-themed-border cursor-pointer ${
                sectionTab === 'posts' ? 'rex-accent-fill' : 'rex-dark-btn opacity-80'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Publicaciones</span>
            </button>
            <button
              type="button"
              onClick={() => setSectionTab('reports')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rex-themed-border cursor-pointer ${
                sectionTab === 'reports' ? 'rex-accent-fill' : 'rex-dark-btn opacity-80'
              }`}
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Reportes de Usuarios</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t rex-divider">
          {sectionTab === 'posts'
            ? (
                [
                  { id: 'pending', label: 'Pendientes' },
                  { id: 'approved', label: 'Aprobados' },
                  { id: 'rejected', label: 'Rechazados' },
                  { id: 'all', label: 'Todos' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-medium rex-themed-border cursor-pointer ${
                    statusFilter === tab.id ? 'rex-accent-fill font-bold' : 'rex-dark-btn opacity-80'
                  }`}
                >
                  {tab.label}
                </button>
              ))
            : (
                [
                  { id: 'pending', label: 'Reportes pendientes' },
                  { id: 'reviewed', label: 'Atendidos' },
                  { id: 'dismissed', label: 'Descartados' },
                  { id: 'all', label: 'Todos' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setReportFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-medium rex-themed-border cursor-pointer ${
                    reportFilter === tab.id ? 'rex-accent-fill font-bold' : 'rex-dark-btn opacity-80'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
        </div>
      </div>

      {voteError && (
        <div className="p-3 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
          {voteError}
        </div>
      )}

      {loading ? (
        <div className="h-44 rex-themed-surface animate-pulse" />
      ) : sectionTab === 'posts' ? (
        items.length === 0 ? (
          <div className="p-10 rex-themed-surface rex-bevel text-center space-y-2">
            <ShieldCheck className="w-8 h-8 rex-accent-text mx-auto" />
            <div className="text-sm font-bold">No hay publicaciones en esta cola de moderación</div>
            <p className="text-xs opacity-75 max-w-md mx-auto">
              Cuando los usuarios suban videos, imágenes, textos o pistas de audio, aparecerán aquí para revisión comunitaria.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {items.map((item) => {
              const isSelf = currentUser?.id === item.author.id;
              return (
                <article
                  key={item.id}
                  className="rex-themed-surface rex-bevel p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectVideo(item.id)}
                      className="relative w-36 aspect-video bg-black rex-themed-border overflow-hidden shrink-0 cursor-pointer"
                    >
                      <SafeThumbnail
                        src={item.thumbnailUrl}
                        alt={item.title}
                        className="w-full h-full object-cover"
                      />
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-[11px] font-mono-nums rex-accent-text font-bold">
                        {STATUS_LABELS[item.moderationStatus]}
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectVideo(item.id)}
                        className="text-left text-sm font-bold hover:underline line-clamp-2 cursor-pointer"
                      >
                        {item.title}
                      </button>
                      <div className="text-xs opacity-75 line-clamp-2">{item.description}</div>
                      <div className="text-[11px] font-mono-nums opacity-65">
                        Por{' '}
                        <button
                          type="button"
                          onClick={() => onSelectChannel(item.author.username)}
                          className="hover:underline cursor-pointer"
                        >
                          @{item.author.username}
                        </button>{' '}
                        · {formatRelativeDate(item.createdAt)}
                      </div>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t rex-divider flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-mono-nums">
                      <span className="rex-accent-text font-bold">{item.approveVotes} a favor</span>
                      <span className="mx-1.5 opacity-50">/</span>
                      <span className="text-[#ef4444] font-bold">{item.rejectVotes} en contra</span>
                    </div>

                    {isSelf ? (
                      <span className="text-[11px] opacity-65 inline-flex items-center gap-1">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Tu propia publicación
                      </span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectVideo(item.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rex-dark-btn rex-themed-border cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          <span>Revisar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleModerate(item.id, 1)}
                          className={`inline-flex items-center gap-1 px-3 py-1 text-xs font-bold rounded-[2px] border cursor-pointer ${
                            item.userModerationVote === 1
                              ? 'rex-green-btn border-white/40'
                              : 'rex-dark-btn rex-themed-border rex-accent-text'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Aprobar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleModerate(item.id, -1)}
                          className={`inline-flex items-center gap-1 px-3 py-1 text-xs font-bold rounded-[2px] border cursor-pointer ${
                            item.userModerationVote === -1
                              ? 'bg-[#dc2626] text-white border-[#fca5a5]'
                              : 'rex-dark-btn rex-themed-border text-[#ef4444]'
                          }`}
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Rechazar</span>
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : reports.length === 0 ? (
        <div className="p-10 rex-themed-surface rex-bevel text-center space-y-2">
          <Flag className="w-8 h-8 rex-accent-text mx-auto" />
          <div className="text-sm font-bold">No hay reportes de usuarios en este estado</div>
          <p className="text-xs opacity-75 max-w-md mx-auto">
            Cualquier usuario puede reportar perfiles o mensajes privados por gore, XXX, acoso o spam.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {reports.map((rep) => (
            <article
              key={rep.id}
              className="rex-themed-surface rex-bevel p-4 space-y-3 flex flex-col justify-between"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="px-2 py-0.5 font-mono-nums font-bold rex-accent-fill rounded-[2px]">
                    {rep.status === 'pending'
                      ? 'PENDIENTE'
                      : rep.status === 'reviewed'
                        ? 'ATENDIDO'
                        : 'DESCARTADO'}
                  </span>
                  <span className="font-mono-nums opacity-65">
                    {rep.context} · {formatRelativeDate(rep.createdAt)}
                  </span>
                </div>

                <div className="flex items-center gap-3 p-2.5 rex-subpanel rex-themed-border">
                  <AvatarBox
                    displayName={rep.reportedUser.displayName}
                    avatarColor={rep.reportedUser.avatarColor}
                    avatarUrl={rep.reportedUser.avatarUrl}
                    countryCode={rep.reportedUser.countryCode}
                    roundedFull
                    sizeClass="w-10 h-10"
                    textClass="text-xs"
                    badgeSize={14}
                  />
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onSelectChannel(rep.reportedUser.username)}
                      className="text-sm font-bold hover:underline truncate cursor-pointer"
                    >
                      {rep.reportedUser.displayName} (@{rep.reportedUser.username})
                    </button>
                    <div className="text-[11px] font-mono-nums opacity-70">
                      Nv.{rep.reportedUser.level} · {rep.reportedUser.rankTitle}
                    </div>
                  </div>
                </div>

                <div className="space-y-1 text-xs">
                  <div>
                    <strong>Motivo:</strong> <span className="text-[#ef4444] font-semibold">{rep.reason}</span>
                  </div>
                  {rep.details && (
                    <p className="opacity-85 whitespace-pre-line">{rep.details}</p>
                  )}
                  <div className="text-[11px] opacity-65">
                    Reportado por @{rep.reporter.username}
                  </div>
                </div>
              </div>

              {rep.status === 'pending' && (
                <div className="pt-2.5 border-t rex-divider flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => handleResolveReport(rep.id, 'dismissed')}
                    className="px-3 py-1 text-xs font-bold rex-dark-btn rex-themed-border cursor-pointer"
                  >
                    Descartar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleResolveReport(rep.id, 'reviewed')}
                    className="inline-flex items-center gap-1 px-3 py-1 text-xs font-bold rex-green-btn rounded-[2px] cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Marcar atendido</span>
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
