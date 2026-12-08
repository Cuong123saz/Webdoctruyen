import { Type, type Static } from '@sinclair/typebox';

export const ErrorResponse = Type.Object({
  statusCode: Type.Integer(),
  code: Type.String(),
  message: Type.String(),
});
export type ErrorResponse = Static<typeof ErrorResponse>;

export const StoryStatus = Type.Union([Type.Literal('ONGOING'), Type.Literal('COMPLETED'), Type.Literal('PAUSED')]);
export const PublishState = Type.Union([
  Type.Literal('DRAFT'),
  Type.Literal('SCHEDULED'),
  Type.Literal('PUBLISHED'),
  Type.Literal('HIDDEN'),
]);
export const LockMode = Type.Union([Type.Literal('AUTO'), Type.Literal('FREE'), Type.Literal('LOCKED')]);
export const AdDevice = Type.Union([Type.Literal('ALL'), Type.Literal('MOBILE'), Type.Literal('DESKTOP')]);
export const AdFormat = Type.Union([Type.Literal('BANNER'), Type.Literal('NATIVE'), Type.Literal('REWARDED')]);

export const StorySummary = Type.Object({
  id: Type.String(),
  slug: Type.String(),
  title: Type.String(),
  description: Type.String(),
  coverUrl: Type.Union([Type.String(), Type.Null()]),
  status: StoryStatus,
  authorName: Type.String(),
  genres: Type.Array(Type.String()),
  chapterCount: Type.Integer(),
  freeChapterCount: Type.Integer(),
  viewCount: Type.Integer(),
  lastChapterAt: Type.Union([Type.String({ format: 'date-time' }), Type.Null()]),
});
export type StorySummary = Static<typeof StorySummary>;

export const ChapterListItem = Type.Object({
  number: Type.Integer(),
  title: Type.String(),
  locked: Type.Boolean(),
});
export type ChapterListItem = Static<typeof ChapterListItem>;

export const StoryDetail = Type.Composite([StorySummary, Type.Object({ chapters: Type.Array(ChapterListItem) })]);
export type StoryDetail = Static<typeof StoryDetail>;

const ChapterBase = Type.Object({
  storySlug: Type.String(),
  storyTitle: Type.String(),
  number: Type.Integer(),
  title: Type.String(),
  wordCount: Type.Integer(),
  prevNumber: Type.Union([Type.Integer(), Type.Null()]),
  nextNumber: Type.Union([Type.Integer(), Type.Null()]),
  totalChapters: Type.Integer(),
});

export const UnlockedChapter = Type.Composite([
  ChapterBase,
  Type.Object({
    locked: Type.Literal(false),
    paragraphs: Type.Array(Type.String()),
    unlockedUntil: Type.Union([Type.String({ format: 'date-time' }), Type.Null()]),
  }),
]);
export const LockedChapter = Type.Composite([
  ChapterBase,
  Type.Object({ locked: Type.Literal(true), preview: Type.Array(Type.String()) }),
]);
export const ChapterView = Type.Union([UnlockedChapter, LockedChapter]);
export type ChapterView = Static<typeof ChapterView>;

export const PublicAdSlot = Type.Object({
  key: Type.String(),
  format: AdFormat,
  device: AdDevice,
  config: Type.Record(Type.String(), Type.Unknown()),
});
export type PublicAdSlot = Static<typeof PublicAdSlot>;

export const AdEventBody = Type.Object({
  slotKey: Type.String({ minLength: 1, maxLength: 64 }),
  type: Type.Union([Type.Literal('impression'), Type.Literal('click')]),
});
export type AdEventBody = Static<typeof AdEventBody>;

export const CreateUnlockSessionBody = Type.Object({
  storySlug: Type.String({ minLength: 1, maxLength: 200 }),
  chapterNumber: Type.Integer({ minimum: 1 }),
});
export type CreateUnlockSessionBody = Static<typeof CreateUnlockSessionBody>;

export const UnlockSession = Type.Object({
  sessionId: Type.String(),
  minSeconds: Type.Integer(),
  expiresInSeconds: Type.Integer(),
});
export type UnlockSession = Static<typeof UnlockSession>;

