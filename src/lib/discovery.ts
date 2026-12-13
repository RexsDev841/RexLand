export type ContentType = 'video' | 'image' | 'text' | 'audio';

export interface FeedVideoRecord {
  id: number;
  contentType: ContentType;
  title: string;
  description: string;
  category: string;
  language: string;
  tags: string[];
  videoUrl: string;
  thumbnailUrl: string;
  durationSeconds: number;
  views: number;
  likesCount: number;
  dislikesCount: number;
  ratingSum: number;
  ratingCount: number;
  userRating?: number;
  moderationStatus: string;
  approveVotes: number;
  rejectVotes: number;
  userModerationVote?: number;
  createdAt: Date;
  author: {
    id: number;
    username: string;
    displayName: string;
    avatarColor: string;
    subscriberCount: number;
    level?: number;
    rankTitle?: string;
  };
}

export type DiscoveryTier = 'emergente' | 'reciente' | 'popular';

export interface ScoredFeedVideo extends FeedVideoRecord {
  discoveryScore: number;
  discoveryTier: DiscoveryTier;
  discoveryLabel: string;
}

const SMALL_CREATOR_THRESHOLD = 1000;
const RECENT_HOURS_THRESHOLD = 72;

export function rankDiscoveryFeed(
  items: FeedVideoRecord[],
  mode: 'discover' | 'recent' | 'emerging' | 'popular' = 'discover',
  now: Date = new Date(),
): ScoredFeedVideo[] {
  const scored: ScoredFeedVideo[] = items.map((item) => {
    const ageHours = Math.max(0.2, (now.getTime() - new Date(item.createdAt).getTime()) / (1000 * 60 * 60));
    const subs = Math.max(0, item.author.subscriberCount);

    // 1. Freshness decay: brand new posts receive a strong lift
    const recencyScore = 45 / Math.pow(1 + ageHours / 18, 1.15);

    // 2. Small-creator anti-burial boost: inversely scales with channel size
    const smallCreatorBoost = 32 / Math.log10(subs + 10);

    // 3. Quality & engagement bonus (bounded so mega-viral hits don't crush small channels)
    const avgStars = item.ratingCount > 0 ? item.ratingSum / item.ratingCount : 0;
    const starBonus = avgStars * Math.log10(item.ratingCount + 1) * 2.5;
    const engagementScore = Math.min(
      28,
      Math.log10(item.views + item.likesCount * 6 + 1) * 5.0 + starBonus,
    );

    const isSmallChannel = subs < SMALL_CREATOR_THRESHOLD;
    const isFresh = ageHours <= RECENT_HOURS_THRESHOLD;

    let discoveryTier: DiscoveryTier = 'popular';
    let discoveryLabel = 'Popular en RexLand';

    if (isSmallChannel && isFresh) {
      discoveryTier = 'emergente';
      discoveryLabel = subs === 0 ? 'Canal nuevo' : `Creador emergente · ${subs} subs`;
    } else if (isSmallChannel) {
      discoveryTier = 'emergente';
      discoveryLabel = `Canal pequeño · ${subs} subs`;
    } else if (isFresh) {
      discoveryTier = 'reciente';
      discoveryLabel = 'Estreno reciente';
    }

    const discoveryScore = Number((recencyScore + smallCreatorBoost + engagementScore).toFixed(2));

    return {
      ...item,
      discoveryScore,
      discoveryTier,
      discoveryLabel,
    };
  });

  if (mode === 'recent') {
    return [...scored].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }

  if (mode === 'emerging') {
    return [...scored]
      .filter((v) => v.author.subscriberCount < SMALL_CREATOR_THRESHOLD)
      .sort((a, b) => b.discoveryScore - a.discoveryScore);
  }

  if (mode === 'popular') {
    return [...scored].sort(
      (a, b) =>
        b.views + b.ratingSum * 12 + b.likesCount * 10 - (a.views + a.ratingSum * 12 + a.likesCount * 10),
    );
  }

  // Default 'discover' mode (Portada RexLand):
  // Guarantees a 2:1 anti-burial mix of emerging/new posts interleaved with popular hits
  const emergingOrNew = scored
    .filter((v) => v.discoveryTier === 'emergente' || v.discoveryTier === 'reciente')
    .sort((a, b) => b.discoveryScore - a.discoveryScore);

  const popularPool = scored
    .filter((v) => v.discoveryTier === 'popular')
    .sort((a, b) => b.views + b.ratingSum * 10 + b.likesCount * 8 - (a.views + a.ratingSum * 10 + a.likesCount * 8));

  const mixed: ScoredFeedVideo[] = [];
  let eIdx = 0;
  let pIdx = 0;

  while (eIdx < emergingOrNew.length || pIdx < popularPool.length) {
    for (let slot = 0; slot < 2 && eIdx < emergingOrNew.length; slot++) {
      mixed.push(emergingOrNew[eIdx++]);
    }
    if (pIdx < popularPool.length) {
      mixed.push(popularPool[pIdx++]);
    }
  }

  return mixed;
}
