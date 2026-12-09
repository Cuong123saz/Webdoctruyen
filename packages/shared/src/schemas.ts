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

/** Slug: chữ thường không dấu, số, gạch ngang; không bắt đầu/kết thúc bằng gạch. */
export const SLUG_PATTERN = '^[a-z0-9]+(?:-[a-z0-9]+)*$';
export const Slug = Type.String({ pattern: SLUG_PATTERN, minLength: 2, maxLength: 120 });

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

export const StoryDetail = Type.Composite([
  StorySummary,
  Type.Object({
    /** Chỉ trang đầu của mục lục; phần còn lại lấy qua GET /stories/:slug/chapters?after= */
    chapters: Type.Array(ChapterListItem),
    chaptersNextCursor: Type.Union([Type.Integer(), Type.Null()]),
    skipIntro: Type.Boolean(),
    youtubeAudioUrl: Type.Union([Type.String(), Type.Null()]),
    seoTitle: Type.Union([Type.String(), Type.Null()]),
    seoDescription: Type.Union([Type.String(), Type.Null()]),
  }),
]);
export type StoryDetail = Static<typeof StoryDetail>;

const ChapterBase = Type.Object({
  storySlug: Type.String(),
  storyTitle: Type.String(),
  /** Link YouTube audio của truyện (đã validate khi lưu) */
  storyAudioUrl: Type.Union([Type.String(), Type.Null()]),
  number: Type.Integer(),
  title: Type.String(),
  wordCount: Type.Integer(),
  prevNumber: Type.Union([Type.Integer(), Type.Null()]),
  nextNumber: Type.Union([Type.Integer(), Type.Null()]),
  totalChapters: Type.Integer(),
  /** Ảnh đầu chương, hiện trên tiêu đề kể cả khi chương bị khóa */
  headerImageUrl: Type.Union([Type.String(), Type.Null()]),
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

/** Chiến dịch đang chạy gửi ra trình duyệt. KHÔNG có targetUrl: click đi qua /ads/click/:slotKey/:campaignId. */
export const PublicAdCampaign = Type.Object({
  id: Type.String(),
  sponsor: Type.Union([Type.String(), Type.Null()]),
  cta: Type.Union([Type.String(), Type.Null()]),
  imageUrl: Type.Union([Type.String(), Type.Null()]),
  mobileImageUrl: Type.Union([Type.String(), Type.Null()]),
  weight: Type.Integer(),
});
export type PublicAdCampaign = Static<typeof PublicAdCampaign>;

export const PublicAdSlot = Type.Object({
  key: Type.String(),
  format: AdFormat,
  device: AdDevice,
  config: Type.Record(Type.String(), Type.Unknown()),
  /** Chỉ có phần tử khi nguồn là direct: các chiến dịch đang trong lịch chạy */
  campaigns: Type.Array(PublicAdCampaign),
});
export type PublicAdSlot = Static<typeof PublicAdSlot>;

export const AdEventBody = Type.Object({
  slotKey: Type.String({ minLength: 1, maxLength: 64 }),
  campaignId: Type.Optional(Type.String({ minLength: 1, maxLength: 64 })),
  type: Type.Union([Type.Literal('impression'), Type.Literal('click')]),
});
export type AdEventBody = Static<typeof AdEventBody>;

export const CreateUnlockSessionBody = Type.Object({
  storySlug: Type.String({ minLength: 1, maxLength: 200 }),
  chapterNumber: Type.Integer({ minimum: 1 }),
  /** Token Cloudflare Turnstile; bắt buộc khi server bật TURNSTILE_SECRET_KEY. */
  captchaToken: Type.Optional(Type.String({ minLength: 1, maxLength: 2048 })),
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

/**
 * Nguồn quảng cáo của một vị trí:
 * - demo: khung mẫu để trình diễn, không link thật.
 * - direct: bán trực tiếp. Nội dung nằm ở các chiến dịch (AdCampaign) của vị trí, xoay vòng theo trọng số.
 * - adsense: Google AdSense, chỉ nhập mã đơn vị quảng cáo (data-ad-slot); mã nhà xuất bản ở Cài đặt.
 */
export const AdSource = Type.Union([Type.Literal('demo'), Type.Literal('direct'), Type.Literal('adsense')]);
export type AdSource = Static<typeof AdSource>;

/** Mã nhà xuất bản AdSense đã chuẩn hóa: ca-pub- + 16 chữ số. */
export const ADSENSE_CLIENT_PATTERN = '^ca-pub-[0-9]{16}$';
/** Ô nhập nhận cả "pub-…" (AdSense hiển thị thế này) lẫn "ca-pub-…" (trong thẻ script). */
export const ADSENSE_CLIENT_INPUT_PATTERN = '^(ca-)?pub-[0-9]{16}$';
export function normalizeAdsenseClient(input: string): string {
  const v = input.trim().toLowerCase();
  return v.startsWith('ca-') ? v : `ca-${v}`;
}
/** data-ad-slot của AdSense: chỉ chữ số. */
export const ADSENSE_SLOT_PATTERN = '^[0-9]{6,20}$';
/** Ad unit path của Google Ad Manager: /networkCode/đơn-vị[/đơn-vị-con] */
export const GAM_AD_UNIT_PATTERN = '^/[0-9]{1,20}(/[A-Za-z0-9_.-]{1,100}){1,5}$';
/** Link đích quảng cáo: chỉ https, tránh javascript:, data:, http (bị chặn mixed content / dễ giả). */
export const AD_TARGET_URL_PATTERN = '^https://[^\\s<>"]+$';
export const AD_SLOT_KEY_PATTERN = '^[a-z0-9]+(?:[.-][a-z0-9]+)*$';

/**
 * Cấu hình một vị trí quảng cáo. Danh sách trường đóng (additionalProperties: false):
 * không có trường nào nhận HTML/script, nên CMS không thể là cửa cho XSS.
 * Đổi nguồn KHÔNG xóa dữ liệu nguồn khác (mã AdSense, chiến dịch) để chuyển qua lại không phải nhập lại.
 */
export const AdSlotConfig = Type.Object(
  {
    source: Type.Optional(AdSource),
    width: Type.Optional(Type.Integer({ minimum: 50, maximum: 1200 })),
    height: Type.Optional(Type.Integer({ minimum: 50, maximum: 1200 })),
    mobileHeight: Type.Optional(Type.Integer({ minimum: 50, maximum: 1200 })),
    afterParagraph: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
    durationSeconds: Type.Optional(Type.Integer({ minimum: 3, maximum: 60 })),
    label: Type.Optional(Type.String({ maxLength: 60 })),
    sponsor: Type.Optional(Type.String({ maxLength: 80 })),
    cta: Type.Optional(Type.String({ maxLength: 40 })),
    adSlotId: Type.Optional(Type.String({ pattern: ADSENSE_SLOT_PATTERN })),
    adUnitPath: Type.Optional(Type.String({ maxLength: 300, pattern: GAM_AD_UNIT_PATTERN })),
  },
  { additionalProperties: false },
);
export type AdSlotConfig = Static<typeof AdSlotConfig>;

const NullableText = (maxLength: number) => Type.Union([Type.String({ minLength: 1, maxLength }), Type.Null()]);
const AdImageUrl = Type.Union([Type.String({ maxLength: 2000, pattern: '^(https://|/api/uploads/)' }), Type.Null()]);
const DateTimeOrNull = Type.Union([Type.String({ format: 'date-time' }), Type.Null()]);

/** running: đang hiện · scheduled: chưa tới ngày · ended: hết hạn · paused: admin tạm dừng */
export const AdCampaignStatus = Type.Union([Type.Literal('running'), Type.Literal('scheduled'), Type.Literal('ended'), Type.Literal('paused')]);
export type AdCampaignStatus = Static<typeof AdCampaignStatus>;

export const AdminAdCampaign = Type.Object({
  id: Type.String(),
  slotId: Type.String(),
  name: Type.String(),
  sponsor: Type.Union([Type.String(), Type.Null()]),
  cta: Type.Union([Type.String(), Type.Null()]),
  imageUrl: Type.Union([Type.String(), Type.Null()]),
  mobileImageUrl: Type.Union([Type.String(), Type.Null()]),
  targetUrl: Type.String(),
  startsAt: DateTimeOrNull,
  endsAt: DateTimeOrNull,
  weight: Type.Integer(),
  enabled: Type.Boolean(),
  status: AdCampaignStatus,
  createdAt: Type.String({ format: 'date-time' }),
});
export type AdminAdCampaign = Static<typeof AdminAdCampaign>;

const CampaignFields = {
  name: Type.String({ minLength: 1, maxLength: 120 }),
  sponsor: NullableText(80),
  cta: NullableText(40),
  imageUrl: AdImageUrl,
  mobileImageUrl: AdImageUrl,
  targetUrl: Type.String({ maxLength: 2000, pattern: AD_TARGET_URL_PATTERN }),
  startsAt: DateTimeOrNull,
  endsAt: DateTimeOrNull,
  weight: Type.Integer({ minimum: 1, maximum: 100 }),
  enabled: Type.Boolean(),
};

export const CreateAdCampaignBody = Type.Object(
  {
    name: CampaignFields.name,
    targetUrl: CampaignFields.targetUrl,
    sponsor: Type.Optional(CampaignFields.sponsor),
    cta: Type.Optional(CampaignFields.cta),
    imageUrl: Type.Optional(CampaignFields.imageUrl),
    mobileImageUrl: Type.Optional(CampaignFields.mobileImageUrl),
    startsAt: Type.Optional(CampaignFields.startsAt),
    endsAt: Type.Optional(CampaignFields.endsAt),
    weight: Type.Optional(CampaignFields.weight),
    enabled: Type.Optional(CampaignFields.enabled),
  },
  { additionalProperties: false },
);
export type CreateAdCampaignBody = Static<typeof CreateAdCampaignBody>;

export const UpdateAdCampaignBody = Type.Partial(Type.Object(CampaignFields, { additionalProperties: false }), { minProperties: 1 });
export type UpdateAdCampaignBody = Static<typeof UpdateAdCampaignBody>;

export const AdminAdSlot = Type.Object({
  id: Type.String(),
  key: Type.String(),
  name: Type.String(),
  format: AdFormat,
  enabled: Type.Boolean(),
  device: AdDevice,
  config: Type.Record(Type.String(), Type.Unknown()),
  updatedAt: Type.String({ format: 'date-time' }),
  campaigns: Type.Array(AdminAdCampaign),
});
export type AdminAdSlot = Static<typeof AdminAdSlot>;

export const UpdateAdSlotBody = Type.Partial(
  Type.Object({
    enabled: Type.Boolean(),
    device: AdDevice,
    config: AdSlotConfig,
  }),
  { minProperties: 1 },
);
export type UpdateAdSlotBody = Static<typeof UpdateAdSlotBody>;

/** URL ảnh: link http(s) ngoài hoặc file đã upload qua /admin/uploads/* */
export const IMAGE_URL_PATTERN = '^(https?://|/api/uploads/)';
const ImageUrl = Type.Union([Type.String({ maxLength: 2000, pattern: IMAGE_URL_PATTERN }), Type.Null()]);

export const AdminStory = Type.Object({
  id: Type.String(),
  slug: Type.String(),
  title: Type.String(),
  authorName: Type.String(),
  /** Tài khoản tạo truyện (null với dữ liệu seed cũ) */
  ownerName: Type.Union([Type.String(), Type.Null()]),
  coverUrl: Type.Union([Type.String(), Type.Null()]),
  genres: Type.Array(Type.String()),
  status: StoryStatus,
  publishState: PublishState,
  freeChapterCount: Type.Integer(),
  /** Chỉ đếm chương đã đăng */
  chapterCount: Type.Integer(),
  viewCount: Type.Integer(),
  sourceUrl: Type.Union([Type.String(), Type.Null()]),
  publishedAt: Type.Union([Type.String({ format: 'date-time' }), Type.Null()]),
  /** Khác null = đang trong thùng rác */
  deletedAt: Type.Union([Type.String({ format: 'date-time' }), Type.Null()]),
  createdAt: Type.String({ format: 'date-time' }),
  updatedAt: Type.String({ format: 'date-time' }),
});
export type AdminStory = Static<typeof AdminStory>;

export const AdminStoryListQuery = Type.Object({
  /** active: đang hoạt động, trash: thùng rác, all: cả hai */
  view: Type.Union([Type.Literal('active'), Type.Literal('trash'), Type.Literal('all')], { default: 'active' }),
  /** Tìm theo tiêu đề hoặc slug, không phân biệt hoa thường */
  q: Type.Optional(Type.String({ maxLength: 200 })),
  publishState: Type.Optional(PublishState),
  status: Type.Optional(StoryStatus),
  /** Slug thể loại */
  genre: Type.Optional(Type.String({ maxLength: 120 })),
  sort: Type.Union(
    [Type.Literal('updatedAt'), Type.Literal('createdAt'), Type.Literal('publishedAt'), Type.Literal('viewCount'), Type.Literal('title')],
    { default: 'updatedAt' },
  ),
  order: Type.Union([Type.Literal('asc'), Type.Literal('desc')], { default: 'desc' }),
  page: Type.Integer({ minimum: 1, maximum: 10000, default: 1 }),
  pageSize: Type.Integer({ minimum: 1, maximum: 100, default: 20 }),
});
export type AdminStoryListQuery = Static<typeof AdminStoryListQuery>;

export const AdminStoryPage = Type.Object({
  items: Type.Array(AdminStory),
  total: Type.Integer(),
  page: Type.Integer(),
  pageSize: Type.Integer(),
});
export type AdminStoryPage = Static<typeof AdminStoryPage>;

export const GenreOption = Type.Object({ name: Type.String(), slug: Type.String() });
export type GenreOption = Static<typeof GenreOption>;

export const AdminStoryDetail = Type.Composite([
  AdminStory,
  Type.Object({
    description: Type.String(),
    seoTitle: Type.Union([Type.String(), Type.Null()]),
    seoDescription: Type.Union([Type.String(), Type.Null()]),
    skipIntro: Type.Boolean(),
    youtubeAudioUrl: Type.Union([Type.String(), Type.Null()]),
    aliases: Type.Array(Type.String()),
  }),
]);
export type AdminStoryDetail = Static<typeof AdminStoryDetail>;

export const AddAliasBody = Type.Object({ slug: Slug });
export const RandomAliasesBody = Type.Object({ count: Type.Integer({ minimum: 1, maximum: 10 }) });
export const StoryAliases = Type.Object({ aliases: Type.Array(Type.String()) });
export type StoryAliases = Static<typeof StoryAliases>;

export const UploadResult = Type.Object({ url: Type.String() });
export type UploadResult = Static<typeof UploadResult>;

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


/** Chỉ nhận link video YouTube (watch, youtu.be, shorts, embed). Web tự dựng iframe từ video id. */
export const YOUTUBE_URL_PATTERN =
  '^https://(?:www\\.|m\\.)?(?:youtube\\.com/(?:watch\\?v=|shorts/|embed/)|youtu\\.be/)([A-Za-z0-9_-]{11})(?:[?&#].*)?$';

export function youtubeVideoId(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = new RegExp(YOUTUBE_URL_PATTERN).exec(url);
  return m?.[1] ?? null;
}

const NullableString = (opts: { maxLength: number }) => Type.Union([Type.String(opts), Type.Null()]);

export const UpdateStoryBody = Type.Partial(
  Type.Object({
    title: Type.String({ minLength: 1, maxLength: 200 }),
    slug: Slug,
    authorName: Type.String({ minLength: 1, maxLength: 100 }),
    description: Type.String({ maxLength: 5000 }),
    genres: Type.Array(Type.String({ minLength: 1, maxLength: 50 }), { maxItems: 10 }),
    coverUrl: ImageUrl,
    freeChapterCount: Type.Integer({ minimum: 0, maximum: 100000 }),
    status: StoryStatus,
    publishState: PublishState,
    publishedAt: Type.Union([Type.String({ format: 'date-time' }), Type.Null()]),
    skipIntro: Type.Boolean(),
    youtubeAudioUrl: Type.Union([Type.String({ pattern: YOUTUBE_URL_PATTERN, maxLength: 300 }), Type.Null()]),
    /** Google cắt ở khoảng 60 ký tự; cho phép dài hơn nhưng web cảnh báo */
    seoTitle: NullableString({ maxLength: 200 }),
    /** Google cắt ở khoảng 160 ký tự */
    seoDescription: NullableString({ maxLength: 400 }),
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
  viewCount: Type.Integer(),
  headerImageUrl: Type.Union([Type.String(), Type.Null()]),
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
  /** Ảnh đầu chương. Bỏ trống = giữ nguyên, null = gỡ ảnh. */
  headerImageUrl: Type.Optional(ImageUrl),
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

/** Số liệu theo ngày của một vị trí hoặc một chiến dịch. CTR = clicks / impressions. */
export const AdDailyRow = Type.Object({
  date: Type.String({ format: 'date' }),
  impressions: Type.Integer(),
  clicks: Type.Integer(),
});
export type AdDailyRow = Static<typeof AdDailyRow>;

export const AdSlotHistory = Type.Object({
  from: Type.String({ format: 'date' }),
  to: Type.String({ format: 'date' }),
  slots: Type.Array(Type.Object({ slotKey: Type.String(), days: Type.Array(AdDailyRow) })),
});
export type AdSlotHistory = Static<typeof AdSlotHistory>;

export const AdCampaignReport = Type.Object({
  campaign: AdminAdCampaign,
  slotKey: Type.String(),
  slotName: Type.String(),
  from: Type.String({ format: 'date' }),
  to: Type.String({ format: 'date' }),
  days: Type.Array(AdDailyRow),
  totals: Type.Object({ impressions: Type.Integer(), clicks: Type.Integer() }),
});
export type AdCampaignReport = Static<typeof AdCampaignReport>;

/* ---------- Bổ sung: người dùng, cài đặt, token, chương nâng cao, clone ---------- */

export const RoleSchema = Type.Union([Type.Literal('ADMIN'), Type.Literal('EDITOR'), Type.Literal('AUTHOR'), Type.Literal('READER')]);

export const RegisterBody = Type.Object({
  email: Type.String({ format: 'email', maxLength: 200 }),
  password: Type.String({ minLength: 8, maxLength: 200 }),
  displayName: Type.String({ minLength: 2, maxLength: 60 }),
});
export type RegisterBody = Static<typeof RegisterBody>;

export const AdminUser = Type.Object({
  id: Type.String(),
  email: Type.String(),
  displayName: Type.String(),
  role: RoleSchema,
  storyCount: Type.Integer(),
  createdAt: Type.String({ format: 'date-time' }),
});
export type AdminUser = Static<typeof AdminUser>;

export const CreateUserBody = Type.Object({
  email: Type.String({ format: 'email', maxLength: 200 }),
  password: Type.String({ minLength: 8, maxLength: 200 }),
  displayName: Type.String({ minLength: 2, maxLength: 60 }),
  role: RoleSchema,
});
export type CreateUserBody = Static<typeof CreateUserBody>;

export const UpdateUserRoleBody = Type.Object({ role: RoleSchema });
export type UpdateUserRoleBody = Static<typeof UpdateUserRoleBody>;

/** Chỉ nhận Measurement ID của GA4, không nhận script tùy ý (chống XSS). */
export const GA_MEASUREMENT_ID_PATTERN = '^G-[A-Z0-9]{4,16}$';

export const PublicSiteSettings = Type.Object({
  gaMeasurementId: Type.Union([Type.String(), Type.Null()]),
  /** Mã nhà xuất bản AdSense (ca-pub-...). Web tự sinh thẻ script và /ads.txt. */
  adsenseClientId: Type.Union([Type.String(), Type.Null()]),
});
export type PublicSiteSettings = Static<typeof PublicSiteSettings>;

/** Gửi trường nào thì cập nhật trường đó; null = xóa. */
export const UpdateSiteSettingsBody = Type.Partial(
  Type.Object({
    gaMeasurementId: Type.Union([Type.String({ pattern: GA_MEASUREMENT_ID_PATTERN }), Type.Null()]),
    /** Nhận "pub-…" hoặc "ca-pub-…"; API lưu dạng ca-pub-… */
    adsenseClientId: Type.Union([Type.String({ pattern: ADSENSE_CLIENT_INPUT_PATTERN }), Type.Null()]),
  }),
  { minProperties: 1 },
);
export type UpdateSiteSettingsBody = Static<typeof UpdateSiteSettingsBody>;

/** Cài đặt mở khóa chỉnh trong CMS. 0 = tắt mở khóa khi không có quảng cáo. */
export const UnlockSettings = Type.Object({
  noFillPerDay: Type.Integer({ minimum: 0, maximum: 100 }),
});
export type UnlockSettings = Static<typeof UnlockSettings>;

export const ApiTokenInfo = Type.Object({
  id: Type.String(),
  name: Type.String(),
  prefix: Type.String(),
  lastUsedAt: Type.Union([Type.String({ format: 'date-time' }), Type.Null()]),
  createdAt: Type.String({ format: 'date-time' }),
});
export type ApiTokenInfo = Static<typeof ApiTokenInfo>;

export const CreatedApiToken = Type.Composite([ApiTokenInfo, Type.Object({ token: Type.String() })]);
export type CreatedApiToken = Static<typeof CreatedApiToken>;

export const CreateApiTokenBody = Type.Object({ name: Type.String({ minLength: 1, maxLength: 60 }) });

export const BulkChapterItem = Type.Object({
  title: Type.String({ minLength: 1, maxLength: 300 }),
  contentText: Type.String({ minLength: 1, maxLength: 200000 }),
  lockMode: Type.Optional(LockMode),
  headerImageUrl: Type.Optional(ImageUrl),
});
export const BulkChaptersBody = Type.Object({
  chapters: Type.Array(BulkChapterItem, { minItems: 1, maxItems: 500 }),
  publishState: PublishState,
  /** true: bỏ qua chương trùng nội dung thay vì báo lỗi cả lô */
  skipDuplicates: Type.Optional(Type.Boolean()),
});
export type BulkChaptersBody = Static<typeof BulkChaptersBody>;

export const BulkChaptersResult = Type.Object({
  created: Type.Integer(),
  skipped: Type.Array(Type.Object({ index: Type.Integer(), title: Type.String(), duplicateOf: Type.Integer() })),
  firstNumber: Type.Union([Type.Integer(), Type.Null()]),
  lastNumber: Type.Union([Type.Integer(), Type.Null()]),
});
export type BulkChaptersResult = Static<typeof BulkChaptersResult>;

export const ReorderChaptersBody = Type.Object({
  /** Toàn bộ id chương của truyện theo thứ tự mới */
  chapterIds: Type.Array(Type.String({ minLength: 1, maxLength: 64 }), { minItems: 1, maxItems: 5000, uniqueItems: true }),
});
export type ReorderChaptersBody = Static<typeof ReorderChaptersBody>;

export const TocItem = Type.Object({ number: Type.Integer(), title: Type.String(), locked: Type.Boolean() });
/** Phân trang theo con trỏ: nextCursor là số chương cuối của trang, gửi lại qua ?after=. null = hết. */
export const StoryToc = Type.Object({
  storySlug: Type.String(),
  storyTitle: Type.String(),
  chapters: Type.Array(TocItem),
  nextCursor: Type.Union([Type.Integer(), Type.Null()]),
});
export const TocQuery = Type.Object({
  after: Type.Integer({ minimum: 0, default: 0 }),
  limit: Type.Integer({ minimum: 1, maximum: 500, default: 200 }),
});
export type StoryToc = Static<typeof StoryToc>;

export const TrackViewResult = Type.Object({ counted: Type.Boolean(), cooldownSeconds: Type.Integer() });
export type TrackViewResult = Static<typeof TrackViewResult>;

export const CloneStoryBody = Type.Object({
  url: Type.String({ format: 'uri', maxLength: 2000 }),
  maxChapters: Type.Optional(Type.Integer({ minimum: 1, maximum: 500 })),
  /** Người clone xác nhận đã có quyền đăng lại nội dung */
  confirmRights: Type.Literal(true),
});
export type CloneStoryBody = Static<typeof CloneStoryBody>;

export const CloneJob = Type.Object({
  jobId: Type.String(),
  state: Type.String(),
  progress: Type.Object({ done: Type.Integer(), total: Type.Integer() }),
  storyId: Type.Union([Type.String(), Type.Null()]),
  error: Type.Union([Type.String(), Type.Null()]),
});
export type CloneJob = Static<typeof CloneJob>;

export const CloneAccepted = Type.Object({
  status: Type.Union([Type.Literal('queued'), Type.Literal('already_cloned')]),
  jobId: Type.Union([Type.String(), Type.Null()]),
  storyId: Type.Union([Type.String(), Type.Null()]),
});
export type CloneAccepted = Static<typeof CloneAccepted>;

export const DailyStat = Type.Object({
  date: Type.String({ format: 'date' }),
  impressions: Type.Integer(),
  clicks: Type.Integer(),
  unlocksGranted: Type.Integer(),
  unlocksNoFill: Type.Integer(),
  views: Type.Integer(),
});
export type DailyStat = Static<typeof DailyStat>;
