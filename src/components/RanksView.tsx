import React, { useEffect, useState } from 'react';
import { Award, Film, Flame, Medal, Play, Shield, Star, Trophy, Users } from 'lucide-react';
import { AvatarBox } from './AvatarBox';
import { SafeThumbnail } from './SafeThumbnail';
import { computeRankFromPoints } from '../lib/ranks';
import { formatCount, formatDuration, formatRelativeDate } from '../lib/format';
import { apiFetch, readJsonSafe } from '../lib/api';
import type {
  ContentType,
  LeaderboardUserEntry,
  MonthlyVideoRankingItem,
  User,
  UserBadge,
} from '../types';

interface RanksViewProps {
  currentUser: User | null;
  myBadges: UserBadge[];
  onSelectChannel: (username: string) => void;
  onSelectVideo: (videoId: number) => void;
}

interface TierInfo {
  level: number;
  title: string;
  minPoints: number;
}

interface CatalogBadge {
  code: string;
  name: string;
  desc: string;
}

const MONTHLY_FILTERS: { id: ContentType | 'all'; label: string }[] = [
  { id: 'video', label: 'Videos Largos' },
  { id: 'all', label: 'Todo el contenido' },
  { id: 'image', label: 'Imágenes/Memes' },
  { id: 'text', label: 'Microblog' },
  { id: 'audio', label: 'Audio' },
];

