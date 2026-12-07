import { applyDisclosure } from './caption';
import { parseWibLocal, wibParts, ymd } from './dates';
import { exampleCustomLink, buildSubId } from './subId';
import { PLATFORMS, deliveryMode, type PlatformKey } from './platforms';
import type {
  AccountState,
  AffiliateLink,
  AppState,
  ClickStat,
  Conversion,
  Product,
  Rules,
  Schedule,
  Variant,
} from './types';

const DAY = 24 * 60 * 60 * 1000;

const URLS = {
  botol: 'https://shopee.co.id/Botol-Minum-1L-contoh-i.2201.10001',
  lampu: 'https://shopee.co.id/Lampu-Meja-LED-contoh-i.2201.10002',
  rak: 'https://shopee.co.id/Rak-Serbaguna-contoh-i.2201.10003',
};

function mustTime(value: string): number {
  const time = parseWibLocal(value);
  if (time === null) throw new Error(`Waktu contoh rusak: ${value}`);
  return time;
}

function mustSub(platform: string, title: string, at: number): string {
  const result = buildSubId(platform, title, at);
  if (!result.ok) throw new Error(result.reason);
  return result.subId;
}

function mustLink(url: string, subId: string): string {
  const link = exampleCustomLink(url, subId);
  if (!link) throw new Error('URL contoh rusak.');
  return link;
}

function buildLinks(
  productId: string,
  title: string,
  url: string,
  at: number,
  filled: ReadonlySet<PlatformKey>,
): AffiliateLink[] {
  return PLATFORMS.map((platform) => {
    const subId = mustSub(platform.key, title, at);
    return {
      id: `l-${productId}-${platform.key}`,
      productId,
      platform: platform.key,
      subId,
      exampleUrl: mustLink(url, subId),
      customLink: filled.has(platform.key) ? `https://s.shopee.co.id/contoh-${platform.key}-${productId}` : null,
      createdAt: at,
    };
  });
}

const CAPTIONS: Record<PlatformKey, string> = {
  instagram: 'Kerja malam jadi nyaman. Lampu meja 3 tingkat terang. Link di bio, cari No.02.',
  facebook: 'Buat yang sering lembur: lampu meja kecil dengan 3 tingkat terang. Saya dapat komisi bila kamu beli lewat tautan ini.',
  threads: 'Lampu meja yang akhirnya bikin meja kerja rapi dan terang. Tautan affiliate ada di bio, nomor 02.',
  youtube: 'Lampu meja LED 3 mode. Layak untuk meja sempit. Deskripsi ini afiliasi, cari No.02 di bio.',
  telegram: 'Rekomendasi hari ini: lampu meja LED, 3 tingkat terang. Tautan affiliate, tanpa biaya tambahan.',
  pinterest: 'Ide meja kerja: lampu LED 3 mode, kaki kecil, tidak makan tempat.',
  x: 'Lampu meja 3 mode, ringan. Cari No.02 di bio.',
  tiktok: 'POV meja kerja jam 11 malam. Lampu di video ada di link bio, No.02.',
  whatsapp: 'Pilihan hari ini: lampu meja LED 3 mode. Tautan affiliate, tanpa biaya tambahan untukmu.',
};

export const DEFAULT_RULES: Rules = {
  stage: 1,
  minGapHours: 3,
  repeatDays: 7,
  blockIdentical: true,
  reminder: 'telegram_browser',
};

