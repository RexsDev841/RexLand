import React, { useEffect, useRef, useState } from 'react';
import {
  Flag,
  Globe,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  Send,
  ShieldAlert,
  Smile,
  X,
  Zap,
} from 'lucide-react';
import { AvatarBox } from './AvatarBox';
import { MemeticonPicker } from './MemeticonPicker';
import { MemeticonText } from './MemeticonText';
import { apiFetch, readJsonSafe } from '../lib/api';
import { formatRelativeDate } from '../lib/format';
import { playNudgeSound } from '../lib/nudgeAudio';
import type { ChatUserSummary, GlobalChatMessage, PrivateMessage, User } from '../types';

interface ChatViewProps {
  currentUser: User | null;
  initialMode?: 'global' | 'private';
  initialPeerId?: number | null;
  onlineUserIds: number[];
  latestGlobalMessage: GlobalChatMessage | null;
  latestPrivateMessage: PrivateMessage | null;
  onRequireAuth: () => void;
  onSelectChannel: (username: string) => void;
  onTriggerLocalNudgeShake: (fromName: string) => void;
  onRefreshUser?: () => void;
}

const REPORT_REASONS = [
  'Gore o violencia extrema',
  'Contenido sexual explícito (XXX)',
  'Acoso, amenazas o suplantación',
  'Spam o enlaces maliciosos',
  'Otro motivo grave',
];

