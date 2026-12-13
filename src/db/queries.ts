import { and, asc, desc, eq, ilike, inArray, ne, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  channelBulletins,
  commentRatings,
  comments,
  forumCategories,
  moderationVotes,
  postRatings,
  subscriptions,
  userBadges,
  users,
  videoAnnotations,
  videoSubtitles,
  videoVotes,
  videos,
} from './schema.ts';
import { BADGE_CATALOG, computeRankFromPoints } from '../lib/ranks.ts';
import type { ContentType, FeedVideoRecord } from '../lib/discovery.ts';

let initPromise: Promise<void> | null = null;

export interface SafeUser {
  id: number;
  username: string;
  displayName: string;
  bio: string;
  avatarColor: string;
  avatarUrl: string;
  bannerUrl: string;
  bgColor: string;
  surfaceColor: string;
  accentColor: string;
  textColor: string;
  borderColor: string;
  borderStyle: string;
  borderWidth: number;
  borderRadius: number;
  fontFamily: string;
  bgPattern: string;
  profileAudioId: number | null;
  profileAudioAutoplay: boolean;
  countryCode: string;
  hideOnlineStatus: boolean;
  allowPrivateChat: boolean;
  subscriberCount: number;
  points: number;
  level: number;
  rankTitle: string;
  createdAt: Date;
}

export const SAFE_USER_SELECT = {
  id: users.id,
  username: users.username,
  displayName: users.displayName,
  bio: users.bio,
  avatarColor: users.avatarColor,
  avatarUrl: users.avatarUrl,
  bannerUrl: users.bannerUrl,
  bgColor: users.bgColor,
  surfaceColor: users.surfaceColor,
  accentColor: users.accentColor,
  textColor: users.textColor,
  borderColor: users.borderColor,
  borderStyle: users.borderStyle,
  borderWidth: users.borderWidth,
  borderRadius: users.borderRadius,
  fontFamily: users.fontFamily,
  bgPattern: users.bgPattern,
  profileAudioId: users.profileAudioId,
  profileAudioAutoplay: users.profileAudioAutoplay,
  countryCode: users.countryCode,
  hideOnlineStatus: users.hideOnlineStatus,
  allowPrivateChat: users.allowPrivateChat,
  subscriberCount: users.subscriberCount,
  points: users.points,
  level: users.level,
  rankTitle: users.rankTitle,
  createdAt: users.createdAt,
};

export async function ensureSeedData(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      try {
        // Only ensure empty structural forum categories exist (zero AI demo users, posts, or threads)
        const existingCats = await db.select({ id: forumCategories.id }).from(forumCategories).limit(1);
        if (existingCats.length === 0) {
          await db
            .insert(forumCategories)
            .values([
              {
                slug: 'general',
                name: 'General',
                description: 'Charlas abiertas, presentaciones de nuevos canales y dudas de la comunidad.',
                sortOrder: 1,
              },
              {
                slug: 'videos-edicion',
                name: 'Videos y Edición',
                description: 'Anotaciones, subtítulos comunitarios, montaje y formato largo.',
                sortOrder: 2,
              },
              {
                slug: 'hardware-retro',
                name: 'Hardware y Tecnología',
                description: 'Equipos clásicos, electrónica, código y reparaciones.',
                sortOrder: 3,
              },
              {
                slug: 'musica-audio',
                name: 'Música y Audio',
                description: 'Pistas compartidas, sintetizadores y grabaciones de perfil.',
                sortOrder: 4,
              },
              {
                slug: 'off-topic',
                name: 'Off-Topic',
                description: 'Conversaciones libres, memes e intereses variados.',
                sortOrder: 5,
              },
            ])
            .onConflictDoNothing();
        }
      } catch (error) {
        initPromise = null;
        console.error('Schema structure init failed:', error);
      }
    })();
  }
  await initPromise;
}

export async function awardUserPointsAndBadge(
  userId: number,
  deltaPoints: number,
  badgeCode?: keyof typeof BADGE_CATALOG,
): Promise<SafeUser | null> {
  try {
    const existing = await db
      .select({ points: users.points })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!existing[0]) return null;

    const nextPoints = Math.max(0, existing[0].points + deltaPoints);
    const rank = computeRankFromPoints(nextPoints);

    const updated = await db
      .update(users)
      .set({
        points: nextPoints,
        level: rank.level,
        rankTitle: rank.rankTitle,
      })
      .where(eq(users.id, userId))
      .returning(SAFE_USER_SELECT);

    if (badgeCode && BADGE_CATALOG[badgeCode]) {
      const def = BADGE_CATALOG[badgeCode];
      await db
        .insert(userBadges)
        .values({
          userId,
          badgeCode: def.code,
          badgeName: def.name,
          badgeDesc: def.desc,
        })
        .onConflictDoNothing();
    }

    if (rank.level >= 3) {
      const colDef = BADGE_CATALOG.colaborador_nv3;
      await db
        .insert(userBadges)
        .values({
          userId,
          badgeCode: colDef.code,
          badgeName: colDef.name,
          badgeDesc: colDef.desc,
        })
        .onConflictDoNothing();
    }

    return updated[0] ?? null;
  } catch (error) {
    console.error('awardUserPointsAndBadge error:', error);
    return null;
  }
}

