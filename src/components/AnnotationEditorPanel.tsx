import React, { useState } from 'react';
import { Clock, Edit3, Link as LinkIcon, Plus, StickyNote, Trash2 } from 'lucide-react';
import { apiFetch, readJsonSafe } from '../lib/api';
import { formatDuration } from '../lib/format';
import type { AnnotationStyle, FeedVideo, VideoAnnotation } from '../types';

interface AnnotationEditorPanelProps {
  videoId: number;
  videoAuthorId: number;
  currentUserId: number | null;
  currentTime: number;
  duration: number;
  annotations: VideoAnnotation[];
  relatedVideos: FeedVideo[];
  draftAnnotation: Partial<VideoAnnotation> | null;
  onDraftChange: (draft: Partial<VideoAnnotation> | null) => void;
  onAnnotationsChanged: (next: VideoAnnotation[]) => void;
  onSeekTo: (sec: number) => void;
  onRequireAuth: () => void;
}

const STYLE_OPTIONS: { id: AnnotationStyle; label: string }[] = [
  { id: 'note', label: 'Nota Clásica' },
  { id: 'speech', label: 'Globo de Diálogo' },
  { id: 'spotlight', label: 'Foco / Enlace' },
  { id: 'title', label: 'Título Flotante' },
];

const COLOR_SWATCHES = [
  { bg: '#14532d', text: '#f0fdf4', name: 'Verde RexLand' },
  { bg: '#090b0a', text: '#4ade80', name: 'Negro Fósforo' },
  { bg: '#7f1d1d', text: '#fef2f2', name: 'Alerta Roja' },
  { bg: '#78350f', text: '#fef3c7', name: 'Ámbar 2009' },
  { bg: '#0f172a', text: '#38bdf8', name: 'Azul Web 2.0' },
];

