export interface RankTier {
  level: number;
  title: string;
  minPoints: number;
  color: string;
}

export const RANK_TIERS: RankTier[] = [
  { level: 1, title: 'Novato', minPoints: 0, color: '#9ca3af' },
  { level: 2, title: 'Aprendiz', minPoints: 50, color: '#4ade80' },
  { level: 3, title: 'Colaborador', minPoints: 150, color: '#22c55e' },
  { level: 4, title: 'Veterano', minPoints: 300, color: '#38bdf8' },
  { level: 5, title: 'Maestro Retro', minPoints: 600, color: '#facc15' },
  { level: 6, title: 'Leyenda RexLand', minPoints: 1000, color: '#f97316' },
];

export interface BadgeDef {
  code: string;
  name: string;
  desc: string;
}

export const BADGE_CATALOG: Record<string, BadgeDef> = {
  primer_aporte: {
    code: 'primer_aporte',
    name: 'Primer Aporte',
    desc: 'Subiste tu primera publicación multimedia a RexLand.',
  },
  forero: {
    code: 'forero',
    name: 'Voz del Foro',
    desc: 'Abriste o participaste activamente en hilos del foro.',
  },
  fundador_grupo: {
    code: 'fundador_grupo',
    name: 'Fundador',
    desc: 'Creaste un grupo público o privado para la comunidad.',
  },
  guardian: {
    code: 'guardian',
    name: 'Guardián',
    desc: 'Votaste en moderación comunitaria para revisar contenido nuevo.',
  },
  social_2009: {
    code: 'social_2009',
    name: 'Conectado 2009',
    desc: 'Participaste en el chat en tiempo real o enviaste un zumbido.',
  },
  subtitulador: {
    code: 'subtitulador',
    name: 'Anotador / CC',
    desc: 'Colaboraste con anotaciones flotantes o subtítulos comunitarios.',
  },
  colaborador_nv3: {
    code: 'colaborador_nv3',
    name: 'Rango Colaborador',
    desc: 'Alcanzaste el Nivel 3 acumulando puntos de actividad.',
  },
};

export function computeRankFromPoints(points: number): {
  level: number;
  rankTitle: string;
  nextLevelPoints: number | null;
  progressPct: number;
} {
  const safePts = Math.max(0, Math.floor(points));
  let current = RANK_TIERS[0]!;
  let next: RankTier | null = null;

  for (let i = 0; i < RANK_TIERS.length; i++) {
    if (safePts >= RANK_TIERS[i]!.minPoints) {
      current = RANK_TIERS[i]!;
      next = RANK_TIERS[i + 1] ?? null;
    }
  }

  if (!next) {
    return {
      level: current.level,
      rankTitle: current.title,
      nextLevelPoints: null,
      progressPct: 100,
    };
  }

  const span = Math.max(1, next.minPoints - current.minPoints);
  const gained = safePts - current.minPoints;
  return {
    level: current.level,
    rankTitle: current.title,
    nextLevelPoints: next.minPoints,
    progressPct: Math.min(100, Math.max(0, Math.round((gained / span) * 100))),
  };
}
