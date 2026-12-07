import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CopyButton, Field, Page, Peg, StatusBanner, Tag, focusInvalid } from '../components/ui';
import { useAsyncAction } from '../components/useAsyncAction';
import { parseWibLocal, wibParts, ymd } from '../lib/dates';
import { parseRupiahInput } from '../lib/format';
import { nid } from '../lib/id';
import { fillLabel, lastPostedPhrase, linkFill, subIdBlock } from '../lib/linksBoard';
import { PLATFORMS, type PlatformKey } from '../lib/platforms';
import { buildSubId, exampleCustomLink, shopeeUrlError } from '../lib/subId';
import { useApp } from '../state/store';
import { FeedPanel } from './FeedPanel';
import { useRef } from 'react';

type DraftLink = { platform: PlatformKey; subId: string; exampleUrl: string; customLink: string };

export function ProdukPage() {
  const { state, dispatch } = useApp();
  const formRef = useRef<HTMLFormElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const action = useAsyncAction();
  const linkAction = useAsyncAction();
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('Rp89.000');
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState('');
  const [imageName, setImageName] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [productId, setProductId] = useState(state.products.find((item) => item.id === 'p-lampu')?.id ?? state.products[0]?.id ?? '');
  const [day, setDay] = useState(() => ymd(wibParts(Date.now())));
  const [drafts, setDrafts] = useState<DraftLink[]>([]);
  const [armedId, setArmedId] = useState<string | null>(null);

  useEffect(() => {
    if (!state.products.some((item) => item.id === productId)) {
      setProductId(state.products[0]?.id ?? '');
    }
  }, [state.products, productId]);

  const product = state.products.find((item) => item.id === productId);
  const at = parseWibLocal(`${day}T12:00`);

  const rows = useMemo(() => {
    if (!product || at === null) return [];
    return PLATFORMS.map((platform) => {
      const existing = state.links.find((link) => link.productId === product.id && link.platform === platform.key);
      const built = buildSubId(platform.key, product.title, at);
      const subId = existing?.subId ?? (built.ok ? built.subId : '');
      const exampleUrl = existing?.exampleUrl ?? (built.ok ? exampleCustomLink(product.shopeeUrl, built.subId) ?? '' : '');
      return {
        platform: platform.key,
        label: platform.label,
        mode: platform.mode,
        subId,
        exampleUrl,
        customLink: existing?.customLink ?? '',
      };
    });
  }, [product, at, state.links]);

  useEffect(() => {
    setDrafts(rows.map((row) => ({ platform: row.platform, subId: row.subId, exampleUrl: row.exampleUrl, customLink: row.customLink ?? '' })));
  }, [rows]);

  const savedFill = linkFill(state.links.filter((link) => link.productId === product?.id).map((link) => link.customLink));

  function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Record<string, string> = {};
    const cleanTitle = title.trim();
    if (cleanTitle.length < 3 || cleanTitle.length > 80) next.judul = 'Nama produk 3 sampai 80 karakter.';
    const parsed = parseRupiahInput(price);
    if (parsed === null) next.harga = 'Isi harga seperti Rp89.000 atau 89000.';
    const urlProblem = shopeeUrlError(url.trim());
    if (urlProblem) next.url = urlProblem;
    if (category.trim().length > 40) next.kategori = 'Kategori paling panjang 40 karakter.';
    setErrors(next);
    void action.run(() => {
      if (Object.keys(next).length > 0 || parsed === null) return { ok: false, message: 'Periksa isian yang ditandai.' };
      const no = state.products.reduce((max, item) => Math.max(max, item.no), 0) + 1;
      const id = nid('p');
      dispatch({
        type: 'add-product',
        product: {
          id,
          no,
          title: cleanTitle,
          price: parsed,
          shopeeUrl: url.trim(),
          category: category.trim(),
          imageName,
          baseMessage: '',
          mediaNames: imageName ? [imageName] : [],
        },
      });
      setProductId(id);
      setTitle('');
      setPrice('Rp89.000');
      setUrl('');
      setCategory('');
      setImageName(null);
      setErrors({});
      return { ok: true, message: `Produk nomor ${no} masuk ke papan.` };
    });
  }

  function saveLinks(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void linkAction.run(() => {
      if (!product) return { ok: false, message: 'Pilih produk dulu.' };
      for (const row of drafts) {
        const value = row.customLink.trim();
        if (!value) continue;
        try {
          const parsed = new URL(value);
          if (parsed.protocol !== 'https:') return { ok: false, message: `Link ${row.platform} harus https.` };
        } catch {
          return { ok: false, message: `Link hasil ${row.platform} belum berupa URL.` };
        }
      }
      dispatch({
        type: 'save-custom-links',
        links: drafts.map((row) => ({
          id: nid('l'),
          productId: product.id,
          platform: row.platform,
          subId: row.subId,
          exampleUrl: row.exampleUrl,
          customLink: row.customLink.trim() || null,
          createdAt: Date.now(),
        })),
      });
      return { ok: true, message: 'Link tersimpan di papan ini.' };
    });
  }

  function focusEmptyLink() {
    const empty = drafts.find((row) => !row.customLink.trim());
    const target = document.getElementById(empty ? `link-${empty.platform}` : 'tautan-custom');
    tableRef.current?.scrollIntoView({ block: 'start' });
    target?.focus();
  }

  return (
    <Page
      title="Produk & Link"
      intro="Buat sub_id untuk sembilan platform, tempel link hasil Custom Link, atau unggah Product Feed. Pola an_redir disusun di server dan belum terverifikasi untuk akun ini."
    >
      <FeedPanel />
      <div className="split split-katalog">
        <Peg tilt="a" accent="white">
          <h2>1. Tambah produk</h2>
          <form ref={formRef} onSubmit={saveProduct} noValidate aria-busy={action.busy}>
            <fieldset disabled={action.busy} className="stack">
              <Field id="purl" label="URL produk Shopee" hint="Hanya dicek bentuknya. Halaman tidak dibuka." error={errors.url}>
                <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://shopee.co.id/nama-produk-i.123.456 (contoh)" />
              </Field>
              <Field id="pname" label="Nama produk" error={errors.judul}>
                <input value={title} onChange={(event) => setTitle(event.target.value)} />
              </Field>
              <Field id="pprice" label="Harga" hint="Boleh Rp89.000 atau 89000." error={errors.harga}>
                <input value={price} onChange={(event) => setPrice(event.target.value)} />
              </Field>
              <div className="field">
                <label htmlFor="pfoto">Foto</label>
                <input id="pfoto" type="file" accept="image/*" onChange={(event) => setImageName(event.target.files?.[0]?.name ?? null)} />
                <p className="hint">{imageName ?? 'Foto belum diunggah.'}</p>
              </div>
              <Field id="pkategori" label="Kategori (opsional)" error={errors.kategori}>
                <input value={category} onChange={(event) => setCategory(event.target.value)} />
              </Field>
              <p className="banner">Judul, harga, dan foto diisi manual. Scraping halaman Shopee dilarang S&K (pasal 7.4 h).</p>
              <button type="submit" className="btn" disabled={action.busy}>
                {action.busy ? 'Menyimpan…' : 'Simpan produk'}
              </button>
            </fieldset>
          </form>
          <StatusBanner phase={action.phase} message={action.message} onRetry={() => focusInvalid(formRef.current)} />
        </Peg>

        <Peg tilt="b" accent="yellow">
          <h2>2. Sub_id yang harus dibuat</h2>
          <p>Buka Custom Link di dashboard affiliate Shopee, tempel URL produk, isi Sub_id di bawah, lalu salin link hasilnya ke kolom kanan.</p>
          {product ? (
            <form onSubmit={saveLinks} noValidate aria-busy={linkAction.busy}>
              <fieldset disabled={linkAction.busy} className="stack">
                <Field id="produk-papan" label="Produk di tabel">
                  <select value={product.id} onChange={(event) => setProductId(event.target.value)}>
                    {state.products.map((item) => (
                      <option key={item.id} value={item.id}>{item.no}. {item.title}</option>
                    ))}
                  </select>
                </Field>
                <Field id="tanggal-sub" label="Tanggal acuan (WIB)" hint="Menentukan nomor minggu pada sub_id yang belum tersimpan.">
                  <input type="date" value={day} onChange={(event) => setDay(event.target.value)} />
                </Field>
                <p>
                  Link terisi <Tag kind={savedFill.filled === 9 ? 'ok' : 'manual'}>{fillLabel(savedFill.filled)}</Tag>
                </p>
                <div ref={tableRef} id="tautan-custom">
                  <SubTable
                    drafts={drafts}
                    onChange={(platform, value) =>
                      setDrafts((current) => current.map((row) => (row.platform === platform ? { ...row, customLink: value } : row)))
                    }
                  />
                </div>
                <div className="row-actions">
                  <CopyButton text={subIdBlock(drafts.map((row) => row.subId))} label="Salin semua Sub_id" />
                  <button type="submit" className="btn" disabled={linkAction.busy}>
                    {linkAction.busy ? 'Menyimpan…' : 'Simpan link'}
                  </button>
                </div>
              </fieldset>
            </form>
          ) : (
            <p>Papan produk kosong. Tambah produk di sebelah kiri.</p>
          )}
          <StatusBanner phase={linkAction.phase} message={linkAction.message} onRetry={() => document.getElementById('tautan-custom')?.focus()} />
        </Peg>
      </div>

      <Peg tilt="c" accent="white" className="after">
        <h2>Katalog (contoh)</h2>
        <Catalog
          now={Date.now()}
          armedId={armedId}
          setArmedId={setArmedId}
          onDelete={(id) => dispatch({ type: 'delete-product', id })}
          onComplete={focusEmptyLink}
          onPick={setProductId}
        />
      </Peg>
    </Page>
  );
}