export const AnnotationEditorPanel: React.FC<AnnotationEditorPanelProps> = ({
  videoId,
  videoAuthorId,
  currentUserId,
  currentTime,
  duration,
  annotations,
  relatedVideos,
  draftAnnotation,
  onDraftChange,
  onAnnotationsChanged,
  onSeekTo,
  onRequireAuth,
}) => {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startNewDraft = () => {
    if (!currentUserId) {
      onRequireAuth();
      return;
    }
    const start = Math.floor(currentTime);
    const maxD = duration > 0 ? Math.floor(duration) : 60;
    const end = Math.min(Math.max(start + 5, 4), Math.max(start + 1, maxD));
    setEditingId(null);
    setError(null);
    onDraftChange({
      text: '',
      style: 'note',
      bgColor: '#14532d',
      textColor: '#f0fdf4',
      xPct: 14,
      yPct: 16,
      startSec: start,
      endSec: end,
      linkVideoId: null,
    });
  };

  const startEditAnnotation = (ann: VideoAnnotation) => {
    if (!currentUserId) {
      onRequireAuth();
      return;
    }
    setEditingId(ann.id);
    setError(null);
    onSeekTo(ann.startSec);
    onDraftChange({ ...ann });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId || !draftAnnotation) {
      onRequireAuth();
      return;
    }
    const text = (draftAnnotation.text || '').trim();
    if (!text) {
      setError('Escribe el texto que aparecerá sobre el video.');
      return;
    }
    const startSec = Math.max(0, Math.floor(Number(draftAnnotation.startSec) || 0));
    const endSec = Math.max(startSec + 1, Math.floor(Number(draftAnnotation.endSec) || startSec + 5));

    setSaving(true);
    setError(null);
    try {
      const payload = {
        text,
        style: draftAnnotation.style || 'note',
        bgColor: draftAnnotation.bgColor || '#14532d',
        textColor: draftAnnotation.textColor || '#f0fdf4',
        xPct: draftAnnotation.xPct ?? 14,
        yPct: draftAnnotation.yPct ?? 16,
        startSec,
        endSec,
        linkVideoId: draftAnnotation.linkVideoId || null,
      };

      const url = editingId ? `/api/annotations/${editingId}` : `/api/videos/${videoId}/annotations`;
      const method = editingId ? 'PATCH' : 'POST';

      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await readJsonSafe<{ annotations?: VideoAnnotation[]; error?: string }>(res);
      if (!res.ok) {
        setError(data.error || 'No se pudo guardar la anotación.');
        return;
      }
      onAnnotationsChanged(data.annotations || []);
      onDraftChange(null);
      setEditingId(null);
    } catch {
      setError('Error de conexión al guardar la anotación.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (annotationId: number) => {
    if (!currentUserId) {
      onRequireAuth();
      return;
    }
    setError(null);
    try {
      const res = await apiFetch(`/api/annotations/${annotationId}`, {
        method: 'DELETE',
      });
      const data = await readJsonSafe<{ annotations?: VideoAnnotation[]; error?: string }>(res);
      if (!res.ok) {
        setError(data.error || 'No se pudo eliminar la anotación.');
        return;
      }
      onAnnotationsChanged(data.annotations || []);
      if (editingId === annotationId) {
        setEditingId(null);
        onDraftChange(null);
      }
    } catch {
      setError('Error de conexión al eliminar la anotación.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b rex-divider pb-2.5">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <StickyNote className="w-4 h-4 rex-accent-text" />
            <h2 className="text-sm font-bold">
              Editor de Anotaciones Flotantes ({annotations.length})
            </h2>
          </div>
          <p className="text-xs opacity-70">
            Coloca notas, globos o enlaces interactivos sobre el video con tiempos exactos de inicio y fin.
          </p>
        </div>

        {!draftAnnotation && (
          <button
            type="button"
            onClick={startNewDraft}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] border border-white/20 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nueva anotación</span>
          </button>
        )}
      </div>

      {!draftAnnotation && error && (
        <div className="p-2 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
          {error}
        </div>
      )}

      {draftAnnotation && (
        <form
          onSubmit={handleSave}
          className="p-4 rex-subpanel rex-themed-border space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold rex-accent-text">
              {editingId ? 'Editando anotación flotante' : 'Nueva anotación flotante (haz clic sobre el video para posicionar)'}
            </span>
            <button
              type="button"
              onClick={() => {
                onDraftChange(null);
                setEditingId(null);
              }}
              className="text-xs opacity-70 hover:opacity-100 cursor-pointer"
            >
              Cancelar
            </button>
          </div>

          {error && (
            <div className="p-2 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium opacity-80 mb-1">
              Texto de la anotación
            </label>
            <input
              type="text"
              maxLength={240}
              value={draftAnnotation.text || ''}
              onChange={(e) => onDraftChange({ ...draftAnnotation, text: e.target.value })}
              placeholder="Ej: Nota técnica: aquí ajustamos el capacitor horizontal..."
              className="w-full px-3 py-1.5 rex-input text-sm focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium opacity-80 mb-1">Estilo</label>
              <select
                value={draftAnnotation.style || 'note'}
                onChange={(e) =>
                  onDraftChange({ ...draftAnnotation, style: e.target.value as AnnotationStyle })
                }
                className="w-full px-2.5 py-1.5 rex-input text-xs"
              >
                {STYLE_OPTIONS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium opacity-80 mb-1">
                Inicio (segundos)
              </label>
              <div className="flex gap-1">
                <input
                  type="number"
                  min={0}
                  value={draftAnnotation.startSec ?? 0}
                  onChange={(e) =>
                    onDraftChange({
                      ...draftAnnotation,
                      startSec: Math.max(0, Number.parseInt(e.target.value, 10) || 0),
                    })
                  }
                  className="w-full px-2.5 py-1.5 rex-input text-xs font-mono-nums"
                />
                <button
                  type="button"
                  title="Capturar tiempo actual del reproductor"
                  onClick={() =>
                    onDraftChange({ ...draftAnnotation, startSec: Math.floor(currentTime) })
                  }
                  className="px-2 py-1 text-[11px] rex-dark-btn rex-themed-border cursor-pointer whitespace-nowrap"
                >
                  Actual ({formatDuration(currentTime)})
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium opacity-80 mb-1">
                Fin (segundos)
              </label>
              <div className="flex gap-1">
                <input
                  type="number"
                  min={1}
                  value={draftAnnotation.endSec ?? 6}
                  onChange={(e) =>
                    onDraftChange({
                      ...draftAnnotation,
                      endSec: Math.max(1, Number.parseInt(e.target.value, 10) || 1),
                    })
                  }
                  className="w-full px-2.5 py-1.5 rex-input text-xs font-mono-nums"
                />
                <button
                  type="button"
                  title="Capturar tiempo actual del reproductor"
                  onClick={() =>
                    onDraftChange({
                      ...draftAnnotation,
                      endSec: Math.max((draftAnnotation.startSec ?? 0) + 1, Math.ceil(currentTime)),
                    })
                  }
                  className="px-2 py-1 text-[11px] rex-dark-btn rex-themed-border cursor-pointer whitespace-nowrap"
                >
                  Actual ({formatDuration(currentTime)})
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="opacity-80">Posición horizontal (X)</span>
                <span className="font-mono-nums rex-accent-text">{draftAnnotation.xPct ?? 14}%</span>
              </div>
              <input
                type="range"
                min={2}
                max={80}
                value={draftAnnotation.xPct ?? 14}
                onChange={(e) =>
                  onDraftChange({ ...draftAnnotation, xPct: Number.parseInt(e.target.value, 10) })
                }
                className="w-full accent-[#22c55e] cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="opacity-80">Posición vertical (Y)</span>
                <span className="font-mono-nums rex-accent-text">{draftAnnotation.yPct ?? 16}%</span>
              </div>
              <input
                type="range"
                min={2}
                max={78}
                value={draftAnnotation.yPct ?? 16}
                onChange={(e) =>
                  onDraftChange({ ...draftAnnotation, yPct: Number.parseInt(e.target.value, 10) })
                }
                className="w-full accent-[#22c55e] cursor-pointer"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <span className="block text-xs font-medium opacity-80 mb-1.5">Color retro</span>
              <div className="flex flex-wrap gap-1.5">
                {COLOR_SWATCHES.map((sw) => (
                  <button
                    key={sw.name}
                    type="button"
                    onClick={() =>
                      onDraftChange({ ...draftAnnotation, bgColor: sw.bg, textColor: sw.text })
                    }
                    style={{ backgroundColor: sw.bg, color: sw.text }}
                    className={`px-2 py-1 text-[11px] rounded-[2px] border cursor-pointer ${
                      draftAnnotation.bgColor === sw.bg ? 'border-white font-bold' : 'border-white/25'
                    }`}
                  >
                    {sw.name}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium opacity-80 mb-1">
                Enlazar a otro video de RexLand (opcional)
              </label>
              <select
                value={draftAnnotation.linkVideoId ? String(draftAnnotation.linkVideoId) : ''}
                onChange={(e) =>
                  onDraftChange({
                    ...draftAnnotation,
                    linkVideoId: e.target.value ? Number.parseInt(e.target.value, 10) : null,
                  })
                }
                className="w-full px-2.5 py-1.5 rex-input text-xs"
              >
                <option value="">Sin enlace (solo texto)</option>
                {relatedVideos.map((rv) => (
                  <option key={rv.id} value={String(rv.id)}>
                    {rv.title.slice(0, 55)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t rex-divider">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] border border-white/20 disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Publicar anotación'}
            </button>
          </div>
        </form>
      )}

      {annotations.length === 0 ? (
        <p className="text-xs opacity-70 py-2">
          Este video aún no tiene anotaciones flotantes. ¡Crea la primera arriba!
        </p>
      ) : (
        <div className="divide-y rex-divider">
          {annotations.map((ann) => {
            const canModify =
              currentUserId !== null &&
              (currentUserId === ann.authorId || currentUserId === videoAuthorId);

            return (
              <div
                key={ann.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onSeekTo(ann.startSec)}
                    title="Saltar al segundo de inicio"
                    className="inline-flex items-center gap-1 px-2 py-1 rex-subpanel rex-themed-border font-mono-nums rex-accent-text hover:opacity-80 shrink-0 cursor-pointer"
                  >
                    <Clock className="w-3 h-3" />
                    <span>
                      {formatDuration(ann.startSec)}–{formatDuration(ann.endSec)}
                    </span>
                  </button>

                  <div className="min-w-0 space-y-0.5">
                    <div className="font-medium break-words">{ann.text}</div>
                    <div className="text-[11px] opacity-65 flex flex-wrap items-center gap-2">
                      <span>{STYLE_OPTIONS.find((s) => s.id === ann.style)?.label || ann.style}</span>
                      <span>·</span>
                      <span>Posición {ann.xPct}%, {ann.yPct}%</span>
                      {ann.authorName && (
                        <>
                          <span>·</span>
                          <span>Por {ann.authorName}</span>
                        </>
                      )}
                      {ann.linkVideoId && (
                        <span className="inline-flex items-center gap-1 rex-accent-text">
                          <LinkIcon className="w-3 h-3" /> Enlace interno
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {canModify && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditAnnotation(ann)}
                      className="inline-flex items-center gap-1 px-2 py-1 rex-dark-btn rex-themed-border cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(ann.id)}
                      aria-label="Eliminar anotación"
                      className="p-1.5 bg-[#2a1212] border border-[#7f1d1d] text-[#fca5a5] rounded-[2px] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
