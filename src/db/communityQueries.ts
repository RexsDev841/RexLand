import crypto from 'node:crypto';
import { and, asc, desc, eq, ilike, inArray, ne, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  forumCategories,
  forumReplies,
  forumThreads,
  globalChatMessages,
  groupMembers,
  groupPosts,
  groups,
  moderationVotes,
  privateMessages,
  userBadges,
  userReports,
  users,
  videos,
} from './schema.ts';
import { awardUserPointsAndBadge, ensureSeedData } from './queries.ts';

// 1. Ranks, Points & Badges
export async function listUserBadges(userId: number) {
  return db
    .select()
    .from(userBadges)
    .where(eq(userBadges.userId, userId))
    .orderBy(desc(userBadges.awardedAt));
}

export async function listLeaderboardUsers(limit = 30) {
  await ensureSeedData();
  const topUsers = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
      avatarUrl: users.avatarUrl,
      countryCode: users.countryCode,
      points: users.points,
      level: users.level,
      rankTitle: users.rankTitle,
      subscriberCount: users.subscriberCount,
    })
    .from(users)
    .orderBy(desc(users.points), desc(users.subscriberCount), asc(users.id))
    .limit(limit);

  if (topUsers.length === 0) return [];
  const ids = topUsers.map((u) => u.id);

  const postStats = await db
    .select({
      authorId: videos.authorId,
      postCount: sql<number>`count(*)::int`,
      ratingSum: sql<number>`coalesce(sum(${videos.ratingSum}), 0)::int`,
      ratingCount: sql<number>`coalesce(sum(${videos.ratingCount}), 0)::int`,
    })
    .from(videos)
    .where(and(inArray(videos.authorId, ids), ne(videos.moderationStatus, 'rejected')))
    .groupBy(videos.authorId);

  const badgeStats = await db
    .select({
      userId: userBadges.userId,
      badgesCount: sql<number>`count(*)::int`,
    })
    .from(userBadges)
    .where(inArray(userBadges.userId, ids))
    .groupBy(userBadges.userId);

  const postMap = new Map(postStats.map((p) => [p.authorId, p]));
  const badgeMap = new Map(badgeStats.map((b) => [b.userId, b.badgesCount]));

  return topUsers.map((u, idx) => {
    const ps = postMap.get(u.id);
    const avgStars =
      ps && ps.ratingCount > 0 ? Number((ps.ratingSum / ps.ratingCount).toFixed(2)) : 0;
    return {
      rank: idx + 1,
      ...u,
      postCount: ps?.postCount ?? 0,
      avgStars,
      badgesCount: badgeMap.get(u.id) ?? 0,
    };
  });
}

// 2. Community Moderation (Vote to Approve or Reject New Content)
export async function listModerationQueue(
  statusFilter: 'all' | 'pending' | 'approved' | 'rejected' = 'pending',
  viewerUserId?: number,
) {
  await ensureSeedData();
  const base = db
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
    statusFilter === 'all'
      ? await base.orderBy(desc(videos.createdAt)).limit(60)
      : await base
          .where(eq(videos.moderationStatus, statusFilter))
          .orderBy(desc(videos.createdAt))
          .limit(60);

  let myVotes = new Map<number, number>();
  if (viewerUserId && rows.length > 0) {
    const postIds = rows.map((r) => r.id);
    const voteRows = await db
      .select({ postId: moderationVotes.postId, vote: moderationVotes.vote })
      .from(moderationVotes)
      .where(and(eq(moderationVotes.userId, viewerUserId), inArray(moderationVotes.postId, postIds)));
    myVotes = new Map(voteRows.map((v) => [v.postId, v.vote]));
  }

  return rows.map((r) => ({
    ...r,
    userModerationVote: myVotes.get(r.id) ?? 0,
  }));
}

