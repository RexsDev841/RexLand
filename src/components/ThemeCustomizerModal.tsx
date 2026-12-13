import React, { useEffect, useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Lock,
  LogOut,
  Music,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, readJsonSafe } from '../lib/api';
import { COUNTRY_OPTIONS } from '../lib/countries';
import {
  DEFAULT_THEME,
  THEME_PRESETS,
  extractThemeFromUser,
} from '../lib/theme';
import type { AudioTrackOption, ThemeConfig, User } from '../types';

interface ThemeCustomizerModalProps {
  initialTab?: 'ui' | 'channel';
  uiTheme: ThemeConfig;
  currentUser: User | null;
  onApplyUiTheme: (theme: ThemeConfig) => void;
  onChannelUpdated: (user: User) => void;
  onLoggedOutAll: () => void;
  onRequireAuth: () => void;
  onClose: () => void;
}

const BORDER_STYLES = [
  { id: 'solid', label: 'Sólido' },
  { id: 'double', label: 'Doble (2008)' },
  { id: 'ridge', label: 'Relieve Biselado' },
  { id: 'dashed', label: 'Guiones' },
  { id: 'none', label: 'Sin borde' },
];

const FONT_OPTIONS = [
  { id: 'sans', label: 'Archivo / Sans (Clásico)' },
  { id: 'system', label: 'Sistema / MS Paint (0 descarga)' },
  { id: 'mono', label: 'IBM Plex Mono (Terminal)' },
  { id: 'retro', label: 'VT323 (Pixel CRT 2008)' },
  { id: 'serif', label: 'Playfair Display (Editorial)' },
  { id: 'typewriter', label: 'Courier Prime (Máquina)' },
];

const PATTERN_OPTIONS = [
  { id: 'none', label: 'Liso' },
  { id: 'paint-lite', label: 'Paint Ultra-Ligero (Sin sombras ni efectos)' },
  { id: 'aero-bubbles', label: 'Burbujas Frutiger Aero (Vista / 7)' },
  { id: 'grid', label: 'Cuadrícula' },
  { id: 'scanlines', label: 'Líneas CRT' },
  { id: 'dots', label: 'Puntos' },
  { id: 'stripes', label: 'Franjas' },
];