export async function createUserAccount(params: {
  username: string;
  displayName: string;
  passwordHash: string;
  bio?: string;
  avatarColor?: string;
  countryCode?: string;
}): Promise<SafeUser> {
  try {
    const result = await db
      .insert(users)
      .values({
        username: params.username,
        displayName: params.displayName,
        passwordHash: params.passwordHash,
        bio: params.bio ?? '',
        avatarColor: params.avatarColor ?? '#16a34a',
        countryCode: params.countryCode ?? '',
      })
      .returning(SAFE_USER_SELECT);
    return result[0]!;
  } catch (error) {
    console.error('Failed to create user account:', error);
    throw new Error('No se pudo registrar la cuenta de usuario.', { cause: error });
  }
}

export async function updateUserPasswordHash(userId: number, passwordHash: string): Promise<void> {
  await db.update(users).set({ passwordHash }).where(eq(users.id, userId));
}

export async function findUserByUsernameWithPassword(username: string) {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.username, username))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in findUserByUsernameWithPassword:', error);
    throw new Error('Error al consultar la base de datos.', { cause: error });
  }
}

export async function findSafeUserById(userId: number): Promise<SafeUser | null> {
  try {
    const rows = await db
      .select(SAFE_USER_SELECT)
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in findSafeUserById:', error);
    throw new Error('Error al consultar el perfil de usuario.', { cause: error });
  }
}

export async function findSafeUserByUsername(username: string): Promise<SafeUser | null> {
  try {
    await ensureSeedData();
    const rows = await db
      .select(SAFE_USER_SELECT)
      .from(users)
      .where(eq(users.username, username))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in findSafeUserByUsername:', error);
    throw new Error('Error al consultar el canal.', { cause: error });
  }
}

export async function getAudioTrackSummary(audioId: number) {
  try {
    const rows = await db
      .select({
        id: videos.id,
        title: videos.title,
        videoUrl: videos.videoUrl,
        thumbnailUrl: videos.thumbnailUrl,
        durationSeconds: videos.durationSeconds,
        authorName: users.displayName,
      })
      .from(videos)
      .innerJoin(users, eq(videos.authorId, users.id))
      .where(and(eq(videos.id, audioId), eq(videos.contentType, 'audio')))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getAudioTrackSummary:', error);
    return null;
  }
}

export async function listAudioTracksForPicker() {
  try {
    await ensureSeedData();
    return await db
      .select({
        id: videos.id,
        title: videos.title,
        videoUrl: videos.videoUrl,
        thumbnailUrl: videos.thumbnailUrl,
        durationSeconds: videos.durationSeconds,
        authorName: users.displayName,
        authorUsername: users.username,
      })
      .from(videos)
      .innerJoin(users, eq(videos.authorId, users.id))
      .where(eq(videos.contentType, 'audio'))
      .orderBy(desc(videos.createdAt));
  } catch (error) {
    console.error('Database query failed in listAudioTracksForPicker:', error);
    throw new Error('Error al listar las pistas de audio.', { cause: error });
  }
}

export async function updateChannelCustomization(
  userId: number,
  updates: Partial<{
    displayName: string;
    bio: string;
    avatarUrl: string;
    bannerUrl: string;
    bgColor: string;
    surfaceColor: string;
    accentColor: string;
    textColor: string;
    borderColor: string;
    borderStyle: string;
    borderWidth: number;
    borderRadius: number;
    fontFamily: string;
    bgPattern: string;
    profileAudioId: number | null;
    profileAudioAutoplay: boolean;
    countryCode: string;
    hideOnlineStatus: boolean;
    allowPrivateChat: boolean;
  }>,
): Promise<SafeUser> {
  try {
    const result = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, userId))
      .returning(SAFE_USER_SELECT);
    return result[0]!;
  } catch (error) {
    console.error('Database update failed in updateChannelCustomization:', error);
    throw new Error('No se pudo guardar la personalización del canal.', { cause: error });
  }
}

export async function listAllChannels(): Promise<SafeUser[]> {
  try {
    await ensureSeedData();
    return await db
      .select(SAFE_USER_SELECT)
      .from(users)
      .orderBy(users.subscriberCount);
  } catch (error) {
    console.error('Database query failed in listAllChannels:', error);
    throw new Error('Error al listar los canales.', { cause: error });
  }
}