export async function castModerationVote(userId: number, postId: number, vote: 1 | -1) {
  const postRows = await db
    .select({
      id: videos.id,
      authorId: videos.authorId,
      title: videos.title,
      moderationStatus: videos.moderationStatus,
    })
    .from(videos)
    .where(eq(videos.id, postId))
    .limit(1);

  const post = postRows[0];
  if (!post) return { status: 'not_found' as const };
  if (post.authorId === userId) {
    return { status: 'self_vote' as const };
  }

  const prevStatus = post.moderationStatus;

  const result = await db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(moderationVotes)
      .where(and(eq(moderationVotes.postId, postId), eq(moderationVotes.userId, userId)))
      .limit(1);

    let firstTimeVoting = false;
    if (!existing[0]) {
      firstTimeVoting = true;
      await tx.insert(moderationVotes).values({ postId, userId, vote });
    } else if (existing[0].vote !== vote) {
      await tx
        .update(moderationVotes)
        .set({ vote })
        .where(eq(moderationVotes.id, existing[0].id));
    }

    const allVotes = await tx
      .select({ vote: moderationVotes.vote })
      .from(moderationVotes)
      .where(eq(moderationVotes.postId, postId));

    const approveVotes = allVotes.filter((v) => v.vote === 1).length;
    const rejectVotes = allVotes.filter((v) => v.vote === -1).length;

    let nextStatus = 'pending';
    if (approveVotes >= 2 && approveVotes > rejectVotes) {
      nextStatus = 'approved';
    } else if (rejectVotes >= 2 && rejectVotes > approveVotes) {
      nextStatus = 'rejected';
    }

    await tx
      .update(videos)
      .set({
        approveVotes,
        rejectVotes,
        moderationStatus: nextStatus,
      })
      .where(eq(videos.id, postId));

    return {
      firstTimeVoting,
      approveVotes,
      rejectVotes,
      moderationStatus: nextStatus,
      userModerationVote: vote,
    };
  });

  if (result.firstTimeVoting) {
    const totalModCount = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(moderationVotes)
      .where(eq(moderationVotes.userId, userId));
    const unlockGuardian = (totalModCount[0]?.c ?? 0) >= 3 ? 'guardian' : undefined;
    await awardUserPointsAndBadge(userId, 5, unlockGuardian);
  }

  if (prevStatus !== 'approved' && result.moderationStatus === 'approved') {
    await awardUserPointsAndBadge(post.authorId, 20);
  }

  return {
    status: 'ok' as const,
    postId,
    authorId: post.authorId,
    title: post.title,
    prevStatus,
    ...result,
  };
}

// 3. Forum (Categories, Threads, Replies)
export async function listForumCategories() {
  await ensureSeedData();
  const cats = await db
    .select()
    .from(forumCategories)
    .orderBy(asc(forumCategories.sortOrder), asc(forumCategories.id));

  const counts = await db
    .select({
      categoryId: forumThreads.categoryId,
      threadCount: sql<number>`count(*)::int`,
    })
    .from(forumThreads)
    .groupBy(forumThreads.categoryId);

  const countMap = new Map(counts.map((c) => [c.categoryId, c.threadCount]));
  return cats.map((c) => ({
    ...c,
    threadCount: countMap.get(c.id) ?? 0,
  }));
}

export async function createForumCategory(params: { name: string; description: string }) {
  const slugBase = params.name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  const slug = `${slugBase || 'categoria'}-${Date.now().toString().slice(-4)}`;

  const inserted = await db
    .insert(forumCategories)
    .values({
      slug,
      name: params.name,
      description: params.description,
      sortOrder: 99,
    })
    .returning();
  return { ...inserted[0]!, threadCount: 0 };
}

