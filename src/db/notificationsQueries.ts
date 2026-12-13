import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { notifications, subscriptions, users } from './schema.ts';

export interface NotificationActorSummary {
  id: number;
  username: string;
  displayName: string;
  avatarColor: string;
  avatarUrl: string;
  countryCode: string;
}

export interface NotificationRecord {
  id: number;
  recipientId: number;
  actorId: number | null;
  type: string;
  title: string;
  body: string;
  linkType: string;
  linkId: number | null;
  linkSlug: string;
  isRead: boolean;
  createdAt: Date;
  actor: NotificationActorSummary | null;
}

export async function getUnreadNotificationCount(recipientId: number): Promise<number> {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.recipientId, recipientId), eq(notifications.isRead, false)));
  return rows[0]?.count ?? 0;
}

async function hydrateNotificationActors(
  rows: Array<{
    id: number;
    recipientId: number;
    actorId: number | null;
    type: string;
    title: string;
    body: string;
    linkType: string;
    linkId: number | null;
    linkSlug: string;
    isRead: boolean;
    createdAt: Date;
  }>,
): Promise<NotificationRecord[]> {
  if (rows.length === 0) return [];
  const actorIds = Array.from(
    new Set(rows.map((r) => r.actorId).filter((id): id is number => id !== null)),
  );
  let actorMap = new Map<number, NotificationActorSummary>();
  if (actorIds.length > 0) {
    const actorRows = await db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        avatarColor: users.avatarColor,
        avatarUrl: users.avatarUrl,
        countryCode: users.countryCode,
      })
      .from(users)
      .where(inArray(users.id, actorIds));
    actorMap = new Map(actorRows.map((a) => [a.id, a]));
  }
  return rows.map((r) => ({
    ...r,
    actor: r.actorId ? (actorMap.get(r.actorId) ?? null) : null,
  }));
}

export async function createNotificationRecord(params: {
  recipientId: number;
  actorId?: number | null;
  type: string;
  title: string;
  body?: string;
  linkType?: string;
  linkId?: number | null;
  linkSlug?: string;
}): Promise<{ notification: NotificationRecord; unreadCount: number } | null> {
  if (!params.recipientId || (params.actorId && params.recipientId === params.actorId)) {
    return null;
  }

  const inserted = await db
    .insert(notifications)
    .values({
      recipientId: params.recipientId,
      actorId: params.actorId ?? null,
      type: params.type,
      title: params.title.slice(0, 180),
      body: (params.body ?? '').slice(0, 360),
      linkType: params.linkType ?? 'none',
      linkId: params.linkId ?? null,
      linkSlug: params.linkSlug ?? '',
    })
    .returning();

  const row = inserted[0];
  if (!row) return null;

  const [hydrated] = await hydrateNotificationActors([row]);
  const unreadCount = await getUnreadNotificationCount(params.recipientId);
  return {
    notification: hydrated!,
    unreadCount,
  };
}

export async function createBulletinNotificationsForSubscribers(params: {
  authorId: number;
  authorDisplayName: string;
  authorUsername: string;
  subject: string;
  attachedVideoId: number | null;
}): Promise<Array<{ notification: NotificationRecord; unreadCount: number }>> {
  const subs = await db
    .select({ subscriberId: subscriptions.subscriberId })
    .from(subscriptions)
    .where(eq(subscriptions.channelId, params.authorId));

  const results: Array<{ notification: NotificationRecord; unreadCount: number }> = [];
  for (const sub of subs) {
    if (sub.subscriberId === params.authorId) continue;
    const item = await createNotificationRecord({
      recipientId: sub.subscriberId,
      actorId: params.authorId,
      type: 'bulletin',
      title: `${params.authorDisplayName} envió un boletín`,
      body: params.subject,
      linkType: params.attachedVideoId ? 'video' : 'bulletins',
      linkId: params.attachedVideoId,
      linkSlug: params.authorUsername,
    });
    if (item) results.push(item);
  }
  return results;
}

export async function listUserNotifications(
  recipientId: number,
  options?: { filter?: string; limit?: number },
): Promise<{ notifications: NotificationRecord[]; unreadCount: number }> {
  const conditions = [eq(notifications.recipientId, recipientId)];
  const filter = options?.filter || 'all';

  if (filter === 'unread') {
    conditions.push(eq(notifications.isRead, false));
  } else if (filter === 'interactions') {
    conditions.push(inArray(notifications.type, ['comment', 'comment_rating', 'post_rating', 'forum_reply']));
  } else if (filter === 'chat') {
    conditions.push(inArray(notifications.type, ['private_message', 'nudge']));
  } else if (filter === 'community') {
    conditions.push(
      inArray(notifications.type, [
        'subscribe',
        'bulletin',
        'group_request',
        'group_approved',
        'moderation',
        'badge',
      ]),
    );
  }

  const rows = await db
    .select()
    .from(notifications)
    .where(and(...conditions))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(options?.limit ?? 80);

  const hydrated = await hydrateNotificationActors(rows);
  const unreadCount = await getUnreadNotificationCount(recipientId);
  return { notifications: hydrated, unreadCount };
}

export async function markNotificationRead(
  notificationId: number,
  recipientId: number,
): Promise<{ ok: boolean; unreadCount: number }> {
  const updated = await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.id, notificationId), eq(notifications.recipientId, recipientId)))
    .returning({ id: notifications.id });

  const unreadCount = await getUnreadNotificationCount(recipientId);
  return { ok: updated.length > 0, unreadCount };
}

export async function markAllNotificationsRead(recipientId: number): Promise<{ unreadCount: number }> {
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.recipientId, recipientId), eq(notifications.isRead, false)));
  return { unreadCount: 0 };
}

export async function deleteUserNotification(
  notificationId: number,
  recipientId: number,
): Promise<{ ok: boolean; unreadCount: number }> {
  const deleted = await db
    .delete(notifications)
    .where(and(eq(notifications.id, notificationId), eq(notifications.recipientId, recipientId)))
    .returning({ id: notifications.id });
  const unreadCount = await getUnreadNotificationCount(recipientId);
  return { ok: deleted.length > 0, unreadCount };
}

export async function clearUserNotifications(
  recipientId: number,
  onlyRead = true,
): Promise<{ unreadCount: number }> {
  if (onlyRead) {
    await db
      .delete(notifications)
      .where(and(eq(notifications.recipientId, recipientId), eq(notifications.isRead, true)));
  } else {
    await db.delete(notifications).where(eq(notifications.recipientId, recipientId));
  }
  const unreadCount = await getUnreadNotificationCount(recipientId);
  return { unreadCount };
}
