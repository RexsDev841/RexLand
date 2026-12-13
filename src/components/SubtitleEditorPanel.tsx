import React, { useEffect, useState } from 'react';
import { Captions, Clock, Download, FileUp, Plus, Save, Trash2 } from 'lucide-react';
import { apiFetch, readJsonSafe } from '../lib/api';
import { formatDuration } from '../lib/format';
import type { SubtitleCue, VideoSubtitleTrack } from '../types';

interface SubtitleEditorPanelProps {
  videoId: number;
  videoTitle: string;
  isAuthenticated: boolean;
  currentTime: number;
  subtitles: VideoSubtitleTrack[];
  onSubtitlesChanged: (next: VideoSubtitleTrack[]) => void;
  onSeekTo: (sec: number) => void;
  onRequireAuth: () => void;
}

const LANGUAGE_PRESETS = [
  { code: 'es', label: 'Español' },
  { code: 'en', label: 'English' },
  { code: 'pt', label: 'Português' },
  { code: 'fr', label: 'Français' },
  { code: 'it', label: 'Italiano' },
  { code: 'ja', label: '日本語' },
];

function parseTimestamp(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':').map((p) => Number.parseFloat(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
  if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
  return parts[0] ?? 0;
}

function parseSrtOrVtt(rawText: string): SubtitleCue[] {
  const blocks = rawText
    .replace(/\r/g, '')
    .replace(/^WEBVTT[^\n]*\n*/i, '')
    .trim()
    .split(/\n{2,}/);

  const cues: SubtitleCue[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx === -1) continue;
    const [startRaw, endRaw] = lines[timeIdx]!.split('-->').map((s) => s.trim().split(' ')[0] || '');
    const startSec = Math.round(parseTimestamp(startRaw || '0') * 10) / 10;
    const endSec = Math.max(startSec + 0.5, Math.round(parseTimestamp(endRaw || '0') * 10) / 10);
    const text = lines.slice(timeIdx + 1).join(' ').trim();
    if (text) {
      cues.push({
        id: `imp_${cues.length + 1}_${Date.now()}`,
        startSec,
        endSec,
        text: text.slice(0, 280),
      });
    }
  }
  return cues;
}