export async function listForumThreads(categoryId?: number, search?: string) {
  await ensureSeedData();
  const conditions = [];
  if (categoryId && categoryId > 0) {
    conditions.push(eq(forumThreads.categoryId, categoryId));
  }
  if (search && search.trim().length > 0) {
    const p = `%${search.trim()}%`;
    conditions.push(or(ilike(forumThreads.title, p), ilike(forumThreads.body, p)));
  }

  const base = db
    .select({
      id: forumThreads.id,
      categoryId: forumThreads.categoryId,
      categoryName: forumCategories.name,
      categorySlug: forumCategories.slug,
      authorId: forumThreads.authorId,
      title: forumThreads.title,
      body: forumThreads.body,
      imageUrl: forumThreads.imageUrl,
      isPinned: forumThreads.isPinned,
      isLocked: forumThreads.isLocked,
      views: forumThreads.views,
      replyCount: forumThreads.replyCount,
      lastActivityAt: forumThreads.lastActivityAt,
      createdAt: forumThreads.createdAt,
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
    .from(forumThreads)
    .innerJoin(forumCategories, eq(forumThreads.categoryId, forumCategories.id))
    .innerJoin(users, eq(forumThreads.authorId, users.id));

  return conditions.length > 0
    ? base
        .where(and(...conditions))
        .orderBy(desc(forumThreads.isPinned), desc(forumThreads.lastActivityAt))
    : base.orderBy(desc(forumThreads.isPinned), desc(forumThreads.lastActivityAt));
}

export async function getForumThreadDetail(threadId: number) {
  const rows = await db
    .select({
      id: forumThreads.id,
      categoryId: forumThreads.categoryId,
      categoryName: forumCategories.name,
      categorySlug: forumCategories.slug,
      authorId: forumThreads.authorId,
      title: forumThreads.title,
      body: forumThreads.body,
      imageUrl: forumThreads.imageUrl,
      isPinned: forumThreads.isPinned,
      isLocked: forumThreads.isLocked,
      views: forumThreads.views,
      replyCount: forumThreads.replyCount,
      lastActivityAt: forumThreads.lastActivityAt,
      createdAt: forumThreads.createdAt,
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
    .from(forumThreads)
    .innerJoin(forumCategories, eq(forumThreads.categoryId, forumCategories.id))
    .innerJoin(users, eq(forumThreads.authorId, users.id))
    .where(eq(forumThreads.id, threadId))
    .limit(1);

  if (!rows[0]) return null;

  await db
    .update(forumThreads)
    .set({ views: sql`${forumThreads.views} + 1` })
    .where(eq(forumThreads.id, threadId));

  const replies = await db
    .select({
      id: forumReplies.id,
      threadId: forumReplies.threadId,
      authorId: forumReplies.authorId,
      body: forumReplies.body,
      imageUrl: forumReplies.imageUrl,
      createdAt: forumReplies.createdAt,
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
    .from(forumReplies)
    .innerJoin(users, eq(forumReplies.authorId, users.id))
    .where(eq(forumReplies.threadId, threadId))
    .orderBy(asc(forumReplies.createdAt));

  return {
    thread: { ...rows[0], views: rows[0].views + 1 },
    replies,
  };
}

export async function createForumThread(params: {
  categoryId: number;
  authorId: number;
  title: string;
  body: string;
  imageUrl?: string | null;
}) {
  const cat = await db
    .select({ id: forumCategories.id })
    .from(forumCategories)
    .where(eq(forumCategories.id, params.categoryId))
    .limit(1);
  if (!cat[0]) return null;

  const inserted = await db
    .insert(forumThreads)
    .values({
      categoryId: params.categoryId,
      authorId: params.authorId,
      title: params.title,
      body: params.body,
      imageUrl: params.imageUrl ?? null,
    })
    .returning();

  await awardUserPointsAndBadge(params.authorId, 15, 'forero');
  const detail = await getForumThreadDetail(inserted[0]!.id);
  return detail?.thread ?? null;
}

export async function createForumReply(params: {
  threadId: number;
  authorId: number;
  body: string;
  imageUrl?: string | null;
}) {
  const threadRow = await db
    .select({
      id: forumThreads.id,
      authorId: forumThreads.authorId,
      title: forumThreads.title,
      isLocked: forumThreads.isLocked,
    })
    .from(forumThreads)
    .where(eq(forumThreads.id, params.threadId))
    .limit(1);
  if (!threadRow[0]) return { status: 'not_found' as const };
  if (threadRow[0].isLocked) return { status: 'locked' as const };

  const inserted = await db
    .insert(forumReplies)
    .values({
      threadId: params.threadId,
      authorId: params.authorId,
      body: params.body,
      imageUrl: params.imageUrl ?? null,
    })
    .returning();

  await db
    .update(forumThreads)
    .set({
      replyCount: sql`${forumThreads.replyCount} + 1`,
      lastActivityAt: new Date(),
    })
    .where(eq(forumThreads.id, params.threadId));

  const replyCountRows = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(forumReplies)
    .where(eq(forumReplies.authorId, params.authorId));
  await awardUserPointsAndBadge(
    params.authorId,
    8,
    (replyCountRows[0]?.c ?? 0) >= 3 ? 'forero' : undefined,
  );

  const full = await db
    .select({
      id: forumReplies.id,
      threadId: forumReplies.threadId,
      authorId: forumReplies.authorId,
      body: forumReplies.body,
      imageUrl: forumReplies.imageUrl,
      createdAt: forumReplies.createdAt,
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
    .from(forumReplies)
    .innerJoin(users, eq(forumReplies.authorId, users.id))
    .where(eq(forumReplies.id, inserted[0]!.id))
    .limit(1);

  return {
    status: 'ok' as const,
    reply: full[0]!,
    threadAuthorId: threadRow[0].authorId,
    threadTitle: threadRow[0].title,
  };
}

export async function deleteForumThread(threadId: number, authorId: number): Promise<boolean> {
  const deleted = await db
    .delete(forumThreads)
    .where(and(eq(forumThreads.id, threadId), eq(forumThreads.authorId, authorId)))
    .returning({ id: forumThreads.id });
  return deleted.length > 0;
}

// 4. Public & Private Groups
export async function listGroups(viewerUserId?: number, privacyFilter?: 'all' | 'public' | 'private') {
  const base = db
    .select({
      id: groups.id,
      ownerId: groups.ownerId,
      name: groups.name,
      description: groups.description,
      privacy: groups.privacy,
      inviteCode: groups.inviteCode,
      avatarUrl: groups.avatarUrl,
      memberCount: groups.memberCount,
      createdAt: groups.createdAt,
      owner: {
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarColor: users.avatarColor,
        avatarUrl: users.avatarUrl,
      },
    })
    .from(groups)
    .innerJoin(users, eq(groups.ownerId, users.id));

  const rows =
    privacyFilter === 'public' || privacyFilter === 'private'
      ? await base.where(eq(groups.privacy, privacyFilter)).orderBy(desc(groups.createdAt))
      : await base.orderBy(desc(groups.createdAt));

  let membershipMap = new Map<number, { role: string; status: string }>();
  if (viewerUserId && rows.length > 0) {
    const mems = await db
      .select({ groupId: groupMembers.groupId, role: groupMembers.role, status: groupMembers.status })
      .from(groupMembers)
      .where(eq(groupMembers.userId, viewerUserId));
    membershipMap = new Map(mems.map((m) => [m.groupId, { role: m.role, status: m.status }]));
  }

  return rows.map((g) => {
    const my = membershipMap.get(g.id);
    const isOwner = viewerUserId === g.ownerId;
    return {
      ...g,
      // Never leak inviteCode of a private group unless caller is the owner
      inviteCode: isOwner ? g.inviteCode : null,
      myRole: my?.role ?? null,
      myStatus: my?.status ?? null,
    };
  });
}

export async function createGroup(params: {
  ownerId: number;
  name: string;
  description: string;
  privacy: 'public' | 'private';
  avatarUrl?: string;
}) {
  const inviteCode =
    params.privacy === 'private'
      ? `REX-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
      : null;

  const created = await db.transaction(async (tx) => {
    const res = await tx
      .insert(groups)
      .values({
        ownerId: params.ownerId,
        name: params.name,
        description: params.description,
        privacy: params.privacy,
        inviteCode,
        avatarUrl: params.avatarUrl ?? '',
        memberCount: 1,
      })
      .returning();

    const g = res[0]!;
    await tx.insert(groupMembers).values({
      groupId: g.id,
      userId: params.ownerId,
      role: 'owner',
      status: 'active',
    });
    return g;
  });

  await awardUserPointsAndBadge(params.ownerId, 15, 'fundador_grupo');
  return created;
}

export async function getGroupDetail(groupId: number, viewerUserId?: number) {
  const rows = await db
    .select({
      id: groups.id,
      ownerId: groups.ownerId,
      name: groups.name,
      description: groups.description,
      privacy: groups.privacy,
      inviteCode: groups.inviteCode,
      avatarUrl: groups.avatarUrl,
      memberCount: groups.memberCount,
      createdAt: groups.createdAt,
      owner: {
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarColor: users.avatarColor,
        avatarUrl: users.avatarUrl,
      },
    })
    .from(groups)
    .innerJoin(users, eq(groups.ownerId, users.id))
    .where(eq(groups.id, groupId))
    .limit(1);

  const g = rows[0];
  if (!g) return null;

  let myMembership: { role: string; status: string } | null = null;
  if (viewerUserId) {
    const m = await db
      .select({ role: groupMembers.role, status: groupMembers.status })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, viewerUserId)))
      .limit(1);
    if (m[0]) myMembership = m[0];
  }

  const canViewContent = g.privacy === 'public' || myMembership?.status === 'active';
  const isOwner = viewerUserId === g.ownerId;

  if (!canViewContent) {
    return {
      group: {
        ...g,
        inviteCode: null,
        myRole: myMembership?.role ?? null,
        myStatus: myMembership?.status ?? null,
      },
      canViewContent: false,
      members: [],
      pendingRequests: [],
      posts: [],
    };
  }

  const memberRows = await db
    .select({
      id: groupMembers.id,
      userId: groupMembers.userId,
      role: groupMembers.role,
      status: groupMembers.status,
      createdAt: groupMembers.createdAt,
      user: {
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
    .from(groupMembers)
    .innerJoin(users, eq(groupMembers.userId, users.id))
    .where(eq(groupMembers.groupId, groupId))
    .orderBy(asc(groupMembers.createdAt));

  const postRows = await db
    .select({
      id: groupPosts.id,
      groupId: groupPosts.groupId,
      authorId: groupPosts.authorId,
      body: groupPosts.body,
      imageUrl: groupPosts.imageUrl,
      attachedVideoId: groupPosts.attachedVideoId,
      createdAt: groupPosts.createdAt,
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
    .from(groupPosts)
    .innerJoin(users, eq(groupPosts.authorId, users.id))
    .where(eq(groupPosts.groupId, groupId))
    .orderBy(desc(groupPosts.createdAt))
    .limit(60);

  const attachedIds = Array.from(
    new Set(postRows.map((p) => p.attachedVideoId).filter((id): id is number => id !== null)),
  );
  let titleMap = new Map<number, string>();
  if (attachedIds.length > 0) {
    const vRows = await db
      .select({ id: videos.id, title: videos.title })
      .from(videos)
      .where(inArray(videos.id, attachedIds));
    titleMap = new Map(vRows.map((v) => [v.id, v.title]));
  }

  return {
    group: {
      ...g,
      inviteCode: isOwner ? g.inviteCode : null,
      myRole: myMembership?.role ?? null,
      myStatus: myMembership?.status ?? null,
    },
    canViewContent: true,
    members: memberRows.filter((m) => m.status === 'active'),
    pendingRequests: isOwner ? memberRows.filter((m) => m.status === 'pending') : [],
    posts: postRows.map((p) => ({
      ...p,
      attachedVideoTitle: p.attachedVideoId ? (titleMap.get(p.attachedVideoId) ?? null) : null,
    })),
  };
}

export async function joinOrRequestGroup(groupId: number, userId: number) {
  const gRows = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
  const g = gRows[0];
  if (!g) return { status: 'not_found' as const };

  const existing = await db
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
    .limit(1);

  if (existing[0]) {
    return { status: 'already' as const, membershipStatus: existing[0].status };
  }

  const nextStatus = g.privacy === 'public' ? 'active' : 'pending';
  await db.insert(groupMembers).values({
    groupId,
    userId,
    role: 'member',
    status: nextStatus,
  });

  if (nextStatus === 'active') {
    await db
      .update(groups)
      .set({ memberCount: sql`${groups.memberCount} + 1` })
      .where(eq(groups.id, groupId));
  }

  return {
    status: 'ok' as const,
    membershipStatus: nextStatus,
    ownerId: g.ownerId,
    groupName: g.name,
  };
}

export async function joinGroupByInviteCode(inviteCode: string, userId: number) {
  const clean = inviteCode.trim().toUpperCase();
  const gRows = await db
    .select()
    .from(groups)
    .where(eq(groups.inviteCode, clean))
    .limit(1);
  const g = gRows[0];
  if (!g) return { status: 'not_found' as const };

  const existing = await db
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, g.id), eq(groupMembers.userId, userId)))
    .limit(1);

  if (existing[0]) {
    if (existing[0].status !== 'active') {
      await db
        .update(groupMembers)
        .set({ status: 'active' })
        .where(eq(groupMembers.id, existing[0].id));
      await db
        .update(groups)
        .set({ memberCount: sql`${groups.memberCount} + 1` })
        .where(eq(groups.id, g.id));
    }
    return { status: 'ok' as const, groupId: g.id };
  }

  await db.insert(groupMembers).values({
    groupId: g.id,
    userId,
    role: 'member',
    status: 'active',
  });
  await db
    .update(groups)
    .set({ memberCount: sql`${groups.memberCount} + 1` })
    .where(eq(groups.id, g.id));

  return { status: 'ok' as const, groupId: g.id };
}

export async function respondToGroupMemberRequest(
  groupId: number,
  ownerId: number,
  targetUserId: number,
  approve: boolean,
) {
  const gRows = await db
    .select({ ownerId: groups.ownerId, name: groups.name })
    .from(groups)
    .where(eq(groups.id, groupId))
    .limit(1);
  if (!gRows[0]) return { status: 'not_found' as const };
  if (gRows[0].ownerId !== ownerId) return { status: 'forbidden' as const };

  if (approve) {
    const updated = await db
      .update(groupMembers)
      .set({ status: 'active' })
      .where(
        and(
          eq(groupMembers.groupId, groupId),
          eq(groupMembers.userId, targetUserId),
          eq(groupMembers.status, 'pending'),
        ),
      )
      .returning({ id: groupMembers.id });
    if (updated.length > 0) {
      await db
        .update(groups)
        .set({ memberCount: sql`${groups.memberCount} + 1` })
        .where(eq(groups.id, groupId));
    }
  } else {
    await db
      .delete(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, targetUserId)));
  }
  return { status: 'ok' as const, groupName: gRows[0].name };
}

export async function leaveGroup(groupId: number, userId: number) {
  const mem = await db
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
    .limit(1);
  if (!mem[0]) return { status: 'not_member' as const };
  if (mem[0].role === 'owner') return { status: 'owner_cannot_leave' as const };

  await db.delete(groupMembers).where(eq(groupMembers.id, mem[0].id));
  if (mem[0].status === 'active') {
    await db
      .update(groups)
      .set({ memberCount: sql`GREATEST(1, ${groups.memberCount} - 1)` })
      .where(eq(groups.id, groupId));
  }
  return { status: 'ok' as const };
}

export async function createGroupPost(params: {
  groupId: number;
  authorId: number;
  body: string;
  imageUrl?: string | null;
  attachedVideoId?: number | null;
}) {
  const mem = await db
    .select({ status: groupMembers.status })
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, params.groupId), eq(groupMembers.userId, params.authorId)))
    .limit(1);

  if (!mem[0] || mem[0].status !== 'active') {
    return { status: 'forbidden' as const };
  }

  const inserted = await db
    .insert(groupPosts)
    .values({
      groupId: params.groupId,
      authorId: params.authorId,
      body: params.body,
      imageUrl: params.imageUrl ?? null,
      attachedVideoId: params.attachedVideoId ?? null,
    })
    .returning();

  await awardUserPointsAndBadge(params.authorId, 5);

  const post = await db
    .select({
      id: groupPosts.id,
      groupId: groupPosts.groupId,
      authorId: groupPosts.authorId,
      body: groupPosts.body,
      imageUrl: groupPosts.imageUrl,
      attachedVideoId: groupPosts.attachedVideoId,
      createdAt: groupPosts.createdAt,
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
    .from(groupPosts)
    .innerJoin(users, eq(groupPosts.authorId, users.id))
    .where(eq(groupPosts.id, inserted[0]!.id))
    .limit(1);

  let attachedVideoTitle: string | null = null;
  if (post[0]?.attachedVideoId) {
    const v = await db
      .select({ title: videos.title })
      .from(videos)
      .where(eq(videos.id, post[0].attachedVideoId))
      .limit(1);
    attachedVideoTitle = v[0]?.title ?? null;
  }

  return {
    status: 'ok' as const,
    post: { ...post[0]!, attachedVideoTitle },
  };
}

// 5. Real-Time Global Chat & Private Chat with Zumbido (Nudge) & Images/GIFs
export async function listGlobalChatMessages(limit = 80) {
  const rows = await db
    .select({
      id: globalChatMessages.id,
      authorId: globalChatMessages.authorId,
      body: globalChatMessages.body,
      imageUrl: globalChatMessages.imageUrl,
      createdAt: globalChatMessages.createdAt,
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
    .from(globalChatMessages)
    .innerJoin(users, eq(globalChatMessages.authorId, users.id))
    .orderBy(desc(globalChatMessages.createdAt))
    .limit(limit);

  return rows.reverse();
}

export async function createGlobalChatMessage(
  authorId: number,
  body: string,
  imageUrl?: string | null,
) {
  const inserted = await db
    .insert(globalChatMessages)
    .values({ authorId, body, imageUrl: imageUrl ?? null })
    .returning();

  await awardUserPointsAndBadge(authorId, 2, 'social_2009');

  const full = await db
    .select({
      id: globalChatMessages.id,
      authorId: globalChatMessages.authorId,
      body: globalChatMessages.body,
      imageUrl: globalChatMessages.imageUrl,
      createdAt: globalChatMessages.createdAt,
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
    .from(globalChatMessages)
    .innerJoin(users, eq(globalChatMessages.authorId, users.id))
    .where(eq(globalChatMessages.id, inserted[0]!.id))
    .limit(1);

  return full[0]!;
}

export async function listChatDirectory(viewerUserId?: number) {
  const query = db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
      avatarUrl: users.avatarUrl,
      countryCode: users.countryCode,
      allowPrivateChat: users.allowPrivateChat,
      level: users.level,
      rankTitle: users.rankTitle,
    })
    .from(users);

  return viewerUserId
    ? query.where(ne(users.id, viewerUserId)).orderBy(asc(users.displayName))
    : query.orderBy(asc(users.displayName));
}

export async function listPrivateConversation(userA: number, userB: number, limit = 100) {
  const rows = await db
    .select({
      id: privateMessages.id,
      senderId: privateMessages.senderId,
      recipientId: privateMessages.recipientId,
      body: privateMessages.body,
      imageUrl: privateMessages.imageUrl,
      isNudge: privateMessages.isNudge,
      isRead: privateMessages.isRead,
      createdAt: privateMessages.createdAt,
      sender: {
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
    .from(privateMessages)
    .innerJoin(users, eq(privateMessages.senderId, users.id))
    .where(
      or(
        and(eq(privateMessages.senderId, userA), eq(privateMessages.recipientId, userB)),
        and(eq(privateMessages.senderId, userB), eq(privateMessages.recipientId, userA)),
      ),
    )
    .orderBy(desc(privateMessages.createdAt))
    .limit(limit);

  await db
    .update(privateMessages)
    .set({ isRead: true })
    .where(and(eq(privateMessages.senderId, userB), eq(privateMessages.recipientId, userA)));

  return rows.reverse();
}

export async function sendPrivateMessageOrNudge(params: {
  senderId: number;
  recipientId: number;
  body: string;
  imageUrl?: string | null;
  isNudge?: boolean;
}) {
  const recipient = await db
    .select({ id: users.id, allowPrivateChat: users.allowPrivateChat })
    .from(users)
    .where(eq(users.id, params.recipientId))
    .limit(1);
  if (!recipient[0]) return { status: 'not_found' as const };
  if (!recipient[0].allowPrivateChat) {
    return { status: 'blocked_by_privacy' as const };
  }

  const inserted = await db
    .insert(privateMessages)
    .values({
      senderId: params.senderId,
      recipientId: params.recipientId,
      body: params.body,
      imageUrl: params.imageUrl ?? null,
      isNudge: Boolean(params.isNudge),
    })
    .returning();

  await awardUserPointsAndBadge(params.senderId, params.isNudge ? 1 : 2, 'social_2009');

  const full = await db
    .select({
      id: privateMessages.id,
      senderId: privateMessages.senderId,
      recipientId: privateMessages.recipientId,
      body: privateMessages.body,
      imageUrl: privateMessages.imageUrl,
      isNudge: privateMessages.isNudge,
      isRead: privateMessages.isRead,
      createdAt: privateMessages.createdAt,
      sender: {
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
    .from(privateMessages)
    .innerJoin(users, eq(privateMessages.senderId, users.id))
    .where(eq(privateMessages.id, inserted[0]!.id))
    .limit(1);

  return { status: 'ok' as const, message: full[0]! };
}

// 6. User Reports & Community Trust
export async function createUserReport(params: {
  reporterId: number;
  reportedUserId: number;
  reason: string;
  details?: string;
  context?: string;
}) {
  if (params.reporterId === params.reportedUserId) {
    return { status: 'self_report' as const };
  }

  const target = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, params.reportedUserId))
    .limit(1);
  if (!target[0]) return { status: 'not_found' as const };

  const existingPending = await db
    .select({ id: userReports.id })
    .from(userReports)
    .where(
      and(
        eq(userReports.reporterId, params.reporterId),
        eq(userReports.reportedUserId, params.reportedUserId),
        eq(userReports.status, 'pending'),
      ),
    )
    .limit(1);
  if (existingPending[0]) {
    return { status: 'duplicate_pending' as const };
  }

  const inserted = await db
    .insert(userReports)
    .values({
      reporterId: params.reporterId,
      reportedUserId: params.reportedUserId,
      reason: params.reason,
      details: params.details ?? '',
      context: params.context ?? 'profile',
    })
    .returning();

  await awardUserPointsAndBadge(params.reporterId, 2);
  return { status: 'ok' as const, report: inserted[0]! };
}

export async function listUserReports(statusFilter: 'all' | 'pending' | 'reviewed' | 'dismissed' = 'pending') {
  await ensureSeedData();
  const rows =
    statusFilter === 'all'
      ? await db.select().from(userReports).orderBy(desc(userReports.createdAt)).limit(60)
      : await db
          .select()
          .from(userReports)
          .where(eq(userReports.status, statusFilter))
          .orderBy(desc(userReports.createdAt))
          .limit(60);

  if (rows.length === 0) return [];
  const userIds = Array.from(
    new Set(rows.flatMap((r) => [r.reporterId, r.reportedUserId])),
  );

  const userRows = await db
    .select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
      avatarUrl: users.avatarUrl,
      countryCode: users.countryCode,
      bio: users.bio,
      level: users.level,
      rankTitle: users.rankTitle,
    })
    .from(users)
    .where(inArray(users.id, userIds));

  const userMap = new Map(userRows.map((u) => [u.id, u]));

  return rows.map((r) => {
    const rep = userMap.get(r.reporterId);
    const target = userMap.get(r.reportedUserId);
    return {
      id: r.id,
      reporterId: r.reporterId,
      reportedUserId: r.reportedUserId,
      reason: r.reason,
      details: r.details,
      context: r.context,
      status: r.status as 'pending' | 'reviewed' | 'dismissed',
      resolutionNote: r.resolutionNote,
      createdAt: r.createdAt,
      reporter: rep
        ? {
            id: rep.id,
            username: rep.username,
            displayName: rep.displayName,
            avatarColor: rep.avatarColor,
            avatarUrl: rep.avatarUrl,
            countryCode: rep.countryCode,
          }
        : {
            id: r.reporterId,
            username: 'usuario',
            displayName: 'Usuario',
            avatarColor: '#16a34a',
            avatarUrl: '',
            countryCode: '',
          },
      reportedUser: target || {
        id: r.reportedUserId,
        username: 'usuario',
        displayName: 'Usuario',
        avatarColor: '#16a34a',
        avatarUrl: '',
        countryCode: '',
        bio: '',
        level: 1,
        rankTitle: 'Novato',
      },
    };
  });
}

export async function resolveUserReport(params: {
  reportId: number;
  resolverId: number;
  status: 'reviewed' | 'dismissed';
  resolutionNote?: string;
}) {
  const existing = await db
    .select({ id: userReports.id, reportedUserId: userReports.reportedUserId })
    .from(userReports)
    .where(eq(userReports.id, params.reportId))
    .limit(1);
  if (!existing[0]) return { status: 'not_found' as const };

  const updated = await db
    .update(userReports)
    .set({
      status: params.status,
      resolvedByUserId: params.resolverId,
      resolutionNote: params.resolutionNote ?? '',
    })
    .where(eq(userReports.id, params.reportId))
    .returning();

  await awardUserPointsAndBadge(params.resolverId, 4, 'guardian');
  return { status: 'ok' as const, report: updated[0]! };
}

