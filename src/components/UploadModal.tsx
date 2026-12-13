import React, { useEffect, useRef, useState } from 'react';
import { FileText, Film, Image as ImageIcon, Music, Smile, Upload, X } from 'lucide-react';
import { MemeticonPicker } from './MemeticonPicker';
import { apiUploadFormDataWithProgress, apiUploadMediaChunked } from '../lib/api';
import { formatDuration } from '../lib/format';
import { CONTENT_LANGUAGES } from '../lib/languages';
import type { ContentType } from '../types';

interface UploadModalProps {
  initialType?: ContentType;
  initialLanguage?: string;
  categories: string[];
  onClose: () => void;
  onUploaded: (postId: number, contentType: ContentType) => void;
}

const CONTENT_TYPES: { id: ContentType; label: string; icon: React.ReactNode }[] = [
  { id: 'video', label: 'Video Largo', icon: <Film className="w-3.5 h-3.5" /> },
  { id: 'image', label: 'Imagen / Meme / GIF', icon: <ImageIcon className="w-3.5 h-3.5" /> },
  { id: 'text', label: 'Texto Microblog', icon: <FileText className="w-3.5 h-3.5" /> },
  { id: 'audio', label: 'Pista de Audio', icon: <Music className="w-3.5 h-3.5" /> },
];

const CHUNKED_THRESHOLD_BYTES = 4 * 1024 * 1024; // Files > 4 MB upload in 4 MB chunks

