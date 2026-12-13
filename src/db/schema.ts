import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  displayName: text('display_name').notNull(),
  passwordHash: text('password_hash').notNull(),
  bio: text('bio').notNull().default(''),
  avatarColor: text('avatar_color').notNull().default('#16a34a'),
  avatarUrl: text('avatar_url').notNull().default(''),
  bannerUrl: text('banner_url').notNull().default(''),
  bgColor: text('bg_color').notNull().default('#090b0a'),
  surfaceColor: text('surface_color').notNull().default('#121613'),
  accentColor: text('accent_color').notNull().default('#22c55e'),
  textColor: text('text_color').notNull().default('#e5ebe6'),
  borderColor: text('border_color').notNull().default('#28332a'),
  borderStyle: text('border_style').notNull().default('solid'),
  borderWidth: integer('border_width').notNull().default(1),
  borderRadius: integer('border_radius').notNull().default(3),
  fontFamily: text('font_family').notNull().default('sans'),
  bgPattern: text('bg_pattern').notNull().default('none'),
  profileAudioId: integer('profile_audio_id'),
  profileAudioAutoplay: boolean('profile_audio_autoplay').notNull().default(true),
  countryCode: text('country_code').notNull().default(''),
  hideOnlineStatus: boolean('hide_online_status').notNull().default(false),
  allowPrivateChat: boolean('allow_private_chat').notNull().default(true),
  subscriberCount: integer('subscriber_count').notNull().default(0),
  points: integer('points').notNull().default(0),
  level: integer('level').notNull().default(1),
  rankTitle: text('rank_title').notNull().default('Novato'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userSessions = pgTable('user_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  userAgent: text('user_agent').notNull().default(''),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const videos = pgTable('videos', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  contentType: text('content_type').notNull().default('video'), // 'video' | 'image' | 'text' | 'audio'
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull().default('Tecnología'),
  language: text('language').notNull().default('es'),
  tags: text('tags').array().notNull().default([]),
  videoUrl: text('video_url').notNull().default(''),
  thumbnailUrl: text('thumbnail_url').notNull().default(''),
  durationSeconds: integer('duration_seconds').notNull().default(0),
  views: integer('views').notNull().default(0),
  likesCount: integer('likes_count').notNull().default(0),
  dislikesCount: integer('dislikes_count').notNull().default(0),
  ratingSum: integer('rating_sum').notNull().default(0),
  ratingCount: integer('rating_count').notNull().default(0),
  moderationStatus: text('moderation_status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
  approveVotes: integer('approve_votes').notNull().default(0),
  rejectVotes: integer('reject_votes').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const videoVotes = pgTable(
  'video_votes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    videoId: integer('video_id')
      .references(() => videos.id, { onDelete: 'cascade' })
      .notNull(),
    vote: integer('vote').notNull(), // 1 = like, -1 = dislike
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('video_votes_user_video_idx').on(table.userId, table.videoId),
  ],
);

export const postRatings = pgTable(
  'post_ratings',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    postId: integer('post_id')
      .references(() => videos.id, { onDelete: 'cascade' })
      .notNull(),
    stars: integer('stars').notNull(), // 1..5
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('post_ratings_user_post_idx').on(table.userId, table.postId),
  ],
);

export const moderationVotes = pgTable(
  'moderation_votes',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => videos.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    vote: integer('vote').notNull(), // 1 = approve, -1 = reject
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('moderation_votes_post_user_idx').on(table.postId, table.userId),
  ],
);

export const userBadges = pgTable(
  'user_badges',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    badgeCode: text('badge_code').notNull(),
    badgeName: text('badge_name').notNull(),
    badgeDesc: text('badge_desc').notNull(),
    awardedAt: timestamp('awarded_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_badges_user_code_idx').on(table.userId, table.badgeCode),
  ],
);

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: serial('id').primaryKey(),
    subscriberId: integer('subscriber_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    channelId: integer('channel_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('subscriptions_pair_idx').on(table.subscriberId, table.channelId),
  ],
);

