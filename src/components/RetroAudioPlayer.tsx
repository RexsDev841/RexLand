import React, { useEffect, useRef, useState } from 'react';
import { Music, Pause, Play, RefreshCw, Volume2, VolumeX } from 'lucide-react';
import { formatDuration } from '../lib/format';
import { SafeThumbnail } from './SafeThumbnail';

interface RetroAudioPlayerProps {
  src: string;
  coverUrl?: string;
  title: string;
  artist: string;
  compact?: boolean;
  onFirstPlay?: () => void;
}

export const RetroAudioPlayer: React.FC<RetroAudioPlayerProps> = ({
  src,
  coverUrl,
  title,
  artist,
  compact = false,
  onFirstPlay,
}) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const hasCounted = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [retrySeq, setRetrySeq] = useState(0);

  useEffect(() => {
    hasCounted.current = false;
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setAudioError(src ? null : 'Pista sin archivo de audio.');
  }, [src]);

  const togglePlay = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const audio = audioRef.current;
    if (!audio || !src) return;
    if (audio.paused || audio.ended) {
      setAudioError(null);
      audio.play().catch(() => {
        setAudioError('No se pudo reproducir la pista en este navegador.');
      });
    } else {
      audio.pause();
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio) return;
    const next = !isMuted;
    audio.muted = next;
    setIsMuted(next);
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(Math.max(0, (e.clientX - rect.left) / rect.width), 1);
    audio.currentTime = ratio * duration;
    setCurrentTime(ratio * duration);
  };

  const pct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const barHeights = [35, 68, 45, 90, 55, 80, 40, 95, 62, 74, 48, 86, 58, 72, 44, 88, 52, 76, 60, 42];

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="bg-[#0b0e0c] border border-[#28332a] rounded-[3px] overflow-hidden rex-bevel"
    >
      <audio
        key={`${src}:${retrySeq}`}
        ref={audioRef}
        src={src || undefined}
        preload="metadata"
        onPlay={() => {
          setIsPlaying(true);
          setAudioError(null);
          if (!hasCounted.current) {
            hasCounted.current = true;
            onFirstPlay?.();
          }
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          el.volume = volume;
          el.muted = isMuted;
          setDuration(Number.isFinite(el.duration) ? el.duration : 0);
          setAudioError(null);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onError={() => {
          setIsPlaying(false);
          setAudioError('No se pudo cargar esta pista de audio.');
        }}
      />

      <div className={`flex items-stretch gap-3 ${compact ? 'p-3' : 'p-4'}`}>
        {/* Cover Art */}
        <div
          className={`${
            compact ? 'w-16 h-16' : 'w-24 h-24 sm:w-28 sm:h-28'
          } shrink-0 bg-[#050605] border border-[#2b362d] rounded-[2px] overflow-hidden flex items-center justify-center`}
        >
          {coverUrl ? (
            <SafeThumbnail src={coverUrl} alt={title} className="w-full h-full object-cover" />
          ) : (
            <Music className="w-7 h-7 text-[#4ade80]" />
          )}
        </div>

        {/* Deck Controls + Waveform Track */}
        <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-mono-nums text-[#4ade80] truncate">
                REXAUDIO · {artist}
              </div>
              {!compact && (
                <div className="text-sm font-bold text-[#f1f5f2] truncate">{title}</div>
              )}
            </div>
            <span className="text-[11px] font-mono-nums text-[#b5c2b7] shrink-0">
              {formatDuration(currentTime)} / {formatDuration(duration)}
            </span>
          </div>

          {audioError ? (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-[11px] text-[#fca5a5]">
              <span className="truncate">{audioError}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setAudioError(null);
                  setRetrySeq((n) => n + 1);
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#181f1a] text-white border border-white/20 rounded-[2px] shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" /> Reintentar
              </button>
            </div>
          ) : (
            <div
              role="slider"
              aria-label="Progreso del audio"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(currentTime)}
              onClick={handleScrub}
              className="relative h-8 bg-[#060807] border border-[#222b24] rounded-[2px] px-1.5 flex items-end gap-1 cursor-pointer overflow-hidden"
            >
              {barHeights.map((h, i) => {
                const barPct = ((i + 1) / barHeights.length) * 100;
                const active = barPct <= pct;
                return (
                  <div
                    key={i}
                    style={{ height: `${h}%` }}
                    className={`flex-1 rounded-t-[1px] transition-colors ${
                      active
                        ? 'bg-[#4ade80]'
                        : isPlaying
                          ? 'bg-[#1f3b26]'
                          : 'bg-[#212923]'
                    }`}
                  />
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={togglePlay}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold text-[#041207] border border-[#4ade80]/60 rex-green-btn rounded-[2px] cursor-pointer"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pausar</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Escuchar</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Activar audio' : 'Silenciar audio'}
                className="p-1 text-[#95a497] hover:text-white cursor-pointer"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-3.5 h-3.5 text-[#ef4444]" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-[#4ade80]" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  const v = Number.parseFloat(e.target.value);
                  setVolume(v);
                  if (audioRef.current) {
                    audioRef.current.volume = v;
                    audioRef.current.muted = v === 0;
                  }
                  setIsMuted(v === 0);
                }}
                aria-label="Volumen de pista"
                className="w-16 accent-[#22c55e] cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