export const ChatView: React.FC<ChatViewProps> = ({
  currentUser,
  initialMode = 'global',
  initialPeerId = null,
  onlineUserIds,
  latestGlobalMessage,
  latestPrivateMessage,
  onRequireAuth,
  onSelectChannel,
  onTriggerLocalNudgeShake,
  onRefreshUser,
}) => {
  const globalBottomRef = useRef<HTMLDivElement>(null);
  const privateBottomRef = useRef<HTMLDivElement>(null);
  const globalFileRef = useRef<HTMLInputElement>(null);
  const privateFileRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<'global' | 'private'>(initialMode);
  const [globalMessages, setGlobalMessages] = useState<GlobalChatMessage[]>([]);
  const [globalInput, setGlobalInput] = useState('');
  const [globalImage, setGlobalImage] = useState<File | null>(null);
  const [globalPreview, setGlobalPreview] = useState<string | null>(null);
  const [showGlobalMemes, setShowGlobalMemes] = useState(false);
  const [sendingGlobal, setSendingGlobal] = useState(false);

  const [directory, setDirectory] = useState<ChatUserSummary[]>([]);
  const [selectedPeer, setSelectedPeer] = useState<ChatUserSummary | null>(null);
  const [privateMessages, setPrivateMessages] = useState<PrivateMessage[]>([]);
  const [privateInput, setPrivateInput] = useState('');
  const [privateImage, setPrivateImage] = useState<File | null>(null);
  const [privatePreview, setPrivatePreview] = useState<string | null>(null);
  const [showPrivateMemes, setShowPrivateMemes] = useState(false);
  const [sendingPrivate, setSendingPrivate] = useState(false);
  const [sendingNudge, setSendingNudge] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // User reporting modal state from private chat
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]!);
  const [reportDetails, setReportDetails] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    let active = true;
    apiFetch('/api/chat/global')
      .then(async (r) => {
        const data = await readJsonSafe<{ messages?: GlobalChatMessage[] }>(r);
        if (active && r.ok) setGlobalMessages(data.messages || []);
      })
      .catch(() => {});

    apiFetch('/api/chat/directory')
      .then(async (r) => {
        const data = await readJsonSafe<{ users?: ChatUserSummary[] }>(r);
        if (!active || !r.ok) return;
        const list: ChatUserSummary[] = data.users || [];
        setDirectory(list);
        if (initialPeerId) {
          const found = list.find((u) => u.id === initialPeerId);
          if (found) setSelectedPeer(found);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [currentUser?.id, initialPeerId]);

  useEffect(() => {
    if (!currentUser || !selectedPeer) {
      setPrivateMessages([]);
      return;
    }
    let active = true;
    setPrivateMessages([]);
    apiFetch(`/api/chat/private/${selectedPeer.id}`)
      .then(async (r) => {
        const data = await readJsonSafe<{
          messages?: PrivateMessage[];
          peer?: { id: number; allowPrivateChat?: boolean };
          error?: string;
        }>(r);
        if (!active) return;
        if (!r.ok) {
          setChatError(data.error || 'No se pudo cargar la conversación privada.');
          return;
        }
        if (data.messages) setPrivateMessages(data.messages);
        if (data.peer) {
          setSelectedPeer((prev) =>
            prev && prev.id === data.peer!.id
              ? { ...prev, allowPrivateChat: data.peer!.allowPrivateChat }
              : prev,
          );
        }
      })
      .catch(() => {
        if (active) setChatError('Error de conexión al cargar mensajes privados.');
      });

    return () => {
      active = false;
    };
  }, [currentUser?.id, selectedPeer?.id]);

  useEffect(() => {
    if (!latestGlobalMessage) return;
    setGlobalMessages((prev) =>
      prev.some((m) => m.id === latestGlobalMessage.id)
        ? prev
        : [...prev, latestGlobalMessage],
    );
  }, [latestGlobalMessage]);

  useEffect(() => {
    if (!latestPrivateMessage || !currentUser || !selectedPeer) return;
    const isThisThread =
      (latestPrivateMessage.senderId === selectedPeer.id &&
        latestPrivateMessage.recipientId === currentUser.id) ||
      (latestPrivateMessage.senderId === currentUser.id &&
        latestPrivateMessage.recipientId === selectedPeer.id);
    if (!isThisThread) return;

    setPrivateMessages((prev) =>
      prev.some((m) => m.id === latestPrivateMessage.id)
        ? prev
        : [...prev, latestPrivateMessage],
    );
  }, [latestPrivateMessage, currentUser?.id, selectedPeer?.id]);

  useEffect(() => {
    globalBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [globalMessages.length]);

  useEffect(() => {
    privateBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [privateMessages.length]);

  useEffect(() => {
    return () => {
      if (globalPreview && globalPreview.startsWith('blob:')) {
        URL.revokeObjectURL(globalPreview);
      }
    };
  }, [globalPreview]);

  useEffect(() => {
    return () => {
      if (privatePreview && privatePreview.startsWith('blob:')) {
        URL.revokeObjectURL(privatePreview);
      }
    };
  }, [privatePreview]);

  const clearGlobalImage = () => {
    setGlobalImage(null);
    setGlobalPreview(null);
    if (globalFileRef.current) globalFileRef.current.value = '';
  };

  const clearPrivateImage = () => {
    setPrivateImage(null);
    setPrivatePreview(null);
    if (privateFileRef.current) privateFileRef.current.value = '';
  };

  const handleSendGlobal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const trimmed = globalInput.trim();
    if (!trimmed && !globalImage) return;
    setSendingGlobal(true);
    setChatError(null);
    try {
      let res: Response;
      if (globalImage) {
        const fd = new FormData();
        fd.append('body', trimmed);
        fd.append('chatImage', globalImage);
        res = await apiFetch('/api/chat/global', { method: 'POST', body: fd });
      } else {
        res = await apiFetch('/api/chat/global', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body: trimmed }),
        });
      }

      const data = await readJsonSafe<{ message?: GlobalChatMessage; error?: string }>(res);
      if (!res.ok || !data.message) {
        setChatError(data.error || 'No se pudo enviar el mensaje.');
        return;
      }
      setGlobalInput('');
      setShowGlobalMemes(false);
      clearGlobalImage();
      setGlobalMessages((prev) =>
        prev.some((m) => m.id === data.message!.id) ? prev : [...prev, data.message!],
      );
      onRefreshUser?.();
    } catch {
      setChatError('Error de conexión al enviar el mensaje global.');
    } finally {
      setSendingGlobal(false);
    }
  };

  const handleSendPrivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !selectedPeer) {
      onRequireAuth();
      return;
    }
    const trimmed = privateInput.trim();
    if (!trimmed && !privateImage) return;
    setSendingPrivate(true);
    setChatError(null);
    try {
      let res: Response;
      if (privateImage) {
        const fd = new FormData();
        fd.append('body', trimmed);
        fd.append('chatImage', privateImage);
        res = await apiFetch(`/api/chat/private/${selectedPeer.id}`, {
          method: 'POST',
          body: fd,
        });
      } else {
        res = await apiFetch(`/api/chat/private/${selectedPeer.id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body: trimmed }),
        });
      }

      const data = await readJsonSafe<{ message?: PrivateMessage; error?: string }>(res);
      if (!res.ok || !data.message) {
        setChatError(data.error || 'No se pudo enviar el mensaje privado.');
        return;
      }
      setPrivateInput('');
      setShowPrivateMemes(false);
      clearPrivateImage();
      setPrivateMessages((prev) =>
        prev.some((m) => m.id === data.message!.id) ? prev : [...prev, data.message!],
      );
      onRefreshUser?.();
    } catch {
      setChatError('Error de conexión al enviar el mensaje privado.');
    } finally {
      setSendingPrivate(false);
    }
  };

  // ZUMBIDO: strictly available ONLY in Private Chat!
  const handleSendNudge = async () => {
    if (!currentUser || !selectedPeer) {
      onRequireAuth();
      return;
    }
    setSendingNudge(true);
    setChatError(null);
    try {
      const res = await apiFetch(`/api/chat/private/${selectedPeer.id}/nudge`, {
        method: 'POST',
      });
      const data = await readJsonSafe<{ message?: PrivateMessage; error?: string }>(res);
      if (!res.ok || !data.message) {
        setChatError(data.error || 'No se pudo enviar el zumbido.');
        return;
      }
      playNudgeSound();
      onTriggerLocalNudgeShake(`Enviaste un zumbido a ${selectedPeer.displayName}`);
      setPrivateMessages((prev) =>
        prev.some((m) => m.id === data.message!.id) ? prev : [...prev, data.message!],
      );
      onRefreshUser?.();
    } catch {
      setChatError('Error de conexión al enviar el zumbido.');
    } finally {
      setSendingNudge(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !selectedPeer) {
      onRequireAuth();
      return;
    }
    setReporting(true);
    setReportFeedback(null);
    try {
      const res = await apiFetch(`/api/users/${selectedPeer.id}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: reportReason,
          details: reportDetails.trim(),
          context: 'private_chat',
        }),
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setReportFeedback(data.error || 'No se pudo enviar el reporte.');
        return;
      }
      setReportDetails('');
      setShowReportModal(false);
      setChatError(null);
      setReportFeedback(`Reporte contra @${selectedPeer.username} enviado a Moderación.`);
    } catch {
      setReportFeedback('Error de conexión al enviar el reporte.');
    } finally {
      setReporting(false);
    }
  };

  const onlineSet = new Set(onlineUserIds);
  const peerDisallowsPrivate = selectedPeer?.allowPrivateChat === false;

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 space-y-4">
      <div className="rex-themed-surface rex-bevel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">Mensajería en Tiempo Real</h1>
          <p className="text-xs opacity-75">
            Chat Global y Privado con Memeticones, imágenes/GIFs animados y botón de Zumbido (solo privado).
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setMode('global');
              setChatError(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rex-themed-border cursor-pointer ${
              mode === 'global' ? 'rex-accent-fill' : 'rex-dark-btn opacity-80'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Chat Global</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!currentUser) {
                onRequireAuth();
                return;
              }
              setMode('private');
              setChatError(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rex-themed-border cursor-pointer ${
              mode === 'private' ? 'rex-accent-fill' : 'rex-dark-btn opacity-80'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Chat Privado (con Zumbido)</span>
          </button>
        </div>
      </div>

      {chatError && (
        <div className="p-2.5 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
          {chatError}
        </div>
      )}
      {reportFeedback && !showReportModal && (
        <div className="p-2.5 bg-[#0f2916] border border-[#22c55e]/60 rounded-[2px] text-xs text-[#86efac]">
          {reportFeedback}
        </div>
      )}

      {mode === 'global' ? (
        <div className="rex-themed-surface rex-bevel overflow-hidden flex flex-col h-[600px]">
          <div className="px-4 py-2.5 rex-subpanel border-b rex-divider flex items-center justify-between text-xs">
            <span className="font-bold rex-accent-text">SALA GLOBAL REXLAND</span>
            <span className="font-mono-nums opacity-75">
              {onlineUserIds.length} conectados ahora
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {globalMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center opacity-70 space-y-2">
                <MessageCircle className="w-7 h-7 rex-accent-text" />
                <p className="text-xs">
                  El chat global está tranquilo por ahora. Escribe, pega un Memeticón o sube un GIF abajo.
                </p>
              </div>
            ) : (
              globalMessages.map((msg) => (
                <div key={msg.id} className="flex items-start gap-2.5 text-sm">
                  <AvatarBox
                    displayName={msg.author.displayName}
                    avatarColor={msg.author.avatarColor}
                    avatarUrl={msg.author.avatarUrl}
                    countryCode={msg.author.countryCode}
                    roundedFull
                    sizeClass="w-8 h-8"
                    textClass="text-[10px]"
                    badgeSize={13}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => onSelectChannel(msg.author.username)}
                        className="font-bold rex-accent-text hover:underline cursor-pointer"
                      >
                        {msg.author.displayName}
                      </button>
                      <span className="text-[10px] font-mono-nums opacity-60">
                        Nv.{msg.author.level}
                      </span>
                      <span className="text-[10px] font-mono-nums opacity-50">
                        {formatRelativeDate(msg.createdAt)}
                      </span>
                    </div>
                    {msg.body && (
                      <div className="text-sm break-words leading-relaxed">
                        <MemeticonText text={msg.body} size="sm" />
                      </div>
                    )}
                    {msg.imageUrl && (
                      <img
                        src={msg.imageUrl}
                        alt="Imagen o GIF en chat global"
                        referrerPolicy="no-referrer"
                        className="max-h-56 w-auto rounded-[2px] border border-black/30 bg-black object-contain"
                      />
                    )}
                  </div>
                </div>
              ))
            )}
            <div ref={globalBottomRef} />
          </div>

          {/* Note: Global Chat intentionally has NO Zumbido button */}
          <form
            onSubmit={handleSendGlobal}
            className="p-3 rex-subpanel border-t rex-divider space-y-2.5"
          >
            {showGlobalMemes && (
              <MemeticonPicker
                onSelect={(m) =>
                  setGlobalInput((prev) => (prev ? `${prev} [meme:${m.code}] ` : `[meme:${m.code}] `))
                }
                onClose={() => setShowGlobalMemes(false)}
              />
            )}

            {globalPreview && (
              <div className="relative inline-block rex-themed-border bg-black overflow-hidden">
                <img
                  src={globalPreview}
                  alt="Vista previa de imagen"
                  className="max-h-28 w-auto object-contain"
                />
                <button
                  type="button"
                  onClick={clearGlobalImage}
                  aria-label="Quitar imagen"
                  className="absolute top-1 right-1 p-1 bg-black/85 text-white rounded-[2px] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={globalFileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  if (f) {
                    setGlobalImage(f);
                    setGlobalPreview(URL.createObjectURL(f));
                  }
                }}
                className="hidden"
              />
              <button
                type="button"
                title="Adjuntar imagen o GIF animado"
                onClick={() => {
                  if (!currentUser) {
                    onRequireAuth();
                    return;
                  }
                  globalFileRef.current?.click();
                }}
                className="p-2 rex-dark-btn rex-themed-border cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 rex-accent-text" />
              </button>
              <button
                type="button"
                title="Insertar Memeticón"
                onClick={() => {
                  if (!currentUser) {
                    onRequireAuth();
                    return;
                  }
                  setShowGlobalMemes((v) => !v);
                }}
                className={`p-2 rex-themed-border cursor-pointer ${
                  showGlobalMemes ? 'rex-accent-fill' : 'rex-dark-btn'
                }`}
              >
                <Smile className="w-4 h-4" />
              </button>
              <input
                type="text"
                maxLength={600}
                value={globalInput}
                onChange={(e) => setGlobalInput(e.target.value)}
                placeholder={
                  currentUser
                    ? `Escribe en la sala global, inserta memeticones o sube un GIF...`
                    : 'Inicia sesión para chatear en la sala global...'
                }
                className="flex-1 min-w-[180px] px-3 py-2 rex-input text-sm focus:outline-none"
              />
              <button
                type="submit"
                disabled={sendingGlobal || (!globalInput.trim() && !globalImage)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rex-green-btn rounded-[2px] border border-white/25 disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Enviar</span>
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Users List */}
          <aside className="lg:col-span-4 rex-themed-surface rex-bevel overflow-hidden flex flex-col h-[600px]">
            <div className="px-4 py-2.5 rex-subpanel border-b rex-divider text-xs font-bold uppercase tracking-wider">
              Contactos ({directory.length})
            </div>
            <div className="flex-1 overflow-y-auto divide-y rex-divider">
              {directory.length === 0 ? (
                <div className="p-6 text-xs opacity-70 text-center">
                  Todavía no hay otros usuarios registrados para chatear en privado.
                </div>
              ) : (
                directory.map((u) => {
                  const isOnline = onlineSet.has(u.id);
                  const isSelected = selectedPeer?.id === u.id;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        setSelectedPeer(u);
                        setChatError(null);
                      }}
                      className={`w-full p-3 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isSelected ? 'rex-subpanel rex-accent-text' : 'hover:opacity-90'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarBox
                          displayName={u.displayName}
                          avatarColor={u.avatarColor}
                          avatarUrl={u.avatarUrl}
                          countryCode={u.countryCode}
                          roundedFull
                          sizeClass="w-8 h-8"
                          textClass="text-xs"
                          badgeSize={13}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{u.displayName}</div>
                          <div className="text-[11px] font-mono-nums opacity-65">
                            @{u.username} · Nv.{u.level}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-mono-nums shrink-0 ${
                          isOnline ? 'rex-accent-text font-bold' : 'opacity-45'
                        }`}
                      >
                        {isOnline ? 'EN LÍNEA' : 'DESCONECTADO'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Private Thread + Zumbido Button + Report */}
          <section className="lg:col-span-8 rex-themed-surface rex-bevel overflow-hidden flex flex-col h-[600px]">
            {!selectedPeer ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2 opacity-75">
                <Lock className="w-8 h-8 rex-accent-text" />
                <div className="text-sm font-bold">Selecciona un usuario</div>
                <p className="text-xs max-w-sm">
                  Elige a un miembro de la lista izquierda para abrir un chat privado en tiempo real con imágenes/GIFs, Memeticones y Zumbido.
                </p>
              </div>
            ) : (
              <>
                <div className="px-4 py-2.5 rex-subpanel border-b rex-divider flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectChannel(selectedPeer.username)}
                    className="flex items-center gap-2.5 text-left cursor-pointer hover:opacity-80"
                  >
                    <AvatarBox
                      displayName={selectedPeer.displayName}
                      avatarColor={selectedPeer.avatarColor}
                      avatarUrl={selectedPeer.avatarUrl}
                      countryCode={selectedPeer.countryCode}
                      roundedFull
                      sizeClass="w-8 h-8"
                      textClass="text-[10px]"
                      badgeSize={13}
                    />
                    <div>
                      <div className="text-xs font-bold">{selectedPeer.displayName}</div>
                      <div className="text-[10px] font-mono-nums opacity-65">
                        @{selectedPeer.username} ·{' '}
                        {onlineSet.has(selectedPeer.id) ? 'Conectado' : 'Desconectado'}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setReportFeedback(null);
                        setShowReportModal(true);
                      }}
                      title="Reportar usuario por abuso, spam, gore o contenido XXX"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs bg-[#2a1212] border border-[#7f1d1d] text-[#fca5a5] rounded-[2px] cursor-pointer hover:brightness-110"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>Reportar</span>
                    </button>

                    {/* ZUMBIDO button strictly in Private Chat */}
                    <button
                      type="button"
                      onClick={handleSendNudge}
                      disabled={sendingNudge || peerDisallowsPrivate}
                      title="Enviar un zumbido que hace vibrar la pantalla y suena una alerta"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-[#eab308] text-[#1a1402] border border-[#fef08a]/60 rounded-[2px] hover:brightness-110 disabled:opacity-50 cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5 fill-current" />
                      <span>{sendingNudge ? 'Enviando...' : 'Enviar Zumbido'}</span>
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                  {privateMessages.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs opacity-65">
                      Sin mensajes todavía con {selectedPeer.displayName}. Saluda, manda un GIF o envía un zumbido.
                    </div>
                  ) : (
                    privateMessages.map((pm) => {
                      const isMine = pm.senderId === currentUser?.id;
                      if (pm.isNudge) {
                        return (
                          <div
                            key={pm.id}
                            className="p-2.5 bg-[#292208] border border-[#ca8a04] rounded-[2px] text-center text-xs font-bold text-[#fde047]"
                          >
                            ⚡ {pm.body} · {formatRelativeDate(pm.createdAt)}
                          </div>
                        );
                      }
                      return (
                        <div
                          key={pm.id}
                          className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[82%] px-3 py-2 rounded-[2px] border text-sm space-y-1.5 ${
                              isMine
                                ? 'rex-accent-fill border-black/20'
                                : 'rex-subpanel rex-themed-border'
                            }`}
                          >
                            <div className="text-[10px] font-mono-nums opacity-75">
                              {pm.sender.displayName} · {formatRelativeDate(pm.createdAt)}
                            </div>
                            {pm.body && (
                              <div className="break-words leading-relaxed">
                                <MemeticonText text={pm.body} size="sm" />
                              </div>
                            )}
                            {pm.imageUrl && (
                              <img
                                src={pm.imageUrl}
                                alt="Imagen o GIF privado"
                                referrerPolicy="no-referrer"
                                className="max-h-56 w-auto rounded-[2px] border border-black/30 bg-black object-contain"
                              />
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={privateBottomRef} />
                </div>

                {peerDisallowsPrivate ? (
                  <div className="p-3 rex-subpanel border-t rex-divider flex items-center gap-2 text-xs opacity-80">
                    <ShieldAlert className="w-4 h-4 text-[#facc15] shrink-0" />
                    <span>
                      Este usuario desactivó la recepción de mensajes privados y zumbidos en sus ajustes de privacidad.
                    </span>
                  </div>
                ) : (
                  <form
                    onSubmit={handleSendPrivate}
                    className="p-3 rex-subpanel border-t rex-divider space-y-2.5"
                  >
                    {showPrivateMemes && (
                      <MemeticonPicker
                        onSelect={(m) =>
                          setPrivateInput((prev) =>
                            prev ? `${prev} [meme:${m.code}] ` : `[meme:${m.code}] `,
                          )
                        }
                        onClose={() => setShowPrivateMemes(false)}
                      />
                    )}

                    {privatePreview && (
                      <div className="relative inline-block rex-themed-border bg-black overflow-hidden">
                        <img
                          src={privatePreview}
                          alt="Vista previa privada"
                          className="max-h-28 w-auto object-contain"
                        />
                        <button
                          type="button"
                          onClick={clearPrivateImage}
                          aria-label="Quitar imagen"
                          className="absolute top-1 right-1 p-1 bg-black/85 text-white rounded-[2px] cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={privateFileRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null;
                          if (f) {
                            setPrivateImage(f);
                            setPrivatePreview(URL.createObjectURL(f));
                          }
                        }}
                        className="hidden"
                      />
                      <button
                        type="button"
                        title="Adjuntar imagen o GIF animado"
                        onClick={() => privateFileRef.current?.click()}
                        className="p-2 rex-dark-btn rex-themed-border cursor-pointer"
                      >
                        <ImageIcon className="w-4 h-4 rex-accent-text" />
                      </button>
                      <button
                        type="button"
                        title="Insertar Memeticón"
                        onClick={() => setShowPrivateMemes((v) => !v)}
                        className={`p-2 rex-themed-border cursor-pointer ${
                          showPrivateMemes ? 'rex-accent-fill' : 'rex-dark-btn'
                        }`}
                      >
                        <Smile className="w-4 h-4" />
                      </button>
                      <input
                        type="text"
                        maxLength={1000}
                        value={privateInput}
                        onChange={(e) => setPrivateInput(e.target.value)}
                        placeholder={`Mensaje privado para ${selectedPeer.displayName}...`}
                        className="flex-1 min-w-[180px] px-3 py-2 rex-input text-sm focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={sendingPrivate || (!privateInput.trim() && !privateImage)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rex-green-btn rounded-[2px] border border-white/25 disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Enviar</span>
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {/* Report User Modal */}
      {showReportModal && selectedPeer && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md rex-themed-surface rex-bevel overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 rex-subpanel border-b rex-divider">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Flag className="w-4 h-4 text-[#f87171]" />
                <span>Reportar a @{selectedPeer.username}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="p-1 opacity-75 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitReport} className="p-4 space-y-3">
              {reportFeedback && (
                <div className="p-2.5 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
                  {reportFeedback}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium opacity-85 mb-1">Motivo principal</label>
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
                  Detalles adicionales (opcional)
                </label>
                <textarea
                  rows={3}
                  maxLength={800}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Describe brevemente qué ocurrió..."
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