export const comments = pgTable('comments', {
  id: serial('id').primaryKey(),
  videoId: integer('video_id')
    .references(() => videos.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  body: text('body').notNull(),
  imageUrl: text('image_url'),
  ratingSum: integer('rating_sum').notNull().default(0),
  ratingCount: integer('rating_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const commentRatings = pgTable(
  'comment_ratings',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    commentId: integer('comment_id')
      .references(() => comments.id, { onDelete: 'cascade' })
      .notNull(),
    stars: integer('stars').notNull(), // 1..5
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('comment_ratings_user_comment_idx').on(table.userId, table.commentId),
  ],
);

export const videoAnnotations = pgTable('video_annotations', {
  id: serial('id').primaryKey(),
  videoId: integer('video_id')
    .references(() => videos.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  text: text('text').notNull(),
  style: text('style').notNull().default('note'), // 'note' | 'speech' | 'spotlight' | 'title'
  bgColor: text('bg_color').notNull().default('#14532d'),
  textColor: text('text_color').notNull().default('#f0fdf4'),
  xPct: integer('x_pct').notNull().default(12),
  yPct: integer('y_pct').notNull().default(12),
  startSec: integer('start_sec').notNull().default(0),
  endSec: integer('end_sec').notNull().default(8),
  linkVideoId: integer('link_video_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const videoSubtitles = pgTable(
  'video_subtitles',
  {
    id: serial('id').primaryKey(),
    videoId: integer('video_id')
      .references(() => videos.id, { onDelete: 'cascade' })
      .notNull(),
    langCode: text('lang_code').notNull().default('es'),
    langLabel: text('lang_label').notNull().default('Español'),
    createdByUserId: integer('created_by_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    lastEditedByUserId: integer('last_edited_by_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    cuesJson: text('cues_json').notNull().default('[]'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('video_subtitles_video_lang_idx').on(table.videoId, table.langCode),
  ],
);

export const channelBulletins = pgTable('channel_bulletins', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  attachedVideoId: integer('attached_video_id'),
  recipientCount: integer('recipient_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Forum Tables
export const forumCategories = pgTable('forum_categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const forumThreads = pgTable('forum_threads', {
  id: serial('id').primaryKey(),
  categoryId: integer('category_id')
    .references(() => forumCategories.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  imageUrl: text('image_url'),
  isPinned: boolean('is_pinned').notNull().default(false),
  isLocked: boolean('is_locked').notNull().default(false),
  views: integer('views').notNull().default(0),
  replyCount: integer('reply_count').notNull().default(0),
  lastActivityAt: timestamp('last_activity_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const forumReplies = pgTable('forum_replies', {
  id: serial('id').primaryKey(),
  threadId: integer('thread_id')
    .references(() => forumThreads.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  body: text('body').notNull(),
  imageUrl: text('image_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Public & Private Groups Tables
export const groups = pgTable('groups', {
  id: serial('id').primaryKey(),
  ownerId: integer('owner_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  privacy: text('privacy').notNull().default('public'), // 'public' | 'private'
  inviteCode: text('invite_code'),
  avatarUrl: text('avatar_url').notNull().default(''),
  memberCount: integer('member_count').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const groupMembers = pgTable(
  'group_members',
  {
    id: serial('id').primaryKey(),
    groupId: integer('group_id')
      .references(() => groups.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('member'), // 'owner' | 'moderator' | 'member'
    status: text('status').notNull().default('active'), // 'active' | 'pending'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('group_members_group_user_idx').on(table.groupId, table.userId),
  ],
);

export const groupPosts = pgTable('group_posts', {
  id: serial('id').primaryKey(),
  groupId: integer('group_id')
    .references(() => groups.id, { onDelete: 'cascade' })
    .notNull(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  body: text('body').notNull(),
  imageUrl: text('image_url'),
  attachedVideoId: integer('attached_video_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Real-Time Global Chat & Private Chat with Zumbido (Nudge)
export const globalChatMessages = pgTable('global_chat_messages', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  body: text('body').notNull(),
  imageUrl: text('image_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const privateMessages = pgTable('private_messages', {
  id: serial('id').primaryKey(),
  senderId: integer('sender_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  recipientId: integer('recipient_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  body: text('body').notNull(),
  imageUrl: text('image_url'),
  isNudge: boolean('is_nudge').notNull().default(false),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userReports = pgTable('user_reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  reportedUserId: integer('reported_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  reason: text('reason').notNull(),
  details: text('details').notNull().default(''),
  context: text('context').notNull().default('profile'),
  status: text('status').notNull().default('pending'), // 'pending' | 'reviewed' | 'dismissed'
  resolvedByUserId: integer('resolved_by_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  resolutionNote: text('resolution_note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  recipientId: integer('recipient_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  actorId: integer('actor_id').references(() => users.id, { onDelete: 'set null' }),
  type: text('type').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull().default(''),
  linkType: text('link_type').notNull().default('none'),
  linkId: integer('link_id'),
  linkSlug: text('link_slug').notNull().default(''),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  videos: many(videos),
  comments: many(comments),
  bulletins: many(channelBulletins),
  badges: many(userBadges),
}));

export const videosRelations = relations(videos, ({ one, many }) => ({
  author: one(users, {
    fields: [videos.authorId],
    references: [users.id],
  }),
  comments: many(comments),
  votes: many(videoVotes),
  ratings: many(postRatings),
  annotations: many(videoAnnotations),
  subtitles: many(videoSubtitles),
}));

export const commentsRelations = relations(comments, ({ one, many }) => ({
  video: one(videos, {
    fields: [comments.videoId],
    references: [videos.id],
  }),
  author: one(users, {
    fields: [comments.authorId],
    references: [users.id],
  }),
  ratings: many(commentRatings),
}));
