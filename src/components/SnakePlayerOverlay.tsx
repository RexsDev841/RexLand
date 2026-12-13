import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw, X } from 'lucide-react';

export type SnakeDir = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

interface Point {
  x: number;
  y: number;
}

interface SnakePlayerOverlayProps {
  initialDirection: SnakeDir;
  muted: boolean;
  onClose: () => void;
}

const COLS = 24;
const ROWS = 14;
const CELL = 20;
const CANVAS_W = COLS * CELL;
const CANVAS_H = ROWS * CELL;

const OPPOSITE: Record<SnakeDir, SnakeDir> = {
  UP: 'DOWN',
  DOWN: 'UP',
  LEFT: 'RIGHT',
  RIGHT: 'LEFT',
};

function spawnFood(occupied: Point[]): Point {
  const blocked = new Set(occupied.map((p) => `${p.x},${p.y}`));
  const candidates: Point[] = [];
  for (let x = 0; x < COLS; x++) {
    for (let y = 0; y < ROWS; y++) {
      if (!blocked.has(`${x},${y}`)) {
        candidates.push({ x, y });
      }
    }
  }
  if (candidates.length === 0) return { x: 0, y: 0 };
  return candidates[Math.floor(Math.random() * candidates.length)]!;
}

function playRetroTone(freq: number, durationMs: number, type: OscillatorType, muted: boolean) {
  if (muted) return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, durationMs + 60);
  } catch {
    // ignore Web Audio restrictions
  }
}

