import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CopyButton, Field, Page, Peg, StatusBanner, Tag, focusInvalid } from '../components/ui';
import { useAsyncAction } from '../components/useAsyncAction';
import { nid } from '../lib/id';
import { deliveryMode, modeLabel, platformByKey, PLATFORMS, type PlatformKey } from '../lib/platforms';
import { buildSubId, exampleCustomLink, shopeeUrlError } from '../lib/subId';
import { formatRupiah } from '../lib/format';
import { parseWibLocal, wibParts, ymd } from '../lib/dates';
import { useApp } from '../state/store';

const SPANS = ['narrow', 'wide', 'mid'] as const;
const ACCENTS = ['white', 'paper', 'cyan'] as const;
const TILTS = ['a', 'b', 'c', 'd', 'e'] as const;

export function KatalogPage() {
  const { state, dispatch, reset } = useApp();
  const formRef = useRef<HTMLFormElement>(null);
  const linkRef = useRef<HTMLFormElement>(null);
  const productAction = useAsyncAction();
  const linkAction = useAsyncAction();
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [armedId, setArmedId] = useState<string | null>(null);

  const [productId, setProductId] = useState(state.products[0]?.id ?? '');
  const [platformKey, setPlatformKey] = useState<PlatformKey>('instagram');
  const [day, setDay] = useState(() => ymd(wibParts(Date.now())));

  useEffect(() => {
    if (!state.products.some((item) => item.id === productId)) {
      setProductId(state.products[0]?.id ?? '');
    }
  }, [state.products, productId]);

  const product = state.products.find((item) => item.id === productId);
  const platform = platformByKey(platformKey) ?? PLATFORMS[0];
  const at = parseWibLocal(`${day}T12:00`);
  const built = product && platform && at !== null ? buildSubId(platform.key, product.title, at) : null;
  const example = built?.ok && product ? exampleCustomLink(product.shopeeUrl, built.subId) : null;
  const saved =
    built?.ok && product && platform
      ? state.links.find(
          (item) =>
            item.productId === product.id && item.platform === platform.key && item.subId === built.subId,
        )
      : undefined;

  function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Record<string, string> = {};
    const cleanTitle = title.trim();
    if (cleanTitle.length < 3 || cleanTitle.length > 80) {
      next.judul = 'Judul 3 sampai 80 karakter.';
    }
    if (!/^\d+$/.test(price) || Number(price) <= 0 || Number(price) > 1_000_000_000) {
      next.harga = 'Harga bilangan bulat Rupiah, lebih dari 0.';
    }
    const urlProblem = shopeeUrlError(url.trim());
    if (urlProblem) next.url = urlProblem;
    const cleanCategory = category.trim();
    if (cleanCategory.length < 2 || cleanCategory.length > 40) {
      next.kategori = 'Kategori 2 sampai 40 karakter.';
    }
    setErrors(next);
    void productAction.run(() => {
      if (Object.keys(next).length > 0) {
        return { ok: false, message: 'Periksa isian yang ditandai.' };
      }
      const no = state.products.reduce((max, item) => Math.max(max, item.no), 0) + 1;
      const id = nid('p');
      dispatch({
        type: 'add-product',
        product: {
          id,
          no,
          title: cleanTitle,
          price: Number(price),
          shopeeUrl: url.trim(),
          category: cleanCategory,
          imageName: null,
          baseMessage: '',
          mediaNames: [],
        },
      });
      setProductId(id);
      setTitle('');
      setPrice('');
      setUrl('');
      setCategory('');
      setErrors({});
      return { ok: true, message: `Produk nomor ${no} masuk ke papan.` };
    });
  }

  function saveLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void linkAction.run(() => {
      if (!product || !platform) return { ok: false, message: 'Pilih produk dan platform dulu.' };
      if (!built || !built.ok || !example) {
        return { ok: false, message: built && !built.ok ? built.reason : 'sub_id tidak tersusun.' };
      }
      if (saved) {
        return { ok: true, message: 'sub_id ini sudah ada di papan. Pakai ulang, jangan buat baru.' };
      }
      dispatch({
        type: 'save-link',
        link: {
          id: nid('l'),
          productId: product.id,
          platform: platform.key,
          subId: built.subId,
          exampleUrl: example,
          customLink: null,
          createdAt: Date.now(),
        },
      });
      return { ok: true, message: 'sub_id tersimpan. Tempel URL contoh ini ke Custom Link Shopee.' };
    });
  }

  return (
    <Page
      title="Katalog produk"
      intro="Daftar produk dan sub_id untuk Custom Link. URL di bawah disusun di peramban, tidak dikirim ke Shopee."
    >
      <div className="split split-katalog">
        <Peg tilt="a" accent="white">
          <h2>Produk baru</h2>
          {state.products.length === 0 ? (
            <p>Papan produk kosong. Isi formulir ini, atau kembalikan data contoh.</p>
          ) : null}
          <form ref={formRef} onSubmit={saveProduct} noValidate aria-busy={productAction.busy}>
            <fieldset disabled={productAction.busy} className="stack">
              <Field id="judul" label="Judul" error={errors.judul}>
                <input value={title} onChange={(event) => setTitle(event.target.value)} required />
              </Field>
              <Field id="harga" label="Harga (Rupiah)" hint="Angka polos, contoh 259000." error={errors.harga}>
                <input
                  inputMode="numeric"
                  value={price}
                  onChange={(event) => setPrice(event.target.value)}
                  required
                />
              </Field>
              <Field
                id="url-shopee"
                label="URL Shopee"
                hint="Hanya dicek bentuknya. Halaman tidak dibuka."
                error={errors.url}
              >
                <input
                  type="url"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  required
                />
              </Field>
              <Field id="kategori" label="Kategori" error={errors.kategori}>
                <input value={category} onChange={(event) => setCategory(event.target.value)} required />
              </Field>
              <button type="submit" className="btn" disabled={productAction.busy}>
                {productAction.busy ? 'Menyimpan…' : 'Simpan produk'}
              </button>
            </fieldset>
          </form>
          <StatusBanner
            phase={productAction.phase}
            message={productAction.message}
            onRetry={() => focusInvalid(formRef.current)}
          />
          {state.products.length === 0 ? (
            <p className="after">
              <button type="button" className="btn btn-white" onClick={reset}>
                Kembalikan data contoh
              </button>
            </p>
          ) : null}
        </Peg>

        <Peg tilt="b" accent="yellow">
          <h2>Mesin sub_id</h2>
          <p className="hint">
            Bentuk platform-produk-minggu. Huruf kecil, angka, tanda hubung, maks 50 karakter. Tidak memanggil Shopee.
          </p>
          {state.products.length === 0 || !platform ? (
            <p>Tidak ada produk. Isi katalog dulu.</p>
          ) : (
            <form ref={linkRef} onSubmit={saveLink} noValidate aria-busy={linkAction.busy}>
              <fieldset disabled={linkAction.busy} className="stack">
                <Field id="produk-sub" label="Produk">
                  <select value={product?.id ?? ''} onChange={(event) => setProductId(event.target.value)}>
                    {state.products.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.no}. {item.title}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id="platform-sub" label="Platform">
                  <select
                    value={platform.key}
                    onChange={(event) => setPlatformKey(event.target.value as PlatformKey)}
                  >
                    {PLATFORMS.map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id="tanggal-sub" label="Tanggal acuan (WIB)" hint="Menentukan nomor minggu ISO.">
                  <input type="date" value={day} onChange={(event) => setDay(event.target.value)} required />
                </Field>
                {built?.ok ? (
                  <div>
                    <p>
                      Minggu ISO {String(built.week).padStart(2, '0')}
                      {saved ? ' · sudah ada di papan, pakai ulang' : ' · belum disimpan'}
                    </p>
                    <p className="output mono" id="hasil-sub">
                      {built.subId}
                    </p>
                    <p>Contoh URL. Tidak dikirim ke Shopee.</p>
                    <p className="output mono">{example}</p>
                    <div className="row-actions">
                      <CopyButton text={built.subId} label="Salin sub_id" />
                      {example ? <CopyButton text={example} label="Salin URL contoh" /> : null}
                    </div>
                  </div>
                ) : (
                  <p className="field-error" role="alert">
                    {built && !built.ok ? built.reason : 'Tanggal acuan tidak terbaca.'}
                  </p>
                )}
                <button type="submit" className="btn" disabled={linkAction.busy || !built?.ok}>
                  {linkAction.busy ? 'Menyimpan…' : 'Simpan sub_id'}
                </button>
              </fieldset>
            </form>
          )}
          <StatusBanner phase={linkAction.phase} message={linkAction.message} onRetry={() => linkRef.current?.querySelector('select')?.focus()} />
        </Peg>
      </div>

      <div className="slips">
        {state.products.map((item, index) => {
          const links = state.links.filter((link) => link.productId === item.id);
          return (
            <article
              key={item.id}
              className="peg slip"
              data-span={SPANS[index % SPANS.length]}
              data-tilt={TILTS[index % TILTS.length]}
              data-accent={ACCENTS[index % ACCENTS.length]}
            >
              <p className="eyebrow">
                No. {item.no} · {item.category}
              </p>
              <h2>{item.title}</h2>
              <p className="mono">{formatRupiah(item.price)}</p>
              <p className="swatch" aria-hidden="true">
                Foto belum diunggah
              </p>
              {links.length === 0 ? (
                <p>Belum ada sub_id.</p>
              ) : (
                <ul className="mini">
                  {links.map((link) => {
                    const plat = platformByKey(link.platform);
                    return (
                      <li key={link.id}>
                        <Tag kind={plat?.mode === 'auto' ? 'auto' : plat?.mode === 'conditional' ? 'conditional' : 'manual'}>
                          {plat ? modeLabel(plat.mode) : link.platform}
                        </Tag>{' '}
                        <span className="mono">{link.subId}</span>
                        <span className="sr-only">
                          {plat?.label}. Mode {plat ? deliveryMode(plat) : 'manual'}.
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {armedId === item.id ? (
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn btn-pink"
                    onClick={() => {
                      dispatch({ type: 'delete-product', id: item.id });
                      setArmedId(null);
                    }}
                  >
                    Ya, hapus
                  </button>
                  <button type="button" className="btn btn-white" onClick={() => setArmedId(null)}>
                    Batal
                  </button>
                </div>
              ) : (
                <button type="button" className="btn btn-white" onClick={() => setArmedId(item.id)}>
                  Hapus produk
                </button>
              )}
            </article>
          );
        })}
      </div>
    </Page>
  );
}
