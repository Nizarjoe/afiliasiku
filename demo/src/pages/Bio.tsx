import { useMemo, useState, type FormEvent } from 'react';
import { Field, Page, Peg, StatusBanner } from '../components/ui';
import { useAsyncAction } from '../components/useAsyncAction';
import { formatRupiah } from '../lib/format';
import { useApp } from '../state/store';

const SPANS = ['wide', 'narrow', 'mid'] as const;
const TILTS = ['b', 'd', 'a', 'e', 'c'] as const;

export function BioPage() {
  const { state } = useApp();
  const action = useAsyncAction();
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');

  const items = useMemo(() => {
    const needle = applied.trim().toLowerCase();
    return [...state.products]
      .sort((a, b) => a.no - b.no)
      .filter((item) => {
        if (!needle) return true;
        return (
          item.title.toLowerCase().includes(needle) ||
          item.category.toLowerCase().includes(needle) ||
          String(item.no) === needle
        );
      });
  }, [state.products, applied]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(() => {
      const q = query.trim();
      if (q.length > 40) return { ok: false, message: 'Kata pencarian terlalu panjang (maks 40 karakter).' };
      setApplied(q);
      return { ok: true, message: q ? `Menampilkan nomor untuk "${q}".` : 'Menampilkan semua nomor.' };
    });
  }

  return (
    <Page
      title="Nomor bio"
      intro="Halaman publik contoh. Tautan langsung ke URL contoh, tanpa pengalihan lewat domain ini."
    >
      <Peg tilt="c" accent="yellow" className="bio-search">
        <h2>Cari nomor</h2>
        <form onSubmit={search} noValidate aria-busy={action.busy}>
          <fieldset disabled={action.busy} className="stack">
            <Field id="cari-bio" label="Kata" hint="Cocokkan judul, kategori, atau nomor. Kosongkan untuk semua.">
              <input value={query} onChange={(event) => setQuery(event.target.value)} />
            </Field>
            <button type="submit" className="btn" disabled={action.busy}>
              {action.busy ? 'Mencari…' : 'Cari'}
            </button>
          </fieldset>
        </form>
        <StatusBanner phase={action.phase} message={action.message} onRetry={() => document.getElementById('cari-bio')?.focus()} />
      </Peg>

      {state.products.length === 0 ? (
        <Peg tilt="a" className="after">
          <h2>Belum ada nomor</h2>
          <p>Katalog kosong, jadi halaman publik ini ikut kosong.</p>
        </Peg>
      ) : null}

      {state.products.length > 0 && items.length === 0 ? (
        <Peg tilt="a" accent="paper" className="after">
          <h2>Tidak ada yang cocok</h2>
          <p>Tidak ada nomor untuk kata itu.</p>
        </Peg>
      ) : null}

      <div className="slips">
        {items.map((item, index) => {
          const link =
            state.links.find((row) => row.productId === item.id && row.platform === 'instagram') ??
            state.links.find((row) => row.productId === item.id);
          const href = link?.exampleUrl ?? item.shopeeUrl;
          return (
            <article
              key={item.id}
              className="peg slip"
              data-span={SPANS[index % SPANS.length] ?? 'mid'}
              data-tilt={TILTS[index % TILTS.length] ?? 'a'}
              data-accent={index % 2 === 0 ? 'white' : 'paper'}
            >
              <p className="bio-no">{item.no}</p>
              <h2>{item.title}</h2>
              <p className="mono">{formatRupiah(item.price)}</p>
              <p>{item.category}</p>
              <p>Tautan langsung. Tidak melewati domain demo ini.</p>
              <a className="mono out-link" href={href} target="_blank" rel="noopener noreferrer">
                {href}
              </a>
            </article>
          );
        })}
      </div>
    </Page>
  );
}
