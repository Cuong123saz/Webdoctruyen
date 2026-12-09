/**
 * Seed dữ liệu demo: 4 truyện tự viết, slot quảng cáo, tài khoản admin.
 * Chạy lại an toàn: xóa dữ liệu demo cũ rồi tạo mới.
 */
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { hash } from 'argon2';
import { createPrismaClient, renderChapter, type Prisma } from '../src/index.ts';

config({ path: resolve(import.meta.dirname, '../../../.env'), quiet: true });

// Seed XÓA toàn bộ truyện/chương rồi tạo tài khoản mật khẩu yếu (admin12345).
// Chạy nhầm trên production = mất dữ liệu + cửa hậu admin. Chặn cứng, không có cờ vượt qua.
// Tạo admin cho production: pnpm --filter @doc-truyen/db create-admin
if (process.env.NODE_ENV === 'production') {
  console.error('Từ chối chạy seed khi NODE_ENV=production (seed xóa dữ liệu và tạo tài khoản demo mật khẩu yếu).');
  console.error('Tạo tài khoản quản trị: ADMIN_EMAIL=... ADMIN_PASSWORD=... pnpm --filter @doc-truyen/db create-admin');
  process.exit(1);
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL chưa được cấu hình');
const prisma = createPrismaClient(url);

/** PRNG có seed để dữ liệu demo giống nhau mỗi lần chạy. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface StorySeed {
  title: string;
  slug: string;
  author: string;
  genres: string[];
  status: 'ONGOING' | 'COMPLETED';
  freeChapterCount: number;
  chapters: number;
  description: string;
  chapterTitles: string[];
  sentences: string[];
}

const STORIES: StorySeed[] = [
  {
    title: 'Ngọn Đèn Cuối Phố',
    slug: 'ngon-den-cuoi-pho',
    author: 'Lam Phong',
    genres: ['Đô thị', 'Tình cảm'],
    status: 'ONGOING',
    freeChapterCount: 20,
    chapters: 30,
    description:
      'Minh mở một tiệm sửa đồng hồ nhỏ ở cuối con phố cũ. Mỗi tối, ngọn đèn vàng trước cửa tiệm lại đón một vị khách mang theo một câu chuyện chưa kể.',
    chapterTitles: ['Vị khách đầu tiên', 'Chiếc đồng hồ ngừng chạy', 'Mưa đầu mùa', 'Lá thư không gửi', 'Người bán hoa', 'Ký ức bằng đồng', 'Đêm mất điện', 'Bản nhạc cũ'],
    sentences: [
      'Ngọn đèn vàng trước cửa tiệm hắt bóng xuống mặt đường còn ướt.',
      'Minh cúi xuống bàn làm việc, nhíu mắt nhìn những bánh răng nhỏ như hạt gạo.',
      'Tiếng chuông gió kêu leng keng khi cánh cửa gỗ bị đẩy ra.',
      'Bà cụ đặt lên quầy một chiếc đồng hồ quả quýt đã mờ lớp mạ vàng.',
      '"Nó dừng lại đúng vào ngày ông ấy đi," bà nói, giọng nhỏ như sợ làm vỡ thứ gì đó.',
      'Ngoài kia, xe cộ thưa dần, chỉ còn tiếng rao bánh mì xa xa vọng lại.',
      'Anh mở nắp đồng hồ và thấy một mẩu giấy gấp tư nằm lọt thỏm bên trong.',
      'Mùi dầu máy trộn với mùi cà phê nguội tạo nên thứ hương quen thuộc của tiệm.',
      'Có những thứ sửa được, và có những thứ chỉ có thể giữ gìn.',
      'Cô gái bán hoa bên kia đường vẫy tay chào khi anh kéo nửa cánh cửa xuống.',
      'Trời bắt đầu mưa, những giọt nước gõ đều lên mái tôn như một chiếc kim giây.',
      'Minh chợt nhận ra mình đã quên ăn tối từ lúc nào.',
      'Chiếc kim phút khẽ nhích một nấc, rồi đứng yên như còn đang cân nhắc.',
      'Con phố này đã thay đổi nhiều, nhưng ngọn đèn thì vẫn sáng như năm nào.',
    ],
  },
  {
    title: 'Kiếm Khách Sông Hồng',
    slug: 'kiem-khach-song-hong',
    author: 'Trần Mặc',
    genres: ['Kiếm hiệp', 'Phiêu lưu'],
    status: 'ONGOING',
    freeChapterCount: 20,
    chapters: 28,
    description:
      'Một thanh kiếm gãy, một tấm bản đồ rách và lời hứa với người thầy đã khuất. Thiếu niên Lê Vũ rời làng chài ven sông, bước vào giang hồ đầy sóng gió.',
    chapterTitles: ['Làng chài ven sông', 'Thanh kiếm gãy', 'Bến đò đêm', 'Kẻ lạ mặt áo xám', 'Tửu quán bên đường', 'Trận chiến trên thuyền', 'Lời hứa', 'Núi mây'],
    sentences: [
      'Sương sớm phủ trắng mặt sông, chỉ còn nghe tiếng mái chèo khua nước.',
      'Lê Vũ siết chặt chuôi kiếm gãy, cảm nhận hơi lạnh truyền vào lòng bàn tay.',
      'Gã áo xám đứng ở đầu thuyền, nón lá che khuất nửa khuôn mặt.',
      '"Kiếm pháp của ngươi còn non lắm," hắn nói, giọng khàn như tiếng sỏi.',
      'Gió từ thượng nguồn thổi về mang theo mùi bùn đất và lúa non.',
      'Vũ nhớ lời thầy: kiếm không ở trong tay, kiếm ở trong lòng.',
      'Ánh trăng vỡ vụn trên mặt nước khi con thuyền rẽ sóng.',
      'Tiếng binh khí va nhau vang lên chát chúa giữa đêm khuya.',
      'Chủ quán rượu rót thêm một chén, mắt vẫn không rời khỏi cửa ra vào.',
      'Tấm bản đồ rách chỉ còn lại nửa con đường dẫn lên núi Mây.',
      'Cậu lùi một bước, rồi xoay người, mũi kiếm vạch thành một đường cong sáng.',
      'Phía xa, đoàn thuyền buôn thắp đèn nối đuôi nhau như một dải sao.',
      'Không ai trong làng biết rằng người lái đò già từng là kiếm khách lừng danh.',
    ],
  },
  {
    title: 'Thư Viện Lúc Nửa Đêm',
    slug: 'thu-vien-luc-nua-dem',
    author: 'Hạ Vy',
    genres: ['Huyền bí', 'Học đường'],
    status: 'COMPLETED',
    freeChapterCount: 10,
    chapters: 24,
    description:
      'Thư viện trường đóng cửa lúc chín giờ tối. Nhưng An biết, đúng nửa đêm, cánh cửa phía tây sẽ mở ra một thư viện khác, nơi mỗi cuốn sách là một lối đi.',
    chapterTitles: ['Cánh cửa phía tây', 'Người thủ thư', 'Cuốn sách không tên', 'Hành lang gương', 'Trang giấy trắng', 'Tiếng chuông nửa đêm', 'Lối ra'],
    sentences: [
      'Đồng hồ trên tường điểm mười hai tiếng, chậm rãi và nặng nề.',
      'An rón rén bước qua dãy kệ, ánh đèn pin run run trên gáy sách.',
      'Cánh cửa phía tây vốn khóa im lìm, giờ lại hé mở một khe sáng mờ.',
      'Người thủ thư mặc áo dài xám, không ngẩng đầu khỏi cuốn sổ ghi chép.',
      '"Em đến muộn ba phút," bà nói, như thể đã chờ từ rất lâu.',
      'Mùi giấy cũ và mực khô bao trùm căn phòng không cửa sổ.',
      'Cuốn sách không tên tự lật trang, dừng lại ở một hình vẽ ngôi trường.',
      'An chạm vào trang giấy và cảm thấy gió lạnh thổi qua kẽ tay.',
      'Hành lang dài vô tận, mỗi tấm gương phản chiếu một phiên bản khác của cô.',
      'Có tiếng bước chân phía sau, nhưng khi quay lại thì chẳng thấy ai.',
      'Trên bàn đọc, một ngọn nến cháy mãi mà không hề ngắn đi.',
      'Cô ghi nhanh vào sổ tay: không được đọc thành tiếng bất cứ dòng nào.',
    ],
  },
  {
    title: 'Mùa Hạ Không Trở Lại',
    slug: 'mua-ha-khong-tro-lai',
    author: 'Lam Phong',
    genres: ['Thanh xuân', 'Tình cảm'],
    status: 'ONGOING',
    freeChapterCount: 50,
    chapters: 12,
    description:
      'Mùa hè cuối cấp, năm đứa bạn hứa sẽ cùng nhau đạp xe ra biển. Mười năm sau, chỉ còn một người giữ lời hứa ấy.',
    chapterTitles: ['Tiếng ve', 'Chiếc xe đạp cũ', 'Biển', 'Lưu bút', 'Mười năm sau'],
    sentences: [
      'Tiếng ve râm ran trên hàng phượng đỏ rực sân trường.',
      'Năm chiếc xe đạp dựng nghiêng dưới gốc cây, bánh xe còn dính bụi đường.',
      'Hùng cười to, giơ cao cuốn lưu bút đã sờn gáy.',
      'Gió biển mặn chát, thổi tung mái tóc của Lan.',
      'Không ai nói ra, nhưng ai cũng biết đây là mùa hè cuối cùng.',
      'Chiếc radio cũ phát một bài hát mà sau này cả nhóm không bao giờ nghe lại.',
      'Họ viết tên mình lên cát, rồi đứng nhìn sóng xóa đi từng chữ.',
      'Mười năm sau, Nam một mình đạp xe trên con đường quen thuộc.',
      'Nắng chiều vàng như mật, trải dài trên cánh đồng hai bên đường.',
      'Có những lời hứa không cần ai nhắc, vẫn tự mình nhớ mãi.',
    ],
  },
];

function buildChapterText(seed: StorySeed, n: number, rnd: () => number): string {
  const count = 10 + Math.floor(rnd() * 5);
  const paragraphs: string[] = [];
  for (let i = 0; i < count; i++) {
    // Lấy câu không lặp trong cùng một đoạn.
    const pool = [...seed.sentences];
    const sentences: string[] = [];
    const len = 2 + Math.floor(rnd() * 3);
    for (let j = 0; j < len && pool.length > 0; j++) {
      sentences.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0] ?? '');
    }
    paragraphs.push(sentences.join(' '));
  }
  paragraphs.unshift(`Chương ${n} mở ra khi mọi thứ tưởng như đã yên ổn.`);
  return paragraphs.join('\n\n');
}

function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const AD_SLOTS: Prisma.AdSlotCreateInput[] = [
  { key: 'reader.top', name: 'Banner đầu trang đọc', format: 'BANNER', enabled: true, device: 'ALL', config: { width: 728, height: 90, mobileHeight: 100, label: 'Banner 728×90', sponsor: 'Nhà sách Ánh Dương', cta: 'Khám phá sách mới' } },
  { key: 'reader.mid', name: 'Quảng cáo giữa chương', format: 'NATIVE', enabled: true, device: 'ALL', config: { height: 250, afterParagraph: 6, label: 'Nội dung tài trợ', sponsor: 'Cà phê Phố Cũ', cta: 'Giảm 20% cho độc giả' } },
  { key: 'reader.bottom', name: 'Quảng cáo cuối chương', format: 'BANNER', enabled: true, device: 'ALL', config: { width: 728, height: 90, mobileHeight: 100, label: 'Banner 728×90', sponsor: 'Ứng dụng Ghi Chú Xanh', cta: 'Tải miễn phí' } },
  { key: 'reader.side', name: 'Quảng cáo bên cạnh (desktop)', format: 'BANNER', enabled: true, device: 'DESKTOP', config: { width: 300, height: 600, label: 'Banner 300×600', sponsor: 'Khóa học Viết Truyện', cta: 'Đăng ký học thử' } },
  { key: 'reader.unlock', name: 'Quảng cáo có thưởng mở khóa chương', format: 'REWARDED', enabled: true, device: 'ALL', config: { durationSeconds: 5, sponsor: 'Trà Sữa Mây', cta: 'Xem thực đơn' } },
  { key: 'home.top', name: 'Banner trang chủ', format: 'BANNER', enabled: false, device: 'ALL', config: { width: 970, height: 90, mobileHeight: 100, label: 'Banner 970×90', sponsor: 'Nhà sách Ánh Dương', cta: 'Xem ngay' } },
];

async function main(): Promise<void> {
  await prisma.$transaction([
    prisma.chapterUnlock.deleteMany(),
    prisma.readingHistory.deleteMany(),
    prisma.bookmark.deleteMany(),
    prisma.chapter.deleteMany(),
    prisma.storyGenre.deleteMany(),
    prisma.story.deleteMany(),
    prisma.genre.deleteMany(),
    prisma.author.deleteMany(),
    prisma.adSlot.deleteMany(),
  ]);

  const DEMO_USERS = [
    { email: 'admin@demo.local', displayName: 'Quản trị viên', role: 'ADMIN', password: 'admin12345' },
    { email: 'editor@demo.local', displayName: 'Biên tập viên', role: 'EDITOR', password: 'editor12345' },
    { email: 'tacgia@demo.local', displayName: 'Lam Phong', role: 'AUTHOR', password: 'tacgia12345' },
    { email: 'docgia@demo.local', displayName: 'Độc giả', role: 'READER', password: 'docgia12345' },
  ] as const;
  const userIds: Record<string, string> = {};
  for (const u of DEMO_USERS) {
    const row = await prisma.user.upsert({
      where: { email: u.email },
      update: { role: u.role, displayName: u.displayName },
      create: { email: u.email, displayName: u.displayName, role: u.role, passwordHash: await hash(u.password) },
    });
    userIds[u.role] = row.id;
  }

  for (const slot of AD_SLOTS) await prisma.adSlot.create({ data: slot });

  const rnd = mulberry32(20261208);
  const now = Date.now();

  for (const [si, s] of STORIES.entries()) {
    const author = await prisma.author.upsert({
      where: { slug: slugify(s.author) },
      update: {},
      create: { name: s.author, slug: slugify(s.author) },
    });
    const genreIds: string[] = [];
    for (const g of s.genres) {
      const genre = await prisma.genre.upsert({
        where: { slug: slugify(g) },
        update: {},
        create: { name: g, slug: slugify(g) },
      });
      genreIds.push(genre.id);
    }

    const lastChapterAt = new Date(now - si * 3_600_000 * 7);
    const story = await prisma.story.create({
      data: {
        title: s.title,
        slug: s.slug,
        description: s.description,
        status: s.status,
        publishState: 'PUBLISHED',
        freeChapterCount: s.freeChapterCount,
        chapterCount: s.chapters,
        lastChapterAt,
        viewCount: BigInt(Math.floor(rnd() * 90_000) + 5_000),
        authorId: author.id,
        ownerId: s.author === 'Lam Phong' ? (userIds.AUTHOR ?? null) : null,
        genres: { create: genreIds.map((genreId) => ({ genreId })) },
      },
    });

    const chapters: Prisma.ChapterCreateManyInput[] = [];
    for (let n = 1; n <= s.chapters; n++) {
      const text = buildChapterText(s, n, rnd);
      const rendered = renderChapter(text);
      const baseTitle = s.chapterTitles[(n - 1) % s.chapterTitles.length] ?? 'Không tên';
      chapters.push({
        storyId: story.id,
        number: n,
        title: n > s.chapterTitles.length ? `${baseTitle} (${Math.ceil(n / s.chapterTitles.length)})` : baseTitle,
        contentText: text,
        contentHash: rendered.hash,
        wordCount: rendered.wordCount,
        publishState: 'PUBLISHED',
        viewCount: BigInt(Math.floor(rnd() * 3_000)),
        createdAt: new Date(lastChapterAt.getTime() - (s.chapters - n) * 86_400_000),
      });
    }
    await prisma.chapter.createMany({ data: chapters });
  }

  const counts = {
    stories: await prisma.story.count(),
    chapters: await prisma.chapter.count(),
    adSlots: await prisma.adSlot.count(),
  };
  console.log('Seed xong:', counts);
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