export async function listFeedVideos(filters?: {
  search?: string;
  category?: string;
  language?: string;
  tag?: string;
  authorId?: number;
  contentType?: ContentType | 'all';
  viewerUserId?: number;
  includeRejected?: boolean;
}): Promise<FeedVideoRecord[]> {
  try {
    await ensureSeedData();

    const conditions = [];

    if (!filters?.includeRejected) {
      conditions.push(ne(videos.moderationStatus, 'rejected'));
    }

    if (filters?.contentType && filters.contentType !== 'all') {
      conditions.push(eq(videos.contentType, filters.contentType));
    }

    if (filters?.category && filters.category !== 'Todas') {
      conditions.push(eq(videos.category, filters.category));
    }

    if (filters?.language && filters.language !== 'all') {
      if (filters.language === 'non-es') {
        conditions.push(ne(videos.language, 'es'));
      } else {
        conditions.push(eq(videos.language, filters.language));
      }
    }

    if (filters?.authorId) {
      conditions.push(eq(videos.authorId, filters.authorId));
    }

    if (filters?.search && filters.search.trim().length > 0) {
      const pattern = `%${filters.search.trim()}%`;
      conditions.push(
        or(
          ilike(videos.title, pattern),
          ilike(videos.description, pattern),
          ilike(users.displayName, pattern),
          ilike(users.username, pattern),
          sql`array_to_string(${videos.tags}, ',') ILIKE ${pattern}`,
        ),
      );
    }

    if (filters?.tag && filters.tag.trim().length > 0) {
      const cleanTag = filters.tag.trim().toLowerCase();
      conditions.push(sql`${cleanTag} = ANY(${videos.tags})`);
    }

    const baseQuery = db
      .select({
        id: videos.id,
        contentType: videos.contentType,
        title: videos.title,
        description: videos.description,
        category: videos.category,
        language: videos.language,
        tags: videos.tags,
        videoUrl: videos.videoUrl,
        thumbnailUrl: videos.thumbnailUrl,
        durationSeconds: videos.durationSeconds,
        views: videos.views,
        likesCount: videos.likesCount,
        dislikesCount: videos.dislikesCount,
        ratingSum: videos.ratingSum,
        ratingCount: videos.ratingCount,
        moderationStatus: videos.moderationStatus,
        approveVotes: videos.approveVotes,
        rejectVotes: videos.rejectVotes,
        createdAt: videos.createdAt,
        author: {
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          avatarColor: users.avatarColor,
          avatarUrl: users.avatarUrl,
          countryCode: users.countryCode,
          subscriberCount: users.subscriberCount,
          level: users.level,
          rankTitle: users.rankTitle,
        },
      })
      .from(videos)
      .innerJoin(users, eq(videos.authorId, users.id));

    const rows =
      conditions.length > 0
        ? await baseQuery.where(and(...conditions)).orderBy(desc(videos.createdAt))
        : await baseQuery.orderBy(desc(videos.createdAt));

    let userRatingMap = new Map<number, number>();
    let userModMap = new Map<number, number>();
    if (filters?.viewerUserId && rows.length > 0) {
      const postIds = rows.map((r) => r.id);
      const myRatings = await db
        .select({ postId: postRatings.postId, stars: postRatings.stars })
        .from(postRatings)
        .where(and(eq(postRatings.userId, filters.viewerUserId), inArray(postRatings.postId, postIds)));
      userRatingMap = new Map(myRatings.map((r) => [r.postId, r.stars]));

      const myModVotes = await db
        .select({ postId: moderationVotes.postId, vote: moderationVotes.vote })
        .from(moderationVotes)
        .where(
          and(eq(moderationVotes.userId, filters.viewerUserId), inArray(moderationVotes.postId, postIds)),
        );
      userModMap = new Map(myModVotes.map((m) => [m.postId, m.vote]));
    }

    return rows.map((row) => ({
      ...row,
      contentType: (row.contentType as ContentType) || 'video',
      userRating: userRatingMap.get(row.id) ?? 0,
      userModerationVote: userModMap.get(row.id) ?? 0,
    }));
  } catch (error) {
    console.error('Database query failed in listFeedVideos:', error);
    throw new Error('Error al cargar las publicaciones.', { cause: error });
  }
}

export async function getVideoDetailById(videoId: number, viewerUserId?: number) {
  try {
    await ensureSeedData();

    const rows = await db
      .select({
        id: videos.id,
        contentType: videos.contentType,
        title: videos.title,
        description: videos.description,
        category: videos.category,
        language: videos.language,
        tags: videos.tags,
        videoUrl: videos.videoUrl,
        thumbnailUrl: videos.thumbnailUrl,
        durationSeconds: videos.durationSeconds,
        views: videos.views,
        likesCount: videos.likesCount,
        dislikesCount: videos.dislikesCount,
        ratingSum: videos.ratingSum,
        ratingCount: videos.ratingCount,
        moderationStatus: videos.moderationStatus,
        approveVotes: videos.approveVotes,
        rejectVotes: videos.rejectVotes,
        createdAt: videos.createdAt,
        author: {
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          bio: users.bio,
          avatarColor: users.avatarColor,
          avatarUrl: users.avatarUrl,
          countryCode: users.countryCode,
          subscriberCount: users.subscriberCount,
          level: users.level,
          rankTitle: users.rankTitle,
        },
      })
      .from(videos)
      .innerJoin(users, eq(videos.authorId, users.id))
      .where(eq(videos.id, videoId))
      .limit(1);

    const video = rows[0];
    if (!video) return null;

    const videoComments = await db
      .select({
        id: comments.id,
        body: comments.body,
        imageUrl: comments.imageUrl,
        ratingSum: comments.ratingSum,
        ratingCount: comments.ratingCount,
        createdAt: comments.createdAt,
        author: {
          id: users.id,
          username: users.username,
          displayName: users.displayName,
          avatarColor: users.avatarColor,
          avatarUrl: users.avatarUrl,
          countryCode: users.countryCode,
          level: users.level,
          rankTitle: users.rankTitle,
        },
      })
      .from(comments)
      .innerJoin(users, eq(comments.authorId, users.id))
      .where(eq(comments.videoId, videoId))
      .orderBy(desc(comments.createdAt));

    let userVote = 0;
    let userRating = 0;
    let userModerationVote = 0;
    let isSubscribed = false;
    let commentRatingMap = new Map<number, number>();

    if (viewerUserId) {
      const voteRows = await db
        .select({ vote: videoVotes.vote })
        .from(videoVotes)
        .where(and(eq(videoVotes.userId, viewerUserId), eq(videoVotes.videoId, videoId)))
        .limit(1);
      userVote = voteRows[0]?.vote ?? 0;

      const ratingRows = await db
        .select({ stars: postRatings.stars })
        .from(postRatings)
        .where(and(eq(postRatings.userId, viewerUserId), eq(postRatings.postId, videoId)))
        .limit(1);
      userRating = ratingRows[0]?.stars ?? 0;

      const modRows = await db
        .select({ vote: moderationVotes.vote })
        .from(moderationVotes)
        .where(and(eq(moderationVotes.userId, viewerUserId), eq(moderationVotes.postId, videoId)))
        .limit(1);
      userModerationVote = modRows[0]?.vote ?? 0;

      const subRows = await db
        .select({ id: subscriptions.id })
        .from(subscriptions)
        .where(
          and(
            eq(subscriptions.subscriberId, viewerUserId),
            eq(subscriptions.channelId, video.author.id),
          ),
        )
        .limit(1);
      isSubscribed = subRows.length > 0;

      if (videoComments.length > 0) {
        const cIds = videoComments.map((c) => c.id);
        const cRatings = await db
          .select({ commentId: commentRatings.commentId, stars: commentRatings.stars })
          .from(commentRatings)
          .where(and(eq(commentRatings.userId, viewerUserId), inArray(commentRatings.commentId, cIds)));
        commentRatingMap = new Map(cRatings.map((r) => [r.commentId, r.stars]));
      }
    }

    const annotations = await listAnnotationsForVideo(videoId);
    const subtitles = await listSubtitlesForVideo(videoId);

    return {
      video: {
        ...video,
        contentType: (video.contentType as ContentType) || 'video',
        userRating,
        userModerationVote,
      },
      comments: videoComments.map((c) => ({
        ...c,
        userRating: commentRatingMap.get(c.id) ?? 0,
      })),
      annotations,
      subtitles,
      userVote,
      userRating,
      userModerationVote,
      isSubscribed,
    };
  } catch (error) {
    console.error('Database query failed in getVideoDetailById:', error);
    throw new Error('Error al cargar el detalle de la publicación.', { cause: error });
  }
}

