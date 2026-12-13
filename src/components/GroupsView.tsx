import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Lock,
  LogOut as LeaveIcon,
  Plus,
  Send,
  ShieldCheck,
  Smile,
  Users,
  X,
} from 'lucide-react';
import { AvatarBox } from './AvatarBox';
import { MemeticonPicker } from './MemeticonPicker';
import { MemeticonText } from './MemeticonText';
import { apiFetch, readJsonSafe } from '../lib/api';
import { formatCount, formatRelativeDate } from '../lib/format';
import type { GroupMemberItem, GroupPostItem, RexGroup, User } from '../types';

interface GroupsViewProps {
  currentUser: User | null;
  onRequireAuth: () => void;
  onSelectChannel: (username: string) => void;
  onSelectVideo: (id: number) => void;
  onRefreshUser?: () => void;
}

export const GroupsView: React.FC<GroupsViewProps> = ({
  currentUser,
  onRequireAuth,
  onSelectChannel,
  onSelectVideo,
  onRefreshUser,
}) => {
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const postFileRef = useRef<HTMLInputElement>(null);

  const [groups, setGroups] = useState<RexGroup[]>([]);
  const [privacyFilter, setPrivacyFilter] = useState<'all' | 'public' | 'private'>('all');
  const [loading, setLoading] = useState(true);

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPrivacy, setNewPrivacy] = useState<'public' | 'private'>('public');
  const [newAvatar, setNewAvatar] = useState<File | null>(null);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [inviteMessage, setInviteMessage] = useState<string | null>(null);

  // Active Group Detail state
  const [activeGroup, setActiveGroup] = useState<RexGroup | null>(null);
  const [canViewContent, setCanViewContent] = useState(false);
  const [members, setMembers] = useState<GroupMemberItem[]>([]);
  const [pendingRequests, setPendingRequests] = useState<GroupMemberItem[]>([]);
  const [posts, setPosts] = useState<GroupPostItem[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [postBody, setPostBody] = useState('');
  const [showWallMemes, setShowWallMemes] = useState(false);
  const [postImage, setPostImage] = useState<File | null>(null);
  const [postPreview, setPostPreview] = useState<string | null>(null);
  const [postingWall, setPostingWall] = useState(false);
  const [wallError, setWallError] = useState<string | null>(null);
  const [groupsError, setGroupsError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (postPreview && postPreview.startsWith('blob:')) {
        URL.revokeObjectURL(postPreview);
      }
    };
  }, [postPreview]);

  const loadGroups = useCallback(async () => {
    setLoading(true);
    setGroupsError(null);
    try {
      const res = await apiFetch(`/api/groups?privacy=${privacyFilter}`);
      const data = await readJsonSafe<{ groups?: RexGroup[]; error?: string }>(res);
      if (!res.ok) {
        setGroupsError(data.error || 'No se pudieron cargar los grupos.');
        return;
      }
      setGroups(data.groups || []);
    } catch {
      setGroupsError('Error de conexión al cargar los grupos.');
    } finally {
      setLoading(false);
    }
  }, [privacyFilter, currentUser?.id]);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  const openGroupDetail = async (groupId: number) => {
    setLoadingDetail(true);
    setWallError(null);
    setGroupsError(null);
    try {
      const res = await apiFetch(`/api/groups/${groupId}`);
      const data = await readJsonSafe<{
        group?: RexGroup;
        canViewContent?: boolean;
        members?: GroupMemberItem[];
        pendingRequests?: GroupMemberItem[];
        posts?: GroupPostItem[];
        error?: string;
      }>(res);
      if (res.ok && data.group) {
        setActiveGroup(data.group);
        setCanViewContent(Boolean(data.canViewContent));
        setMembers(data.members || []);
        setPendingRequests(data.pendingRequests || []);
        setPosts(data.posts || []);
      } else {
        setGroupsError(data.error || 'No se pudo abrir el grupo.');
      }
    } catch {
      setGroupsError('Error de conexión al cargar el grupo.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const fd = new FormData();
      fd.append('name', newName.trim());
      fd.append('description', newDesc.trim());
      fd.append('privacy', newPrivacy);
      if (newAvatar) fd.append('avatar', newAvatar);

      const res = await apiFetch('/api/groups', {
        method: 'POST',
        body: fd,
      });
      const data = await readJsonSafe<{ group?: RexGroup; error?: string }>(res);
      if (!res.ok) {
        setCreateError(data.error || 'No se pudo crear el grupo.');
        return;
      }

      setNewName('');
      setNewDesc('');
      setNewPrivacy('public');
      setNewAvatar(null);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
      setShowCreate(false);
      await loadGroups();
      onRefreshUser?.();
      if (data.group?.id) {
        openGroupDetail(data.group.id);
      }
    } catch {
      setCreateError('Error de conexión al crear el grupo.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setInviteMessage(null);
    try {
      const res = await apiFetch('/api/groups/join-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteCode: inviteCodeInput.trim() }),
      });
      const data = await readJsonSafe<{ groupId?: number; error?: string }>(res);
      if (!res.ok) {
        setInviteMessage(data.error || 'Código inválido.');
        return;
      }
      setInviteCodeInput('');
      await loadGroups();
      if (data.groupId) {
        openGroupDetail(data.groupId);
      }
    } catch {
      setInviteMessage('Error de conexión al validar el código.');
    }
  };

  const handleJoinOrRequest = async (groupId: number) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setGroupsError(null);
    try {
      const res = await apiFetch(`/api/groups/${groupId}/join`, {
        method: 'POST',
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setGroupsError(data.error || 'No se pudo procesar la solicitud.');
        return;
      }
      await loadGroups();
      if (activeGroup?.id === groupId) {
        openGroupDetail(groupId);
      }
    } catch {
      setGroupsError('Error de conexión al unirse al grupo.');
    }
  };

  const handleRespondRequest = async (targetUserId: number, approve: boolean) => {
    if (!currentUser || !activeGroup) return;
    setGroupsError(null);
    try {
      const res = await apiFetch(`/api/groups/${activeGroup.id}/requests/${targetUserId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approve }),
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setGroupsError(data.error || 'No se pudo responder la solicitud.');
        return;
      }
      openGroupDetail(activeGroup.id);
    } catch {
      setGroupsError('Error de conexión al responder la solicitud.');
    }
  };

  const handleLeaveGroup = async () => {
    if (!currentUser || !activeGroup) return;
    setGroupsError(null);
    try {
      const res = await apiFetch(`/api/groups/${activeGroup.id}/leave`, {
        method: 'POST',
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setGroupsError(data.error || 'No se pudo salir del grupo.');
        return;
      }
      setActiveGroup(null);
      loadGroups();
    } catch {
      setGroupsError('Error de conexión al salir del grupo.');
    }
  };

  const handleCreateGroupPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setPostingWall(true);
    setWallError(null);
    try {
      const fd = new FormData();
      fd.append('body', postBody.trim());
      if (postImage) fd.append('image', postImage);

      const res = await apiFetch(`/api/groups/${activeGroup.id}/posts`, {
        method: 'POST',
        body: fd,
      });
      const data = await readJsonSafe<{ post?: GroupPostItem; error?: string }>(res);
      if (!res.ok || !data.post) {
        setWallError(data.error || 'No se pudo publicar en el grupo.');
        return;
      }

      setPosts((prev) => [data.post!, ...prev]);
      setPostBody('');
      setShowWallMemes(false);
      setPostImage(null);
      setPostPreview(null);
      if (postFileRef.current) postFileRef.current.value = '';
      onRefreshUser?.();
    } catch {
      setWallError('Error de conexión al publicar en el grupo.');
    } finally {
      setPostingWall(false);
    }
  };

  if (activeGroup) {
    const isOwner = currentUser?.id === activeGroup.ownerId;
    const isActiveMember = activeGroup.myStatus === 'active';

    return (
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setActiveGroup(null);
              loadGroups();
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium opacity-80 hover:opacity-100 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver a Grupos</span>
          </button>

          {isActiveMember && !isOwner && (
            <button
              type="button"
              onClick={handleLeaveGroup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#2a1212] border border-[#7f1d1d] text-[#fca5a5] rounded-[2px] cursor-pointer"
            >
              <LeaveIcon className="w-3.5 h-3.5" />
              <span>Salir del grupo</span>
            </button>
          )}
        </div>

        {groupsError && (
          <div className="p-2.5 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
            {groupsError}
          </div>
        )}

        {/* Group Banner */}
        <div className="rex-themed-surface rex-bevel p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <AvatarBox
              displayName={activeGroup.name}
              avatarColor="#16a34a"
              avatarUrl={activeGroup.avatarUrl}
              sizeClass="w-16 h-16"
              textClass="text-lg"
            />
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-mono-nums rex-accent-text">
                {activeGroup.privacy === 'private' ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>GRUPO PRIVADO</span>
                  </>
                ) : (
                  <>
                    <Globe className="w-3.5 h-3.5" />
                    <span>GRUPO PÚBLICO</span>
                  </>
                )}
                <span>· {formatCount(activeGroup.memberCount)} miembros</span>
              </div>
              <h1 className="text-xl font-bold">{activeGroup.name}</h1>
              <p className="text-sm opacity-85 max-w-2xl">{activeGroup.description}</p>
              {isOwner && activeGroup.inviteCode && (
                <div className="pt-1 text-xs font-mono-nums">
                  Código privado de invitación:{' '}
                  <strong className="px-2 py-0.5 rex-subpanel rex-themed-border rex-accent-text rounded-[2px]">
                    {activeGroup.inviteCode}
                  </strong>
                </div>
              )}
            </div>
          </div>

          {!isActiveMember && (
            <div className="shrink-0">
              {activeGroup.myStatus === 'pending' ? (
                <span className="inline-block px-4 py-2 text-xs font-mono-nums rex-subpanel rex-themed-border opacity-80">
                  Solicitud pendiente de aprobación
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleJoinOrRequest(activeGroup.id)}
                  className="px-5 py-2 text-xs font-bold rex-green-btn rounded-[2px] cursor-pointer"
                >
                  {activeGroup.privacy === 'private' ? 'Solicitar acceso' : 'Unirse al grupo'}
                </button>
              )}
            </div>
          )}
        </div>

        {loadingDetail ? (
          <div className="h-44 rex-themed-surface animate-pulse" />
        ) : !canViewContent ? (
          <div className="p-10 rex-themed-surface rex-bevel text-center space-y-3">
            <Lock className="w-8 h-8 rex-accent-text mx-auto" />
            <h2 className="text-base font-bold">Grupo Privado</h2>
            <p className="text-xs opacity-75 max-w-md mx-auto">
              El muro y la lista de miembros solo son visibles para integrantes aprobados o con código de invitación.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Group Wall */}
            <div className="lg:col-span-8 space-y-4">
              {isActiveMember && (
                <form onSubmit={handleCreateGroupPost} className="rex-themed-surface rex-bevel p-4 space-y-3">
                  <div className="text-xs font-bold rex-accent-text">Publicar en el muro del grupo</div>
                  {wallError && (
                    <div className="p-2 bg-[#2a1212] border border-[#7f1d1d] text-xs text-[#fca5a5]">
                      {wallError}
                    </div>
                  )}
                  <textarea
                    rows={3}
                    value={postBody}
                    onChange={(e) => setPostBody(e.target.value)}
                    placeholder="Comparte un aviso, Memeticón o GIF con el grupo..."
                    className="w-full px-3 py-2 rex-input text-sm focus:outline-none resize-none"
                  />
                  {showWallMemes && (
                    <MemeticonPicker
                      onSelect={(m) =>
                        setPostBody((prev) => (prev ? `${prev} [meme:${m.code}] ` : `[meme:${m.code}] `))
                      }
                      onClose={() => setShowWallMemes(false)}
                    />
                  )}
                  {postPreview && (
                    <div className="relative inline-block rex-themed-border bg-black">
                      <img src={postPreview} alt="Adjunto" className="max-h-36 object-contain" />
                      <button
                        type="button"
                        onClick={() => {
                          setPostImage(null);
                          setPostPreview(null);
                          if (postFileRef.current) postFileRef.current.value = '';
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
                        ref={postFileRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null;
                          if (f) {
                            setPostImage(f);
                            setPostPreview(URL.createObjectURL(f));
                          }
                        }}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => postFileRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rex-dark-btn rex-themed-border cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5 rex-accent-text" />
                        <span>Subir Imagen / GIF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowWallMemes((v) => !v)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rex-themed-border cursor-pointer ${
                          showWallMemes ? 'rex-accent-fill font-bold' : 'rex-dark-btn'
                        }`}
                      >
                        <Smile className="w-3.5 h-3.5" />
                        <span>Memeticones</span>
                      </button>
                    </div>
                    <button
                      type="submit"
                      disabled={postingWall || (!postBody.trim() && !postImage)}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{postingWall ? 'Publicando...' : 'Publicar'}</span>
                    </button>
                  </div>
                </form>
              )}

              {posts.length === 0 ? (
                <div className="p-8 rex-themed-surface rex-bevel text-center text-xs opacity-75">
                  Aún no hay mensajes en el muro de este grupo.
                </div>
              ) : (
                <div className="space-y-3">
                  {posts.map((p) => (
                    <article key={p.id} className="rex-themed-surface rex-bevel p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectChannel(p.author.username)}
                          className="flex items-center gap-2 text-left cursor-pointer group"
                        >
                          <AvatarBox
                            displayName={p.author.displayName}
                            avatarColor={p.author.avatarColor}
                            avatarUrl={p.author.avatarUrl}
                            countryCode={p.author.countryCode}
                            roundedFull
                            sizeClass="w-8 h-8"
                            textClass="text-xs"
                            badgeSize={13}
                          />
                          <div>
                            <div className="text-xs font-bold group-hover:underline">
                              {p.author.displayName}
                            </div>
                            <div className="text-[11px] font-mono-nums opacity-65">
                              Nv.{p.author.level} · {p.author.rankTitle}
                            </div>
                          </div>
                        </button>
                        <span className="text-[11px] font-mono-nums opacity-65">
                          {formatRelativeDate(p.createdAt)}
                        </span>
                      </div>

                      {p.body && (
                        <div className="text-sm opacity-90 whitespace-pre-line leading-relaxed break-words">
                          <MemeticonText text={p.body} />
                        </div>
                      )}
                      {p.imageUrl && (
                        <img
                          src={p.imageUrl}
                          alt="Imagen en muro de grupo"
                          referrerPolicy="no-referrer"
                          className="max-h-72 w-auto rex-themed-border bg-black rounded-[2px] object-contain"
                        />
                      )}
                      {p.attachedVideoId && p.attachedVideoTitle && (
                        <button
                          type="button"
                          onClick={() => onSelectVideo(p.attachedVideoId!)}
                          className="text-xs rex-accent-text hover:underline cursor-pointer"
                        >
                          Ver publicación: {p.attachedVideoTitle} →
                        </button>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>

            {/* Members & Pending Approvals Sidebar */}
            <aside className="lg:col-span-4 space-y-4">
              {isOwner && pendingRequests.length > 0 && (
                <div className="rex-themed-surface rex-bevel overflow-hidden">
                  <div className="px-4 py-2.5 rex-subpanel border-b rex-divider text-xs font-bold rex-accent-text flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Solicitudes pendientes ({pendingRequests.length})</span>
                  </div>
                  <div className="divide-y rex-divider">
                    {pendingRequests.map((reqItem) => (
                      <div key={reqItem.id} className="p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">
                            {reqItem.user.displayName}
                          </div>
                          <div className="text-[11px] font-mono-nums opacity-65">
                            @{reqItem.user.username}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRespondRequest(reqItem.userId, true)}
                            className="p-1.5 rex-green-btn rounded-[2px] cursor-pointer"
                            title="Aprobar ingreso"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRespondRequest(reqItem.userId, false)}
                            className="p-1.5 bg-[#2a1212] border border-[#7f1d1d] text-[#fca5a5] rounded-[2px] cursor-pointer"
                            title="Rechazar ingreso"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rex-themed-surface rex-bevel overflow-hidden">
                <div className="px-4 py-2.5 rex-subpanel border-b rex-divider text-xs font-bold uppercase tracking-wider">
                  Miembros ({members.length})
                </div>
                <div className="divide-y rex-divider max-h-96 overflow-y-auto">
                  {members.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onSelectChannel(m.user.username)}
                      className="w-full p-3 flex items-center justify-between gap-2 text-left hover:opacity-90 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarBox
                          displayName={m.user.displayName}
                          avatarColor={m.user.avatarColor}
                          avatarUrl={m.user.avatarUrl}
                          countryCode={m.user.countryCode}
                          roundedFull
                          sizeClass="w-8 h-8"
                          textClass="text-xs"
                          badgeSize={13}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{m.user.displayName}</div>
                          <div className="text-[11px] font-mono-nums opacity-65">
                            Nv.{m.user.level} · {m.user.rankTitle}
                          </div>
                        </div>
                      </div>
                      {m.role === 'owner' && (
                        <span className="text-[10px] font-mono-nums rex-accent-text shrink-0">
                          FUNDADOR
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      <div className="rex-themed-surface rex-bevel p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold">Grupos Públicos y Privados</h1>
          <p className="text-xs opacity-75">
            Crea comunidades abiertas o grupos cerrados con código de invitación y solicitudes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleJoinByCode} className="flex items-center">
            <input
              type="text"
              value={inviteCodeInput}
              onChange={(e) => setInviteCodeInput(e.target.value)}
              placeholder="Código privado (REX-...)"
              className="w-40 px-2.5 py-1.5 rex-input rounded-r-none text-xs font-mono-nums focus:outline-none"
            />
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-semibold rex-dark-btn rex-themed-border border-l-0 rounded-l-none inline-flex items-center gap-1 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 rex-accent-text" />
              <span>Entrar</span>
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              if (!currentUser) {
                onRequireAuth();
                return;
              }
              setShowCreate((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] border border-white/20 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Crear Grupo</span>
          </button>
        </div>
      </div>

      {inviteMessage && (
        <div className="p-2.5 bg-[#2a1212] border border-[#7f1d1d] text-xs text-[#fca5a5]">
          {inviteMessage}
        </div>
      )}
      {groupsError && (
        <div className="p-2.5 bg-[#2a1212] border border-[#7f1d1d] text-xs text-[#fca5a5]">
          {groupsError}
        </div>
      )}

      {showCreate && (
        <form onSubmit={handleCreateGroup} className="rex-themed-surface rex-bevel p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold rex-accent-text">Nuevo Grupo RexLand (+15 pts)</span>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {createError && (
            <div className="p-2 bg-[#2a1212] border border-[#7f1d1d] text-xs text-[#fca5a5]">
              {createError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nombre del grupo..."
              className="px-3 py-2 rex-input text-sm focus:outline-none"
            />
            <select
              value={newPrivacy}
              onChange={(e) => setNewPrivacy(e.target.value === 'private' ? 'private' : 'public')}
              className="px-3 py-2 rex-input text-xs"
            >
              <option value="public">Público (cualquiera puede unirse)</option>
              <option value="private">Privado (código o aprobación)</option>
            </select>
            <div>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => setNewAvatar(e.target.files?.[0] ?? null)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                className="w-full px-3 py-2 text-xs rex-dark-btn rex-themed-border inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5 rex-accent-text" />
                <span className="truncate">{newAvatar ? newAvatar.name : 'Icono / GIF (opcional)'}</span>
              </button>
            </div>
          </div>
          <textarea
            rows={2}
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="De qué trata este grupo..."
            className="w-full px-3 py-2 rex-input text-sm focus:outline-none resize-none"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] border border-white/20 disabled:opacity-50 cursor-pointer"
            >
              {creating ? 'Creando...' : 'Crear grupo'}
            </button>
          </div>
        </form>
      )}

      {/* Privacy Filter Tabs */}
      <div className="flex items-center gap-2">
        {(
          [
            { id: 'all', label: 'Todos los grupos' },
            { id: 'public', label: 'Públicos' },
            { id: 'private', label: 'Privados' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setPrivacyFilter(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rex-themed-border cursor-pointer ${
              privacyFilter === tab.id ? 'rex-accent-fill font-bold' : 'rex-dark-btn opacity-80'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="h-36 rex-themed-surface animate-pulse" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="p-10 rex-themed-surface rex-bevel text-center space-y-2.5">
          <Users className="w-8 h-8 rex-accent-text mx-auto" />
          <div className="text-sm font-bold">Todavía no hay grupos creados</div>
          <p className="text-xs opacity-75 max-w-md mx-auto">
            Crea el primer grupo público o privado para reunir a otros usuarios alrededor de tus temas favoritos.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {groups.map((g) => (
            <article
              key={g.id}
              className="rex-themed-surface rex-bevel p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <AvatarBox
                  displayName={g.name}
                  avatarColor="#16a34a"
                  avatarUrl={g.avatarUrl}
                  sizeClass="w-12 h-12"
                  textClass="text-sm"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-mono-nums rex-accent-text">
                    {g.privacy === 'private' ? (
                      <Lock className="w-3 h-3" />
                    ) : (
                      <Globe className="w-3 h-3" />
                    )}
                    <span>{g.privacy === 'private' ? 'Privado' : 'Público'}</span>
                    <span>· {formatCount(g.memberCount)} miembros</span>
                  </div>
                  <h2 className="text-sm font-bold truncate">{g.name}</h2>
                  <p className="text-xs opacity-75 line-clamp-2">{g.description}</p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t rex-divider">
                <span className="text-[11px] opacity-65 truncate">
                  Por @{g.owner.username}
                </span>

                <div className="flex items-center gap-2 shrink-0">
                  {g.myStatus === 'active' ? (
                    <button
                      type="button"
                      onClick={() => openGroupDetail(g.id)}
                      className="px-3 py-1 text-xs font-bold rex-green-btn rounded-[2px] cursor-pointer"
                    >
                      Abrir muro
                    </button>
                  ) : g.myStatus === 'pending' ? (
                    <span className="text-[11px] font-mono-nums opacity-70">Pendiente</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openGroupDetail(g.id)}
                      className="px-3 py-1 text-xs font-semibold rex-dark-btn rex-themed-border cursor-pointer"
                    >
                      {g.privacy === 'private' ? 'Solicitar / Ver' : 'Ver / Unirse'}
                    </button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
