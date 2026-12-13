import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mail, Play, Send, Smile, Trash2, Users } from 'lucide-react';
import { AvatarBox } from './AvatarBox';
import { MemeticonPicker } from './MemeticonPicker';
import { MemeticonText } from './MemeticonText';
import { SafeThumbnail } from './SafeThumbnail';
import { apiFetch, readJsonSafe } from '../lib/api';
import { formatCount, formatRelativeDate } from '../lib/format';
import type { ChannelBulletin, FeedVideo, User } from '../types';

interface BulletinsViewProps {
  currentUser: User | null;
  onRequireAuth: () => void;
  onSelectChannel: (username: string) => void;
  onSelectVideo: (videoId: number) => void;
}

type BulletinTab = 'inbox' | 'all' | 'sent';

export const BulletinsView: React.FC<BulletinsViewProps> = ({
  currentUser,
  onRequireAuth,
  onSelectChannel,
  onSelectVideo,
}) => {
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);

  const [inbox, setInbox] = useState<ChannelBulletin[]>([]);
  const [sent, setSent] = useState<ChannelBulletin[]>([]);
  const [allRecent, setAllRecent] = useState<ChannelBulletin[]>([]);
  const [myVideos, setMyVideos] = useState<FeedVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<BulletinTab>(currentUser ? 'inbox' : 'all');

  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [showMemeticons, setShowMemeticons] = useState(false);
  const [attachedVideoId, setAttachedVideoId] = useState<string>('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentNotice, setSentNotice] = useState<string | null>(null);

  const loadBulletins = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/bulletins');
      const data = await readJsonSafe<{
        inbox?: ChannelBulletin[];
        sent?: ChannelBulletin[];
        allRecent?: ChannelBulletin[];
      }>(res);
      if (res.ok) {
        setInbox(data.inbox || []);
        setSent(data.sent || []);
        setAllRecent(data.allRecent || []);
      }
    } catch {
      // ignore network glitches
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id]);

  useEffect(() => {
    loadBulletins();
  }, [loadBulletins]);

  useEffect(() => {
    if (currentUser) {
      apiFetch(`/api/channels/${encodeURIComponent(currentUser.username)}`)
        .then(async (r) => {
          const data = await readJsonSafe<{ videos?: FeedVideo[] }>(r);
          if (r.ok) setMyVideos(data.videos || []);
        })
        .catch(() => {});
    } else {
      setMyVideos([]);
      if (tab !== 'all') setTab('all');
    }
  }, [currentUser?.username]);

  // Real-time WebSocket bus listener for incoming bulletins
  useEffect(() => {
    const onRexEvent = (evt: Event) => {
      const detailEvt = (evt as CustomEvent<{ event?: string }>).detail;
      if (detailEvt?.event === 'bulletin:created') {
        loadBulletins();
      }
    };
    window.addEventListener('rex:event', onRexEvent);
    return () => {
      window.removeEventListener('rex:event', onRexEvent);
    };
  }, [loadBulletins]);

  const handleInsertMemeticon = (code: string) => {
    const tokenText = `[meme:${code}]`;
    const el = bodyTextareaRef.current;
    if (!el) {
      setBody((prev) => (prev ? `${prev} ${tokenText} ` : `${tokenText} `));
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const before = body.slice(0, start);
    const after = body.slice(end);
    const padLeft = before && !before.endsWith(' ') ? ' ' : '';
    const padRight = after && !after.startsWith(' ') ? ' ' : ' ';
    const nextVal = `${before}${padLeft}${tokenText}${padRight}${after}`;
    setBody(nextVal);
    requestAnimationFrame(() => {
      el.focus();
      const cursorPos = before.length + padLeft.length + tokenText.length + padRight.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const handleSendBulletin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const cleanSubject = subject.trim();
    const cleanBody = body.trim();
    if (cleanSubject.length < 2 || cleanBody.length < 3) {
      setError('Escribe un asunto y el mensaje del boletín para tus suscriptores.');
      return;
    }

    setSending(true);
    setError(null);
    setSentNotice(null);
    try {
      const res = await apiFetch('/api/bulletins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: cleanSubject,
          body: cleanBody,
          attachedVideoId: attachedVideoId ? Number.parseInt(attachedVideoId, 10) : null,
        }),
      });
      const data = await readJsonSafe<{ bulletin?: ChannelBulletin; error?: string }>(res);
      if (!res.ok) {
        setError(data.error || 'No se pudo enviar el boletín.');
        return;
      }

      setSubject('');
      setBody('');
      setShowMemeticons(false);
      setAttachedVideoId('');
      setSentNotice(
        `Boletín enviado a ${formatCount(data.bulletin?.recipientCount ?? currentUser.subscriberCount)} suscriptores.`,
      );
      setTab('sent');
      loadBulletins();
    } catch {
      setError('Error de conexión al enviar el boletín.');
    } finally {
      setSending(false);
    }
  };

  const handleDeleteBulletin = async (id: number) => {
    if (!currentUser) return;
    setError(null);
    try {
      const res = await apiFetch(`/api/bulletins/${id}`, {
        method: 'DELETE',
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setError(data.error || 'No se pudo eliminar el boletín.');
        return;
      }
      setSent((prev) => prev.filter((b) => b.id !== id));
      setAllRecent((prev) => prev.filter((b) => b.id !== id));
      setInbox((prev) => prev.filter((b) => b.id !== id));
    } catch {
      setError('Error de conexión al eliminar el boletín.');
    }
  };

  const visibleList = tab === 'inbox' ? inbox : tab === 'sent' ? sent : allRecent;

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rex-themed-surface px-4 py-3 rex-bevel">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 rex-accent-text" />
            <h1 className="text-base font-bold">Boletines para Suscriptores</h1>
          </div>
          <p className="text-xs opacity-75">
            Anuncios directos estilo 2009: envía novedades, estrenos o enlaces a quienes siguen tu canal.
          </p>
        </div>

        <div className="flex items-center gap-1 p-0.5 rex-subpanel rex-themed-border shrink-0">
          {currentUser && (
            <button
              type="button"
              onClick={() => setTab('inbox')}
              className={`px-3 py-1 text-xs font-medium rounded-[2px] cursor-pointer whitespace-nowrap ${
                tab === 'inbox' ? 'rex-accent-fill font-bold' : 'opacity-75 hover:opacity-100'
              }`}
            >
              Bandeja ({inbox.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('all')}
            className={`px-3 py-1 text-xs font-medium rounded-[2px] cursor-pointer whitespace-nowrap ${
              tab === 'all' ? 'rex-accent-fill font-bold' : 'opacity-75 hover:opacity-100'
            }`}
          >
            Todos ({allRecent.length})
          </button>
          {currentUser && (
            <button
              type="button"
              onClick={() => setTab('sent')}
              className={`px-3 py-1 text-xs font-medium rounded-[2px] cursor-pointer whitespace-nowrap ${
                tab === 'sent' ? 'rex-accent-fill font-bold' : 'opacity-75 hover:opacity-100'
              }`}
            >
              Enviados ({sent.length})
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Composer Column */}
        <section className="lg:col-span-5 rex-themed-surface p-4 rex-bevel space-y-3">
          <div className="flex items-center justify-between border-b rex-divider pb-2.5">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Send className="w-4 h-4 rex-accent-text" />
              <h2>Enviar boletín a tus suscriptores</h2>
            </div>
            {currentUser && (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono-nums rex-accent-text">
                <Users className="w-3.5 h-3.5" />
                {formatCount(currentUser.subscriberCount)} subs
              </span>
            )}
          </div>

          {error && (
            <div className="p-2.5 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
              {error}
            </div>
          )}
          {sentNotice && (
            <div className="p-2.5 bg-[#0f2916] border border-[#22c55e]/60 rounded-[2px] text-xs text-[#86efac]">
              {sentNotice}
            </div>
          )}

          <form onSubmit={handleSendBulletin} className="space-y-3">
            <div>
              <label className="block text-xs font-medium opacity-80 mb-1">Asunto del boletín</label>
              <input
                type="text"
                maxLength={140}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Ej: ¡Nuevo documental largo este fin de semana!"
                className="w-full px-3 py-2 rex-input text-sm focus:outline-none"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium opacity-80">Mensaje para tus suscriptores</label>
                <button
                  type="button"
                  onClick={() => {
                    if (!currentUser) {
                      onRequireAuth();
                      return;
                    }
                    setShowMemeticons((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rex-themed-border cursor-pointer ${
                    showMemeticons ? 'rex-accent-fill font-bold' : 'rex-dark-btn'
                  }`}
                >
                  <Smile className="w-3.5 h-3.5" />
                  <span>Memeticones</span>
                </button>
              </div>
              <textarea
                ref={bodyTextareaRef}
                rows={4}
                maxLength={2000}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={
                  currentUser
                    ? 'Escribe un aviso, resumen de tu semana o agrega Memeticones...'
                    : 'Inicia sesión para enviar boletines a los suscriptores de tu canal...'
                }
                className="w-full px-3 py-2 rex-input text-sm focus:outline-none resize-none"
              />
              {showMemeticons && (
                <MemeticonPicker
                  onSelect={(m) => handleInsertMemeticon(m.code)}
                  onClose={() => setShowMemeticons(false)}
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium opacity-80 mb-1">
                Adjuntar una publicación tuya (opcional)
              </label>
              <select
                value={attachedVideoId}
                onChange={(e) => setAttachedVideoId(e.target.value)}
                disabled={!currentUser || myVideos.length === 0}
                className="w-full px-2.5 py-2 rex-input text-xs"
              >
                <option value="">Sin publicación adjunta</option>
                {myVideos.map((v) => (
                  <option key={v.id} value={String(v.id)}>
                    {v.title}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={sending}
              className="w-full py-2 text-xs font-bold rex-green-btn rounded-[2px] border border-white/20 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {sending
                  ? 'Enviando boletín...'
                  : currentUser
                    ? 'Enviar boletín a suscriptores'
                    : 'Inicia sesión para enviar'}
              </span>
            </button>
          </form>
        </section>

        {/* Bulletins Stream Column */}
        <section className="lg:col-span-7 space-y-3">
          {loading ? (
            <div className="p-6 rex-themed-surface rex-bevel animate-pulse text-xs opacity-70">
              Cargando boletines...
            </div>
          ) : visibleList.length === 0 ? (
            <div className="p-8 rex-themed-surface rex-bevel text-center space-y-2">
              <Mail className="w-7 h-7 rex-accent-text mx-auto" />
              <p className="text-sm font-bold">
                {tab === 'inbox'
                  ? 'Tu bandeja de suscripciones está vacía'
                  : tab === 'sent'
                    ? 'Todavía no has enviado ningún boletín'
                    : 'Aún no hay boletines publicados'}
              </p>
              <p className="text-xs opacity-70">
                {tab === 'inbox'
                  ? 'Suscríbete a canales desde sus videos o explora la pestaña "Todos" para ver boletines de creadores.'
                  : 'Usa el formulario de la izquierda para mandar tu primer boletín a tus suscriptores.'}
              </p>
            </div>
          ) : (
            visibleList.map((b) => {
              const isAuthor = currentUser?.id === b.authorId;
              return (
                <article key={b.id} className="rex-themed-surface p-4 rex-bevel space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectChannel(b.author.username)}
                      className="flex items-center gap-2.5 text-left group cursor-pointer"
                    >
                      <AvatarBox
                        displayName={b.author.displayName}
                        avatarColor={b.author.avatarColor}
                        avatarUrl={b.author.avatarUrl}
                        countryCode={b.author.countryCode}
                        roundedFull
                        sizeClass="w-9 h-9"
                        textClass="text-xs"
                        badgeSize={14}
                      />
                      <div>
                        <div className="text-xs font-bold group-hover:opacity-80">
                          {b.author.displayName}
                        </div>
                        <div className="text-[11px] font-mono-nums opacity-65">
                          @{b.author.username} · {formatRelativeDate(b.createdAt)} ·{' '}
                          {formatCount(b.recipientCount)} destinatarios
                        </div>
                      </div>
                    </button>

                    {isAuthor && (
                      <button
                        type="button"
                        onClick={() => handleDeleteBulletin(b.id)}
                        title="Eliminar boletín"
                        aria-label="Eliminar boletín"
                        className="p-1.5 bg-[#2a1212] border border-[#7f1d1d] text-[#fca5a5] rounded-[2px] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="text-sm font-bold rex-accent-text">{b.subject}</h3>
                    <div className="text-sm opacity-90 whitespace-pre-line leading-relaxed break-words">
                      <MemeticonText text={b.body} />
                    </div>
                  </div>

                  {b.attachedVideoId && b.attachedVideoTitle && (
                    <button
                      type="button"
                      onClick={() => onSelectVideo(b.attachedVideoId!)}
                      className="w-full flex items-center gap-3 p-2 rex-subpanel rex-themed-border text-left group cursor-pointer hover:opacity-90"
                    >
                      {b.attachedVideoThumb && (
                        <div className="relative w-24 aspect-video bg-black shrink-0 overflow-hidden rounded-[2px]">
                          <SafeThumbnail
                            src={b.attachedVideoThumb}
                            alt={b.attachedVideoTitle}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-mono-nums rex-accent-text">
                          Publicación adjunta
                        </div>
                        <div className="text-xs font-bold truncate group-hover:underline">
                          {b.attachedVideoTitle}
                        </div>
                      </div>
                      <Play className="w-4 h-4 rex-accent-text shrink-0 mr-1" />
                    </button>
                  )}
                </article>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
};