export async function createVideoRecord(params: {
  authorId: number;
  contentType: ContentType;
  title: string;
  description: string;
  category: string;
  language?: string;
  tags: string[];
  videoUrl: string;
  thumbnailUrl: string;
  durationSeconds: number;
}) {
  try {
    const result = await db
      .insert(videos)
      .values({
        authorId: params.authorId,
        contentType: params.contentType,
        title: params.title,
        description: params.description,
        category: params.category,
        language: params.language ?? 'es',
        tags: params.tags,
        videoUrl: params.videoUrl,
        thumbnailUrl: params.thumbnailUrl,
        durationSeconds: params.durationSeconds,
      })
      .returning();
    await awardUserPointsAndBadge(params.authorId, 25, 'primer_aporte');
    return result[0]!;
  } catch (error) {
    console.error('Database insert failed in createVideoRecord:', error);
    throw new Error('No se pudo guardar la publicación en la base de datos.', { cause: error });
  }
}

export async function deleteVideoByAuthor(videoId: number, authorId: number): Promise<boolean> {
  try {
    const deleted = await db
      .delete(videos)
      .where(and(eq(videos.id, videoId), eq(videos.authorId, authorId)))
      .returning({ id: videos.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database delete failed in deleteVideoByAuthor:', error);
    throw new Error('No se pudo eliminar la publicación.', { cause: error });
  }
}

export async function incrementVideoViews(videoId: number): Promise<number | null> {
  try {
    const updated = await db
      .update(videos)
      .set({ views: sql`${videos.views} + 1` })
      .where(eq(videos.id, videoId))
      .returning({ views: videos.views });
    return updated[0]?.views ?? null;
  } catch (error) {
    console.error('Database update failed in incrementVideoViews:', error);
    throw new Error('No se pudo actualizar el contador de vistas.', { cause: error });
  }
}

export async function toggleVideoVote(userId: number, videoId: number, voteValue: 1 | -1) {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(videoVotes)
        .where(and(eq(videoVotes.userId, userId), eq(videoVotes.videoId, videoId)))
        .limit(1);

      let nextUserVote = 0;

      if (!existing[0]) {
        await tx.insert(videoVotes).values({ userId, videoId, vote: voteValue });
        nextUserVote = voteValue;
        await tx
          .update(videos)
          .set(
            voteValue === 1
              ? { likesCount: sql`${videos.likesCount} + 1` }
              : { dislikesCount: sql`${videos.dislikesCount} + 1` },
          )
          .where(eq(videos.id, videoId));
      } else if (existing[0].vote === voteValue) {
        await tx.delete(videoVotes).where(eq(videoVotes.id, existing[0].id));
        nextUserVote = 0;
        await tx
          .update(videos)
          .set(
            voteValue === 1
              ? { likesCount: sql`GREATEST(0, ${videos.likesCount} - 1)` }
              : { dislikesCount: sql`GREATEST(0, ${videos.dislikesCount} - 1)` },
          )
          .where(eq(videos.id, videoId));
      } else {
        await tx
          .update(videoVotes)
          .set({ vote: voteValue })
          .where(eq(videoVotes.id, existing[0].id));
        nextUserVote = voteValue;
        await tx
          .update(videos)
          .set(
            voteValue === 1
              ? {
                  likesCount: sql`${videos.likesCount} + 1`,
                  dislikesCount: sql`GREATEST(0, ${videos.dislikesCount} - 1)`,
                }
              : {
                  dislikesCount: sql`${videos.dislikesCount} + 1`,
                  likesCount: sql`GREATEST(0, ${videos.likesCount} - 1)`,
                },
          )
          .where(eq(videos.id, videoId));
      }

      const counts = await tx
        .select({
          likesCount: videos.likesCount,
          dislikesCount: videos.dislikesCount,
        })
        .from(videos)
        .where(eq(videos.id, videoId))
        .limit(1);

      return {
        userVote: nextUserVote,
        likesCount: counts[0]?.likesCount ?? 0,
        dislikesCount: counts[0]?.dislikesCount ?? 0,
      };
    });
  } catch (error) {
    console.error('Database transaction failed in toggleVideoVote:', error);
    throw new Error('No se pudo registrar tu valoración.', { cause: error });
  }
}

