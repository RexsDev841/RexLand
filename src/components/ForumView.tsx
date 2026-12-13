import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  FolderPlus,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  Plus,
  Search,
  Send,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import { AvatarBox } from './AvatarBox';
import { MemeticonPicker } from './MemeticonPicker';
import { MemeticonText } from './MemeticonText';
import { apiFetch, readJsonSafe } from '../lib/api';
import { formatCount, formatRelativeDate } from '../lib/format';
import type { ForumCategory, ForumReply, ForumThread, User } from '../types';

interface ForumViewProps {
  currentUser: User | null;
  onRequireAuth: () => void;
  onSelectChannel: (username: string) => void;
  onRefreshUser?: () => void;
}

export const ForumView: React.FC<ForumViewProps> = ({
  currentUser,
  onRequireAuth,
  onSelectChannel,
  onRefreshUser,
}) => {
  const threadFileRef = useRef<HTMLInputElement>(null);
  const replyFileRef = useRef<HTMLInputElement>(null);

  const [categories, setCategories] = useState<ForumCategory[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number>(0); // 0 = all
  const [threads, setThreads] = useState<ForumThread[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchInput, setSearchInput] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');

  const [activeThread, setActiveThread] = useState<ForumThread | null>(null);
  const [replies, setReplies] = useState<ForumReply[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);

  const [showNewCat, setShowNewCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [catError, setCatError] = useState<string | null>(null);

  const [showNewThread, setShowNewThread] = useState(false);
  const [newThreadCatId, setNewThreadCatId] = useState<number>(0);
  const [newThreadTitle, setNewThreadTitle] = useState('');
  const [newThreadBody, setNewThreadBody] = useState('');
  const [showThreadMemes, setShowThreadMemes] = useState(false);
  const [newThreadImage, setNewThreadImage] = useState<File | null>(null);
  const [newThreadPreview, setNewThreadPreview] = useState<string | null>(null);
  const [postingThread, setPostingThread] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);

  const [replyBody, setReplyBody] = useState('');
  const [showReplyMemes, setShowReplyMemes] = useState(false);
  const [replyImage, setReplyImage] = useState<File | null>(null);
  const [replyPreview, setReplyPreview] = useState<string | null>(null);
  const [postingReply, setPostingReply] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (newThreadPreview) URL.revokeObjectURL(newThreadPreview);
    };
  }, [newThreadPreview]);

  useEffect(() => {
    return () => {
      if (replyPreview) URL.revokeObjectURL(replyPreview);
    };
  }, [replyPreview]);

  const loadCategoriesAndThreads = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const catRes = await apiFetch('/api/forum/categories');
      const catData = await readJsonSafe<{ categories?: ForumCategory[]; error?: string }>(catRes);
      if (!catRes.ok) throw new Error(catData.error || 'No se pudieron cargar las categorías.');
      const loadedCats: ForumCategory[] = catData.categories || [];
      setCategories(loadedCats);
      if (loadedCats.length > 0 && newThreadCatId === 0) {
        setNewThreadCatId(loadedCats[0]!.id);
      }

      const params = new URLSearchParams();
      if (selectedCategoryId > 0) params.set('categoryId', String(selectedCategoryId));
      if (submittedSearch.trim()) params.set('q', submittedSearch.trim());

      const tRes = await apiFetch(`/api/forum/threads?${params.toString()}`);
      const tData = await readJsonSafe<{ threads?: ForumThread[]; error?: string }>(tRes);
      if (!tRes.ok) throw new Error(tData.error || 'No se pudieron cargar los hilos.');
      setThreads(tData.threads || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Error de conexión al cargar el foro.');
    } finally {
      setLoading(false);
    }
  }, [selectedCategoryId, submittedSearch, newThreadCatId]);

  useEffect(() => {
    loadCategoriesAndThreads();
  }, [loadCategoriesAndThreads]);

  const openThreadDetail = async (threadId: number) => {
    setLoadingThread(true);
    setReplyError(null);
    setLoadError(null);
    try {
      const res = await apiFetch(`/api/forum/threads/${threadId}`);
      const data = await readJsonSafe<{ thread?: ForumThread; replies?: ForumReply[]; error?: string }>(res);
      if (!res.ok || !data.thread) {
        setLoadError(data.error || 'No se pudo abrir el hilo.');
        return;
      }
      setActiveThread(data.thread);
      setReplies(data.replies || []);
    } catch {
      setLoadError('Error de conexión al abrir el hilo.');
    } finally {
      setLoadingThread(false);
    }
  };

  useEffect(() => {
    const onRexEvent = (evt: Event) => {
      const detailEvt = (evt as CustomEvent<{ event?: string; data?: Record<string, unknown> }>).detail;
      if (!detailEvt?.event) return;
      if (detailEvt.event === 'forum:reply_created' && detailEvt.data) {
        const threadId = Number(detailEvt.data.threadId);
        const reply = detailEvt.data.reply as ForumReply | undefined;
        if (activeThread && threadId === activeThread.id && reply) {
          setReplies((prev) => (prev.some((r) => r.id === reply.id) ? prev : [...prev, reply]));
        }
      } else if (detailEvt.event === 'forum:updated') {
        loadCategoriesAndThreads();
      }
    };
    window.addEventListener('rex:event', onRexEvent);
    return () => window.removeEventListener('rex:event', onRexEvent);
  }, [activeThread?.id, loadCategoriesAndThreads]);

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setCatError(null);
    try {
      const res = await apiFetch('/api/forum/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newCatName.trim(), description: newCatDesc.trim() }),
      });
      const data = await readJsonSafe<{ category?: ForumCategory; error?: string }>(res);
      if (!res.ok || !data.category) {
        setCatError(data.error || 'No se pudo crear la categoría.');
        return;
      }
      setNewCatName('');
      setNewCatDesc('');
      setShowNewCat(false);
      setCategories((prev) => [...prev, data.category!]);
    } catch {
      setCatError('Error de conexión al crear la categoría.');
    }
  };

  const handleCreateThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setThreadError(null);
    setPostingThread(true);
    try {
      const catId = newThreadCatId || categories[0]?.id || 0;
      const fd = new FormData();
      fd.append('categoryId', String(catId));
      fd.append('title', newThreadTitle.trim());
      fd.append('body', newThreadBody.trim());
      if (newThreadImage) fd.append('image', newThreadImage);

      const res = await apiFetch('/api/forum/threads', {
        method: 'POST',
        body: fd,
      });
      const data = await readJsonSafe<{ thread?: ForumThread; error?: string }>(res);
      if (!res.ok) {
        setThreadError(data.error || 'No se pudo publicar el hilo.');
        return;
      }

      setNewThreadTitle('');
      setNewThreadBody('');
      setShowThreadMemes(false);
      setNewThreadImage(null);
      setNewThreadPreview(null);
      if (threadFileRef.current) threadFileRef.current.value = '';
      setShowNewThread(false);
      await loadCategoriesAndThreads();
      onRefreshUser?.();
      if (data.thread?.id) {
        openThreadDetail(data.thread.id);
      }
    } catch {
      setThreadError('Error de conexión al publicar el hilo.');
    } finally {
      setPostingThread(false);
    }
  };

  const handlePostReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setReplyError(null);
    setPostingReply(true);
    try {
      const fd = new FormData();
      fd.append('body', replyBody.trim());
      if (replyImage) fd.append('image', replyImage);

      const res = await apiFetch(`/api/forum/threads/${activeThread.id}/replies`, {
        method: 'POST',
        body: fd,
      });
      const data = await readJsonSafe<{ reply?: ForumReply; error?: string }>(res);
      if (!res.ok || !data.reply) {
        setReplyError(data.error || 'No se pudo enviar la respuesta.');
        return;
      }

      const createdReply = data.reply;
      setReplies((prev) =>
        prev.some((r) => r.id === createdReply.id) ? prev : [...prev, createdReply],
      );
      setReplyBody('');
      setShowReplyMemes(false);
      setReplyImage(null);
      setReplyPreview(null);
      if (replyFileRef.current) replyFileRef.current.value = '';
      onRefreshUser?.();
    } catch {
      setReplyError('Error de conexión al enviar la respuesta.');
    } finally {
      setPostingReply(false);
    }
  };

  const handleDeleteThread = async (threadId: number) => {
    if (!currentUser) return;
    try {
      const res = await apiFetch(`/api/forum/threads/${threadId}`, {
        method: 'DELETE',
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setReplyError(data.error || 'No se pudo eliminar el hilo.');
        return;
      }
      setActiveThread(null);
      loadCategoriesAndThreads();
    } catch {
      setReplyError('Error de conexión al eliminar el hilo.');
    }
  };

  if (activeThread) {
    return (
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setActiveThread(null);
              loadCategoriesAndThreads();
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium opacity-80 hover:opacity-100 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver al índice del foro</span>
          </button>

          {currentUser?.id === activeThread.author.id && (
            <button
              type="button"
              onClick={() => handleDeleteThread(activeThread.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#2a1212] border border-[#7f1d1d] text-[#fca5a5] rounded-[2px] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Eliminar hilo</span>
            </button>
          )}
        </div>

        {/* Original Thread Post */}
        <article className="rex-themed-surface rex-bevel overflow-hidden">
          <div className="px-4 py-2.5 rex-subpanel border-b rex-divider flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-mono-nums rex-accent-text font-bold">
              [{activeThread.categoryName}]
            </span>
            <span className="font-mono-nums opacity-70">
              {formatCount(activeThread.views)} vistas · {formatRelativeDate(activeThread.createdAt)}
            </span>
          </div>

          <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-3 md:border-r md:rex-divider md:pr-4 flex md:flex-col items-center md:items-start gap-3">
              <button
                type="button"
                onClick={() => onSelectChannel(activeThread.author.username)}
                className="flex md:flex-col items-center md:items-start gap-2.5 text-left cursor-pointer group"
              >
                <AvatarBox
                  displayName={activeThread.author.displayName}
                  avatarColor={activeThread.author.avatarColor}
                  avatarUrl={activeThread.author.avatarUrl}
                  countryCode={activeThread.author.countryCode}
                  roundedFull
                  sizeClass="w-12 h-12"
                  textClass="text-sm"
                  badgeSize={15}
                />
                <div>
                  <div className="text-sm font-bold group-hover:underline">
                    {activeThread.author.displayName}
                  </div>
                  <div className="text-[11px] font-mono-nums rex-accent-text">
                    Nv.{activeThread.author.level} · {activeThread.author.rankTitle}
                  </div>
                  <div className="text-[11px] font-mono-nums opacity-65">
                    @{activeThread.author.username}
                  </div>
                </div>
              </button>
            </div>

            <div className="md:col-span-9 space-y-3">
              <h1 className="text-lg sm:text-xl font-bold leading-snug">
                {activeThread.isLocked && <Lock className="inline w-4 h-4 mr-1.5 opacity-70" />}
                {activeThread.title}
              </h1>
              <div className="text-sm opacity-90 whitespace-pre-line leading-relaxed break-words">
                <MemeticonText text={activeThread.body} />
              </div>
              {activeThread.imageUrl && (
                <div className="pt-1">
                  <img
                    src={activeThread.imageUrl}
                    alt={activeThread.title}
                    referrerPolicy="no-referrer"
                    className="max-h-96 w-auto rex-themed-border bg-black rounded-[2px] object-contain"
                  />
                </div>
              )}
            </div>
          </div>
        </article>

        {/* Thread Replies */}
        <section className="space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider opacity-75">
            Respuestas en el hilo ({replies.length})
          </h2>

          {loadingThread ? (
            <div className="h-24 rex-themed-surface animate-pulse" />
          ) : replies.length === 0 ? (
            <div className="p-5 rex-themed-surface text-xs opacity-75">
              Aún no hay respuestas en este tema. Sé el primero en responder abajo.
            </div>
          ) : (
            <div className="space-y-3">
              {replies.map((rep, idx) => (
                <article
                  key={rep.id}
                  className="rex-themed-surface rex-bevel p-4 grid grid-cols-1 md:grid-cols-12 gap-4"
                >
                  <div className="md:col-span-3 md:border-r md:rex-divider md:pr-3 flex md:flex-col items-center md:items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() => onSelectChannel(rep.author.username)}
                      className="flex items-center gap-2.5 text-left cursor-pointer group"
                    >
                      <AvatarBox
                        displayName={rep.author.displayName}
                        avatarColor={rep.author.avatarColor}
                        avatarUrl={rep.author.avatarUrl}
                        countryCode={rep.author.countryCode}
                        roundedFull
                        sizeClass="w-9 h-9"
                        textClass="text-xs"
                        badgeSize={13}
                      />
                      <div>
                        <div className="text-xs font-bold group-hover:underline">
                          {rep.author.displayName}
                        </div>
                        <div className="text-[11px] font-mono-nums rex-accent-text">
                          Nv.{rep.author.level} · {rep.author.rankTitle}
                        </div>
                      </div>
                    </button>
                  </div>

                  <div className="md:col-span-9 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono-nums opacity-65">
                      <span>#{idx + 1}</span>
                      <span>{formatRelativeDate(rep.createdAt)}</span>
                    </div>
                    {rep.body && (
                      <div className="text-sm opacity-90 whitespace-pre-line leading-relaxed break-words">
                        <MemeticonText text={rep.body} />
                      </div>
                    )}
                    {rep.imageUrl && (
                      <img
                        src={rep.imageUrl}
                        alt="Imagen adjunta en respuesta"
                        referrerPolicy="no-referrer"
                        className="max-h-72 w-auto rex-themed-border bg-black rounded-[2px] object-contain"
                      />
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Reply Form */}
          <form onSubmit={handlePostReply} className="rex-themed-surface rex-bevel p-4 space-y-3">
            <div className="text-xs font-bold rex-accent-text">Responder a este hilo</div>
            {replyError && (
              <div className="p-2.5 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
                {replyError}
              </div>
            )}
            <textarea
              rows={3}
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              placeholder={
                currentUser
                  ? 'Escribe tu respuesta (usa Memeticones o adjunta una imagen o GIF)...'
                  : 'Inicia sesión para responder en el foro...'
              }
              className="w-full px-3 py-2 rex-input text-sm focus:outline-none resize-none"
            />
            {showReplyMemes && (
              <MemeticonPicker
                onSelect={(m) =>
                  setReplyBody((prev) => (prev ? `${prev} [meme:${m.code}] ` : `[meme:${m.code}] `))
                }
                onClose={() => setShowReplyMemes(false)}
              />
            )}
            {replyPreview && (
              <div className="relative inline-block rex-themed-border bg-black">
                <img src={replyPreview} alt="Vista previa" className="max-h-36 object-contain" />
                <button
                  type="button"
                  onClick={() => {
                    setReplyImage(null);
                    setReplyPreview(null);
                    if (replyFileRef.current) replyFileRef.current.value = '';
                  }}
                  className="absolute top-1 right-1 p-1 bg-black/85 text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={replyFileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    if (f) {
                      setReplyImage(f);
                      setReplyPreview(URL.createObjectURL(f));
                    }
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!currentUser) {
                      onRequireAuth();
                      return;
                    }
                    replyFileRef.current?.click();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rex-dark-btn rex-themed-border cursor-pointer"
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
                    setShowReplyMemes((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rex-themed-border cursor-pointer ${
                    showReplyMemes ? 'rex-accent-fill font-bold' : 'rex-dark-btn'
                  }`}
                >
                  <Smile className="w-3.5 h-3.5" />
                  <span>Memeticones</span>
                </button>
              </div>
              <button
                type="submit"
                disabled={postingReply || (!replyBody.trim() && !replyImage)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] border border-white/20 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{postingReply ? 'Publicando...' : 'Responder (+8 pts)'}</span>
              </button>
            </div>
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* Header Bar */}
      <div className="rex-themed-surface rex-bevel p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">Foro RexLand</h1>
          <p className="text-xs opacity-75">
            Debates organizados por categorías e hilos creados por los miembros.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!currentUser) {
                onRequireAuth();
                return;
              }
              setShowNewCat((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rex-dark-btn rex-themed-border cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5 rex-accent-text" />
            <span>Nueva categoría</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!currentUser) {
                onRequireAuth();
                return;
              }
              setShowNewThread((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] border border-white/20 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Abrir nuevo hilo</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div className="p-2.5 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
          {loadError}
        </div>
      )}

      {/* Create Category Form */}
      {showNewCat && (
        <form onSubmit={handleCreateCategory} className="rex-themed-surface rex-bevel p-4 space-y-2.5">
          <div className="text-xs font-bold rex-accent-text">Crear categoría de foro</div>
          {catError && (
            <div className="p-2 bg-[#2a1212] border border-[#7f1d1d] text-xs text-[#fca5a5]">
              {catError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              required
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Nombre de la categoría..."
              className="px-3 py-1.5 rex-input text-xs focus:outline-none"
            />
            <input
              type="text"
              value={newCatDesc}
              onChange={(e) => setNewCatDesc(e.target.value)}
              placeholder="Descripción breve..."
              className="px-3 py-1.5 rex-input text-xs focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewCat(false)}
              className="px-3 py-1.5 text-xs rex-dark-btn rex-themed-border cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] cursor-pointer"
            >
              Crear categoría
            </button>
          </div>
        </form>
      )}

      {/* Create Thread Form */}
      {showNewThread && (
        <form onSubmit={handleCreateThread} className="rex-themed-surface rex-bevel p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold rex-accent-text">Publicar nuevo hilo (+15 pts)</span>
            <button
              type="button"
              onClick={() => setShowNewThread(false)}
              className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {threadError && (
            <div className="p-2.5 bg-[#2a1212] border border-[#7f1d1d] text-xs text-[#fca5a5]">
              {threadError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              value={newThreadCatId}
              onChange={(e) => setNewThreadCatId(Number.parseInt(e.target.value, 10))}
              className="px-3 py-2 rex-input text-xs"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={newThreadTitle}
              onChange={(e) => setNewThreadTitle(e.target.value)}
              placeholder="Título del tema..."
              className="sm:col-span-2 px-3 py-2 rex-input text-sm focus:outline-none"
            />
          </div>

          <textarea
            rows={4}
            required
            value={newThreadBody}
            onChange={(e) => setNewThreadBody(e.target.value)}
            placeholder="Escribe el tema principal del hilo (puedes insertar Memeticones)..."
            className="w-full px-3 py-2 rex-input text-sm focus:outline-none resize-none"
          />

          {showThreadMemes && (
            <MemeticonPicker
              onSelect={(m) =>
                setNewThreadBody((prev) => (prev ? `${prev} [meme:${m.code}] ` : `[meme:${m.code}] `))
              }
              onClose={() => setShowThreadMemes(false)}
            />
          )}

          {newThreadPreview && (
            <div className="relative inline-block rex-themed-border bg-black">
              <img src={newThreadPreview} alt="Vista previa" className="max-h-36 object-contain" />
              <button
                type="button"
                onClick={() => {
                  setNewThreadImage(null);
                  setNewThreadPreview(null);
                  if (threadFileRef.current) threadFileRef.current.value = '';
                }}
                className="absolute top-1 right-1 p-1 bg-black/85 text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={threadFileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  if (f) {
                    setNewThreadImage(f);
                    setNewThreadPreview(URL.createObjectURL(f));
                  }
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => threadFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rex-dark-btn rex-themed-border cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5 rex-accent-text" />
                <span>Adjuntar Imagen / GIF</span>
              </button>
              <button
                type="button"
                onClick={() => setShowThreadMemes((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rex-themed-border cursor-pointer ${
                  showThreadMemes ? 'rex-accent-fill font-bold' : 'rex-dark-btn'
                }`}
              >
                <Smile className="w-3.5 h-3.5" />
                <span>Memeticones</span>
              </button>
            </div>
            <button
              type="submit"
              disabled={postingThread}
              className="px-4 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] border border-white/20 disabled:opacity-50 cursor-pointer"
            >
              {postingThread ? 'Publicando...' : 'Publicar hilo'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Categories Sidebar */}
        <aside className="lg:col-span-4 rex-themed-surface rex-bevel overflow-hidden">
          <div className="px-4 py-2.5 rex-subpanel border-b rex-divider text-xs font-bold uppercase tracking-wider">
            Categorías del Foro
          </div>
          <div className="divide-y rex-divider">
            <button
              type="button"
              onClick={() => setSelectedCategoryId(0)}
              className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                selectedCategoryId === 0 ? 'rex-subpanel rex-accent-text font-bold' : 'hover:opacity-90'
              }`}
            >
              <div>
                <div className="text-xs font-bold">Todas las categorías</div>
                <div className="text-[11px] opacity-65">Listado completo de hilos recientes</div>
              </div>
              <span className="text-xs font-mono-nums opacity-75">
                {categories.reduce((acc, c) => acc + c.threadCount, 0)}
              </span>
            </button>

            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  selectedCategoryId === cat.id
                    ? 'rex-subpanel rex-accent-text font-bold'
                    : 'hover:opacity-90'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">{cat.name}</div>
                  <div className="text-[11px] opacity-65 line-clamp-1">{cat.description}</div>
                </div>
                <span className="text-xs font-mono-nums opacity-75 shrink-0">
                  {cat.threadCount}
                </span>
              </button>
            ))}
          </div>
        </aside>

        {/* Thread Index Table */}
        <section className="lg:col-span-8 space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSubmittedSearch(searchInput);
            }}
            className="flex"
          >
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar hilos en el foro..."
              className="flex-1 min-w-0 px-3 py-1.5 rex-input rounded-r-none text-xs focus:outline-none"
            />
            <button
              type="submit"
              className="px-3.5 py-1.5 rex-dark-btn rex-themed-border border-l-0 rounded-l-none text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 rex-accent-text" />
              <span>Filtrar</span>
            </button>
          </form>

          {loading ? (
            <div className="h-44 rex-themed-surface animate-pulse" />
          ) : threads.length === 0 ? (
            <div className="p-8 rex-themed-surface rex-bevel text-center space-y-2.5">
              <MessageSquare className="w-7 h-7 rex-accent-text mx-auto" />
              <div className="text-sm font-bold">No hay hilos en esta categoría todavía</div>
              <p className="text-xs opacity-75 max-w-md mx-auto">
                Inicia la conversación abriendo el primer tema en el foro.
              </p>
              <button
                type="button"
                onClick={() => {
                  if (!currentUser) {
                    onRequireAuth();
                    return;
                  }
                  setShowNewThread(true);
                }}
                className="px-4 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] cursor-pointer"
              >
                Crear primer hilo
              </button>
            </div>
          ) : (
            <div className="rex-themed-surface rex-bevel divide-y rex-divider">
              {threads.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => openThreadDetail(t.id)}
                  className="w-full p-4 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-nums">
                      <span className="rex-accent-text font-bold">[{t.categoryName}]</span>
                      <span className="opacity-70">por {t.author.displayName}</span>
                      <span className="opacity-55">
                        (Nv.{t.author.level} · {t.author.rankTitle})
                      </span>
                    </div>
                    <div className="text-sm font-bold truncate">{t.title}</div>
                    <div className="text-xs opacity-70 line-clamp-1">
                      <MemeticonText text={t.body} />
                    </div>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end gap-3 sm:gap-1 text-[11px] font-mono-nums opacity-75 shrink-0">
                    <span>{t.replyCount} respuestas</span>
                    <span>{t.views} vistas</span>
                    <span>{formatRelativeDate(t.lastActivityAt)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