export function createSeed(now: number = Date.now()): AppState {
  const today = wibParts(now);
  const day = ymd(today);
  const morning = mustTime(`${day}T09:00`);
  const at12 = mustTime(`${day}T12:00`);
  const at15 = mustTime(`${day}T15:00`);
  const at18 = mustTime(`${day}T18:00`);
  const at20 = mustTime(`${day}T20:00`);
  const twoDays = morning - 2 * DAY;
  const fourDays = morning - 4 * DAY;
  const nineDays = morning - 9 * DAY;

  const products: Product[] = [
    {
      id: 'p-botol',
      no: 1,
      title: 'Botol minum 1L (contoh)',
      price: 45000,
      shopeeUrl: URLS.botol,
      category: 'rumah',
      imageName: 'foto-botol.jpg',
      baseMessage: 'Botol minum 1 liter, tutup rapat, muat di tas kerja. (contoh)',
      mediaNames: ['foto-botol.jpg'],
    },
    {
      id: 'p-lampu',
      no: 2,
      title: 'Lampu meja LED (contoh)',
      price: 89000,
      shopeeUrl: URLS.lampu,
      category: 'meja kerja',
      imageName: 'foto-01.jpg',
      baseMessage: 'Lampu meja kecil, 3 tingkat terang, cocok buat kerja malam. (contoh)',
      mediaNames: ['video-vertikal-01.mp4', 'foto-01.jpg'],
    },
    {
      id: 'p-rak',
      no: 3,
      title: 'Rak serbaguna (contoh)',
      price: 129000,
      shopeeUrl: URLS.rak,
      category: 'rumah',
      imageName: null,
      baseMessage: 'Rak serbaguna untuk sudut meja. (contoh)',
      mediaNames: [],
    },
  ];

  const all = new Set<PlatformKey>(PLATFORMS.map((item) => item.key));
  const five = new Set<PlatformKey>(['instagram', 'facebook', 'threads', 'youtube', 'telegram']);
  const links = [
    ...buildLinks('p-botol', products[0]?.title ?? '', URLS.botol, morning, all),
    ...buildLinks('p-lampu', products[1]?.title ?? '', URLS.lampu, morning, five),
    ...buildLinks('p-rak', products[2]?.title ?? '', URLS.rak, morning, all),
  ];

  const linkOf = (productId: string, platform: PlatformKey): AffiliateLink => {
    const found = links.find((item) => item.productId === productId && item.platform === platform);
    if (!found) throw new Error('link contoh hilang');
    return found;
  };

  const postedLink = (productId: string, platform: PlatformKey): string => {
    const item = linkOf(productId, platform);
    return item.customLink ?? item.exampleUrl;
  };

  const schedule = (
    id: string,
    productId: string,
    platform: PlatformKey,
    runAt: number,
    status: Schedule['status'],
  ): Schedule => {
    const platformInfo = PLATFORMS.find((item) => item.key === platform);
    const mode = platformInfo ? deliveryMode(platformInfo) : 'manual';
    return {
      id,
      productId,
      platform,
      runAt,
      caption: applyDisclosure(CAPTIONS[platform]),
      link: postedLink(productId, platform),
      mode,
      status,
      postedUrl: status === 'posted_manual' ? 'https://example.com/postingan-contoh' : null,
      postedAt: status === 'published' || status === 'posted_manual' ? runAt : null,
    };
  };

  const schedules: Schedule[] = [
    schedule('s-ig-lampu', 'p-lampu', 'instagram', morning, morning <= now ? 'published' : 'queued'),
    schedule('s-tt-lampu', 'p-lampu', 'tiktok', at12, 'due_manual'),
    schedule('s-fb-lampu', 'p-lampu', 'facebook', at15, at15 <= now ? 'published' : 'queued'),
    schedule('s-wa-botol', 'p-botol', 'whatsapp', at18, 'due_manual'),
    schedule('s-x-rak', 'p-rak', 'x', at20, 'due_manual'),
    schedule('s-ig-botol-lalu', 'p-botol', 'instagram', twoDays, 'published'),
    schedule('s-pin-rak-lalu', 'p-rak', 'pinterest', nineDays, 'published'),
  ];

  const variants: Variant[] = PLATFORMS.map((platform) => ({
    id: `v-lampu-${platform.key}`,
    productId: 'p-lampu',
    platform: platform.key,
    caption: CAPTIONS[platform.key],
    updatedAt: morning,
  }));

  const importId = 'imp-awal';
  const clicks: ClickStat[] = [
    ['p-botol', 'tiktok', 402],
    ['p-lampu', 'instagram', 298],
    ['p-rak', 'pinterest', 171],
    ['p-lampu', 'facebook', 132],
    ['p-botol', 'threads', 101],
    ['p-rak', 'telegram', 88],
    ['p-lampu', 'youtube', 54],
    ['p-rak', 'x', 23],
    ['p-botol', 'whatsapp', 15],
  ].map(([productId, platform, total], index) => ({
    id: `klik-${index + 1}`,
    subId: linkOf(String(productId), platform as PlatformKey).subId,
    day,
    clicks: Number(total),
    importId,
  }));

  const conversions: Conversion[] = [];
  const pushOrders = (
    productId: string,
    platform: PlatformKey,
    count: number,
    each: number,
    status: Conversion['status'],
    prefix: string,
  ) => {
    const subId = linkOf(productId, platform).subId;
    for (let index = 0; index < count; index += 1) {
      conversions.push({
        orderId: `${prefix}-${index + 1}`,
        subId,
        status,
        orderValue: 45000,
        commission: each,
        purchasedAt: morning - (index % 5) * DAY,
        importId,
      });
    }
  };
  pushOrders('p-botol', 'tiktok', 12, 8000, 'selesai', 'ORD-BOTOL');
  pushOrders('p-lampu', 'instagram', 8, 14555, 'selesai', 'ORD-LAMPU');
  conversions.push({
    orderId: 'ORD-LAMPU-9',
    subId: linkOf('p-lampu', 'instagram').subId,
    status: 'selesai',
    orderValue: 89000,
    commission: 14560,
    purchasedAt: morning - DAY,
    importId,
  });
  pushOrders('p-rak', 'pinterest', 5, 14000, 'selesai', 'ORD-RAK');
  conversions.push({
    orderId: 'ORD-RAK-6',
    subId: linkOf('p-rak', 'pinterest').subId,
    status: 'selesai',
    orderValue: 129000,
    commission: 18000,
    purchasedAt: morning - 2 * DAY,
    importId,
  });
  pushOrders('p-botol', 'threads', 10, 9700, 'tertunda', 'ORD-TUNDA');
  conversions.push({
    orderId: 'ORD-BATAL-1',
    subId: linkOf('p-lampu', 'facebook').subId,
    status: 'dibatalkan',
    orderValue: 89000,
    commission: 3000,
    purchasedAt: morning - 3 * DAY,
    importId,
  });

  const accounts: AccountState[] = PLATFORMS.map((platform) => ({
    platform: platform.key,
    connected: platform.mode === 'auto',
  }));

  return {
    products,
    links,
    variants,
    schedules,
    conversions,
    clicks,
    imports: [
      {
        id: importId,
        fileName: 'laporan-konversi-contoh.csv',
        kind: 'conversion',
        importedAt: fourDays,
        accepted: conversions.length,
        rejected: 0,
      },
    ],
    templates: [],
    rules: DEFAULT_RULES,
    accounts,
  };
}