function toVttTimestamp(sec: number): string {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = Math.floor(sec % 60);
  const ms = Math.round((sec - Math.floor(sec)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export const SubtitleEditorPanel: React.FC<SubtitleEditorPanelProps> = ({
  videoId,
  videoTitle,
  isAuthenticated,
  currentTime,
  subtitles,
  onSubtitlesChanged,
  onSeekTo,
  onRequireAuth,
}) => {
  const [selectedLang, setSelectedLang] = useState<string>(subtitles[0]?.langCode || 'es');
  const [langLabel, setLangLabel] = useState<string>(subtitles[0]?.langLabel || 'Español');
  const [cues, setCues] = useState<SubtitleCue[]>(subtitles[0]?.cues || []);
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const track = subtitles.find((s) => s.langCode === selectedLang);
    if (track) {
      setLangLabel(track.langLabel);
      setCues(track.cues);
    } else if (subtitles.length > 0 && !LANGUAGE_PRESETS.some((p) => p.code === selectedLang)) {
      setSelectedLang(subtitles[0]!.langCode);
      setLangLabel(subtitles[0]!.langLabel);
      setCues(subtitles[0]!.cues);
    }
  }, [subtitles, selectedLang]);

  const handleSelectLanguage = (code: string) => {
    setSelectedLang(code);
    setStatusMsg(null);
    setError(null);
    const existing = subtitles.find((s) => s.langCode === code);
    if (existing) {
      setLangLabel(existing.langLabel);
      setCues(existing.cues);
    } else {
      const preset = LANGUAGE_PRESETS.find((p) => p.code === code);
      setLangLabel(preset?.label || code.toUpperCase());
      setCues([
        {
          id: `cue_${Date.now()}`,
          startSec: Math.floor(currentTime),
          endSec: Math.floor(currentTime) + 4,
          text: '',
        },
      ]);
    }
  };

  const addCue = () => {
    const lastEnd = cues.length > 0 ? cues[cues.length - 1]!.endSec : Math.floor(currentTime);
    const startSec = Math.max(0, Math.round(Math.max(lastEnd, currentTime) * 10) / 10);
    setCues((prev) => [
      ...prev,
      {
        id: `cue_${Date.now()}_${prev.length}`,
        startSec,
        endSec: startSec + 4,
        text: '',
      },
    ]);
  };

  const updateCue = (idx: number, patch: Partial<SubtitleCue>) => {
    setCues((prev) => prev.map((c, i) => (i === idx ? { ...c, ...patch } : c)));
  };

  const removeCue = (idx: number) => {
    setCues((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      onRequireAuth();
      return;
    }

    const validCues = cues.filter((c) => c.text.trim().length > 0);
    if (validCues.length === 0) {
      setError('Agrega al menos una línea de subtítulo con texto.');
      return;
    }

    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch(`/api/videos/${videoId}/subtitles`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          langCode: selectedLang,
          langLabel,
          cues: validCues,
        }),
      });
      const data = await readJsonSafe<{ subtitles?: VideoSubtitleTrack[]; error?: string }>(res);
      if (!res.ok) {
        setError(data.error || 'No se pudieron guardar los subtítulos.');
        return;
      }
      onSubtitlesChanged(data.subtitles || []);
      setStatusMsg('Subtítulos comunitarios guardados y publicados en tiempo real.');
    } catch {
      setError('Error de conexión al guardar subtítulos.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportVtt = () => {
    const lines = ['WEBVTT', ''];
    cues
      .filter((c) => c.text.trim())
      .forEach((c, idx) => {
        lines.push(String(idx + 1));
        lines.push(`${toVttTimestamp(c.startSec)} --> ${toVttTimestamp(c.endSec)}`);
        lines.push(c.text.trim());
        lines.push('');
      });
    const blob = new Blob([lines.join('\n')], { type: 'text/vtt;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${videoTitle.slice(0, 30).replace(/[^a-z0-9_-]/gi, '_')}_${selectedLang}.vtt`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const activeTrack = subtitles.find((s) => s.langCode === selectedLang);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b rex-divider pb-2.5">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Captions className="w-4 h-4 rex-accent-text" />
            <h2 className="text-sm font-bold">
              Subtítulos de la Comunidad ({subtitles.length} idiomas)
            </h2>
          </div>
          <p className="text-xs opacity-70">
            Cualquier usuario conectado puede crear, traducir o corregir los subtítulos (CC) de este video.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowImport((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rex-dark-btn rex-themed-border cursor-pointer"
          >
            <FileUp className="w-3.5 h-3.5 rex-accent-text" />
            <span>Importar SRT/VTT</span>
          </button>
          {cues.some((c) => c.text.trim()) && (
            <button
              type="button"
              onClick={handleExportVtt}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rex-dark-btn rex-themed-border cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar .VTT</span>
            </button>
          )}
        </div>
      </div>

      {/* Language selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {LANGUAGE_PRESETS.map((preset) => {
            const exists = subtitles.some((s) => s.langCode === preset.code);
            return (
              <button
                key={preset.code}
                type="button"
                onClick={() => handleSelectLanguage(preset.code)}
                className={`px-2.5 py-1 text-xs rounded-[2px] border cursor-pointer transition-colors ${
                  selectedLang === preset.code
                    ? 'rex-accent-fill border-white/20 font-bold'
                    : 'rex-dark-btn rex-themed-border opacity-80 hover:opacity-100'
                }`}
              >
                {preset.label} {exists ? '✓' : '+'}
              </button>
            );
          })}
        </div>

        {activeTrack && (
          <span className="text-[11px] opacity-70">
            Última edición por <strong>{activeTrack.lastEditedByName}</strong>
          </span>
        )}
      </div>

      {showImport && (
        <div className="p-3 rex-subpanel rex-themed-border space-y-2">
          <p className="text-xs opacity-80">
            Pega contenido en formato <code>.SRT</code> o <code>.VTT</code> para cargarlo al editor:
          </p>
          <textarea
            rows={4}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={`00:00:01.000 --> 00:00:05.000\nTexto del subtítulo aquí`}
            className="w-full px-2.5 py-1.5 rex-input text-xs font-mono-nums"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowImport(false)}
              className="px-3 py-1 text-xs rex-dark-btn rex-themed-border cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                const parsed = parseSrtOrVtt(importText);
                if (parsed.length > 0) {
                  setCues(parsed);
                  setShowImport(false);
                  setImportText('');
                } else {
                  setError('No se reconocieron líneas con formato de tiempo SRT/VTT.');
                }
              }}
              className="px-3 py-1 text-xs font-bold rex-green-btn rounded-[2px] cursor-pointer"
            >
              Cargar líneas
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-2.5 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="p-2.5 bg-[#0f2916] border border-[#22c55e]/60 rounded-[2px] text-xs text-[#86efac]">
          {statusMsg}
        </div>
      )}

      <form onSubmit={handleSaveTrack} className="space-y-3">
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {cues.length === 0 ? (
            <p className="text-xs opacity-70 py-2">
              Todavía no hay subtítulos en {langLabel}. Pulsa "+ Añadir línea" para empezar a colaborar.
            </p>
          ) : (
            cues.map((cue, idx) => (
              <div
                key={cue.id}
                className="p-2.5 rex-subpanel rex-themed-border grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
              >
                <div className="sm:col-span-4 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSeekTo(cue.startSec)}
                    title="Saltar al segundo"
                    className="p-1.5 rex-dark-btn rex-themed-border rex-accent-text cursor-pointer shrink-0"
                  >
                    <Clock className="w-3 h-3" />
                  </button>
                  <input
                    type="number"
                    step={0.5}
                    min={0}
                    value={cue.startSec}
                    onChange={(e) =>
                      updateCue(idx, {
                        startSec: Math.max(0, Number.parseFloat(e.target.value) || 0),
                      })
                    }
                    aria-label="Inicio en segundos"
                    className="w-16 px-1.5 py-1 rex-input text-xs font-mono-nums"
                  />
                  <span className="text-xs opacity-60">→</span>
                  <input
                    type="number"
                    step={0.5}
                    min={0.5}
                    value={cue.endSec}
                    onChange={(e) =>
                      updateCue(idx, {
                        endSec: Math.max(cue.startSec + 0.5, Number.parseFloat(e.target.value) || 1),
                      })
                    }
                    aria-label="Fin en segundos"
                    className="w-16 px-1.5 py-1 rex-input text-xs font-mono-nums"
                  />
                  <button
                    type="button"
                    title="Usar tiempo actual como inicio"
                    onClick={() => {
                      const s = Math.round(currentTime * 10) / 10;
                      updateCue(idx, { startSec: s, endSec: Math.max(s + 3, cue.endSec) });
                    }}
                    className="px-1.5 py-1 text-[10px] rex-dark-btn rex-themed-border cursor-pointer whitespace-nowrap"
                  >
                    {formatDuration(currentTime)}
                  </button>
                </div>

                <div className="sm:col-span-7">
                  <input
                    type="text"
                    maxLength={280}
                    value={cue.text}
                    onChange={(e) => updateCue(idx, { text: e.target.value })}
                    placeholder="Escribe lo que se dice en este tramo..."
                    className="w-full px-2.5 py-1 rex-input text-xs focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeCue(idx)}
                    aria-label="Eliminar línea"
                    className="p-1.5 bg-[#2a1212] border border-[#7f1d1d] text-[#fca5a5] rounded-[2px] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t rex-divider">
          <button
            type="button"
            onClick={addCue}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rex-dark-btn rex-themed-border cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 rex-accent-text" />
            <span>Añadir línea ({formatDuration(currentTime)})</span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] border border-white/20 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Guardando...' : `Guardar subtítulos (${langLabel})`}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
