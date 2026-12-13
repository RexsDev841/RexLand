import React, { useEffect, useRef, useState } from 'react';
import {
  Captions,
  ExternalLink,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RectangleHorizontal,
  RotateCcw,
  RotateCw,
  StickyNote,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { SnakePlayerOverlay, type SnakeDir } from './SnakePlayerOverlay';
import { formatDuration } from '../lib/format';
import type { VideoAnnotation, VideoSubtitleTrack } from '../types';

interface RetroPlayerProps {
  src: string;
  poster: string;
  title: string;
  theaterMode: boolean;
  annotations?: VideoAnnotation[];
  draftAnnotation?: Partial<VideoAnnotation> | null;
  subtitles?: VideoSubtitleTrack[];
  seekToRequest?: { time: number; seq: number } | null;
  onToggleTheater: () => void;
  onFirstPlay: () => void;
  onTimeUpdateSeconds?: (sec: number, dur: number) => void;
  onSelectLinkedVideo?: (videoId: number) => void;
  onUpdateDraftPosition?: (xPct: number, yPct: number) => void;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

const ARROW_TO_DIR: Record<string, SnakeDir> = {
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
};

export const RetroPlayer: React.FC<RetroPlayerProps> = ({
  src,
  poster,
  title,
  theaterMode,
  annotations = [],
  draftAnnotation = null,
  subtitles = [],
  seekToRequest = null,
  onToggleTheater,
  onFirstPlay,
  onTimeUpdateSeconds,
  onSelectLinkedVideo,
  onUpdateDraftPosition,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const ccMenuRef = useRef<HTMLDivElement>(null);
  const hasCountedView = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hoverTime, setHoverTime] = useState<{ time: number; xPct: number } | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [retrySeq, setRetrySeq] = useState(0);

  // Annotations & Subtitles toggles
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [dismissedAnnIds, setDismissedAnnIds] = useState<Set<number>>(new Set());
  const [activeSubLang, setActiveSubLang] = useState<string>('es');
  const [subtitlesEnabled, setSubtitlesEnabled] = useState<boolean>(true);
  const [showCcMenu, setShowCcMenu] = useState(false);

  // Hidden Snake easter egg state
  const [snakeDir, setSnakeDir] = useState<SnakeDir | null>(null);

  useEffect(() => {
    hasCountedView.current = false;
    setIsPlaying(false);
    setIsBuffering(Boolean(src));
    setCurrentTime(0);
    setDuration(0);
    setBufferedEnd(0);
    setVideoError(src ? null : 'Este video no tiene un archivo multimedia asociado.');
    setSnakeDir(null);
    setDismissedAnnIds(new Set());
    setShowCcMenu(false);
  }, [src]);

  useEffect(() => {
    if (!showCcMenu) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (ccMenuRef.current && !ccMenuRef.current.contains(e.target as Node)) {
        setShowCcMenu(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowCcMenu(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [showCcMenu]);

  const handleRetryVideo = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!src) return;
    setVideoError(null);
    setIsBuffering(true);
    setRetrySeq((n) => n + 1);
  };

  useEffect(() => {
    if (subtitles.length > 0 && !subtitles.some((s) => s.langCode === activeSubLang)) {
      setActiveSubLang(subtitles[0]!.langCode);
    }
  }, [subtitles, activeSubLang]);

  useEffect(() => {
    if (seekToRequest && videoRef.current) {
      const target = Math.max(0, seekToRequest.time);
      videoRef.current.currentTime = target;
      setCurrentTime(target);
      const rawDur = videoRef.current.duration;
      onTimeUpdateSeconds?.(target, Number.isFinite(rawDur) ? rawDur : duration);
    }
  }, [seekToRequest?.seq]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Global arrow-key easter egg trigger when video is paused or buffering/loading
  useEffect(() => {
    const handleWindowKeyDown = (e: KeyboardEvent) => {
      const dir = ARROW_TO_DIR[e.code];
      if (!dir) return;

      const activeEl = document.activeElement as HTMLElement | null;
      const tag = activeEl?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || activeEl?.isContentEditable) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;

      if (!snakeDir && (!isPlaying || isBuffering)) {
        e.preventDefault();
        setSnakeDir(dir);
      }
    };

    window.addEventListener('keydown', handleWindowKeyDown);
    return () => window.removeEventListener('keydown', handleWindowKeyDown);
  }, [isPlaying, isBuffering, snakeDir]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video || !src) return;
    if (snakeDir) {
      setSnakeDir(null);
    }
    if (video.paused || video.ended) {
      setVideoError(null);
      video.play().catch((err) => {
        if (err && typeof err === 'object' && 'name' in err && err.name === 'NotSupportedError') {
          setVideoError('Formato de video o códec no compatible con este navegador.');
        }
      });
    } else {
      video.pause();
    }
  };

  const skipSeconds = (delta: number) => {
    const video = videoRef.current;
    if (!video) return;
    const next = Math.min(Math.max(0, video.currentTime + delta), video.duration || 0);
    video.currentTime = next;
    setCurrentTime(next);
    onTimeUpdateSeconds?.(next, video.duration || duration);
  };

  const handleVolumeChange = (nextVol: number) => {
    const video = videoRef.current;
    setVolume(nextVol);
    if (video) {
      video.volume = nextVol;
      video.muted = nextVol === 0;
    }
    setIsMuted(nextVol === 0);
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !isMuted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
    if (!nextMuted && volume === 0) {
      setVolume(0.7);
      video.volume = 0.7;
    }
  };

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(playbackRate);
    const next = SPEEDS[(idx + 1) % SPEEDS.length] ?? 1;
    setPlaybackRate(next);
    if (videoRef.current) {
      videoRef.current.playbackRate = next;
    }
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const handleScrub = (clientX: number, rect: DOMRect) => {
    const video = videoRef.current;
    if (!video || !duration) return;
    const ratio = Math.min(Math.max(0, (clientX - rect.left) / rect.width), 1);
    const nextTime = ratio * duration;
    video.currentTime = nextTime;
    setCurrentTime(nextTime);
    onTimeUpdateSeconds?.(nextTime, duration);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (snakeDir) return;
    const targetEl = e.target as HTMLElement | null;
    const tag = targetEl?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || targetEl?.isContentEditable) return;
    if ((tag === 'BUTTON' || tag === 'A') && e.code === 'Space') return;
    if (e.code === 'Space' || e.key.toLowerCase() === 'k') {
      e.preventDefault();
      togglePlay();
    } else if (e.key.toLowerCase() === 'j' || (e.code === 'ArrowLeft' && isPlaying && !isBuffering)) {
      e.preventDefault();
      skipSeconds(-10);
    } else if (e.key.toLowerCase() === 'l' || (e.code === 'ArrowRight' && isPlaying && !isBuffering)) {
      e.preventDefault();
      skipSeconds(10);
    } else if (e.key.toLowerCase() === 'm') {
      e.preventDefault();
      toggleMute();
    } else if (e.key.toLowerCase() === 'f') {
      e.preventDefault();
      toggleFullscreen();
    } else if (e.key.toLowerCase() === 'c') {
      e.preventDefault();
      setSubtitlesEnabled((v) => !v);
    }
  };

  const handleViewportClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (draftAnnotation && onUpdateDraftPosition && viewportRef.current) {
      const rect = viewportRef.current.getBoundingClientRect();
      const xPct = Math.min(80, Math.max(2, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
      const yPct = Math.min(78, Math.max(2, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
      onUpdateDraftPosition(xPct, yPct);
      return;
    }
    togglePlay();
  };

  const playedPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  // Active floating annotations at current playback time
  const visibleAnnotations = showAnnotations
    ? annotations.filter(
        (a) =>
          !dismissedAnnIds.has(a.id) &&
          currentTime >= a.startSec &&
          currentTime <= a.endSec,
      )
    : [];

  // Active community subtitle cue
  const currentSubTrack = subtitles.find((s) => s.langCode === activeSubLang) || subtitles[0];
  const activeCue =
    subtitlesEnabled && currentSubTrack
      ? currentSubTrack.cues.find((c) => currentTime >= c.startSec && currentTime <= c.endSec)
      : undefined;

  const renderAnnotationBox = (
    ann: Partial<VideoAnnotation>,
    isDraft: boolean,
  ) => {
    const styleType = ann.style || 'note';
    const xPct = ann.xPct ?? 12;
    const yPct = ann.yPct ?? 12;
    const bgColor = ann.bgColor || '#14532d';
    const textColor = ann.textColor || '#f0fdf4';

    const baseClasses =
      styleType === 'title'
        ? 'px-3.5 py-2 text-sm sm:text-base font-extrabold uppercase tracking-wide shadow-lg'
        : styleType === 'spotlight'
          ? 'px-3 py-2 text-xs font-semibold border-2 border-dashed shadow-lg'
          : 'px-3 py-2 text-xs font-medium shadow-lg';

    return (
      <div
        key={isDraft ? 'draft-preview' : ann.id}
        style={{
          left: `${xPct}%`,
          top: `${yPct}%`,
          backgroundColor: `${bgColor}e6`,
          color: textColor,
          borderColor: isDraft ? '#ffffff' : `${textColor}66`,
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (!isDraft && ann.linkVideoId && onSelectLinkedVideo) {
            onSelectLinkedVideo(ann.linkVideoId);
          }
        }}
        className={`absolute z-20 max-w-[46%] rounded-[2px] border transition-opacity ${baseClasses} ${
          ann.linkVideoId && !isDraft ? 'cursor-pointer hover:brightness-110' : ''
        } ${isDraft ? 'ring-2 ring-white/80' : ''}`}
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1 leading-snug break-words">
            {isDraft && (
              <span className="block text-[10px] font-mono-nums uppercase opacity-75 mb-0.5">
                Vista previa (clic en video para mover)
              </span>
            )}
            <span>{ann.text || 'Tu anotación aquí...'}</span>
            {ann.linkVideoId && (
              <span className="inline-flex items-center gap-1 ml-1.5 underline font-bold text-[11px]">
                <ExternalLink className="w-3 h-3" /> Ver video
              </span>
            )}
          </div>
          {!isDraft && ann.id !== undefined && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDismissedAnnIds((prev) => new Set(prev).add(ann.id!));
              }}
              aria-label="Cerrar anotación"
              className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {styleType === 'speech' && (
          <div
            style={{ borderTopColor: `${bgColor}e6` }}
            className="absolute -bottom-2 left-4 w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[8px]"
          />
        )}
      </div>
    );
  };

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      aria-label={`Reproductor de ${title}`}
      className="bg-[#050605] border border-[#2a332c] rounded-[3px] overflow-hidden rex-bevel focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22c55e]"
    >
      {/* Top 2009 player bezel strip */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#121613] border-b border-[#222924] text-xs text-[#95a497]">
        <span className="font-mono-nums truncate max-w-[68%]">REXPLAYER · {title}</span>
        <div className="flex items-center gap-3 font-mono-nums">
          {(!isPlaying || isBuffering) && !snakeDir && (
            <span className="hidden md:inline text-[11px] text-[#7e8d80]">
              Flechas = Snake
            </span>
          )}
          <span className="text-[#4ade80]">
            {playbackRate !== 1 ? `${playbackRate}x` : 'HQ STREAM'}
          </span>
        </div>
      </div>

      {/* Video viewport */}
      <div
        ref={viewportRef}
        onClick={handleViewportClick}
        className={`relative bg-black aspect-video flex items-center justify-center group overflow-hidden ${
          draftAnnotation ? 'cursor-crosshair' : ''
        }`}
      >
        <video
          key={`${src}:${retrySeq}`}
          ref={videoRef}
          src={src || undefined}
          poster={poster || undefined}
          playsInline
          preload="auto"
          onPlay={() => {
            setIsPlaying(true);
            setIsBuffering(false);
            setVideoError(null);
            setSnakeDir(null);
            if (!hasCountedView.current) {
              hasCountedView.current = true;
              onFirstPlay();
            }
          }}
          onPlaying={() => {
            setIsBuffering(false);
            setVideoError(null);
          }}
          onWaiting={() => setIsBuffering(true)}
          onCanPlay={() => {
            setIsBuffering(false);
            setVideoError(null);
          }}
          onCanPlayThrough={() => setIsBuffering(false)}
          onLoadedData={() => {
            setIsBuffering(false);
            setVideoError(null);
          }}
          onSuspend={(e) => {
            if (e.currentTarget.readyState >= 2) {
              setIsBuffering(false);
            }
          }}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            v.volume = volume;
            v.muted = isMuted;
            v.playbackRate = playbackRate;
            const dur = Number.isFinite(v.duration) ? v.duration : 0;
            setDuration(dur);
            setIsBuffering(false);
            setVideoError(null);
            onTimeUpdateSeconds?.(v.currentTime, dur);
          }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            const dur = Number.isFinite(v.duration) ? v.duration : duration;
            setCurrentTime(v.currentTime);
            onTimeUpdateSeconds?.(v.currentTime, dur);
            if (v.buffered.length > 0) {
              setBufferedEnd(v.buffered.end(v.buffered.length - 1));
            }
          }}
          onProgress={(e) => {
            const v = e.currentTarget;
            if (v.buffered.length > 0) {
              setBufferedEnd(v.buffered.end(v.buffered.length - 1));
            }
          }}
          onError={(e) => {
            setIsBuffering(false);
            const code = e.currentTarget.error?.code;
            if (code === 2) {
              setVideoError('Error de red al descargar el flujo de video.');
            } else if (code === 3) {
              setVideoError('El navegador no pudo decodificar este video.');
            } else if (code === 4) {
              setVideoError('Formato de video o códec no compatible con este navegador (usa MP4 H.264 o WebM).');
            } else {
              setVideoError('No se pudo cargar el flujo de video.');
            }
          }}
          className="w-full h-full object-contain cursor-pointer"
        />

        {/* Floating Annotations Layer */}
        {!snakeDir && visibleAnnotations.map((ann) => renderAnnotationBox(ann, false))}
        {!snakeDir && draftAnnotation && renderAnnotationBox(draftAnnotation, true)}

        {/* Community Subtitles Caption Bar */}
        {!snakeDir && activeCue && (
          <div className="pointer-events-none absolute bottom-4 inset-x-4 z-20 flex justify-center">
            <div className="px-3.5 py-1.5 bg-black/85 border border-white/15 rounded-[2px] text-center text-xs sm:text-sm md:text-base font-medium text-white max-w-[85%] leading-snug shadow-md">
              {activeCue.text}
            </div>
          </div>
        )}

        {/* Hidden Snake Easter Egg Overlay */}
        {snakeDir && (
          <SnakePlayerOverlay
            initialDirection={snakeDir}
            muted={isMuted}
            onClose={() => setSnakeDir(null)}
          />
        )}

        {videoError && !snakeDir && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 bg-[#0b0e0c]/92 flex flex-col items-center justify-center p-6 text-center gap-3 z-20"
          >
            <p className="text-sm font-bold text-[#e5ebe6]">
              {videoError}
            </p>
            <p className="text-xs text-[#8f9d91] max-w-md">
              Si estás pausado o cargando, también puedes pulsar las flechas ↑↓←→ para jugar Snake.
            </p>
            {src && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleRetryVideo}
                  className="px-4 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] border border-white/25 cursor-pointer"
                >
                  Reintentar carga
                </button>
                <a
                  href={src}
                  download
                  className="px-3 py-1.5 text-xs font-medium bg-[#181f1a] text-[#e5ebe6] border border-[#2d382f] rounded-[2px] hover:border-[#4ade80]"
                >
                  Descargar archivo
                </a>
              </div>
            )}
          </div>
        )}

        {isBuffering && !videoError && !snakeDir && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 bg-[#0b0e0c]/90 border border-[#22c55e]/50 rounded-[2px] text-[11px] font-mono-nums text-[#4ade80] shadow">
            Cargando flujo de video...
          </div>
        )}

        {!isPlaying && !videoError && !snakeDir && !draftAnnotation && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              togglePlay();
            }}
            aria-label="Reproducir video"
            className="absolute flex items-center justify-center w-16 h-12 rounded-[3px] rex-green-btn border border-[#4ade80]/60 text-[#031206] transition-transform duration-150 hover:scale-105 cursor-pointer"
          >
            <Play className="w-6 h-6 fill-current ml-0.5" />
          </button>
        )}
      </div>

      {/* Classic 2008-2010 segmented control deck */}
      <div className="bg-gradient-to-b from-[#1a1f1b] to-[#101311] border-t border-[#262e28] px-3 pt-2 pb-2.5 select-none relative">
        {/* Scrubber Track */}
        <div
          role="slider"
          aria-label="Progreso del video"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          onClick={(e) => handleScrub(e.clientX, e.currentTarget.getBoundingClientRect())}
          onMouseMove={(e) => {
            if (!duration) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.min(Math.max(0, (e.clientX - rect.left) / rect.width), 1);
            setHoverTime({ time: ratio * duration, xPct: ratio * 100 });
          }}
          onMouseLeave={() => setHoverTime(null)}
          className="relative h-3 flex items-center cursor-pointer group/scrub mb-2"
        >
          {hoverTime !== null && (
            <div
              style={{ left: `${hoverTime.xPct}%` }}
              className="absolute -top-7 -translate-x-1/2 px-1.5 py-0.5 bg-[#090b0a] border border-[#22c55e]/60 text-[11px] font-mono-nums text-[#e5ebe6] rounded-[2px] pointer-events-none whitespace-nowrap"
            >
              {formatDuration(hoverTime.time)}
            </div>
          )}
          <div className="w-full h-1.5 bg-[#090b0a] border border-[#28312a] rounded-[1px] overflow-hidden relative">
            <div
              style={{ width: `${bufferedPct}%` }}
              className="absolute inset-y-0 left-0 bg-[#2f3b32]"
            />
            <div
              style={{ width: `${playedPct}%` }}
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#16a34a] to-[#4ade80]"
            />
          </div>
          <div
            style={{ left: `${playedPct}%` }}
            className="absolute w-3 h-3 -translate-x-1/2 bg-[#4ade80] border border-[#052e16] rounded-[1px] shadow group-hover/scrub:scale-110 transition-transform"
          />
        </div>

        {/* Buttons Row */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
              className="h-8 px-2.5 flex items-center justify-center rounded-[2px] border border-[#303a32] rex-dark-btn text-[#e5ebe6] hover:text-[#4ade80] cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
            </button>

            <button
              type="button"
              onClick={() => skipSeconds(-10)}
              aria-label="Retroceder 10 segundos"
              title="-10s (J)"
              className="h-8 px-2 flex items-center gap-1 rounded-[2px] border border-[#2b332d] rex-dark-btn text-xs text-[#b5c2b7] hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="font-mono-nums">10</span>
            </button>

            <button
              type="button"
              onClick={() => skipSeconds(10)}
              aria-label="Adelantar 10 segundos"
              title="+10s (L)"
              className="h-8 px-2 flex items-center gap-1 rounded-[2px] border border-[#2b332d] rex-dark-btn text-xs text-[#b5c2b7] hover:text-white cursor-pointer"
            >
              <span className="font-mono-nums">10</span>
              <RotateCw className="w-3.5 h-3.5" />
            </button>

            <div className="flex items-center gap-1.5 pl-1.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
                className="h-8 w-8 flex items-center justify-center rounded-[2px] border border-[#2b332d] rex-dark-btn text-[#b5c2b7] hover:text-white cursor-pointer"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-[#ef4444]" />
                ) : (
                  <Volume2 className="w-4 h-4 text-[#4ade80]" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number.parseFloat(e.target.value))}
                aria-label="Volumen"
                className="w-14 sm:w-20 accent-[#22c55e] cursor-pointer"
              />
            </div>

            <span className="ml-2 text-xs font-mono-nums text-[#b5c2b7] whitespace-nowrap">
              <span className="text-[#e5ebe6]">{formatDuration(currentTime)}</span>
              <span className="text-[#627064] mx-1">/</span>
              <span>{formatDuration(duration)}</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 relative">
            {/* Annotations Toggle */}
            <button
              type="button"
              onClick={() => {
                setShowAnnotations((v) => !v);
                setDismissedAnnIds(new Set());
              }}
              title="Mostrar u ocultar anotaciones flotantes"
              className={`h-8 px-2 flex items-center gap-1 rounded-[2px] border text-xs whitespace-nowrap cursor-pointer ${
                showAnnotations && annotations.length > 0
                  ? 'border-[#22c55e]/70 bg-[#16a34a]/20 text-[#4ade80]'
                  : 'border-[#2b332d] rex-dark-btn text-[#95a497]'
              }`}
            >
              <StickyNote className="w-3.5 h-3.5" />
              <span className="hidden md:inline font-mono-nums">{annotations.length}</span>
            </button>

            {/* Community Subtitles CC Selector */}
            <div ref={ccMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  if (subtitles.length <= 1) {
                    setSubtitlesEnabled((v) => !v);
                  } else {
                    setShowCcMenu((v) => !v);
                  }
                }}
                title="Subtítulos de la comunidad (CC)"
                className={`h-8 px-2 flex items-center gap-1 rounded-[2px] border text-xs font-mono-nums whitespace-nowrap cursor-pointer ${
                  subtitlesEnabled && currentSubTrack
                    ? 'border-[#22c55e]/70 bg-[#16a34a]/20 text-[#4ade80]'
                    : 'border-[#2b332d] rex-dark-btn text-[#95a497]'
                }`}
              >
                <Captions className="w-3.5 h-3.5" />
                <span>
                  {subtitlesEnabled && currentSubTrack
                    ? currentSubTrack.langCode.toUpperCase()
                    : 'CC'}
                </span>
              </button>

              {showCcMenu && subtitles.length > 0 && (
                <div className="absolute bottom-9 right-0 z-30 min-w-[150px] bg-[#121613] border border-[#2d382f] rounded-[2px] rex-bevel py-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setSubtitlesEnabled(false);
                      setShowCcMenu(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 hover:bg-white/5 cursor-pointer ${
                      !subtitlesEnabled ? 'text-[#4ade80] font-bold' : 'text-[#cbd6cd]'
                    }`}
                  >
                    Desactivados
                  </button>
                  {subtitles.map((track) => (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => {
                        setActiveSubLang(track.langCode);
                        setSubtitlesEnabled(true);
                        setShowCcMenu(false);
                      }}
                      className={`w-full text-left px-3 py-1.5 hover:bg-white/5 cursor-pointer ${
                        subtitlesEnabled && currentSubTrack?.langCode === track.langCode
                          ? 'text-[#4ade80] font-bold'
                          : 'text-[#cbd6cd]'
                      }`}
                    >
                      {track.langLabel} ({track.cues.length})
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={cycleSpeed}
              title="Velocidad de reproducción"
              className="h-8 px-2 rounded-[2px] border border-[#2b332d] rex-dark-btn text-xs font-mono-nums text-[#b5c2b7] hover:text-[#4ade80] whitespace-nowrap cursor-pointer"
            >
              {playbackRate}x
            </button>

            <button
              type="button"
              onClick={onToggleTheater}
              title={theaterMode ? 'Vista estándar' : 'Modo cine'}
              aria-label="Alternar modo cine"
              className={`h-8 px-2.5 hidden sm:flex items-center gap-1.5 rounded-[2px] border text-xs whitespace-nowrap cursor-pointer ${
                theaterMode
                  ? 'border-[#22c55e] bg-[#16a34a]/20 text-[#4ade80]'
                  : 'border-[#2b332d] rex-dark-btn text-[#b5c2b7] hover:text-white'
              }`}
            >
              <RectangleHorizontal className="w-4 h-4" />
              <span>Cine</span>
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              title="Pantalla completa (F)"
              aria-label="Pantalla completa"
              className="h-8 w-8 flex items-center justify-center rounded-[2px] border border-[#2b332d] rex-dark-btn text-[#b5c2b7] hover:text-white cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

