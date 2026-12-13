export type ContentType = 'video' | 'image' | 'text' | 'audio';

export type BorderStyleOption = 'solid' | 'dashed' | 'double' | 'ridge' | 'none';
export type FontFamilyOption = 'sans' | 'mono' | 'serif' | 'retro' | 'typewriter' | 'system';
export type BgPatternOption =
  | 'none'
  | 'grid'
  | 'scanlines'
  | 'dots'
  | 'stripes'
  | 'aero-bubbles'
  | 'paint-lite';

export interface ThemeConfig {
  bgColor: string;
  surfaceColor: string;
  accentColor: string;
  textColor: string;
  borderColor: string;
  borderStyle: BorderStyleOption | string;
  borderWidth: number;
  borderRadius: number;
  fontFamily: FontFamilyOption | string;
  bgPattern: BgPatternOption | string;
}

export interface User extends ThemeConfig {
  id: number;
  username: string;
  displayName: string;
  bio: string;
  avatarColor: string;
  avatarUrl: string;
  bannerUrl: string;
  profileAudioId: number | null;
  profileAudioAutoplay: boolean;
  countryCode: string;
  hideOnlineStatus: boolean;
  allowPrivateChat: boolean;
  subscriberCount: number;
  points: number;
  level: number;
  rankTitle: string;
  createdAt: string;
}

export interface UserBadge {
  id: number;
  badgeCode: string;
  badgeName: string;
  badgeDesc: string;
  awardedAt: string;
}

export interface AudioTrackOption {
  id: number;
  title: string;
  videoUrl: string;
  thumbnailUrl: string;
  durationSeconds: number;
  authorName: string;
  authorUsername?: string;
}

export interface VideoAuthor {
  id: number;
  username: string;
  displayName: string;
  bio?: string;
  avatarColor: string;
  avatarUrl?: string;
  countryCode?: string;
  subscriberCount: number;
  points?: number;
  level?: number;
  rankTitle?: string;
}

export type DiscoveryTier = 'emergente' | 'reciente' | 'popular';
export type FeedMode = 'discover' | 'recent' | 'emerging' | 'popular';
export type ModerationStatus = 'pending' | 'approved' | 'rejected';

export interface FeedVideo {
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
  moderationStatus: ModerationStatus;
  approveVotes: number;
  rejectVotes: number;
  userModerationVote?: number;
  createdAt: string;
  author: VideoAuthor;
  discoveryScore?: number;
  discoveryTier?: DiscoveryTier;
  discoveryLabel?: string;
}

export interface VideoComment {
  id: number;
  videoId?: number;
  body: string;
  imageUrl?: string | null;
  ratingSum: number;
  ratingCount: number;
  userRating?: number;
  createdAt: string;
  author: {
    id: number;
    username: string;
    displayName: string;
    avatarColor: string;
    avatarUrl?: string;
    countryCode?: string;
    level?: number;
    rankTitle?: string;
  };
}

export type AnnotationStyle = 'note' | 'speech' | 'spotlight' | 'title';

export interface VideoAnnotation {
  id: number;
  videoId: number;
  authorId: number;
  authorName?: string;
  text: string;
  style: AnnotationStyle;
  bgColor: string;
  textColor: string;
  xPct: number;
  yPct: number;
  startSec: number;
  endSec: number;
  linkVideoId: number | null;
  createdAt: string;
}

export interface SubtitleCue {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}

export interface VideoSubtitleTrack {
  id: number;
  videoId: number;
  langCode: string;
  langLabel: string;
  createdByUserId: number;
  lastEditedByUserId: number;
  createdByName: string;
  lastEditedByName: string;
  cues: SubtitleCue[];
  updatedAt: string;
}

export interface ChannelBulletin {
  id: number;
  authorId: number;
  subject: string;
  body: string;
  attachedVideoId: number | null;
  attachedVideoTitle?: string | null;
  attachedVideoThumb?: string | null;
  attachedVideoType?: ContentType | null;
  recipientCount: number;
  createdAt: string;
  isSubscribed?: boolean;
  author: {
    id: number;
    username: string;
    displayName: string;
    avatarColor: string;
    avatarUrl?: string;
    countryCode?: string;
  };
}

export interface VideoDetailResponse {
  video: FeedVideo;
  comments: VideoComment[];
  annotations: VideoAnnotation[];
  subtitles: VideoSubtitleTrack[];
  userVote: number;
  userRating: number;
  userModerationVote: number;
  isSubscribed: boolean;
  related: FeedVideo[];
}

export interface ForumCategory {
  id: number;
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
  threadCount: number;
}