export async function ratePostStars(userId: number, postId: number, stars: number) {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(postRatings)
        .where(and(eq(postRatings.userId, userId), eq(postRatings.postId, postId)))
        .limit(1);

      if (!existing[0]) {
        await tx.insert(postRatings).values({ userId, postId, stars });
        await tx
          .update(videos)
          .set({
            ratingSum: sql`${videos.ratingSum} + ${stars}`,
            ratingCount: sql`${videos.ratingCount} + 1`,
          })
          .where(eq(videos.id, postId));
      } else {
        const delta = stars - existing[0].stars;
        await tx
          .update(postRatings)
          .set({ stars })
          .where(eq(postRatings.id, existing[0].id));
        if (delta !== 0) {
          await tx
            .update(videos)
            .set({
              ratingSum: sql`GREATEST(0, ${videos.ratingSum} + ${delta})`,
            })
            .where(eq(videos.id, postId));
        }
      }

      const row = await tx
        .select({
          authorId: videos.authorId,
          title: videos.title,
          ratingSum: videos.ratingSum,
          ratingCount: videos.ratingCount,
        })
        .from(videos)
        .where(eq(videos.id, postId))
        .limit(1);

      return {
        postId,
        authorId: row[0]?.authorId ?? 0,
        title: row[0]?.title ?? '',
        ratingSum: row[0]?.ratingSum ?? 0,
        ratingCount: row[0]?.ratingCount ?? 0,
        userRating: stars,
      };
    });
  } catch (error) {
    console.error('Database transaction failed in ratePostStars:', error);
    throw new Error('No se pudo guardar la calificación de estrellas.', { cause: error });
  }
}

export async function rateCommentStars(userId: number, commentId: number, stars: number) {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(commentRatings)
        .where(and(eq(commentRatings.userId, userId), eq(commentRatings.commentId, commentId)))
        .limit(1);

      if (!existing[0]) {
        await tx.insert(commentRatings).values({ userId, commentId, stars });
        await tx
          .update(comments)
          .set({
            ratingSum: sql`${comments.ratingSum} + ${stars}`,
            ratingCount: sql`${comments.ratingCount} + 1`,
          })
          .where(eq(comments.id, commentId));
      } else {
        const delta = stars - existing[0].stars;
        await tx
          .update(commentRatings)
          .set({ stars })
          .where(eq(commentRatings.id, existing[0].id));
        if (delta !== 0) {
          await tx
            .update(comments)
            .set({
              ratingSum: sql`GREATEST(0, ${comments.ratingSum} + ${delta})`,
            })
            .where(eq(comments.id, commentId));
        }
      }

      const row = await tx
        .select({
          videoId: comments.videoId,
          authorId: comments.authorId,
          ratingSum: comments.ratingSum,
          ratingCount: comments.ratingCount,
        })
        .from(comments)
        .where(eq(comments.id, commentId))
        .limit(1);

      return {
        commentId,
        postId: row[0]?.videoId ?? 0,
        authorId: row[0]?.authorId ?? 0,
        ratingSum: row[0]?.ratingSum ?? 0,
        ratingCount: row[0]?.ratingCount ?? 0,
        userRating: stars,
      };
    });
  } catch (error) {
    console.error('Database transaction failed in rateCommentStars:', error);
    throw new Error('No se pudo calificar el comentario.', { cause: error });
  }
}

export async function toggleChannelSubscription(subscriberId: number, channelId: number) {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(subscriptions)
        .where(
          and(
            eq(subscriptions.subscriberId, subscriberId),
            eq(subscriptions.channelId, channelId),
          ),
        )
        .limit(1);

      let isSubscribed = false;

      if (existing[0]) {
        await tx.delete(subscriptions).where(eq(subscriptions.id, existing[0].id));
        await tx
          .update(users)
          .set({ subscriberCount: sql`GREATEST(0, ${users.subscriberCount} - 1)` })
          .where(eq(users.id, channelId));
        isSubscribed = false;
      } else {
        await tx.insert(subscriptions).values({ subscriberId, channelId });
        await tx
          .update(users)
          .set({ subscriberCount: sql`${users.subscriberCount} + 1` })
          .where(eq(users.id, channelId));
        isSubscribed = true;
      }

      const channelRow = await tx
        .select({ subscriberCount: users.subscriberCount })
        .from(users)
        .where(eq(users.id, channelId))
        .limit(1);

      return {
        isSubscribed,
        subscriberCount: channelRow[0]?.subscriberCount ?? 0,
      };
    });
  } catch (error) {
    console.error('Database transaction failed in toggleChannelSubscription:', error);
    throw new Error('No se pudo actualizar la suscripción.', { cause: error });
  }
}

