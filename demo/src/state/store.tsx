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
  AffiliateLink,
  AppState,
  Conversion,
  ImportBatch,
  Product,
  Schedule,
  Variant,
} from '../lib/types';

export const STORAGE_KEY = 'afiliasiku.demo.v1';

export type Action =
  | { type: 'reset' }
  | { type: 'add-product'; product: Product }
  | { type: 'delete-product'; id: string }
  | { type: 'save-link'; link: AffiliateLink }
  | { type: 'save-variant'; variant: Variant }
  | { type: 'add-schedule'; schedule: Schedule }
  | { type: 'mark-posted'; id: string; url: string; at: number }
  | { type: 'import-rows'; batch: ImportBatch; rows: Conversion[] }
  | { type: 'delete-import'; id: string };

type Store = {
  state: AppState;
  dispatch: Dispatch<Action>;
  reset: () => void;
  saveError: string | null;
  retrySave: () => void;
};

const Ctx = createContext<Store | null>(null);

function isAppState(value: unknown): value is AppState {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return (
    Array.isArray(row.products) &&
    Array.isArray(row.links) &&
    Array.isArray(row.variants) &&
    Array.isArray(row.schedules) &&
    Array.isArray(row.conversions) &&
    Array.isArray(row.imports)
  );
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
    if (bag.v !== 1 || !isAppState(bag.state)) {
      return { state: createSeed(), error: 'Simpanan demo rusak atau dari versi lain.' };
    }
    return { state: bag.state, error: null };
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
    case 'delete-import':
      return {
        ...state,
        imports: state.imports.filter((item) => item.id !== action.id),
        conversions: state.conversions.filter((item) => item.importId !== action.id),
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, state }));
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, state }));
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