export interface ForumThread {
  id: number;
  categoryId: number;
  categoryName: string;
  categorySlug: string;
  authorId: number;
  title: string;
  body: string;
  imageUrl?: string | null;
  isPinned: boolean;
  isLocked: boolean;
  views: number;
  replyCount: number;
  lastActivityAt: string;
  createdAt: string;
  author: {
    id: number;
    username: string;
    displayName: string;
    avatarColor: string;
    avatarUrl?: string;
    countryCode?: string;
    level: number;
    rankTitle: string;
  };
}

export interface ForumReply {
  id: number;
  threadId: number;
  authorId: number;
  body: string;
  imageUrl?: string | null;
  createdAt: string;
  author: {
    id: number;
    username: string;
    displayName: string;
    avatarColor: string;
    avatarUrl?: string;
    countryCode?: string;
    level: number;
    rankTitle: string;
  };
}

export type GroupPrivacy = 'public' | 'private';

export interface RexGroup {
  id: number;
  ownerId: number;
  name: string;
  description: string;
  privacy: GroupPrivacy;
  inviteCode?: string | null;
  avatarUrl: string;
  memberCount: number;
  createdAt: string;
  myRole?: string | null;
  myStatus?: string | null;
  owner: {
    id: number;
    username: string;
    displayName: string;
    avatarColor: string;
    avatarUrl?: string;
  };
}

export interface GroupMemberItem {
  id: number;
  userId: number;
  role: string;
  status: string;
  createdAt: string;
  user: {
    id: number;
    username: string;
    displayName: string;
    avatarColor: string;
    avatarUrl?: string;
    countryCode?: string;
    level: number;
    rankTitle: string;
  };
}

export interface GroupPostItem {
  id: number;
  groupId: number;
  authorId: number;
  body: string;
  imageUrl?: string | null;
  attachedVideoId?: number | null;
  attachedVideoTitle?: string | null;
  createdAt: string;
  author: {
    id: number;
    username: string;
    displayName: string;
    avatarColor: string;
    avatarUrl?: string;
    countryCode?: string;
    level: number;
    rankTitle: string;
  };
}

export interface ChatUserSummary {
  id: number;
  username: string;
  displayName: string;
  avatarColor: string;
  avatarUrl?: string;
  countryCode?: string;
  allowPrivateChat?: boolean;
  level: number;
  rankTitle: string;
  online?: boolean;
}

export interface GlobalChatMessage {
  id: number;
  authorId: number;
  body: string;
  imageUrl?: string | null;
  createdAt: string;
  author: ChatUserSummary;
}

export interface PrivateMessage {
  id: number;
  senderId: number;
  recipientId: number;
  body: string;
  imageUrl?: string | null;
  isNudge: boolean;
  isRead: boolean;
  createdAt: string;
  sender: ChatUserSummary;
}

export interface LeaderboardUserEntry {
  rank: number;
  id: number;
  username: string;
  displayName: string;
  avatarColor: string;
  avatarUrl: string;
  countryCode: string;
  points: number;
  level: number;
  rankTitle: string;
  subscriberCount: number;
  postCount: number;
  avgStars: number;
  badgesCount: number;
}

export interface MonthlyVideoRankingItem extends FeedVideo {
  rank: number;
  monthlyScore: number;
  avgStars: number;
}

export interface UserReportItem {
  id: number;
  reporterId: number;
  reportedUserId: number;
  reason: string;
  details: string;
  context: string;
  status: 'pending' | 'reviewed' | 'dismissed';
  resolutionNote: string;
  createdAt: string;
  reporter: {
    id: number;
    username: string;
    displayName: string;
    avatarColor: string;
    avatarUrl: string;
    countryCode: string;
  };
  reportedUser: {
    id: number;
    username: string;
    displayName: string;
    avatarColor: string;
    avatarUrl: string;
    countryCode: string;
    bio: string;
    level: number;
    rankTitle: string;
  };
}

export type NotificationType =
  | 'comment'
  | 'comment_rating'
  | 'post_rating'
  | 'subscribe'
  | 'bulletin'
  | 'private_message'
  | 'nudge'
  | 'forum_reply'
  | 'group_request'
  | 'group_approved'
  | 'moderation'
  | 'badge';

export type NotificationLinkType =
  | 'video'
  | 'channel'
  | 'chat'
  | 'forum'
  | 'group'
  | 'ranks'
  | 'moderation'
  | 'bulletins'
  | 'none';

export interface NotificationItem {
  id: number;
  recipientId: number;
  actorId: number | null;
  type: NotificationType;
  title: string;
  body: string;
  linkType: NotificationLinkType;
  linkId: number | null;
  linkSlug: string;
  isRead: boolean;
  createdAt: string;
  actor: {
    id: number;
    username: string;
    displayName: string;
    avatarColor: string;
    avatarUrl: string;
    countryCode: string;
  } | null;
}