function SubTable({
  drafts,
  onChange,
}: {
  drafts: DraftLink[];
  onChange: (platform: PlatformKey, value: string) => void;
}) {
  return (
    <>
      <div className="only-desk">
        <table className="sheet">
          <thead>
            <tr>
              <th scope="col">Platform</th>
              <th scope="col">Sub_id</th>
              <th scope="col">Link hasil Custom Link</th>
            </tr>
          </thead>
          <tbody>
            {drafts.map((row) => {
              const platform = PLATFORMS.find((item) => item.key === row.platform);
              return (
                <tr key={row.platform}>
                  <td>{platform?.label}</td>
                  <td className="mono">{row.subId}</td>
                  <td>
                    <label className="sr-only" htmlFor={`link-${row.platform}`}>Link hasil {platform?.label}</label>
                    <input id={`link-${row.platform}`} value={row.customLink} onChange={(event) => onChange(row.platform, event.target.value)} placeholder="https://s.shopee.co.id/... (contoh)" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="only-mob cards">
        {drafts.map((row) => {
          const platform = PLATFORMS.find((item) => item.key === row.platform);
          return (
            <li key={row.platform} className="mob-card">
              <h3>{platform?.label}</h3>
              <p className="mono">{row.subId}</p>
              <label htmlFor={`link-m-${row.platform}`}>Link hasil Custom Link</label>
              <input id={`link-m-${row.platform}`} value={row.customLink} onChange={(event) => onChange(row.platform, event.target.value)} />
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Catalog({
  now,
  armedId,
  setArmedId,
  onDelete,
  onComplete,
  onPick,
}: {
  now: number;
  armedId: string | null;
  setArmedId: (id: string | null) => void;
  onDelete: (id: string) => void;
  onComplete: () => void;
  onPick: (id: string) => void;
}) {
  const { state } = useApp();
  return (
    <>
      <div className="only-desk">
        <table className="sheet">
          <thead>
            <tr>
              <th scope="col">No.</th>
              <th scope="col">Produk</th>
              <th scope="col">Link terisi</th>
              <th scope="col">Terakhir diposting</th>
              <th scope="col">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {state.products.map((item) => (
              <CatalogRow key={item.id} id={item.id} now={now} armedId={armedId} setArmedId={setArmedId} onDelete={onDelete} onComplete={onComplete} onPick={onPick} />
            ))}
          </tbody>
        </table>
      </div>
      <ul className="only-mob cards">
        {state.products.map((item) => (
          <li key={item.id} className="mob-card">
            <MobileProduct id={item.id} now={now} armedId={armedId} setArmedId={setArmedId} onDelete={onDelete} onComplete={onComplete} onPick={onPick} />
          </li>
        ))}
      </ul>
    </>
  );
}

function CatalogRow(props: RowProps) {
  return (
    <tr>
      <CatalogCells {...props} />
    </tr>
  );
}

type RowProps = {
  id: string;
  now: number;
  armedId: string | null;
  setArmedId: (id: string | null) => void;
  onDelete: (id: string) => void;
  onComplete: () => void;
  onPick: (id: string) => void;
};

function CatalogCells(props: RowProps) {
  const { state } = useApp();
  const item = state.products.find((row) => row.id === props.id);
  if (!item) return null;
  const fill = linkFill(state.links.filter((link) => link.productId === item.id).map((link) => link.customLink));
  const posted = state.schedules
    .filter((row) => row.productId === item.id && (row.status === 'published' || row.status === 'posted_manual'))
    .map((row) => row.postedAt ?? row.runAt);
  const phrase = lastPostedPhrase(posted, props.now);
  const complete = fill.filled < 9;
  return (
    <>
      <td className="mono">{String(item.no).padStart(2, '0')}</td>
      <td>
        {item.title}
        {item.imageName ? <p className="hint">Foto: {item.imageName}</p> : <p className="hint">Foto belum diunggah</p>}
      </td>
      <td><Tag kind={fill.filled === 9 ? 'ok' : 'manual'}>{fillLabel(fill.filled)}</Tag></td>
      <td>{phrase}</td>
      <td>
        <div className="row-actions">
          {complete ? (
            <button type="button" className="btn" onClick={() => { props.onPick(item.id); props.onComplete(); }}>Lengkapi link</button>
          ) : (
            <Link className="btn btn-white" to={`/editor?produk=${item.id}`}>Buat konten</Link>
          )}
          {props.armedId === item.id ? (
            <>
              <button type="button" className="btn btn-pink" onClick={() => { props.onDelete(item.id); props.setArmedId(null); }}>Ya, hapus</button>
              <button type="button" className="btn btn-white" onClick={() => props.setArmedId(null)}>Batal</button>
            </>
          ) : (
            <button type="button" className="btn btn-white" onClick={() => props.setArmedId(item.id)}>Hapus</button>
          )}
        </div>
      </td>
    </>
  );
}

function MobileProduct(props: RowProps) {
  const { state } = useApp();
  const item = state.products.find((row) => row.id === props.id);
  if (!item) return null;
  const fill = linkFill(state.links.filter((link) => link.productId === item.id).map((link) => link.customLink));
  const posted = state.schedules
    .filter((row) => row.productId === item.id && (row.status === 'published' || row.status === 'posted_manual'))
    .map((row) => row.postedAt ?? row.runAt);
  const complete = fill.filled < 9;
  return (
    <>
      <h3 className="mono">{String(item.no).padStart(2, '0')} {item.title}</h3>
      <p>Link terisi {fillLabel(fill.filled)}. Terakhir diposting: {lastPostedPhrase(posted, props.now)}.</p>
      <div className="row-actions">
        {complete ? (
          <button type="button" className="btn" onClick={() => { props.onPick(item.id); props.onComplete(); }}>Lengkapi link</button>
        ) : (
          <Link className="btn btn-white" to={`/editor?produk=${item.id}`}>Buat konten</Link>
        )}
        {props.armedId === item.id ? (
          <button type="button" className="btn btn-pink" onClick={() => { props.onDelete(item.id); props.setArmedId(null); }}>Ya, hapus</button>
        ) : (
          <button type="button" className="btn btn-white" onClick={() => props.setArmedId(item.id)}>Hapus</button>
        )}
      </div>
    </>
  );
}