export const RanksView: React.FC<RanksViewProps> = ({
  currentUser,
  myBadges,
  onSelectChannel,
  onSelectVideo,
}) => {
  const [activeTab, setActiveTab] = useState<'monthly' | 'users'>('monthly');
  const [monthlyType, setMonthlyType] = useState<ContentType | 'all'>('video');
  const [monthlyVideos, setMonthlyVideos] = useState<MonthlyVideoRankingItem[]>([]);
  const [loadingMonthly, setLoadingMonthly] = useState(true);
  const [monthlyError, setMonthlyError] = useState<string | null>(null);

  const [leaderboard, setLeaderboard] = useState<LeaderboardUserEntry[]>([]);
  const [tiers, setTiers] = useState<TierInfo[]>([]);
  const [catalog, setCatalog] = useState<CatalogBadge[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingMonthly(true);
    setMonthlyError(null);
    apiFetch(`/api/rankings/monthly-videos?type=${monthlyType}`)
      .then(async (r) => {
        const data = await readJsonSafe<{ videos?: MonthlyVideoRankingItem[]; error?: string }>(r);
        if (!active) return;
        if (!r.ok) {
          setMonthlyError(data.error || 'No se pudo cargar el ranking del mes.');
          return;
        }
        setMonthlyVideos(data.videos || []);
      })
      .catch(() => {
        if (active) setMonthlyError('Error de conexión al cargar el ranking del mes.');
      })
      .finally(() => {
        if (active) setLoadingMonthly(false);
      });
    return () => {
      active = false;
    };
  }, [monthlyType]);

  useEffect(() => {
    let active = true;
    setLoadingUsers(true);
    setUsersError(null);
    apiFetch('/api/ranks/leaderboard')
      .then(async (r) => {
        const data = await readJsonSafe<{
          leaderboard?: LeaderboardUserEntry[];
          tiers?: TierInfo[];
          badgeCatalog?: CatalogBadge[];
          error?: string;
        }>(r);
        if (!active) return;
        if (!r.ok) {
          setUsersError(data.error || 'No se pudo cargar el ranking de usuarios.');
          return;
        }
        setLeaderboard(data.leaderboard || []);
        setTiers(data.tiers || []);
        setCatalog(data.badgeCatalog || []);
      })
      .catch(() => {
        if (active) setUsersError('Error de conexión al cargar el ranking de usuarios.');
      })
      .finally(() => {
        if (active) setLoadingUsers(false);
      });
    return () => {
      active = false;
    };
  }, [currentUser?.points]);

  const myProgress = currentUser ? computeRankFromPoints(currentUser.points) : null;
  const earnedSet = new Set(myBadges.map((b) => b.badgeCode));

  const renderRankBadge = (rank: number) => {
    if (rank === 1) {
      return (
        <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#facc15] text-[#1c1402] font-mono-nums text-xs font-extrabold border border-white/40 shrink-0">
          #1
        </span>
      );
    }
    if (rank === 2) {
      return (
        <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#d4d4d8] text-[#18181b] font-mono-nums text-xs font-extrabold border border-white/40 shrink-0">
          #2
        </span>
      );
    }
    if (rank === 3) {
      return (
        <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#d97706] text-white font-mono-nums text-xs font-extrabold border border-white/30 shrink-0">
          #3
        </span>
      );
    }
    return (
      <span className="w-8 text-center text-xs font-mono-nums font-bold rex-accent-text shrink-0">
        #{rank}
      </span>
    );
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 space-y-5">
      <div className="rex-themed-surface rex-bevel p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">Rankings de RexLand: Top del Mes y Usuarios</h1>
          <p className="text-xs opacity-75">
            Los mejores videos y publicaciones de los últimos 30 días junto con el Ranking de Usuarios estilo Memedroid, puntos y medallas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('monthly')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rex-themed-border cursor-pointer ${
              activeTab === 'monthly' ? 'rex-accent-fill' : 'rex-dark-btn opacity-80'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>Mejores Videos del Mes</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rex-themed-border cursor-pointer ${
              activeTab === 'users' ? 'rex-accent-fill' : 'rex-dark-btn opacity-80'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>Ranking de Usuarios y Medallas</span>
          </button>
        </div>
      </div>

      {currentUser && myProgress && (
        <section className="rex-themed-surface rex-bevel p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <AvatarBox
                displayName={currentUser.displayName}
                avatarColor={currentUser.avatarColor}
                avatarUrl={currentUser.avatarUrl}
                countryCode={currentUser.countryCode}
                roundedFull
                sizeClass="w-12 h-12"
                textClass="text-sm"
                badgeSize={16}
              />
              <div>
                <div className="text-base font-bold">{currentUser.displayName}</div>
                <div className="text-xs font-mono-nums rex-accent-text font-bold">
                  Nivel {myProgress.level} · {myProgress.rankTitle} · {formatCount(currentUser.points)} pts
                </div>
              </div>
            </div>

            {myProgress.nextLevelPoints !== null ? (
              <div className="text-xs font-mono-nums opacity-80">
                Siguiente nivel:{' '}
                <strong>
                  {tiers.find((t) => t.minPoints === myProgress.nextLevelPoints)?.title ||
                    `Nivel ${myProgress.level + 1}`}
                </strong>{' '}
                ({formatCount(myProgress.nextLevelPoints)} pts)
              </div>
            ) : (
              <div className="text-xs font-mono-nums rex-accent-text font-bold">
                Rango máximo alcanzado
              </div>
            )}
          </div>

          <div className="w-full h-3 rex-subpanel rex-themed-border overflow-hidden">
            <div
              style={{ width: `${myProgress.progressPct}%`, backgroundColor: 'var(--rex-accent)' }}
              className="h-full transition-all duration-300"
            />
          </div>
        </section>
      )}

      {activeTab === 'monthly' ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rex-themed-surface rex-bevel p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold rex-accent-text">
              <Film className="w-4 h-4" />
              <span>TOP DEL MES (ÚLTIMOS 30 DÍAS · ESTRELLAS + VISTAS)</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {MONTHLY_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setMonthlyType(f.id)}
                  className={`px-2.5 py-1 text-xs rex-themed-border cursor-pointer ${
                    monthlyType === f.id ? 'rex-accent-fill font-bold' : 'rex-dark-btn opacity-80'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {monthlyError && (
            <div className="p-3 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
              {monthlyError}
            </div>
          )}

          {loadingMonthly ? (
            <div className="h-52 rex-themed-surface animate-pulse" />
          ) : monthlyVideos.length === 0 ? (
            <div className="p-10 rex-themed-surface rex-bevel text-center space-y-2">
              <Trophy className="w-8 h-8 rex-accent-text mx-auto" />
              <div className="text-sm font-bold">
                Todavía no hay publicaciones en el Top del Mes para esta categoría
              </div>
              <p className="text-xs opacity-75 max-w-md mx-auto">
                Sube videos o vota con estrellas las publicaciones recientes para que aparezcan aquí.
              </p>
            </div>
          ) : (
            <div className="rex-themed-surface rex-bevel divide-y rex-divider">
              {monthlyVideos.map((item) => (
                <article
                  key={item.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:opacity-95"
                >
                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                    {renderRankBadge(item.rank)}

                    <button
                      type="button"
                      onClick={() => onSelectVideo(item.id)}
                      className="relative w-32 sm:w-40 aspect-video bg-black rex-themed-border overflow-hidden shrink-0 cursor-pointer group"
                    >
                      <SafeThumbnail
                        src={item.thumbnailUrl}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                      />
                      {item.durationSeconds > 0 && (
                        <span className="absolute bottom-1 right-1 px-1 py-0.5 bg-black/85 text-[10px] font-mono-nums text-white rounded-[1px]">
                          {formatDuration(item.durationSeconds)}
                        </span>
                      )}
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      <button
                        type="button"
                        onClick={() => onSelectVideo(item.id)}
                        className="text-left text-sm sm:text-base font-bold hover:underline line-clamp-2 cursor-pointer"
                      >
                        {item.title}
                      </button>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => onSelectChannel(item.author.username)}
                          className="inline-flex items-center gap-1.5 hover:underline cursor-pointer"
                        >
                          <AvatarBox
                            displayName={item.author.displayName}
                            avatarColor={item.author.avatarColor}
                            avatarUrl={item.author.avatarUrl}
                            countryCode={item.author.countryCode}
                            roundedFull
                            sizeClass="w-5 h-5"
                            textClass="text-[9px]"
                            badgeSize={11}
                          />
                          <span className="font-semibold">{item.author.displayName}</span>
                        </button>
                        <span className="opacity-65">· {formatRelativeDate(item.createdAt)}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono-nums opacity-80">
                        <span className="inline-flex items-center gap-1 text-[#facc15] font-bold">
                          <Star className="w-3.5 h-3.5 fill-current" />
                          {item.avgStars.toFixed(1)} ({item.ratingCount} votos)
                        </span>
                        <span>{formatCount(item.views)} vistas</span>
                        <span className="rex-accent-text font-bold">
                          {item.monthlyScore} pts mes
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectVideo(item.id)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold rex-green-btn rounded-[2px] border border-white/25 shrink-0 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Ver ahora</span>
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Memedroid-style Users Leaderboard */}
          <section className="lg:col-span-7 rex-themed-surface rex-bevel overflow-hidden">
            <div className="px-4 py-2.5 rex-subpanel border-b rex-divider text-xs font-bold flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <Trophy className="w-4 h-4 rex-accent-text" />
                <span>Ranking de Usuarios (Estilo Memedroid)</span>
              </span>
              <span className="text-[11px] font-mono-nums opacity-70">
                Puntos · Publicaciones · Promedio ★
              </span>
            </div>

            {usersError && (
              <div className="m-3 p-3 bg-[#2a1212] border border-[#7f1d1d] rounded-[2px] text-xs text-[#fca5a5]">
                {usersError}
              </div>
            )}

            {loadingUsers ? (
              <div className="h-44 animate-pulse" />
            ) : leaderboard.length === 0 ? (
              <div className="p-8 text-center text-xs opacity-75">
                Aún no hay usuarios registrados. Regístrate y participa para inaugurar el ranking.
              </div>
            ) : (
              <div className="divide-y rex-divider">
                {leaderboard.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => onSelectChannel(u.username)}
                    className="w-full px-4 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 text-left hover:opacity-90 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {renderRankBadge(u.rank)}
                      <AvatarBox
                        displayName={u.displayName}
                        avatarColor={u.avatarColor}
                        avatarUrl={u.avatarUrl}
                        countryCode={u.countryCode}
                        roundedFull
                        sizeClass="w-10 h-10"
                        textClass="text-xs"
                        badgeSize={15}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{u.displayName}</div>
                        <div className="text-[11px] font-mono-nums opacity-70 truncate">
                          @{u.username} · Nv.{u.level} {u.rankTitle}
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5 text-[10px] font-mono-nums opacity-75 pt-0.5">
                          <span>{u.postCount} aportes</span>
                          <span>· {u.avgStars.toFixed(1)} ★ prom</span>
                          <span>· {u.badgesCount} medallas</span>
                          <span className="inline-flex items-center gap-0.5">
                            <Users className="w-3 h-3" /> {formatCount(u.subscriberCount)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-sm font-mono-nums font-bold rex-accent-text">
                        {formatCount(u.points)} pts
                      </div>
                      <div className="text-[10px] font-mono-nums opacity-65">
                        Ranking #{u.rank}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Rank Ladder + Badge Catalog */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rex-themed-surface rex-bevel overflow-hidden">
              <div className="px-4 py-2.5 rex-subpanel border-b rex-divider text-xs font-bold flex items-center gap-1.5">
                <Shield className="w-4 h-4 rex-accent-text" />
                <span>Niveles y Rangos</span>
              </div>
              <div className="divide-y rex-divider">
                {tiers.map((tier) => (
                  <div key={tier.level} className="px-4 py-2.5 flex items-center justify-between text-xs">
                    <span className="font-bold">
                      Nv.{tier.level} · {tier.title}
                    </span>
                    <span className="font-mono-nums rex-accent-text">
                      {formatCount(tier.minPoints)}+ pts
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rex-themed-surface rex-bevel overflow-hidden">
              <div className="px-4 py-2.5 rex-subpanel border-b rex-divider text-xs font-bold flex items-center gap-1.5">
                <Medal className="w-4 h-4 rex-accent-text" />
                <span>Medallas desbloqueables</span>
              </div>
              <div className="divide-y rex-divider">
                {catalog.map((b) => {
                  const unlocked = earnedSet.has(b.code);
                  return (
                    <div
                      key={b.code}
                      className={`px-4 py-3 flex items-start justify-between gap-3 ${
                        unlocked ? 'rex-subpanel' : 'opacity-65'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="text-xs font-bold flex items-center gap-1.5">
                          <Award className={`w-3.5 h-3.5 ${unlocked ? 'rex-accent-text' : ''}`} />
                          <span>{b.name}</span>
                        </div>
                        <div className="text-[11px] opacity-80">{b.desc}</div>
                      </div>
                      <span className="text-[10px] font-mono-nums shrink-0 rex-accent-text font-bold">
                        {unlocked ? 'OBTENIDA' : 'BLOQUEADA'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