export const UploadModal: React.FC<UploadModalProps> = ({
  initialType = 'video',
  initialLanguage = 'es',
  categories,
  onClose,
  onUploaded,
}) => {
  const videoInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const descTextareaRef = useRef<HTMLTextAreaElement>(null);
  const previewBlobUrlRef = useRef<string | null>(null);

  const [contentType, setContentType] = useState<ContentType>(initialType);

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [autoThumbBlob, setAutoThumbBlob] = useState<Blob | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [durationSeconds, setDurationSeconds] = useState<number>(0);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [showMemeticons, setShowMemeticons] = useState(false);
  const [category, setCategory] = useState(categories.find((c) => c !== 'Todas') || 'Tecnología');
  const [language, setLanguage] = useState(initialLanguage);
  const [tags, setTags] = useState('');

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const replacePreviewUrl = (nextUrl: string | null) => {
    if (previewBlobUrlRef.current && previewBlobUrlRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(previewBlobUrlRef.current);
    }
    previewBlobUrlRef.current = nextUrl;
    setImagePreviewUrl(nextUrl);
  };

  useEffect(() => {
    return () => {
      if (previewBlobUrlRef.current && previewBlobUrlRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(previewBlobUrlRef.current);
      }
    };
  }, []);

  const handleVideoSelected = (file: File | null) => {
    if (!file) return;
    setVideoFile(file);
    setError(null);
    if (!title) {
      setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120));
    }

    const objectUrl = URL.createObjectURL(file);
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.muted = true;
    probe.src = objectUrl;

    let cleaned = false;
    const cleanupProbe = () => {
      if (cleaned) return;
      cleaned = true;
      URL.revokeObjectURL(objectUrl);
    };
    const fallbackTimer = window.setTimeout(cleanupProbe, 3500);

    probe.onloadedmetadata = () => {
      const rawDur = probe.duration;
      const dur = Number.isFinite(rawDur) && rawDur > 0 ? Math.max(1, Math.round(rawDur)) : 0;
      setDurationSeconds(dur);
      probe.currentTime = dur > 0 ? Math.min(dur * 0.25, 3) : 0.1;
    };

    probe.onseeked = () => {
      window.clearTimeout(fallbackTimer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 360;
        const ctx = canvas.getContext('2d');
        if (ctx && probe.videoWidth > 0 && probe.videoHeight > 0) {
          ctx.drawImage(probe, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(
            (blob) => {
              if (blob) {
                setAutoThumbBlob(blob);
                if (!imageFile) {
                  replacePreviewUrl(URL.createObjectURL(blob));
                }
              }
              cleanupProbe();
            },
            'image/jpeg',
            0.85,
          );
        } else {
          cleanupProbe();
        }
      } catch {
        cleanupProbe();
      }
    };

    probe.onerror = () => {
      window.clearTimeout(fallbackTimer);
      cleanupProbe();
    };
  };

  const handleAudioSelected = (file: File | null) => {
    if (!file) return;
    setAudioFile(file);
    setError(null);
    if (!title) {
      setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120));
    }
    const objectUrl = URL.createObjectURL(file);
    const probe = document.createElement('audio');
    probe.preload = 'metadata';
    probe.src = objectUrl;
    const timer = window.setTimeout(() => URL.revokeObjectURL(objectUrl), 3500);
    probe.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const rawDur = probe.duration;
      setDurationSeconds(Number.isFinite(rawDur) && rawDur > 0 ? Math.max(1, Math.round(rawDur)) : 0);
      URL.revokeObjectURL(objectUrl);
    };
    probe.onerror = () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(objectUrl);
    };
  };

  const handleImageSelected = (file: File | null) => {
    if (!file) return;
    setImageFile(file);
    setError(null);
    replacePreviewUrl(URL.createObjectURL(file));
    if (contentType === 'image' && !title) {
      setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120));
    }
  };

  const handleInsertMemeticon = (code: string) => {
    const tokenText = `[meme:${code}]`;
    const el = descTextareaRef.current;
    if (!el) {
      setDescription((prev) => (prev ? `${prev} ${tokenText} ` : `${tokenText} `));
      return;
    }
    const start = el.selectionStart ?? description.length;
    const end = el.selectionEnd ?? description.length;
    const before = description.slice(0, start);
    const after = description.slice(end);
    const padLeft = before && !before.endsWith(' ') ? ' ' : '';
    const padRight = after && !after.startsWith(' ') ? ' ' : ' ';
    const nextVal = `${before}${padLeft}${tokenText}${padRight}${after}`;
    setDescription(nextVal);
    requestAnimationFrame(() => {
      el.focus();
      const cursorPos = before.length + padLeft.length + tokenText.length + padRight.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (title.trim().length < 2) {
      setError('Escribe un título de al menos 2 caracteres.');
      return;
    }

    if (contentType === 'video' && !videoFile) {
      setError('Selecciona un archivo de video para publicar.');
      return;
    }
    if (contentType === 'image' && !imageFile) {
      setError('Selecciona una imagen o GIF animado desde tu dispositivo.');
      return;
    }
    if (contentType === 'audio' && !audioFile) {
      setError('Selecciona una pista de audio desde tu dispositivo.');
      return;
    }
    if (contentType === 'text' && description.trim().length < 3) {
      setError('Escribe el texto de tu publicación.');
      return;
    }

    setUploading(true);
    setProgress(0);

    try {
      const useChunkedVideo =
        contentType === 'video' && videoFile && videoFile.size > CHUNKED_THRESHOLD_BYTES;
      const useChunkedAudio =
        contentType === 'audio' && audioFile && audioFile.size > CHUNKED_THRESHOLD_BYTES;

      if (useChunkedVideo || useChunkedAudio) {
        const mediaFile = (useChunkedVideo ? videoFile : audioFile)!;
        const thumbFile =
          imageFile ??
          (useChunkedVideo && autoThumbBlob
            ? new File([autoThumbBlob], 'frame.jpg', { type: 'image/jpeg' })
            : null);
        const { status, data } = await apiUploadMediaChunked<{
          video?: { id: number };
          error?: string;
        }>({
          file: mediaFile,
          contentType: useChunkedVideo ? 'video' : 'audio',
          fields: {
            title: title.trim(),
            description: description.trim(),
            category,
            language,
            tags,
            durationSeconds: String(durationSeconds || 0),
          },
          thumbnailFile: thumbFile,
          onProgress: setProgress,
        });
        if (status >= 200 && status < 300 && data.video?.id) {
          onUploaded(data.video.id, contentType);
          onClose();
        } else {
          setError(data.error || 'Error al publicar.');
        }
        return;
      }

      const formData = new FormData();
      formData.append('contentType', contentType);
      formData.append('title', title.trim());
      formData.append('description', description.trim());
      formData.append('category', category);
      formData.append('language', language);
      formData.append('tags', tags);
      formData.append('durationSeconds', String(durationSeconds || 0));

      if (contentType === 'video' && videoFile) {
        formData.append('video', videoFile);
        if (imageFile) {
          formData.append('thumbnail', imageFile);
        } else if (autoThumbBlob) {
          formData.append('thumbnail', new File([autoThumbBlob], 'frame.jpg', { type: 'image/jpeg' }));
        }
      } else if (contentType === 'image' && imageFile) {
        formData.append('image', imageFile);
      } else if (contentType === 'audio' && audioFile) {
        formData.append('audio', audioFile);
        if (imageFile) {
          formData.append('thumbnail', imageFile);
        }
      } else if (contentType === 'text' && imageFile) {
        formData.append('image', imageFile);
      }

      const { status, data } = await apiUploadFormDataWithProgress<{
        video?: { id: number };
        error?: string;
      }>('/api/videos', formData, setProgress);
      if (status >= 200 && status < 300 && data.video?.id) {
        onUploaded(data.video.id, contentType);
        onClose();
      } else {
        setError(data.error || 'Error al publicar.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fallo de red durante la subida.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 overflow-y-auto"
    >
      <div className="w-full max-w-2xl rex-themed-surface rex-bevel overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-3.5 rex-subpanel border-b rex-divider">
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 rex-accent-text" />
            <h2 id="upload-modal-title" className="text-base font-bold">
              Estudio de Publicación RexLand
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={uploading}
            aria-label="Cerrar ventana"
            className="p-1 opacity-75 hover:opacity-100 cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 4-Format Selector Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border-b rex-divider rex-subpanel">
          {CONTENT_TYPES.map((ct) => (
            <button
              key={ct.id}
              type="button"
              disabled={uploading}
              onClick={() => {
                setContentType(ct.id);
                setError(null);
              }}
              className={`py-2.5 px-2 flex items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                contentType === ct.id
                  ? 'rex-accent-fill font-bold'
                  : 'opacity-75 hover:opacity-100'
              }`}
            >
              {ct.icon}
              <span>{ct.label}</span>
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-3 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
              {error}
            </div>
          )}

          {/* Media Pickers tailored by ContentType */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {contentType === 'video' && (
              <div>
                <span className="block text-xs font-medium opacity-80 mb-1.5">
                  Archivo de video (MP4, WebM, MOV, MKV, M4V, OGG)
                </span>
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*,.mp4,.m4v,.mov,.webm,.mkv,.ogv,.ogg,.3gp,.avi"
                  onChange={(e) => handleVideoSelected(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  className="w-full h-28 px-3 flex flex-col items-center justify-center gap-1.5 rex-input border-dashed hover:opacity-90 text-center cursor-pointer transition-colors"
                >
                  <Film className="w-5 h-5 rex-accent-text" />
                  <span className="text-xs font-medium truncate max-w-full">
                    {videoFile ? videoFile.name : 'Seleccionar video largo'}
                  </span>
                  <span className="text-[11px] font-mono-nums opacity-70">
                    {videoFile
                      ? `${(videoFile.size / (1024 * 1024)).toFixed(1)} MB · ${formatDuration(durationSeconds)}`
                      : 'Hasta 250 MB'}
                  </span>
                </button>
              </div>
            )}

            {contentType === 'audio' && (
              <div>
                <span className="block text-xs font-medium opacity-80 mb-1.5">
                  Pista de audio (MP3, WAV, OGG, M4A, FLAC)
                </span>
                <input
                  ref={audioInputRef}
                  type="file"
                  accept="audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/mp4,audio/x-m4a,audio/aac,audio/flac,audio/webm,.mp3,.wav,.ogg,.m4a,.aac,.flac,.webm"
                  onChange={(e) => handleAudioSelected(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="w-full h-28 px-3 flex flex-col items-center justify-center gap-1.5 rex-input border-dashed hover:opacity-90 text-center cursor-pointer transition-colors"
                >
                  <Music className="w-5 h-5 rex-accent-text" />
                  <span className="text-xs font-medium truncate max-w-full">
                    {audioFile ? audioFile.name : 'Seleccionar pista de audio'}
                  </span>
                  <span className="text-[11px] font-mono-nums opacity-70">
                    {audioFile
                      ? `${(audioFile.size / (1024 * 1024)).toFixed(1)} MB · ${formatDuration(durationSeconds)}`
                      : 'Hasta 250 MB'}
                  </span>
                </button>
              </div>
            )}

            {/* Image or Animated GIF upload */}
            <div className={contentType === 'image' || contentType === 'text' ? 'sm:col-span-2' : ''}>
              <span className="block text-xs font-medium opacity-80 mb-1.5">
                {contentType === 'image'
                  ? 'Subir Imagen o GIF animado desde tu dispositivo'
                  : contentType === 'text'
                    ? 'Adjuntar Imagen o GIF animado (opcional)'
                    : contentType === 'audio'
                      ? 'Carátula: Imagen o GIF animado (opcional)'
                      : 'Miniatura: Imagen o GIF (opcional, se captura automática)'}
              </span>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => handleImageSelected(e.target.files?.[0] ?? null)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="w-full h-28 relative overflow-hidden flex flex-col items-center justify-center gap-1.5 rex-input border-dashed hover:opacity-90 text-center cursor-pointer transition-colors"
              >
                {imagePreviewUrl ? (
                  <>
                    <img
                      src={imagePreviewUrl}
                      alt="Vista previa"
                      className="w-full h-full object-contain bg-black"
                    />
                    <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 bg-black/80 text-[11px] text-white border border-white/25 rounded-[2px]">
                      Cambiar imagen / GIF
                    </span>
                  </>
                ) : (
                  <>
                    <ImageIcon className="w-5 h-5 rex-accent-text" />
                    <span className="text-xs opacity-75">
                      Seleccionar JPG, PNG, WebP o GIF animado
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="upload-title" className="block text-xs font-medium opacity-80 mb-1.5">
              {contentType === 'text' ? 'Encabezado o asunto breve' : 'Título'}
            </label>
            <input
              id="upload-title"
              type="text"
              required
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                contentType === 'image'
                  ? 'Ej. Cuando por fin compila el motor gráfico a las 3 AM'
                  : contentType === 'audio'
                    ? 'Ej. Sesión Analógica en Cinta #05'
                    : contentType === 'text'
                      ? 'Ej. Bitácora técnica: probando shaders en OpenGL 2.1'
                      : 'Ej. Documental completo sobre arquitectura retro'
              }
              className="w-full px-3 py-2 rex-input text-sm focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="upload-category" className="block text-xs font-medium opacity-80 mb-1.5">
                Categoría
              </label>
              <select
                id="upload-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rex-input text-sm focus:outline-none"
              >
                {categories
                  .filter((c) => c !== 'Todas')
                  .map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label htmlFor="upload-language" className="block text-xs font-medium opacity-80 mb-1.5">
                Idioma del contenido
              </label>
              <select
                id="upload-language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full px-3 py-2 rex-input text-sm focus:outline-none"
              >
                {CONTENT_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="upload-tags" className="block text-xs font-medium opacity-80 mb-1.5">
                Etiquetas (por coma)
              </label>
              <input
                id="upload-tags"
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="retro, gif, musica, microblog"
                className="w-full px-3 py-2 rex-input text-sm focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="upload-desc" className="block text-xs font-medium opacity-80">
                {contentType === 'text' ? 'Texto de la publicación' : 'Descripción / Pie de foto'}
              </label>
              <button
                type="button"
                onClick={() => setShowMemeticons((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rex-themed-border cursor-pointer ${
                  showMemeticons ? 'rex-accent-fill font-bold' : 'rex-dark-btn'
                }`}
              >
                <Smile className="w-3.5 h-3.5" />
                <span>Insertar Memeticón</span>
              </button>
            </div>
            <textarea
              ref={descTextareaRef}
              id="upload-desc"
              rows={contentType === 'text' ? 5 : 3}
              required={contentType === 'text'}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                contentType === 'text'
                  ? 'Comparte tus ideas, notas o memes con [meme:trollface]...'
                  : 'Contexto, créditos o memeticones para tu publicación...'
              }
              className="w-full px-3 py-2 rex-input text-sm focus:outline-none"
            />
            {showMemeticons && (
              <MemeticonPicker
                onSelect={(m) => handleInsertMemeticon(m.code)}
                onClose={() => setShowMemeticons(false)}
              />
            )}
          </div>

          {uploading && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-mono-nums opacity-80">
                <span>Subiendo archivos al servidor...</span>
                <span className="rex-accent-text">{progress}%</span>
              </div>
              <div className="w-full h-2 rex-input overflow-hidden">
                <div
                  style={{ width: `${progress}%`, backgroundColor: 'var(--rex-accent)' }}
                  className="h-full transition-all duration-150"
                />
              </div>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2 border-t rex-divider">
            <button
              type="button"
              onClick={onClose}
              disabled={uploading}
              className="px-4 py-2 text-xs font-medium rex-themed-border rex-dark-btn rounded-[2px] cursor-pointer disabled:opacity-40"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="px-5 py-2 text-xs font-bold border border-white/25 rex-green-btn rounded-[2px] disabled:opacity-60 cursor-pointer"
            >
              {uploading ? `Publicando (${progress}%)` : 'Publicar ahora'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