export const ThemeCustomizerModal: React.FC<ThemeCustomizerModalProps> = ({
  initialTab = 'ui',
  uiTheme,
  currentUser,
  onApplyUiTheme,
  onChannelUpdated,
  onLoggedOutAll,
  onRequireAuth,
  onClose,
}) => {
  const [tab, setTab] = useState<'ui' | 'channel'>(initialTab);
  const [draftUi, setDraftUi] = useState<ThemeConfig>(uiTheme);

  // Channel customization state
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);
  const previewAudioRef = useRef<HTMLAudioElement>(null);

  const [displayName, setDisplayName] = useState(currentUser?.displayName || '');
  const [bio, setBio] = useState(currentUser?.bio || '');
  const [countryCode, setCountryCode] = useState(currentUser?.countryCode || '');
  const [hideOnlineStatus, setHideOnlineStatus] = useState<boolean>(
    currentUser?.hideOnlineStatus ?? false,
  );
  const [allowPrivateChat, setAllowPrivateChat] = useState<boolean>(
    currentUser?.allowPrivateChat ?? true,
  );
  const [channelTheme, setChannelTheme] = useState<ThemeConfig>(
    extractThemeFromUser(currentUser),
  );

  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string>(currentUser?.avatarUrl || '');
  const [clearAvatar, setClearAvatar] = useState(false);

  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string>(currentUser?.bannerUrl || '');
  const [clearBanner, setClearBanner] = useState(false);

  const [audioTracks, setAudioTracks] = useState<AudioTrackOption[]>([]);
  const [selectedAudioId, setSelectedAudioId] = useState<string>(
    currentUser?.profileAudioId ? String(currentUser.profileAudioId) : '',
  );
  const [autoplayAudio, setAutoplayAudio] = useState<boolean>(
    currentUser?.profileAudioAutoplay ?? true,
  );
  const [previewPlayingUrl, setPreviewPlayingUrl] = useState<string | null>(null);

  // Security actions (password change & logout all sessions)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwLoading, setPwLoading] = useState(false);
  const [securityMsg, setSecurityMsg] = useState<string | null>(null);
  const [securityErr, setSecurityErr] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch('/api/audio-tracks')
      .then(async (r) => {
        const data = await readJsonSafe<{ tracks?: AudioTrackOption[] }>(r);
        if (active && r.ok) setAudioTracks(data.tracks || []);
      })
      .catch(() => {});
    return () => {
      active = false;
      previewAudioRef.current?.pause();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (avatarPreview && avatarPreview.startsWith('blob:')) {
        URL.revokeObjectURL(avatarPreview);
      }
    };
  }, [avatarPreview]);

  useEffect(() => {
    return () => {
      if (bannerPreview && bannerPreview.startsWith('blob:')) {
        URL.revokeObjectURL(bannerPreview);
      }
    };
  }, [bannerPreview]);

  const updateUiField = <K extends keyof ThemeConfig>(key: K, val: ThemeConfig[K]) => {
    const next = { ...draftUi, [key]: val };
    setDraftUi(next);
    onApplyUiTheme(next);
  };

  const updateChannelField = <K extends keyof ThemeConfig>(key: K, val: ThemeConfig[K]) => {
    setChannelTheme((prev) => ({ ...prev, [key]: val }));
  };

  const toggleAudioPreview = (url: string) => {
    const audio = previewAudioRef.current;
    if (!audio) return;
    if (previewPlayingUrl === url && !audio.paused) {
      audio.pause();
      setPreviewPlayingUrl(null);
    } else {
      audio.src = url;
      audio.play().catch(() => {});
      setPreviewPlayingUrl(url);
    }
  };

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }

    setSaving(true);
    setError(null);
    setSavedNotice(null);

    try {
      const fd = new FormData();
      fd.append('displayName', displayName.trim());
      fd.append('bio', bio.trim());
      fd.append('countryCode', countryCode);
      fd.append('hideOnlineStatus', String(hideOnlineStatus));
      fd.append('allowPrivateChat', String(allowPrivateChat));
      fd.append('bgColor', channelTheme.bgColor);
      fd.append('surfaceColor', channelTheme.surfaceColor);
      fd.append('accentColor', channelTheme.accentColor);
      fd.append('textColor', channelTheme.textColor);
      fd.append('borderColor', channelTheme.borderColor);
      fd.append('borderStyle', String(channelTheme.borderStyle));
      fd.append('borderWidth', String(channelTheme.borderWidth));
      fd.append('borderRadius', String(channelTheme.borderRadius));
      fd.append('fontFamily', String(channelTheme.fontFamily));
      fd.append('bgPattern', String(channelTheme.bgPattern));
      fd.append('profileAudioId', selectedAudioId);
      fd.append('profileAudioAutoplay', String(autoplayAudio));

      if (avatarFile) {
        fd.append('avatar', avatarFile);
      } else if (clearAvatar) {
        fd.append('clearAvatar', 'true');
      }

      if (bannerFile) {
        fd.append('banner', bannerFile);
      } else if (clearBanner) {
        fd.append('clearBanner', 'true');
      }

      const res = await apiFetch('/api/channels/me/customize', {
        method: 'PATCH',
        body: fd,
      });

      const data = await readJsonSafe<{ user?: User; error?: string }>(res);
      if (!res.ok || !data.user) {
        setError(data.error || 'No se pudo guardar el estilo del canal.');
        return;
      }

      onChannelUpdated(data.user);
      setAvatarFile(null);
      setBannerFile(null);
      setAvatarPreview(data.user.avatarUrl || '');
      setBannerPreview(data.user.bannerUrl || '');
      setSavedNotice('Personalización, país y ajustes de privacidad guardados en PostgreSQL.');
    } catch {
      setError('Error de conexión al guardar.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async () => {
    setSecurityErr(null);
    setSecurityMsg(null);
    if (newPassword.length < 6) {
      setSecurityErr('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }
    setPwLoading(true);
    try {
      const res = await apiFetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setSecurityErr(data.error || 'No se pudo actualizar la contraseña.');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setSecurityMsg('Contraseña actualizada y sesiones anteriores cerradas por seguridad.');
    } catch {
      setSecurityErr('Error de conexión al cambiar contraseña.');
    } finally {
      setPwLoading(false);
    }
  };

  const handleLogoutAllSessions = async () => {
    setSecurityErr(null);
    setSecurityMsg(null);
    try {
      const res = await apiFetch('/api/auth/logout-all', { method: 'POST' });
      const data = await readJsonSafe<{ error?: string }>(res);
      if (res.ok) {
        onLoggedOutAll();
        onClose();
      } else {
        setSecurityErr(data.error || 'No se pudieron cerrar todas las sesiones.');
      }
    } catch {
      setSecurityErr('Error de conexión.');
    }
  };

  const renderThemeEditor = (
    theme: ThemeConfig,
    onChange: <K extends keyof ThemeConfig>(key: K, val: ThemeConfig[K]) => void,
    onApplyPreset: (preset: ThemeConfig) => void,
  ) => (
    <div className="space-y-4">
      <div>
        <span className="block text-xs font-medium opacity-85 mb-2">
          Estilos retro predefinidos (incluye Cuánto Cabrón y Frutiger Aero)
        </span>
        <div className="flex flex-wrap gap-1.5">
          {THEME_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onApplyPreset(preset.theme)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rex-themed-border rex-dark-btn cursor-pointer"
            >
              <span
                style={{ backgroundColor: preset.theme.accentColor }}
                className="w-2.5 h-2.5 rounded-[1px] inline-block border border-black/30"
              />
              <span>{preset.name}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Color pickers */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { key: 'bgColor' as const, label: 'Fondo' },
          { key: 'surfaceColor' as const, label: 'Paneles' },
          { key: 'accentColor' as const, label: 'Acento' },
          { key: 'textColor' as const, label: 'Texto' },
          { key: 'borderColor' as const, label: 'Bordes' },
        ].map(({ key, label }) => (
          <label
            key={key}
            className="flex flex-col gap-1.5 p-2 rex-input cursor-pointer"
          >
            <span className="text-[11px] opacity-75">{label}</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={theme[key]}
                onChange={(e) => onChange(key, e.target.value)}
                className="w-7 h-7 bg-transparent border-0 p-0 cursor-pointer"
              />
              <span className="text-[11px] font-mono-nums uppercase">
                {theme[key]}
              </span>
            </div>
          </label>
        ))}
      </div>

      {/* Typography, Pattern & Border controls */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-medium opacity-85 mb-1">Tipografía</label>
          <select
            value={theme.fontFamily}
            onChange={(e) => onChange('fontFamily', e.target.value)}
            className="w-full px-2.5 py-1.5 rex-input text-xs"
          >
            {FONT_OPTIONS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium opacity-85 mb-1">Patrón / Atmósfera</label>
          <select
            value={theme.bgPattern}
            onChange={(e) => onChange('bgPattern', e.target.value)}
            className="w-full px-2.5 py-1.5 rex-input text-xs"
          >
            {PATTERN_OPTIONS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium opacity-85 mb-1">Estilo de borde</label>
          <select
            value={theme.borderStyle}
            onChange={(e) => onChange('borderStyle', e.target.value)}
            className="w-full px-2.5 py-1.5 rex-input text-xs"
          >
            {BORDER_STYLES.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="p-2.5 rex-input space-y-1">
          <div className="flex justify-between text-xs">
            <span className="opacity-75">Grosor del borde</span>
            <span className="font-mono-nums rex-accent-text font-bold">{theme.borderWidth}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={4}
            step={1}
            value={theme.borderWidth}
            onChange={(e) => onChange('borderWidth', Number.parseInt(e.target.value, 10))}
            className="w-full cursor-pointer"
          />
        </div>

        <div className="p-2.5 rex-input space-y-1">
          <div className="flex justify-between text-xs">
            <span className="opacity-75">Redondeo de esquinas</span>
            <span className="font-mono-nums rex-accent-text font-bold">{theme.borderRadius}px</span>
          </div>
          <input
            type="range"
            min={0}
            max={16}
            step={1}
            value={theme.borderRadius}
            onChange={(e) => onChange('borderRadius', Number.parseInt(e.target.value, 10))}
            className="w-full cursor-pointer"
          />
        </div>
      </div>
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="customizer-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto"
    >
      <audio
        ref={previewAudioRef}
        onEnded={() => setPreviewPlayingUrl(null)}
      />

      <div className="w-full max-w-3xl rex-themed-surface rex-bevel overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-3.5 rex-subpanel border-b rex-divider">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 rex-accent-text" />
            <h2 id="customizer-title" className="text-base font-bold">
              Estudio de Personalización, País y Privacidad
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1 opacity-75 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 border-b rex-divider rex-subpanel">
          <button
            type="button"
            onClick={() => {
              previewAudioRef.current?.pause();
              setPreviewPlayingUrl(null);
              setTab('ui');
            }}
            className={`py-2.5 text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
              tab === 'ui'
                ? 'rex-accent-text border-b-2 font-bold'
                : 'opacity-70 hover:opacity-100'
            }`}
            style={tab === 'ui' ? { borderBottomColor: 'var(--rex-accent)' } : undefined}
          >
            Interfaz General (Temas RexLand / CC / Aero)
          </button>
          <button
            type="button"
            onClick={() => {
              if (!currentUser) {
                onRequireAuth();
                return;
              }
              setTab('channel');
            }}
            className={`py-2.5 text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
              tab === 'channel'
                ? 'rex-accent-text border-b-2 font-bold'
                : 'opacity-70 hover:opacity-100'
            }`}
            style={tab === 'channel' ? { borderBottomColor: 'var(--rex-accent)' } : undefined}
          >
            Mi Canal (GIFs, Bandera, Música y Seguridad)
          </button>
        </div>

        <div className="p-5 max-h-[80vh] overflow-y-auto space-y-5">
          {tab === 'ui' ? (
            <div className="space-y-5">
              <div className="p-3 rex-subpanel rex-themed-border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <p className="text-xs opacity-85 leading-relaxed">
                  Elige <strong>Paint Clásico (Bajo Consumo)</strong> para dispositivos de muy bajos recursos (sin sombras, animaciones ni desenfoque), <strong>Cuánto Cabrón 2010</strong> o <strong>Frutiger Aero</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const paintPreset = THEME_PRESETS.find((p) => p.id === 'paint-lite')?.theme;
                    if (paintPreset) {
                      setDraftUi(paintPreset);
                      onApplyUiTheme(paintPreset);
                    }
                  }}
                  className="px-3 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] border border-white/25 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Activar Modo Paint (Bajos Recursos)
                </button>
              </div>

              {renderThemeEditor(draftUi, updateUiField, (preset) => {
                setDraftUi(preset);
                onApplyUiTheme(preset);
              })}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t rex-divider">
                <button
                  type="button"
                  onClick={() => {
                    setDraftUi(DEFAULT_THEME);
                    onApplyUiTheme(DEFAULT_THEME);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rex-dark-btn rex-themed-border cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restaurar RexLand Original</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 text-xs font-bold border border-white/25 rex-green-btn rounded-[2px] cursor-pointer"
                >
                  Listo
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveChannel} className="space-y-5">
              {error && (
                <div className="p-3 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
                  {error}
                </div>
              )}
              {savedNotice && (
                <div className="p-3 bg-[#0f2916] border border-[#22c55e]/60 rounded-[2px] text-xs text-[#86efac]">
                  {savedNotice}
                </div>
              )}

              {/* Avatar & Banner GIF Uploaders */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <span className="block text-xs font-medium opacity-85 mb-1.5">
                    Foto de perfil (JPG / PNG / GIF animado)
                  </span>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      if (f) {
                        setAvatarFile(f);
                        setAvatarPreview(URL.createObjectURL(f));
                        setClearAvatar(false);
                      }
                    }}
                    className="hidden"
                  />
                  <div className="relative h-28 rex-input border-dashed overflow-hidden flex items-center justify-center">
                    {avatarPreview ? (
                      <img
                        src={avatarPreview}
                        alt="Avatar del canal"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-xs opacity-65">Sin imagen</span>
                    )}
                    <div className="absolute inset-x-1.5 bottom-1.5 flex justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => avatarInputRef.current?.click()}
                        className="flex-1 px-2 py-1 bg-black/85 border border-white/20 text-[11px] text-white rounded-[2px] cursor-pointer"
                      >
                        Subir GIF/Img
                      </button>
                      {avatarPreview && (
                        <button
                          type="button"
                          onClick={() => {
                            setAvatarFile(null);
                            setAvatarPreview('');
                            setClearAvatar(true);
                          }}
                          aria-label="Quitar avatar"
                          className="p-1 bg-black/85 border border-[#7f1d1d] text-[#fca5a5] rounded-[2px] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <span className="block text-xs font-medium opacity-85 mb-1.5">
                    Banner del canal (JPG / PNG / GIF animado)
                  </span>
                  <input
                    ref={bannerInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      if (f) {
                        setBannerFile(f);
                        setBannerPreview(URL.createObjectURL(f));
                        setClearBanner(false);
                      }
                    }}
                    className="hidden"
                  />
                  <div className="relative h-28 rex-input border-dashed overflow-hidden flex items-center justify-center">
                    {bannerPreview ? (
                      <img
                        src={bannerPreview}
                        alt="Banner del canal"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-xs opacity-70">
                        <ImageIcon className="w-5 h-5 rex-accent-text" />
                        <span>Sube un banner panorámico o GIF animado</span>
                      </div>
                    )}
                    <div className="absolute right-2 bottom-2 flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => bannerInputRef.current?.click()}
                        className="px-3 py-1 bg-black/85 border border-white/20 text-[11px] text-white rounded-[2px] cursor-pointer"
                      >
                        Subir Banner / GIF
                      </button>
                      {bannerPreview && (
                        <button
                          type="button"
                          onClick={() => {
                            setBannerFile(null);
                            setBannerPreview('');
                            setClearBanner(true);
                          }}
                          aria-label="Quitar banner"
                          className="p-1 bg-black/85 border border-[#7f1d1d] text-[#fca5a5] rounded-[2px] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Channel Name, Country & Bio */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium opacity-85 mb-1">
                    Nombre del canal
                  </label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3 py-2 rex-input text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium opacity-85 mb-1">
                    País (bandera circular en avatar)
                  </label>
                  <select
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="w-full px-2.5 py-2 rex-input text-sm"
                  >
                    {COUNTRY_OPTIONS.map((c) => (
                      <option key={c.code || 'none'} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium opacity-85 mb-1">
                    Biografía del canal
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Descripción corta..."
                    className="w-full px-3 py-2 rex-input text-sm"
                  />
                </div>
              </div>

              {/* Auto-Playing Channel Profile Music Picker */}
              <div className="p-4 rex-subpanel rex-themed-border space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold rex-accent-text">
                    <Music className="w-4 h-4" />
                    <span>Música automática del perfil (pistas subidas a RexLand)</span>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs opacity-90 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoplayAudio}
                      onChange={(e) => setAutoplayAudio(e.target.checked)}
                      className="cursor-pointer"
                    />
                    <span>Reproducir automáticamente al visitar mi canal</span>
                  </label>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={selectedAudioId}
                    onChange={(e) => setSelectedAudioId(e.target.value)}
                    className="flex-1 px-3 py-2 rex-input text-xs"
                  >
                    <option value="">Sin música de perfil</option>
                    {audioTracks.map((track) => (
                      <option key={track.id} value={String(track.id)}>
                        {track.title} — ({track.authorName})
                      </option>
                    ))}
                  </select>

                  {selectedAudioId && (
                    <button
                      type="button"
                      onClick={() => {
                        const found = audioTracks.find((t) => String(t.id) === selectedAudioId);
                        if (found) toggleAudioPreview(found.videoUrl);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rex-themed-border rex-dark-btn rex-accent-text cursor-pointer shrink-0"
                    >
                      {previewPlayingUrl &&
                      audioTracks.find((t) => String(t.id) === selectedAudioId)?.videoUrl ===
                        previewPlayingUrl ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          <span>Detener</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Probar pista</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {/* Channel Theme Controls */}
              <div className="space-y-3 pt-2 border-t rex-divider">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold">
                    Tema visual exclusivo de tu canal
                  </h3>
                  <button
                    type="button"
                    onClick={() => setChannelTheme(draftUi)}
                    className="text-xs rex-accent-text hover:underline cursor-pointer"
                  >
                    Copiar estilo actual de mi interfaz
                  </button>
                </div>

                {renderThemeEditor(channelTheme, updateChannelField, (preset) =>
                  setChannelTheme(preset),
                )}
              </div>

              {/* Privacy & Security Section */}
              <div className="p-4 rex-subpanel rex-themed-border space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold rex-accent-text">
                  <Shield className="w-4 h-4" />
                  <span>Seguridad y Privacidad de la Cuenta</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hideOnlineStatus}
                      onChange={(e) => setHideOnlineStatus(e.target.checked)}
                      className="mt-0.5 cursor-pointer"
                    />
                    <span>
                      <strong>Ocultar mi estado en línea</strong>
                      <span className="block opacity-70 text-[11px]">
                        Aparecerás desconectado para otros usuarios en el directorio del chat.
                      </span>
                    </span>
                  </label>

                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowPrivateChat}
                      onChange={(e) => setAllowPrivateChat(e.target.checked)}
                      className="mt-0.5 cursor-pointer"
                    />
                    <span>
                      <strong>Permitir mensajes privados y zumbidos</strong>
                      <span className="block opacity-70 text-[11px]">
                        Si lo desactivas, nadie podrá enviarte mensajes privados ni zumbidos.
                      </span>
                    </span>
                  </label>
                </div>

                <div className="pt-2 border-t rex-divider space-y-2">
                  <div className="text-[11px] font-bold opacity-85 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 rex-accent-text" />
                    <span>Cambiar contraseña</span>
                  </div>

                  {securityErr && (
                    <div className="p-2 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-[11px] text-[#fca5a5]">
                      {securityErr}
                    </div>
                  )}
                  {securityMsg && (
                    <div className="p-2 bg-[#0f2916] border border-[#22c55e]/60 rounded-[2px] text-[11px] text-[#86efac]">
                      {securityMsg}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Contraseña actual"
                      autoComplete="current-password"
                      className="px-2.5 py-1.5 rex-input text-xs"
                    />
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Nueva contraseña (mín. 6)"
                      autoComplete="new-password"
                      className="px-2.5 py-1.5 rex-input text-xs"
                    />
                    <button
                      type="button"
                      disabled={pwLoading || !currentPassword || newPassword.length < 6}
                      onClick={handleChangePassword}
                      className="px-3 py-1.5 text-xs font-bold rex-dark-btn rex-themed-border disabled:opacity-50 cursor-pointer"
                    >
                      {pwLoading ? 'Cambiando...' : 'Actualizar clave'}
                    </button>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleLogoutAllSessions}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] bg-[#2a1212] border border-[#7f1d1d] text-[#fca5a5] rounded-[2px] cursor-pointer hover:brightness-110"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Cerrar sesión en todos los dispositivos</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t rex-divider flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium rex-dark-btn rex-themed-border cursor-pointer"
                >
                  Cerrar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-bold border border-white/25 rex-green-btn rounded-[2px] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Guardando...' : 'Guardar personalización del canal'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