export async function addCommentToVideo(
  videoId: number,
  authorId: number,
  body: string,
  imageUrl?: string | null,
) {
  try {
    const inserted = await db
      .insert(comments)
      .values({
        videoId,
        authorId,
        body,
        imageUrl: imageUrl ?? null,
      })
      .returning();

    await awardUserPointsAndBadge(authorId, 5);
    const author = await findSafeUserById(authorId);
    return {
      id: inserted[0]!.id,
      videoId: inserted[0]!.videoId,
      body: inserted[0]!.body,
      imageUrl: inserted[0]!.imageUrl,
      ratingSum: inserted[0]!.ratingSum,
      ratingCount: inserted[0]!.ratingCount,
      userRating: 0,
      createdAt: inserted[0]!.createdAt,
      author: {
        id: author!.id,
        username: author!.username,
        displayName: author!.displayName,
        avatarColor: author!.avatarColor,
        avatarUrl: author!.avatarUrl,
        countryCode: author!.countryCode,
        level: author!.level,
        rankTitle: author!.rankTitle,
      },
    };
  } catch (error) {
    console.error('Database insert failed in addCommentToVideo:', error);
    throw new Error('No se pudo publicar el comentario.', { cause: error });
  }
}

export async function listAnnotationsForVideo(videoId: number) {
  const rows = await db
    .select({
      id: videoAnnotations.id,
      videoId: videoAnnotations.videoId,
      authorId: videoAnnotations.authorId,
      authorName: users.displayName,
      text: videoAnnotations.text,
      style: videoAnnotations.style,
      bgColor: videoAnnotations.bgColor,
      textColor: videoAnnotations.textColor,
      xPct: videoAnnotations.xPct,
      yPct: videoAnnotations.yPct,
      startSec: videoAnnotations.startSec,
      endSec: videoAnnotations.endSec,
      linkVideoId: videoAnnotations.linkVideoId,
      createdAt: videoAnnotations.createdAt,
    })
    .from(videoAnnotations)
    .innerJoin(users, eq(videoAnnotations.authorId, users.id))
    .where(eq(videoAnnotations.videoId, videoId))
    .orderBy(asc(videoAnnotations.startSec), asc(videoAnnotations.id));

  return rows;
}

export async function createVideoAnnotation(params: {
  videoId: number;
  authorId: number;
  text: string;
  style: string;
  bgColor: string;
  textColor: string;
  xPct: number;
  yPct: number;
  startSec: number;
  endSec: number;
  linkVideoId: number | null;
}) {
  const inserted = await db.insert(videoAnnotations).values(params).returning();
  const row = inserted[0]!;
  await awardUserPointsAndBadge(params.authorId, 5, 'subtitulador');
  const author = await findSafeUserById(params.authorId);
  return {
    ...row,
    authorName: author?.displayName || 'Creador',
  };
}

export async function updateVideoAnnotation(
  annotationId: number,
  requesterUserId: number,
  updates: Partial<{
    text: string;
    style: string;
    bgColor: string;
    textColor: string;
    xPct: number;
    yPct: number;
    startSec: number;
    endSec: number;
    linkVideoId: number | null;
  }>,
) {
  const existing = await db
    .select({
      annotation: videoAnnotations,
      videoAuthorId: videos.authorId,
    })
    .from(videoAnnotations)
    .innerJoin(videos, eq(videoAnnotations.videoId, videos.id))
    .where(eq(videoAnnotations.id, annotationId))
    .limit(1);

  const match = existing[0];
  if (!match) return { status: 'not_found' as const };
  if (
    match.annotation.authorId !== requesterUserId &&
    match.videoAuthorId !== requesterUserId
  ) {
    return { status: 'forbidden' as const };
  }

  const updated = await db
    .update(videoAnnotations)
    .set(updates)
    .where(eq(videoAnnotations.id, annotationId))
    .returning();

  const author = await findSafeUserById(match.annotation.authorId);
  return {
    status: 'ok' as const,
    annotation: {
      ...updated[0]!,
      authorName: author?.displayName || 'Creador',
    },
  };
}

export async function deleteVideoAnnotation(annotationId: number, requesterUserId: number) {
  const existing = await db
    .select({
      id: videoAnnotations.id,
      videoId: videoAnnotations.videoId,
      authorId: videoAnnotations.authorId,
      videoAuthorId: videos.authorId,
    })
    .from(videoAnnotations)
    .innerJoin(videos, eq(videoAnnotations.videoId, videos.id))
    .where(eq(videoAnnotations.id, annotationId))
    .limit(1);

  const match = existing[0];
  if (!match) return { status: 'not_found' as const };
  if (match.authorId !== requesterUserId && match.videoAuthorId !== requesterUserId) {
    return { status: 'forbidden' as const };
  }

  await db.delete(videoAnnotations).where(eq(videoAnnotations.id, annotationId));
  return { status: 'ok' as const, videoId: match.videoId };
}

export interface SubtitleCueRecord {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}

