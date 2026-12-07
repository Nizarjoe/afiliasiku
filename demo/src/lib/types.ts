import type { PlatformKey } from './platforms';

export type ImportKind = 'conversion' | 'click';

export type ColumnField =
  | 'order_id'
  | 'sub_id'
  | 'sub_id_1'
  | 'sub_id_2'
  | 'status'
  | 'nilai_pesanan'
  | 'komisi'
  | 'waktu_pembelian'
  | 'tanggal'
  | 'klik'
  | 'ignore';

export type Product = {
  id: string;
  no: number;
  title: string;
  price: number;
  shopeeUrl: string;
  category: string;
  imageName: string | null;
  baseMessage: string;
  mediaNames: string[];
};

export type AffiliateLink = {
  id: string;
  productId: string;
  platform: PlatformKey;
  subId: string;
  exampleUrl: string;
  customLink: string | null;
  createdAt: number;
};

export type Variant = {
  id: string;
  productId: string;
  platform: PlatformKey;
  caption: string;
  updatedAt: number;
};

export type ScheduleStatus = 'queued' | 'published' | 'due_manual' | 'posted_manual';

export type Schedule = {
  id: string;
  productId: string;
  platform: PlatformKey;
  runAt: number;
  caption: string;
  link: string;
  mode: 'auto' | 'manual';
  status: ScheduleStatus;
  postedUrl: string | null;
  postedAt: number | null;
};

export type CsvStatus = 'selesai' | 'tertunda' | 'dibatalkan';

export type Conversion = {
  orderId: string;
  subId: string;
  status: CsvStatus;
  orderValue: number;
  commission: number;
  purchasedAt: number;
  importId: string;
};

export type ClickStat = {
  id: string;
  subId: string;
  day: string;
  clicks: number;
  importId: string;
};

export type ImportBatch = {
  id: string;
  fileName: string;
  kind: ImportKind;
  importedAt: number;
  accepted: number;
  rejected: number;
};

export type ImportTemplate = {
  id: string;
  name: string;
  kind: ImportKind;
  map: Record<string, ColumnField>;
};

export type ReminderMode = 'telegram_browser' | 'browser';

export type Rules = {
  stage: 1 | 2 | 3;
  minGapHours: number;
  repeatDays: number;
  blockIdentical: boolean;
  reminder: ReminderMode;
};

export type AccountState = {
  platform: PlatformKey;
  connected: boolean;
};

export type AppState = {
  products: Product[];
  links: AffiliateLink[];
  variants: Variant[];
  schedules: Schedule[];
  conversions: Conversion[];
  clicks: ClickStat[];
  imports: ImportBatch[];
  templates: ImportTemplate[];
  rules: Rules;
  accounts: AccountState[];
};
