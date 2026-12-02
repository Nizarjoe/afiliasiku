import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
} from 'react';
import { createSeed } from '../lib/sample';
import type {
  AccountState,
  AffiliateLink,
  AppState,
  ClickStat,
  Conversion,
  ImportBatch,
  ImportTemplate,
  Product,
  Rules,
  Schedule,
  Variant,
} from '../lib/types';
import { DEFAULT_RULES } from '../lib/sample';

export const STORAGE_KEY = 'afiliasiku.demo.v1';

export type Action =
  | { type: 'reset' }
  | { type: 'add-product'; product: Product }
  | { type: 'patch-product'; id: string; patch: Partial<Product> }
  | { type: 'delete-product'; id: string }
  | { type: 'save-link'; link: AffiliateLink }
  | { type: 'save-custom-links'; links: AffiliateLink[] }
  | { type: 'save-variant'; variant: Variant }
  | { type: 'add-schedule'; schedule: Schedule }
  | { type: 'mark-posted'; id: string; url: string; at: number }
  | { type: 'import-rows'; batch: ImportBatch; rows: Conversion[] }
  | { type: 'import-clicks'; batch: ImportBatch; rows: ClickStat[] }
  | { type: 'delete-import'; id: string }
  | { type: 'save-template'; template: ImportTemplate }
  | { type: 'set-rules'; rules: Rules }
  | { type: 'set-account'; account: AccountState };

type Store = {
  state: AppState;
  dispatch: Dispatch<Action>;
  reset: () => void;
  saveError: string | null;
  retrySave: () => void;
};

const Ctx = createContext<Store | null>(null);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object';
}

function normalize(raw: Record<string, unknown>): AppState {
  const products = (Array.isArray(raw.products) ? raw.products : []).map((item) => {
    const row = item as Product;
    return {
      ...row,
      category: row.category ?? '',
      imageName: row.imageName ?? null,
      baseMessage: row.baseMessage ?? '',
      mediaNames: Array.isArray(row.mediaNames) ? row.mediaNames : [],
    };
  });
  const links = (Array.isArray(raw.links) ? raw.links : []).map((item) => {
    const row = item as AffiliateLink;
    return { ...row, customLink: row.customLink ?? null };
  });
  const imports = (Array.isArray(raw.imports) ? raw.imports : []).map((item) => {
    const row = item as ImportBatch;
    return { ...row, kind: row.kind ?? 'conversion' };
  });
  const rules = isRecord(raw.rules) ? (raw.rules as Rules) : DEFAULT_RULES;
  const accounts = Array.isArray(raw.accounts) ? (raw.accounts as AccountState[]) : [];
  return {
    products,
    links,
    variants: Array.isArray(raw.variants) ? (raw.variants as Variant[]) : [],
    schedules: Array.isArray(raw.schedules) ? (raw.schedules as Schedule[]) : [],
    conversions: Array.isArray(raw.conversions) ? (raw.conversions as Conversion[]) : [],
    clicks: Array.isArray(raw.clicks) ? (raw.clicks as ClickStat[]) : [],
    imports,
    templates: Array.isArray(raw.templates) ? (raw.templates as ImportTemplate[]) : [],
    rules: {
      stage: rules.stage ?? DEFAULT_RULES.stage,
      minGapHours: rules.minGapHours ?? DEFAULT_RULES.minGapHours,
      repeatDays: rules.repeatDays ?? DEFAULT_RULES.repeatDays,
      blockIdentical: rules.blockIdentical ?? DEFAULT_RULES.blockIdentical,
      reminder: rules.reminder ?? DEFAULT_RULES.reminder,
    },
    accounts,
  };
}

