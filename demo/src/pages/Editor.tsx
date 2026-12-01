import { useEffect, useState, type FormEvent } from 'react';
import { Field, Page, Peg, StatusBanner, Tag, focusInvalid } from '../components/ui';
import { useAsyncAction } from '../components/useAsyncAction';
import { DISCLOSURE, applyDisclosure, sameCaption, substantive } from '../lib/caption';
import { nid } from '../lib/id';
import { modeLabel, platformByKey, PLATFORMS, type PlatformKey } from '../lib/platforms';
import { useApp } from '../state/store';
import { useRef } from 'react';

export function EditorPage() {
  const { state, dispatch } = useApp();
  const action = useAsyncAction();
  const formRef = useRef<HTMLFormElement>(null);
  const [productId, setProductId] = useState(state.products[0]?.id ?? '');
  const [platformKey, setPlatformKey] = useState<PlatformKey>('instagram');
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (!state.products.some((item) => item.id === productId)) {
      setProductId(state.products[0]?.id ?? '');
    }
  }, [state.products, productId]);

  const product = state.products.find((item) => item.id === productId);
  const platform = platformByKey(platformKey) ?? PLATFORMS[0];

  useEffect(() => {
    if (!product || !platform) {
      setDraft('');
      return;
    }
    const found = state.variants.find(
      (item) => item.productId === product.id && item.platform === platform.key,
    );
    setDraft(found?.caption ?? '');
  }, [product, platform, state.variants]);

  if (!platform) return null;

  const finalText = applyDisclosure(draft);
  const count = finalText.length;
  const over = count > platform.captionMax;
  const variants = state.variants.filter((item) => item.productId === product?.id);
  const clash = product
    ? variants.find(
        (item) => item.platform !== platform.key && sameCaption(applyDisclosure(item.caption), finalText),
      )
    : undefined;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(() => {
      if (!product || !platform) return { ok: false, message: 'Pilih produk dulu.' };
      if (!substantive(draft)) {
        return {
          ok: false,
          message: 'Caption kurang dari 20 karakter. Posting butuh teks, bukan hanya tautan.',
        };
      }
      if (finalText.length > platform.captionMax) {
        return {
          ok: false,
          message: `Caption ${platform.label} setelah pengungkapan affiliate ${finalText.length} karakter. Batas contoh ${platform.captionMax}.`,
        };
      }
      if (clash) {
        const other = platformByKey(clash.platform)?.label ?? clash.platform;
        return {
          ok: false,
          message: `Ditolak. Caption ini sama dengan caption ${other} setelah dinormalisasi. Tiap platform perlu teks yang berbeda.`,
        };
      }
      dispatch({
        type: 'save-variant',
        variant: {
          id: nid('v'),
          productId: product.id,
          platform: platform.key,
          caption: draft.trim(),
          updatedAt: Date.now(),
        },
      });
      return { ok: true, message: `Caption tersimpan untuk ${platform.label}.` };
    });
  }

  return (
    <Page
      title="Editor konten"
      intro="Caption per platform. Pratinjau di samping. Teks yang sama di dua platform ditolak."
    >
      {state.products.length === 0 || !product ? (
        <Peg tilt="a">
          <h2>Belum ada produk</h2>
          <p>Isi katalog dulu, lalu kembali ke sini.</p>
        </Peg>
      ) : (
        <div className="split split-editor">
          <Peg tilt="c" accent="white">
            <h2>Caption</h2>
            <form ref={formRef} onSubmit={save} noValidate aria-busy={action.busy}>
              <fieldset disabled={action.busy} className="stack">
                <Field id="produk-editor" label="Produk">
                  <select value={product.id} onChange={(event) => setProductId(event.target.value)}>
                    {state.products.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.no}. {item.title}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id="platform-editor" label="Platform">
                  <select
                    value={platform.key}
                    onChange={(event) => setPlatformKey(event.target.value as PlatformKey)}
                  >
                    {PLATFORMS.map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.label} · {modeLabel(item.mode)} · {item.captionMax}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  id="caption-editor"
                  label="Caption"
                  hint="Pengungkapan affiliate ditambahkan bila kata affiliate belum ada."
                  error={
                    over
                      ? `Gabungan ${count} karakter. Batas contoh ${platform.captionMax}.`
                      : clash
                        ? 'Teks ini sama dengan platform lain.'
                        : undefined
                  }
                >
                  <textarea
                    rows={6}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    required
                  />
                </Field>
                <p className={over ? 'field-error' : 'hint'}>
                  {count} / {platform.captionMax} karakter setelah pengungkapan.
                </p>
                <button type="submit" className="btn" disabled={action.busy}>
                  {action.busy ? 'Menyimpan…' : 'Simpan caption'}
                </button>
              </fieldset>
            </form>
            <StatusBanner
              phase={action.phase}
              message={action.message}
              onRetry={() => focusInvalid(formRef.current)}
            />
            <h3>Yang tersimpan</h3>
            {variants.length === 0 ? <p>Belum ada caption untuk produk ini.</p> : null}
            <ul className="log">
              {PLATFORMS.map((item) => {
                const saved = variants.find((variant) => variant.platform === item.key);
                return (
                  <li key={item.key}>
                    <strong>{item.label}</strong>
                    <Tag kind={item.mode === 'auto' ? 'auto' : item.mode === 'conditional' ? 'conditional' : 'manual'}>
                      {modeLabel(item.mode)}
                    </Tag>
                    <span>{saved ? `${saved.caption.length} karakter tersimpan` : 'belum diisi'}</span>
                  </li>
                );
              })}
            </ul>
          </Peg>
          <Peg tilt="e" accent="cyan" className="preview">
            <h2>Pratinjau {platform.label}</h2>
            <p className="eyebrow">{modeLabel(platform.mode)}</p>
            {draft.trim() ? <p className="preview-body">{draft.trim()}</p> : <p>Isi caption untuk melihat pratinjau.</p>}
            <p className="eyebrow">Pengungkapan</p>
            {draft.toLowerCase().includes('affiliate') ? (
              <p>Kata affiliate sudah ada di caption, jadi tidak ditambah lagi.</p>
            ) : (
              <p>{DISCLOSURE}</p>
            )}
          </Peg>
        </div>
      )}
    </Page>
  );
}