export async function listSubtitlesForVideo(videoId: number) {
  const rows = await db
    .select()
    .from(videoSubtitles)
    .where(eq(videoSubtitles.videoId, videoId))
    .orderBy(asc(videoSubtitles.id));

  if (rows.length === 0) return [];

  const userIds = Array.from(
    new Set(rows.flatMap((r) => [r.createdByUserId, r.lastEditedByUserId])),
  );
  const userRows = await db
    .select({ id: users.id, displayName: users.displayName })
    .from(users)
    .where(inArray(users.id, userIds));
  const nameMap = new Map(userRows.map((u) => [u.id, u.displayName]));

  return rows.map((r) => {
    let parsedCues: SubtitleCueRecord[] = [];
    try {
      const raw = JSON.parse(r.cuesJson);
      if (Array.isArray(raw)) {
        parsedCues = raw;
      }
    } catch {
      parsedCues = [];
    }

    return {
      id: r.id,
      videoId: r.videoId,
      langCode: r.langCode,
      langLabel: r.langLabel,
      createdByUserId: r.createdByUserId,
      lastEditedByUserId: r.lastEditedByUserId,
      createdByName: nameMap.get(r.createdByUserId) || 'Comunidad',
      lastEditedByName: nameMap.get(r.lastEditedByUserId) || 'Comunidad',
      cues: parsedCues.sort((a, b) => a.startSec - b.startSec),
      updatedAt: r.updatedAt,
    };
  });
}

export async function upsertCommunitySubtitles(params: {
  videoId: number;
  langCode: string;
  langLabel: string;
  editorUserId: number;
  cues: SubtitleCueRecord[];
}) {
  const existing = await db
    .select({ id: videoSubtitles.id })
    .from(videoSubtitles)
    .where(
      and(
        eq(videoSubtitles.videoId, params.videoId),
        eq(videoSubtitles.langCode, params.langCode),
      ),
    )
    .limit(1);

  const sortedCues = [...params.cues].sort((a, b) => a.startSec - b.startSec);
  const cuesJson = JSON.stringify(sortedCues);

  if (existing[0]) {
    await db
      .update(videoSubtitles)
      .set({
        langLabel: params.langLabel,
        lastEditedByUserId: params.editorUserId,
        cuesJson,
        updatedAt: new Date(),
      })
      .where(eq(videoSubtitles.id, existing[0].id));
  } else {
    await db.insert(videoSubtitles).values({
      videoId: params.videoId,
      langCode: params.langCode,
      langLabel: params.langLabel,
      createdByUserId: params.editorUserId,
      lastEditedByUserId: params.editorUserId,
      cuesJson,
    });
  }

  await awardUserPointsAndBadge(params.editorUserId, 8, 'subtitulador');
  return listSubtitlesForVideo(params.videoId);
}

export async function deleteSubtitleTrack(subtitleId: number, requesterUserId: number) {
  const existing = await db
    .select({
      id: videoSubtitles.id,
      videoId: videoSubtitles.videoId,
      createdByUserId: videoSubtitles.createdByUserId,
      videoAuthorId: videos.authorId,
    })
    .from(videoSubtitles)
    .innerJoin(videos, eq(videoSubtitles.videoId, videos.id))
    .where(eq(videoSubtitles.id, subtitleId))
    .limit(1);

  const match = existing[0];
  if (!match) return { status: 'not_found' as const };
  if (match.createdByUserId !== requesterUserId && match.videoAuthorId !== requesterUserId) {
    return { status: 'forbidden' as const };
  }

  await db.delete(videoSubtitles).where(eq(videoSubtitles.id, subtitleId));
  return { status: 'ok' as const, videoId: match.videoId };
}

export async function verifyPostExists(postId: number): Promise<boolean> {
  const rows = await db
    .select({ id: videos.id })
    .from(videos)
    .where(eq(videos.id, postId))
    .limit(1);
  return rows.length > 0;
}

export async function getPostMetaForNotification(postId: number) {
  const rows = await db
    .select({
      id: videos.id,
      authorId: videos.authorId,
      title: videos.title,
      contentType: videos.contentType,
    })
    .from(videos)
    .where(eq(videos.id, postId))
    .limit(1);
  return rows[0] ?? null;
}

export async function createChannelBulletin(params: {
  authorId: number;
  subject: string;
  body: string;
  attachedVideoId: number | null;
}) {
  const author = await findSafeUserById(params.authorId);
  const recipientCount = author?.subscriberCount ?? 0;

  const inserted = await db
    .insert(channelBulletins)
    .values({
      authorId: params.authorId,
      subject: params.subject,
      body: params.body,
      attachedVideoId: params.attachedVideoId,
      recipientCount,
    })
    .returning();

  await awardUserPointsAndBadge(params.authorId, 10);

  const created = inserted[0]!;
  let attachedMeta: { title: string; thumbnailUrl: string; contentType: string } | null = null;
  if (created.attachedVideoId) {
    const vRows = await db
      .select({
        title: videos.title,
        thumbnailUrl: videos.thumbnailUrl,
        contentType: videos.contentType,
      })
      .from(videos)
      .where(eq(videos.id, created.attachedVideoId))
      .limit(1);
    attachedMeta = vRows[0] ?? null;
  }

  return {
    id: created.id,
    authorId: created.authorId,
    subject: created.subject,
    body: created.body,
    attachedVideoId: created.attachedVideoId,
    attachedVideoTitle: attachedMeta?.title ?? null,
    attachedVideoThumb: attachedMeta?.thumbnailUrl ?? null,
    attachedVideoType: (attachedMeta?.contentType as ContentType) ?? null,
    recipientCount: created.recipientCount,
    createdAt: created.createdAt,
    isSubscribed: false,
    author: {
      id: author!.id,
      username: author!.username,
      displayName: author!.displayName,
      avatarColor: author!.avatarColor,
      avatarUrl: author!.avatarUrl,
      countryCode: author!.countryCode,
    },
  };
}

