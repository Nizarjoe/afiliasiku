import { applyDisclosure } from './caption';
import { parseWibLocal, wibParts, ymd } from './dates';
import { exampleCustomLink, buildSubId } from './subId';
import type { AppState, Conversion, Schedule } from './types';

const DAY = 24 * 60 * 60 * 1000;

function mustTime(value: string): number {
  const t = parseWibLocal(value);
  if (t === null) throw new Error(`Waktu contoh rusak: ${value}`);
  return t;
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

export function createSeed(now: number = Date.now()): AppState {
  const today = wibParts(now);
  const day = ymd(today);
  const morning = mustTime(`${day}T08:00`);
  const at11 = mustTime(`${day}T11:00`);
  const at13 = mustTime(`${day}T13:00`);
  const at18 = mustTime(`${day}T18:00`);
  const past = morning - 10 * DAY;

  const setrikaUrl = 'https://shopee.co.id/Setrika-Uap-Lipat-i.2201.10001';
  const rakUrl = 'https://shopee.co.id/Rak-Sepatu-5-Tingkat-i.2201.10002';
  const blenderUrl = 'https://shopee.co.id/Blender-Kaca-2-Liter-i.2201.10003';

  const subIgSetrika = mustSub('instagram', 'Setrika uap lipat', morning);
  const subThreadsRak = mustSub('threads', 'Rak sepatu 5 tingkat', morning);
  const subTtBlender = mustSub('tiktok', 'Blender kaca 2 liter', morning);
  const subXSetrika = mustSub('x', 'Setrika uap lipat', morning);
  const subIgBlender = mustSub('instagram', 'Blender kaca 2 liter', past);

  const raw = {
    ig: 'Setrika uap lipat untuk kemeja linen. Panasnya rata dan tangkinya kecil.',
    threads: 'Rak sepatu lima tingkat, rangka besi, muat sepatu boot. Saya taruh di pintu belakang.',
    tt: 'Blender kaca dua liter. Es batu hancur halus, gelasnya tebal, tutup karet tidak bocor.',
    x: 'Setrika lipat, panas rata. Untuk kemeja yang menumpuk di kursi.',
    old: 'Blender kaca dua liter, gelas tebal. Catatan posting sepuluh hari lalu.',
  };

  const schedules: Schedule[] = [
    {
      id: 's-ig-setrika',
      productId: 'p-setrika',
      platform: 'instagram',
      runAt: morning,
      caption: applyDisclosure(raw.ig),
      link: mustLink(setrikaUrl, subIgSetrika),
      mode: 'auto',
      status: 'queued',
      postedUrl: null,
      postedAt: null,
    },
    {
      id: 's-th-rak',
      productId: 'p-rak',
      platform: 'threads',
      runAt: at13,
      caption: applyDisclosure(raw.threads),
      link: mustLink(rakUrl, subThreadsRak),
      mode: 'auto',
      status: 'queued',
      postedUrl: null,
      postedAt: null,
    },
    {
      id: 's-tt-blender',
      productId: 'p-blender',
      platform: 'tiktok',
      runAt: at11,
      caption: applyDisclosure(raw.tt),
      link: mustLink(blenderUrl, subTtBlender),
      mode: 'manual',
      status: 'due_manual',
      postedUrl: null,
      postedAt: null,
    },
    {
      id: 's-x-setrika',
      productId: 'p-setrika',
      platform: 'x',
      runAt: at18,
      caption: applyDisclosure(raw.x),
      link: mustLink(setrikaUrl, subXSetrika),
      mode: 'manual',
      status: 'due_manual',
      postedUrl: null,
      postedAt: null,
    },
    {
      id: 's-ig-blender-lalu',
      productId: 'p-blender',
      platform: 'instagram',
      runAt: past,
      caption: applyDisclosure(raw.old),
      link: mustLink(blenderUrl, subIgBlender),
      mode: 'auto',
      status: 'queued',
      postedUrl: null,
      postedAt: null,
    },
  ];

  const importId = 'imp-awal';
  const conversions: Conversion[] = [
    {
      orderId: 'ORD-AWAL-01',
      subId: subIgSetrika,
      status: 'selesai',
      orderValue: 259000,
      commission: 12950,
      purchasedAt: morning - DAY,
      importId,
    },
    {
      orderId: 'ORD-AWAL-02',
      subId: subThreadsRak,
      status: 'selesai',
      orderValue: 189000,
      commission: 9450,
      purchasedAt: morning - 2 * DAY,
      importId,
    },
    {
      orderId: 'ORD-AWAL-03',
      subId: subTtBlender,
      status: 'tertunda',
      orderValue: 349000,
      commission: 17450,
      purchasedAt: morning - 3 * DAY,
      importId,
    },
    {
      orderId: 'ORD-AWAL-04',
      subId: subXSetrika,
      status: 'selesai',
      orderValue: 259000,
      commission: 4950,
      purchasedAt: morning - 4 * DAY,
      importId,
    },
    {
      orderId: 'ORD-AWAL-05',
      subId: subIgBlender,
      status: 'dibatalkan',
      orderValue: 349000,
      commission: 3000,
      purchasedAt: morning - 5 * DAY,
      importId,
    },
  ];

  return {
    products: [
      {
        id: 'p-setrika',
        no: 1,
        title: 'Setrika uap lipat',
        price: 259000,
        shopeeUrl: setrikaUrl,
        category: 'rumah tangga',
      },
      {
        id: 'p-rak',
        no: 2,
        title: 'Rak sepatu 5 tingkat',
        price: 189000,
        shopeeUrl: rakUrl,
        category: 'rumah tangga',
      },
      {
        id: 'p-blender',
        no: 3,
        title: 'Blender kaca 2 liter',
        price: 349000,
        shopeeUrl: blenderUrl,
        category: 'dapur',
      },
    ],
    links: [
      {
        id: 'l-ig-setrika',
        productId: 'p-setrika',
        platform: 'instagram',
        subId: subIgSetrika,
        exampleUrl: mustLink(setrikaUrl, subIgSetrika),
        createdAt: morning,
      },
      {
        id: 'l-th-rak',
        productId: 'p-rak',
        platform: 'threads',
        subId: subThreadsRak,
        exampleUrl: mustLink(rakUrl, subThreadsRak),
        createdAt: morning,
      },
      {
        id: 'l-tt-blender',
        productId: 'p-blender',
        platform: 'tiktok',
        subId: subTtBlender,
        exampleUrl: mustLink(blenderUrl, subTtBlender),
        createdAt: morning,
      },
      {
        id: 'l-x-setrika',
        productId: 'p-setrika',
        platform: 'x',
        subId: subXSetrika,
        exampleUrl: mustLink(setrikaUrl, subXSetrika),
        createdAt: morning,
      },
      {
        id: 'l-ig-blender',
        productId: 'p-blender',
        platform: 'instagram',
        subId: subIgBlender,
        exampleUrl: mustLink(blenderUrl, subIgBlender),
        createdAt: past,
      },
    ],
    variants: [
      {
        id: 'v-ig-setrika',
        productId: 'p-setrika',
        platform: 'instagram',
        caption: raw.ig,
        updatedAt: morning,
      },
      {
        id: 'v-th-rak',
        productId: 'p-rak',
        platform: 'threads',
        caption: raw.threads,
        updatedAt: morning,
      },
      {
        id: 'v-tt-blender',
        productId: 'p-blender',
        platform: 'tiktok',
        caption: raw.tt,
        updatedAt: morning,
      },
      {
        id: 'v-x-setrika',
        productId: 'p-setrika',
        platform: 'x',
        caption: raw.x,
        updatedAt: morning,
      },
    ],
    schedules,
    conversions,
    imports: [
      {
        id: importId,
        fileName: 'laporan-contoh-awal.csv',
        importedAt: morning - 12 * 60 * 60 * 1000,
        accepted: 5,
        rejected: 0,
      },
    ],
  };
}
