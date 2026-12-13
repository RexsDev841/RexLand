import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Bell,
  Check,
  CheckCheck,
  Mail,
  MessageCircle,
  MessageSquare,
  ShieldCheck,
  Star,
  Trash2,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import { apiFetch, readJsonSafe } from '../lib/api';
import { formatRelativeDate } from '../lib/format';
import type { NotificationItem, NotificationType, User } from '../types';
import { AvatarBox } from './AvatarBox';
import { MemeticonText } from './MemeticonText';

interface NotificationsViewProps {
  currentUser: User | null;
  unreadCount: number;
  latestNotification: { notification: NotificationItem; unreadCount: number } | null;
  onUnreadCountChange: (count: number) => void;
  onRequireAuth: () => void;
  onNavigateFromNotification: (item: NotificationItem) => void;
  onBackHome: () => void;
}

type NotificationFilter = 'all' | 'unread' | 'interactions' | 'chat' | 'community';

const FILTER_TABS: Array<{ id: NotificationFilter; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'unread', label: 'Sin leer' },
  { id: 'interactions', label: 'Interacciones' },
  { id: 'chat', label: 'Chats y Zumbidos' },
  { id: 'community', label: 'Comunidad' },
];

function getNotificationIcon(type: NotificationType) {
  switch (type) {
    case 'comment':
    case 'forum_reply':
      return <MessageSquare className="w-4 h-4 text-[#4ade80]" />;
    case 'post_rating':
    case 'comment_rating':
      return <Star className="w-4 h-4 text-[#facc15] fill-current" />;
    case 'subscribe':
      return <UserPlus className="w-4 h-4 text-[#38bdf8]" />;
    case 'bulletin':
      return <Mail className="w-4 h-4 text-[#a78bfa]" />;
    case 'private_message':
      return <MessageCircle className="w-4 h-4 text-[#34d399]" />;
    case 'nudge':
      return <Zap className="w-4 h-4 text-[#facc15] fill-current" />;
    case 'group_request':
    case 'group_approved':
      return <Users className="w-4 h-4 text-[#60a5fa]" />;
    case 'moderation':
      return <ShieldCheck className="w-4 h-4 text-[#4ade80]" />;
    case 'badge':
      return <Award className="w-4 h-4 text-[#f59e0b]" />;
    default:
      return <Bell className="w-4 h-4 rex-accent-text" />;
  }
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  currentUser,
  unreadCount,
  latestNotification,
  onUnreadCountChange,
  onRequireAuth,
  onNavigateFromNotification,
  onBackHome,
}) => {
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const loadNotifications = useCallback(async () => {
    if (!currentUser) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/notifications?filter=${filter}`);
      const data = await readJsonSafe<{
        notifications?: NotificationItem[];
        unreadCount?: number;
        error?: string;
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'No se pudieron cargar las notificaciones.');
      }
      setItems(Array.isArray(data.notifications) ? data.notifications : []);
      if (typeof data.unreadCount === 'number') {
        onUnreadCountChange(data.unreadCount);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de conexión.');
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id, filter, onUnreadCountChange]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  // Append newly arrived real-time WebSocket notification without refetching
  useEffect(() => {
    if (!latestNotification || !currentUser) return;
    const incoming = latestNotification.notification;
    if (incoming.recipientId !== currentUser.id) return;

    const matchesFilter =
      filter === 'all' ||
      filter === 'unread' ||
      (filter === 'interactions' &&
        ['comment', 'comment_rating', 'post_rating', 'forum_reply'].includes(incoming.type)) ||
      (filter === 'chat' && ['private_message', 'nudge'].includes(incoming.type)) ||
      (filter === 'community' &&
        ['subscribe', 'bulletin', 'group_request', 'group_approved', 'moderation', 'badge'].includes(
          incoming.type,
        ));

    if (!matchesFilter) return;

    setItems((prev) => {
      if (prev.some((n) => n.id === incoming.id)) return prev;
      return [incoming, ...prev];
    });
  }, [latestNotification, currentUser?.id, filter]);

  const handleMarkRead = async (item: NotificationItem) => {
    if (item.isRead) return;
    try {
      const res = await apiFetch(`/api/notifications/${item.id}/read`, { method: 'POST' });
      const data = await readJsonSafe<{ unreadCount?: number }>(res);
      if (res.ok) {
        setItems((prev) => {
          const updated = prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n));
          return filter === 'unread' ? updated.filter((n) => !n.isRead) : updated;
        });
        if (typeof data.unreadCount === 'number') {
          onUnreadCountChange(data.unreadCount);
        }
      }
    } catch {
      // ignore transient error
    }
  };

  const handleOpenNotification = async (item: NotificationItem) => {
    if (!item.isRead) {
      await handleMarkRead(item);
    }
    onNavigateFromNotification(item);
  };

  const handleMarkAllRead = async () => {
    setBusyAction(true);
    setError(null);
    try {
      const res = await apiFetch('/api/notifications/read-all', { method: 'POST' });
      const data = await readJsonSafe<{ unreadCount?: number; error?: string }>(res);
      if (!res.ok) {
        setError(data.error || 'No se pudieron marcar las notificaciones como leídas.');
        return;
      }
      setItems((prev) =>
        filter === 'unread' ? [] : prev.map((n) => ({ ...n, isRead: true })),
      );
      onUnreadCountChange(typeof data.unreadCount === 'number' ? data.unreadCount : 0);
    } catch {
      setError('Error de conexión al marcar notificaciones.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleClearRead = async () => {
    setBusyAction(true);
    setError(null);
    try {
      const res = await apiFetch('/api/notifications?scope=read', { method: 'DELETE' });
      const data = await readJsonSafe<{ unreadCount?: number; error?: string }>(res);
      if (!res.ok) {
        setError(data.error || 'No se pudieron limpiar las notificaciones leídas.');
        return;
      }
      setItems((prev) => prev.filter((n) => !n.isRead));
      if (typeof data.unreadCount === 'number') {
        onUnreadCountChange(data.unreadCount);
      }
    } catch {
      setError('Error de conexión al limpiar notificaciones.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteOne = async (id: number) => {
    setError(null);
    try {
      const res = await apiFetch(`/api/notifications/${id}`, { method: 'DELETE' });
      const data = await readJsonSafe<{ unreadCount?: number; error?: string }>(res);
      if (!res.ok) {
        setError(data.error || 'No se pudo eliminar la notificación.');
        return;
      }
      setItems((prev) => prev.filter((n) => n.id !== id));
      if (typeof data.unreadCount === 'number') {
        onUnreadCountChange(data.unreadCount);
      }
    } catch {
      setError('Error de conexión al eliminar la notificación.');
    }
  };

  if (!currentUser) {
    return (
      <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-8 space-y-4">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 text-xs font-medium opacity-80 hover:opacity-100 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Volver a portada</span>
        </button>

        <div className="p-10 rex-themed-surface rex-bevel text-center space-y-3">
          <Bell className="w-9 h-9 rex-accent-text mx-auto" />
          <h1 className="text-lg font-bold">Centro de Notificaciones</h1>
          <p className="text-xs opacity-75 max-w-md mx-auto">
            Inicia sesión para recibir alertas en tiempo real cuando comenten tus publicaciones,
            te califiquen con estrellas, te envíen un Zumbido, un boletín o respondan en el foro.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-5 py-2 text-xs font-bold rex-green-btn rounded-[2px] border border-white/25 cursor-pointer"
          >
            Iniciar sesión
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1060px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 text-xs font-medium opacity-80 hover:opacity-100 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Volver a portada</span>
        </button>

        <span className="text-xs font-mono-nums rex-accent-text font-bold">
          {unreadCount} sin leer
        </span>
      </div>

      {/* Header & Bulk Actions */}
      <section className="rex-themed-surface rex-bevel p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Bell className="w-5 h-5 rex-accent-text" />
              <h1 className="text-lg sm:text-xl font-bold">Centro de Notificaciones</h1>
            </div>
            <p className="text-xs opacity-75">
              Comentarios, calificaciones en estrellas, suscripciones, boletines, chats privados,
              zumbidos, foro, grupos y moderación en tiempo real.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyAction || unreadCount === 0}
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rex-dark-btn rex-themed-border disabled:opacity-45 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5 rex-accent-text" />
              <span>Marcar todas leídas</span>
            </button>
            <button
              type="button"
              disabled={busyAction || items.every((n) => !n.isRead)}
              onClick={handleClearRead}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rex-dark-btn rex-themed-border disabled:opacity-45 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpiar leídas</span>
            </button>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t rex-divider">
          {FILTER_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-[2px] rex-themed-border cursor-pointer ${
                filter === t.id
                  ? 'rex-accent-fill font-bold'
                  : 'rex-dark-btn opacity-80 hover:opacity-100'
              }`}
            >
              {t.label}
              {t.id === 'unread' && unreadCount > 0 ? ` (${unreadCount})` : ''}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div className="p-4 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] flex items-center justify-between gap-3 text-xs text-[#fca5a5]">
          <span>{error}</span>
          <button
            type="button"
            onClick={loadNotifications}
            className="px-3 py-1 bg-[#7f1d1d] text-white rounded-[2px] cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Notifications List */}
      {loading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rex-themed-surface p-4 space-y-2">
              <div className="h-4 w-2/3 rex-subpanel animate-pulse" />
              <div className="h-3 w-1/3 rex-subpanel animate-pulse" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="p-10 rex-themed-surface rex-bevel text-center space-y-2">
          <Bell className="w-8 h-8 rex-accent-text mx-auto opacity-80" />
          <h2 className="text-sm font-bold">
            {filter === 'unread'
              ? 'No tienes notificaciones pendientes por leer'
              : 'Tu bandeja de notificaciones está al día'}
          </h2>
          <p className="text-xs opacity-70 max-w-md mx-auto">
            Aquí aparecerán avisos instantáneos cuando alguien interactúe con tus videos, imágenes,
            audios, hilos del foro, grupos o te envíe un mensaje privado.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <article
              key={item.id}
              style={
                !item.isRead
                  ? { borderLeftWidth: '4px', borderLeftColor: 'var(--rex-accent)' }
                  : undefined
              }
              className={`rex-themed-surface p-3.5 flex items-start justify-between gap-3 ${
                !item.isRead ? 'rex-bevel' : 'opacity-80'
              }`}
            >
              <button
                type="button"
                onClick={() => handleOpenNotification(item)}
                className="flex items-start gap-3 flex-1 min-w-0 text-left cursor-pointer group"
              >
                <div className="mt-0.5 shrink-0">
                  {item.actor ? (
                    <div className="relative">
                      <AvatarBox
                        displayName={item.actor.displayName}
                        avatarColor={item.actor.avatarColor}
                        avatarUrl={item.actor.avatarUrl}
                        countryCode={item.actor.countryCode}
                        roundedFull
                        sizeClass="w-9 h-9"
                        textClass="text-xs"
                        badgeSize={13}
                      />
                      <span className="absolute -bottom-1 -left-1 w-5 h-5 rex-themed-surface rex-themed-border rounded-[2px] flex items-center justify-center">
                        {getNotificationIcon(item.type)}
                      </span>
                    </div>
                  ) : (
                    <div className="w-9 h-9 rex-subpanel rex-themed-border flex items-center justify-center">
                      {getNotificationIcon(item.type)}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs sm:text-sm font-bold group-hover:underline break-words">
                      {item.title}
                    </span>
                    {!item.isRead && (
                      <span className="px-1.5 py-0.5 text-[10px] font-mono-nums font-bold rex-accent-fill rounded-[1px]">
                        NUEVA
                      </span>
                    )}
                  </div>

                  {item.body && (
                    <div className="text-xs opacity-80 line-clamp-2 break-words">
                      <MemeticonText text={item.body} />
                    </div>
                  )}

                  <div className="text-[11px] font-mono-nums opacity-65">
                    {formatRelativeDate(item.createdAt)}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                {!item.isRead && (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(item)}
                    title="Marcar como leída"
                    aria-label="Marcar como leída"
                    className="p-1.5 rex-dark-btn rex-themed-border cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 rex-accent-text" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDeleteOne(item.id)}
                  title="Eliminar notificación"
                  aria-label="Eliminar notificación"
                  className="p-1.5 rex-dark-btn rex-themed-border opacity-75 hover:opacity-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
