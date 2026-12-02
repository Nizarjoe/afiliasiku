import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { DEMO_LABEL } from '../components/ui';
import { formatRupiah } from '../lib/format';
import { matchesBioQuery, padNo } from '../lib/bioSearch';
import { useApp } from '../state/store';

export function BioPage() {
  const { state } = useApp();
  const [query, setQuery] = useState('');
  const items = useMemo(
    () =>
      [...state.products]
        .sort((a, b) => a.no - b.no)
        .filter((item) => matchesBioQuery(item.no, item.title, query)),
    [state.products, query],
  );

  return (
    <div className="bio-page">
      <a className="skip" href="#bio-isi">Lewati ke konten</a>
      <main id="bio-isi" className="bio-wrap">
        <p className="demo-mark">{DEMO_LABEL}</p>
        <Link className="btn btn-white" to="/">Kembali ke ringkasan</Link>
        <div className="avatar" aria-hidden="true">AK</div>
        <h1>@akun.contoh</h1>
        <p className="sub">Rekomendasi barang rumah dan meja kerja. (contoh)</p>
        <p className="banner">
          Beberapa link di halaman ini adalah link affiliate. Saya bisa mendapat komisi bila kamu membeli lewat link tersebut, tanpa biaya tambahan untukmu.
        </p>
        <div className="field">
          <label htmlFor="q">Cari nomor atau nama produk</label>
          <input id="q" value={query} placeholder="Contoh: 02" onChange={(event) => setQuery(event.target.value)} />
        </div>
        {items.length === 0 ? <p>Tidak ada nomor untuk kata itu.</p> : null}
        <ul className="bio-list">
          {items.map((item, index) => {
            const link = state.links.find((row) => row.productId === item.id && row.customLink) ?? state.links.find((row) => row.productId === item.id);
            const href = link?.customLink || link?.exampleUrl || item.shopeeUrl;
            return (
              <li key={item.id}>
                <a className={`bio-item tilt-${index % 3}`} href={href} target="_blank" rel="noopener noreferrer">
                  <span className="bio-no">No.{padNo(item.no)}</span>
                  <span>
                    <span className="bio-title">{item.title}</span>
                    <span className="bio-meta">{formatRupiah(item.price)} · Lihat di Shopee</span>
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
        <p className="foot-note">Halaman contoh. Tautan mengarah langsung ke link affiliate, tanpa redirect atau penyamaran. Tidak berafiliasi dengan Shopee.</p>
      </main>
    </div>
  );
}