export const CompleteUnlockBody = Type.Object({
  result: Type.Union([Type.Literal('granted'), Type.Literal('no_fill')]),
});
export type CompleteUnlockBody = Static<typeof CompleteUnlockBody>;

/* ---------- Admin ---------- */

export const LoginBody = Type.Object({
  email: Type.String({ format: 'email', maxLength: 200 }),
  password: Type.String({ minLength: 1, maxLength: 200 }),
});
export type LoginBody = Static<typeof LoginBody>;

export const Me = Type.Object({
  id: Type.String(),
  email: Type.String(),
  displayName: Type.String(),
  role: Type.String(),
});
export type Me = Static<typeof Me>;

export const AdminAdSlot = Type.Object({
  id: Type.String(),
  key: Type.String(),
  name: Type.String(),
  format: AdFormat,
  enabled: Type.Boolean(),
  device: AdDevice,
  config: Type.Record(Type.String(), Type.Unknown()),
  updatedAt: Type.String({ format: 'date-time' }),
});
export type AdminAdSlot = Static<typeof AdminAdSlot>;

export const UpdateAdSlotBody = Type.Partial(
  Type.Object({
    enabled: Type.Boolean(),
    device: AdDevice,
    config: Type.Record(Type.String(), Type.Unknown()),
  }),
  { minProperties: 1 },
);
export type UpdateAdSlotBody = Static<typeof UpdateAdSlotBody>;

export const AdminStory = Type.Object({
  id: Type.String(),
  slug: Type.String(),
  title: Type.String(),
  authorName: Type.String(),
  status: StoryStatus,
  publishState: PublishState,
  freeChapterCount: Type.Integer(),
  chapterCount: Type.Integer(),
  updatedAt: Type.String({ format: 'date-time' }),
});
export type AdminStory = Static<typeof AdminStory>;

export const CreateStoryBody = Type.Object({
  title: Type.String({ minLength: 1, maxLength: 200 }),
  authorName: Type.String({ minLength: 1, maxLength: 100 }),
  description: Type.String({ maxLength: 5000 }),
  genres: Type.Array(Type.String({ minLength: 1, maxLength: 50 }), { maxItems: 10 }),
  freeChapterCount: Type.Integer({ minimum: 0, maximum: 100000 }),
  status: StoryStatus,
  publishState: PublishState,
});
export type CreateStoryBody = Static<typeof CreateStoryBody>;

export const UpdateStoryBody = Type.Partial(
  Type.Object({
    title: Type.String({ minLength: 1, maxLength: 200 }),
    description: Type.String({ maxLength: 5000 }),
    freeChapterCount: Type.Integer({ minimum: 0, maximum: 100000 }),
    status: StoryStatus,
    publishState: PublishState,
  }),
  { minProperties: 1 },
);
export type UpdateStoryBody = Static<typeof UpdateStoryBody>;

export const AdminChapter = Type.Object({
  id: Type.String(),
  number: Type.Integer(),
  title: Type.String(),
  wordCount: Type.Integer(),
  lockMode: LockMode,
  publishState: PublishState,
  locked: Type.Boolean(),
  updatedAt: Type.String({ format: 'date-time' }),
});
export type AdminChapter = Static<typeof AdminChapter>;

export const AdminChapterDetail = Type.Composite([AdminChapter, Type.Object({ storyId: Type.String(), contentText: Type.String() })]);
export type AdminChapterDetail = Static<typeof AdminChapterDetail>;

export const UpsertChapterBody = Type.Object({
  title: Type.String({ minLength: 1, maxLength: 300 }),
  contentText: Type.String({ minLength: 1, maxLength: 200000 }),
  lockMode: LockMode,
  publishState: PublishState,
});
export type UpsertChapterBody = Static<typeof UpsertChapterBody>;

export const AdStats = Type.Object({
  date: Type.String(),
  slots: Type.Array(
    Type.Object({
      slotKey: Type.String(),
      impressions: Type.Integer(),
      clicks: Type.Integer(),
    }),
  ),
  unlocks: Type.Object({ granted: Type.Integer(), noFill: Type.Integer() }),
});
export type AdStats = Static<typeof AdStats>;