export const SnakePlayerOverlay: React.FC<SnakePlayerOverlayProps> = ({
  initialDirection,
  muted,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const snakeRef = useRef<Point[]>([
    { x: 12, y: 7 },
    { x: 11, y: 7 },
    { x: 10, y: 7 },
  ]);
  const dirRef = useRef<SnakeDir>(initialDirection === 'LEFT' ? 'UP' : initialDirection);
  const nextDirRef = useRef<SnakeDir>(dirRef.current);
  const foodRef = useRef<Point>({ x: 17, y: 7 });

  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('rexland_snake_highscore');
      return saved ? Math.max(0, Number.parseInt(saved, 10) || 0) : 0;
    } catch {
      return 0;
    }
  });
  const [gameState, setGameState] = useState<'PLAYING' | 'PAUSED' | 'GAME_OVER'>('PLAYING');

  const resetGame = useCallback((startDir: SnakeDir = 'RIGHT') => {
    const safeDir = startDir === 'LEFT' ? 'UP' : startDir;
    snakeRef.current = [
      { x: 12, y: 7 },
      { x: 11, y: 7 },
      { x: 10, y: 7 },
    ];
    dirRef.current = safeDir;
    nextDirRef.current = safeDir;
    foodRef.current = spawnFood(snakeRef.current);
    setScore(0);
    setGameState('PLAYING');
  }, []);

  const queueDirection = useCallback((dir: SnakeDir) => {
    if (OPPOSITE[dirRef.current] !== dir) {
      nextDirRef.current = dir;
    }
  }, []);

  // Keyboard controls while Snake is active
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'ArrowUp' || e.key.toLowerCase() === 'w') {
        e.preventDefault();
        e.stopPropagation();
        queueDirection('UP');
      } else if (e.code === 'ArrowDown' || e.key.toLowerCase() === 's') {
        e.preventDefault();
        e.stopPropagation();
        queueDirection('DOWN');
      } else if (e.code === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
        e.preventDefault();
        e.stopPropagation();
        queueDirection('LEFT');
      } else if (e.code === 'ArrowRight' || e.key.toLowerCase() === 'd') {
        e.preventDefault();
        e.stopPropagation();
        queueDirection('RIGHT');
      } else if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setGameState((prev) => (prev === 'PLAYING' ? 'PAUSED' : prev === 'PAUSED' ? 'PLAYING' : prev));
      } else if (e.code === 'Enter' && gameState === 'GAME_OVER') {
        e.preventDefault();
        resetGame('RIGHT');
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [queueDirection, onClose, gameState, resetGame]);

  // Draw board helper
  const drawBoard = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    // Subtle 2009 CRT dot matrix grid
    ctx.fillStyle = 'rgba(34, 197, 94, 0.08)';
    for (let x = 0; x < COLS; x++) {
      for (let y = 0; y < ROWS; y++) {
        ctx.fillRect(x * CELL + CELL / 2 - 1, y * CELL + CELL / 2 - 1, 2, 2);
      }
    }

    // Food pellet (glowing amber/lime pixel orb)
    const food = foodRef.current;
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(food.x * CELL + CELL / 2, food.y * CELL + CELL / 2, CELL * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Snake segments
    const snake = snakeRef.current;
    snake.forEach((seg, idx) => {
      const isHead = idx === 0;
      ctx.fillStyle = isHead ? '#86efac' : idx % 2 === 0 ? '#22c55e' : '#16a34a';
      ctx.fillRect(seg.x * CELL + 2, seg.y * CELL + 2, CELL - 4, CELL - 4);
      if (isHead) {
        ctx.strokeStyle = '#052e16';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(seg.x * CELL + 2, seg.y * CELL + 2, CELL - 4, CELL - 4);
      }
    });
  }, []);

  // Game tick loop
  useEffect(() => {
    drawBoard();
    if (gameState !== 'PLAYING') return;

    const speedMs = Math.max(70, 130 - Math.floor(score / 3) * 6);
    const timer = setInterval(() => {
      const snake = snakeRef.current;
      const head = snake[0]!;
      const dir = nextDirRef.current;
      dirRef.current = dir;

      let nx = head.x;
      let ny = head.y;
      if (dir === 'UP') ny -= 1;
      if (dir === 'DOWN') ny += 1;
      if (dir === 'LEFT') nx -= 1;
      if (dir === 'RIGHT') nx += 1;

      // Wrap around walls just like classic YouTube 2010 player snake, or collide with self
      if (nx < 0) nx = COLS - 1;
      if (nx >= COLS) nx = 0;
      if (ny < 0) ny = ROWS - 1;
      if (ny >= ROWS) ny = 0;

      const ateFood = nx === foodRef.current.x && ny === foodRef.current.y;
      const bodyToCheck = ateFood ? snake : snake.slice(0, -1);

      if (bodyToCheck.some((seg) => seg.x === nx && seg.y === ny)) {
        playRetroTone(180, 260, 'sawtooth', muted);
        setGameState('GAME_OVER');
        drawBoard();
        return;
      }

      const nextSnake = [{ x: nx, y: ny }, ...snake];
      if (!ateFood) {
        nextSnake.pop();
      } else {
        playRetroTone(660, 80, 'square', muted);
        foodRef.current = spawnFood(nextSnake);
        setScore((prev) => {
          const updated = prev + 1;
          setHighScore((hs) => {
            const best = Math.max(hs, updated);
            try {
              localStorage.setItem('rexland_snake_highscore', String(best));
            } catch {
              // ignore
            }
            return best;
          });
          return updated;
        });
      }

      snakeRef.current = nextSnake;
      drawBoard();
    }, speedMs);

    return () => clearInterval(timer);
  }, [gameState, score, muted, drawBoard]);

  return (
    <div
      className="absolute inset-0 z-30 bg-black/80 flex flex-col justify-between select-none"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top HUD */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-black/75 border-b border-[#22c55e]/40 text-xs">
        <div className="flex items-center gap-3 font-mono-nums">
          <span className="font-bold text-[#4ade80]">RexSnake</span>
          <span className="text-[#e5ebe6]">Puntos: <strong>{score}</strong></span>
          <span className="text-[#95a497]">Récord: {highScore}</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setGameState((prev) =>
                prev === 'PLAYING' ? 'PAUSED' : prev === 'PAUSED' ? 'PLAYING' : prev,
              )
            }
            className="px-2 py-0.5 border border-[#2d382f] bg-[#121613] text-[11px] text-[#cbd6cd] rounded-[2px] cursor-pointer"
          >
            {gameState === 'PAUSED' ? 'Reanudar (P)' : 'Pausar (P)'}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar juego Snake"
            className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#2d382f] bg-[#121613] text-[11px] text-[#fca5a5] hover:text-white rounded-[2px] cursor-pointer"
          >
            <X className="w-3 h-3" />
            <span>Salir (Esc)</span>
          </button>
        </div>
      </div>

      {/* Play Canvas */}
      <div className="relative flex-1 flex items-center justify-center overflow-hidden p-2">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="max-w-full max-h-full w-auto h-full border border-[#22c55e]/35 bg-[#040705]/90 rounded-[2px]"
        />

        {gameState === 'PAUSED' && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60">
            <div className="px-5 py-3 bg-[#121613] border border-[#22c55e] rounded-[3px] text-center space-y-2">
              <div className="text-sm font-bold text-[#4ade80]">Juego en pausa</div>
              <button
                type="button"
                onClick={() => setGameState('PLAYING')}
                className="px-4 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] cursor-pointer"
              >
                Continuar
              </button>
            </div>
          </div>
        )}

        {gameState === 'GAME_OVER' && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/70">
            <div className="px-6 py-4 bg-[#121613] border border-[#22c55e] rounded-[3px] rex-bevel text-center space-y-3">
              <div className="text-base font-bold text-[#4ade80]">Fin de la partida</div>
              <div className="text-xs font-mono-nums text-[#e5ebe6]">
                Puntuación final: <strong>{score}</strong> · Récord: <strong>{highScore}</strong>
              </div>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => resetGame('RIGHT')}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Jugar de nuevo</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-xs border border-[#2d382f] rex-dark-btn text-[#cbd6cd] rounded-[2px] cursor-pointer"
                >
                  Volver al video
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Compact on-screen D-pad for touch/mouse users */}
        <div className="hidden sm:grid grid-cols-3 gap-0.5 absolute bottom-2 right-2 opacity-70 hover:opacity-100 transition-opacity">
          <span />
          <button
            type="button"
            onClick={() => queueDirection('UP')}
            aria-label="Arriba"
            className="w-6 h-6 flex items-center justify-center bg-black/80 border border-[#22c55e]/50 text-[#4ade80] rounded-[2px] cursor-pointer"
          >
            <ArrowUp className="w-3 h-3" />
          </button>
          <span />
          <button
            type="button"
            onClick={() => queueDirection('LEFT')}
            aria-label="Izquierda"
            className="w-6 h-6 flex items-center justify-center bg-black/80 border border-[#22c55e]/50 text-[#4ade80] rounded-[2px] cursor-pointer"
          >
            <ArrowLeft className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => queueDirection('DOWN')}
            aria-label="Abajo"
            className="w-6 h-6 flex items-center justify-center bg-black/80 border border-[#22c55e]/50 text-[#4ade80] rounded-[2px] cursor-pointer"
          >
            <ArrowDown className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => queueDirection('RIGHT')}
            aria-label="Derecha"
            className="w-6 h-6 flex items-center justify-center bg-black/80 border border-[#22c55e]/50 text-[#4ade80] rounded-[2px] cursor-pointer"
          >
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="px-3 py-1 bg-black/75 border-t border-[#22c55e]/30 text-[11px] text-[#95a497] flex items-center justify-between">
        <span>Usa las flechas del teclado (o WASD) para mover la serpiente</span>
        <span className="hidden sm:inline font-mono-nums">Pulsa Play para reanudar el video</span>
      </div>
    </div>
  );
};
