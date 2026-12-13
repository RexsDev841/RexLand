import React, { useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { apiFetch, readJsonSafe } from '../lib/api';
import { COUNTRY_OPTIONS } from '../lib/countries';
import type { User } from '../types';

interface AuthModalProps {
  initialTab?: 'login' | 'register';
  onClose: () => void;
  onAuthenticated: (user: User) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  initialTab = 'login',
  onClose,
  onAuthenticated,
}) => {
  const [tab, setTab] = useState<'login' | 'register'>(initialTab);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [countryCode, setCountryCode] = useState('');
  const [bio, setBio] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint = tab === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        tab === 'login'
          ? { username, password }
          : { username, displayName, password, bio, countryCode };

      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await readJsonSafe<{ user?: User; error?: string }>(res);
      if (!res.ok || !data.user) {
        setError(data?.error || 'No se pudo completar la autenticación.');
        setSubmitting(false);
        return;
      }

      onAuthenticated(data.user);
      onClose();
    } catch {
      setError('Error de conexión con el servidor.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto"
    >
      <div className="w-full max-w-md rex-themed-surface rex-bevel overflow-hidden my-auto">
        <div className="flex items-center justify-between px-4 py-3 rex-subpanel border-b rex-divider">
          <h2 id="auth-modal-title" className="text-base font-bold">
            {tab === 'login' ? 'Iniciar sesión en RexLand' : 'Crear canal en RexLand'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="p-1 opacity-75 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented tabs */}
        <div className="grid grid-cols-2 border-b rex-divider rex-subpanel">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError(null);
            }}
            className={`py-2.5 text-sm font-medium transition-colors cursor-pointer ${
              tab === 'login'
                ? 'rex-accent-text border-b-2 font-bold'
                : 'opacity-70 hover:opacity-100'
            }`}
            style={tab === 'login' ? { borderBottomColor: 'var(--rex-accent)' } : undefined}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setError(null);
            }}
            className={`py-2.5 text-sm font-medium transition-colors cursor-pointer ${
              tab === 'register'
                ? 'rex-accent-text border-b-2 font-bold'
                : 'opacity-70 hover:opacity-100'
            }`}
            style={tab === 'register' ? { borderBottomColor: 'var(--rex-accent)' } : undefined}
          >
            Registrarse
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {error && (
            <div className="p-3 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="auth-username" className="block text-xs font-medium opacity-85 mb-1">
              Nombre de usuario
            </label>
            <input
              id="auth-username"
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="ej. cineasta_2009"
              className="w-full px-3 py-2 rex-input text-sm focus:outline-none"
            />
          </div>

          {tab === 'register' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="auth-display" className="block text-xs font-medium opacity-85 mb-1">
                  Nombre público del canal
                </label>
                <input
                  id="auth-display"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="ej. Archivo Retro HD"
                  className="w-full px-3 py-2 rex-input text-sm focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="auth-country" className="block text-xs font-medium opacity-85 mb-1">
                  País (bandera en avatar)
                </label>
                <select
                  id="auth-country"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="w-full px-2.5 py-2 rex-input text-sm focus:outline-none"
                >
                  {COUNTRY_OPTIONS.map((c) => (
                    <option key={c.code || 'none'} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium opacity-85 mb-1">
              Contraseña
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              className="w-full px-3 py-2 rex-input text-sm focus:outline-none"
            />
          </div>

          {tab === 'register' && (
            <div>
              <label htmlFor="auth-bio" className="block text-xs font-medium opacity-85 mb-1">
                Descripción del canal (opcional)
              </label>
              <textarea
                id="auth-bio"
                rows={2}
                maxLength={300}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="¿De qué trata tu canal?"
                className="w-full px-3 py-2 rex-input text-sm focus:outline-none resize-none"
              />
            </div>
          )}

          <div className="p-2.5 rex-subpanel rex-themed-border flex items-start gap-2 text-[11px] opacity-80">
            <ShieldCheck className="w-4 h-4 rex-accent-text shrink-0 mt-0.5" />
            <span>
              Tu sesión se guarda de forma segura con cookie HttpOnly cifrada para que no tengas que volver a iniciar sesión al cerrar la pestaña.
            </span>
          </div>

          <div className="pt-1 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rex-dark-btn rex-themed-border cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-xs font-bold border border-white/25 rex-green-btn rounded-[2px] disabled:opacity-60 cursor-pointer"
            >
              {submitting
                ? 'Procesando...'
                : tab === 'login'
                  ? 'Entrar a mi cuenta'
                  : 'Crear canal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