function readStored(): { state: AppState; error: string | null } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return { state: createSeed(), error: null };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { state: createSeed(), error: 'Simpanan demo rusak.' };
    }
    const bag = parsed as Record<string, unknown>;
    if ((bag.v !== 1 && bag.v !== 2) || !isRecord(bag.state) || !Array.isArray(bag.state.products)) {
      return { state: createSeed(), error: 'Simpanan demo rusak atau dari versi lain.' };
    }
    return { state: normalize(bag.state), error: null };
  } catch {
    return { state: createSeed(), error: 'Simpanan demo tidak terbaca.' };
  }
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'reset':
      return createSeed();
    case 'add-product':
      return { ...state, products: [...state.products, action.product] };
    case 'patch-product':
      return {
        ...state,
        products: state.products.map((item) =>
          item.id === action.id ? { ...item, ...action.patch, id: item.id } : item,
        ),
      };
    case 'delete-product':
      return {
        ...state,
        products: state.products.filter((item) => item.id !== action.id),
        links: state.links.filter((item) => item.productId !== action.id),
        variants: state.variants.filter((item) => item.productId !== action.id),
        schedules: state.schedules.filter((item) => item.productId !== action.id),
      };
    case 'save-link': {
      const link = action.link;
      const rest = state.links.filter(
        (item) =>
          !(
            item.productId === link.productId &&
            item.platform === link.platform &&
            item.subId === link.subId
          ),
      );
      return { ...state, links: [...rest, link] };
    }
    case 'save-custom-links': {
      const incoming = action.links;
      const rest = state.links.filter(
        (item) =>
          !incoming.some(
            (next) => next.productId === item.productId && next.platform === item.platform,
          ),
      );
      return { ...state, links: [...rest, ...incoming] };
    }
    case 'save-variant': {
      const variant = action.variant;
      const rest = state.variants.filter(
        (item) => !(item.productId === variant.productId && item.platform === variant.platform),
      );
      return { ...state, variants: [...rest, variant] };
    }
    case 'add-schedule':
      return { ...state, schedules: [...state.schedules, action.schedule] };
    case 'mark-posted':
      return {
        ...state,
        schedules: state.schedules.map((item) =>
          item.id === action.id
            ? { ...item, status: 'posted_manual', postedUrl: action.url, postedAt: action.at }
            : item,
        ),
      };
    case 'import-rows':
      return {
        ...state,
        imports: [action.batch, ...state.imports],
        conversions: [...state.conversions, ...action.rows],
      };
    case 'import-clicks':
      return {
        ...state,
        imports: [action.batch, ...state.imports],
        clicks: [...state.clicks, ...action.rows],
      };
    case 'delete-import':
      return {
        ...state,
        imports: state.imports.filter((item) => item.id !== action.id),
        conversions: state.conversions.filter((item) => item.importId !== action.id),
        clicks: state.clicks.filter((item) => item.importId !== action.id),
      };
    case 'save-template': {
      const rest = state.templates.filter(
        (item) => !(item.name === action.template.name && item.kind === action.template.kind),
      );
      return { ...state, templates: [...rest, action.template] };
    }
    case 'set-rules':
      return { ...state, rules: action.rules };
    case 'set-account':
      return {
        ...state,
        accounts: [
          ...state.accounts.filter((item) => item.platform !== action.account.platform),
          action.account,
        ],
      };
    default:
      return state;
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const read = useState(readStored)[0];
  const [bootError, setBootError] = useState<string | null>(read.error);
  const [state, dispatch] = useReducer(reducer, read.state);
  const [saveError, setSaveError] = useState<string | null>(null);
  const skipWrite = useRef(read.error !== null);

  useEffect(() => {
    if (skipWrite.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 2, state }));
      setSaveError(null);
    } catch {
      setSaveError('Peramban menolak menyimpan data demo.');
    }
  }, [state]);

  const reset = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* data tetap hidup di memori sampai halaman ditutup */
    }
    skipWrite.current = false;
    setBootError(null);
    setSaveError(null);
    dispatch({ type: 'reset' });
  }, []);

  const retrySave = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 2, state }));
      setSaveError(null);
    } catch {
      setSaveError('Peramban masih menolak menyimpan data demo.');
    }
  }, [state]);

  const value = useMemo(
    () => ({ state, dispatch, reset, saveError, retrySave }),
    [state, reset, saveError, retrySave],
  );

  if (bootError) {
    return (
      <main className="frame">
        <p className="demo-mark">DEMO {'\u2013'} data contoh</p>
        <h1>Data demo tidak terbaca</h1>
        <p role="alert">{bootError}</p>
        <button type="button" className="btn" onClick={reset}>
          Coba lagi
        </button>
      </main>
    );
  }

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): Store {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('Papan demo belum terpasang.');
  return ctx;
}