export async function listBulletinsFeed(viewerUserId?: number, onlyAuthorId?: number) {
  await ensureSeedData();

  const baseQuery = db
    .select({
      id: channelBulletins.id,
      authorId: channelBulletins.authorId,
      subject: channelBulletins.subject,
      body: channelBulletins.body,
      attachedVideoId: channelBulletins.attachedVideoId,
      recipientCount: channelBulletins.recipientCount,
      createdAt: channelBulletins.createdAt,
      author: {
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarColor: users.avatarColor,
        avatarUrl: users.avatarUrl,
        countryCode: users.countryCode,
      },
    })
    .from(channelBulletins)
    .innerJoin(users, eq(channelBulletins.authorId, users.id));

  const rows = onlyAuthorId
    ? await baseQuery.where(eq(channelBulletins.authorId, onlyAuthorId)).orderBy(desc(channelBulletins.createdAt))
    : await baseQuery.orderBy(desc(channelBulletins.createdAt)).limit(60);

  const attachedIds = Array.from(
    new Set(rows.map((r) => r.attachedVideoId).filter((id): id is number => id !== null)),
  );
  let attachedMap = new Map<number, { title: string; thumbnailUrl: string; contentType: string }>();
  if (attachedIds.length > 0) {
    const vRows = await db
      .select({
        id: videos.id,
        title: videos.title,
        thumbnailUrl: videos.thumbnailUrl,
        contentType: videos.contentType,
      })
      .from(videos)
      .where(inArray(videos.id, attachedIds));
    attachedMap = new Map(vRows.map((v) => [v.id, v]));
  }

  let subscribedChannelIds = new Set<number>();
  if (viewerUserId) {
    const subRows = await db
      .select({ channelId: subscriptions.channelId })
      .from(subscriptions)
      .where(eq(subscriptions.subscriberId, viewerUserId));
    subscribedChannelIds = new Set(subRows.map((s) => s.channelId));
  }

  const enriched = rows.map((r) => {
    const attached = r.attachedVideoId ? attachedMap.get(r.attachedVideoId) : undefined;
    return {
      ...r,
      attachedVideoTitle: attached?.title ?? null,
      attachedVideoThumb: attached?.thumbnailUrl ?? null,
      attachedVideoType: (attached?.contentType as ContentType) ?? null,
      isSubscribed: subscribedChannelIds.has(r.authorId),
    };
  });

  return {
    allRecent: enriched,
    inbox: viewerUserId ? enriched.filter((b) => subscribedChannelIds.has(b.authorId)) : [],
    sent: viewerUserId ? enriched.filter((b) => b.authorId === viewerUserId) : [],
  };
}

export async function deleteChannelBulletin(bulletinId: number, authorId: number): Promise<boolean> {
  const deleted = await db
    .delete(channelBulletins)
    .where(and(eq(channelBulletins.id, bulletinId), eq(channelBulletins.authorId, authorId)))
    .returning({ id: channelBulletins.id });
  return deleted.length > 0;
}

export async function listMonthlyBestVideos(options?: {
  contentType?: ContentType | 'all';
  limit?: number;
  viewerUserId?: number;
}) {
  await ensureSeedData();
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const conditions = [
    ne(videos.moderationStatus, 'rejected'),
    sql`${videos.createdAt} >= ${thirtyDaysAgo}`,
  ];

  if (options?.contentType && options.contentType !== 'all') {
    conditions.push(eq(videos.contentType, options.contentType));
  }

  const rows = await db
    .select({
      id: videos.id,
      contentType: videos.contentType,
      title: videos.title,
      description: videos.description,
      category: videos.category,
      language: videos.language,
      tags: videos.tags,
      videoUrl: videos.videoUrl,
      thumbnailUrl: videos.thumbnailUrl,
      durationSeconds: videos.durationSeconds,
      views: videos.views,
      likesCount: videos.likesCount,
      dislikesCount: videos.dislikesCount,
      ratingSum: videos.ratingSum,
      ratingCount: videos.ratingCount,
      moderationStatus: videos.moderationStatus,
      approveVotes: videos.approveVotes,
      rejectVotes: videos.rejectVotes,
      createdAt: videos.createdAt,
      author: {
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarColor: users.avatarColor,
        avatarUrl: users.avatarUrl,
        countryCode: users.countryCode,
        subscriberCount: users.subscriberCount,
        level: users.level,
        rankTitle: users.rankTitle,
      },
    })
    .from(videos)
    .innerJoin(users, eq(videos.authorId, users.id))
    .where(and(...conditions))
    .limit(120);

  const scored = rows
    .map((row) => {
      const avgStars = row.ratingCount > 0 ? row.ratingSum / row.ratingCount : 0;
      const monthlyScore = Math.round(
        avgStars * 45 +
          row.ratingCount * 16 +
          row.views * 1.5 +
          row.likesCount * 8 -
          row.dislikesCount * 3 +
          row.approveVotes * 5,
      );
      return {
        ...row,
        contentType: (row.contentType as ContentType) || 'video',
        avgStars: Number(avgStars.toFixed(2)),
        monthlyScore,
      };
    })
    .sort((a, b) => {
      if (b.monthlyScore !== a.monthlyScore) return b.monthlyScore - a.monthlyScore;
      return b.views - a.views;
    })
    .slice(0, options?.limit ?? 25);

  return scored.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}

