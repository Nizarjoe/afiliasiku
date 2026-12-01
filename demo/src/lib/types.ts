import type { PlatformKey } from './platforms';

export type Product = {
  id: string;
  no: number;
  title: string;
  price: number;
  shopeeUrl: string;
  category: string;
};

export type AffiliateLink = {
  id: string;
  productId: string;
  platform: PlatformKey;
  subId: string;
  exampleUrl: string;
  createdAt: number;
};

export type Variant = {
  id: string;
  productId: string;
  platform: PlatformKey;
  caption: string;
  updatedAt: number;
};

export type ScheduleStatus = 'queued' | 'due_manual' | 'posted_manual';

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

export type ImportBatch = {
  id: string;
  fileName: string;
  importedAt: number;
  accepted: number;
  rejected: number;
};

export type AppState = {
  products: Product[];
  links: AffiliateLink[];
  variants: Variant[];
  schedules: Schedule[];
  conversions: Conversion[];
  imports: ImportBatch[];
};
