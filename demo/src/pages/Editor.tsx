import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Field, Page, Peg, StatusBanner, Tag, focusInvalid } from '../components/ui';
import { useAsyncAction } from '../components/useAsyncAction';
import { DISCLOSURE, applyDisclosure, findIdenticalPairs, substantive } from '../lib/caption';
import { parseWibLocal, toWibLocalInput } from '../lib/dates';
import { nid } from '../lib/id';
import { modeLabel, PLATFORMS, platformByKey, type PlatformKey } from '../lib/platforms';
import { buildSubId } from '../lib/subId';
import { useApp } from '../state/store';
import { useRef } from 'react';

export function EditorPage() {
  const { state, dispatch } = useApp();
  const action = useAsyncAction();
  const formRef = useRef<HTMLFormElement>(null);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const requested = params.get('produk');
  const [productId, setProductId] = useState(requested ?? state.products.find((item) => item.id === 'p-lampu')?.id ?? state.products[0]?.id ?? '');
  const [platformKey, setPlatformKey] = useState<PlatformKey>('instagram');
  const [draft, setDraft] = useState('');
  const [when, setWhen] = useState(() => toWibLocalInput(Date.now()));
  const [checkNote, setCheckNote] = useState('');

  useEffect(() => {
    if (requested && state.products.some((item) => item.id === requested)) setProductId(requested);
  }, [requested, state.products]);

  useEffect(() => {
    if (!state.products.some((item) => item.id === productId)) {
      setProductId(state.products[0]?.id ?? '');
    }
  }, [state.products, productId]);

  const product = state.products.find((item) => item.id === productId);
  const platform = platformByKey(platformKey);

  useEffect(() => {
    if (!product || !platform) {
      setDraft('');
      return;
    }
    const found = state.variants.find((item) => item.productId === product.id && item.platform === platform.key);
    setDraft(found?.caption ?? product.baseMessage);
  }, [product, platform, state.variants]);

  const finalText = applyDisclosure(draft);
  const over = platform ? finalText.length > platform.captionMax : false;
  const sub = product && platform ? buildSubId(platform.key, product.title, parseWibLocal(`${toWibLocalInput(Date.now()).slice(0, 10)}T12:00`) ?? Date.now()) : null;

  const pairs = useMemo(() => {
    if (!product || !platform) return [];
    const captions = PLATFORMS.map((item) => ({
      platform: item.label,
      text: item.key === platform.key ? draft : (state.variants.find((variant) => variant.productId === product.id && variant.platform === item.key)?.caption ?? ''),
    }));
    return findIdenticalPairs(captions);
  }, [product, platform, draft, state.variants]);

  function checkDup() {
    if (pairs.length === 0) {
      setCheckNote('Tidak ada caption identik antar platform.');
      return;
    }
    setCheckNote(pairs.map((pair) => `${pair.a} sama dengan ${pair.b}.`).join(' '));
  }

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(() => {
      if (!product || !platform) return { ok: false, message: 'Pilih produk dulu.' };
      if (!substantive(draft)) return { ok: false, message: 'Caption kurang dari 20 karakter. Posting butuh teks, bukan hanya tautan.' };
      if (finalText.length > platform.captionMax) {
        return { ok: false, message: `Caption ${platform.label} setelah pengungkapan ${finalText.length} karakter. Batas ${platform.captionMax}.` };
      }
      if (state.rules.blockIdentical && pairs.length > 0) {
        const pair = pairs[0];
        return { ok: false, message: `Ditolak. Caption ${pair?.a ?? platform.label} sama dengan ${pair?.b ?? 'platform lain'} setelah dinormalisasi.` };
      }
      dispatch({
        type: 'save-variant',
        variant: { id: nid('v'), productId: product.id, platform: platform.key, caption: draft.trim(), updatedAt: Date.now() },
      });
      return { ok: true, message: `Caption tersimpan untuk ${platform.label}.` };
    });
  }

  function goSchedule() {
    if (!product || !platform) return;
    navigate('/antrian', {
      state: { productId: product.id, platform: platform.key, caption: draft, when },
    });
  }

  if (!platform) return null;

  return (
    <Page
      title="Editor konten multi-platform"
      intro="Konten induk jadi bahan varian. Tiap platform punya caption, sub_id, dan jadwal sendiri."
    >
      <div className="row-actions">
        <button type="button" className="btn btn-white" onClick={checkDup}>Cek teks ganda</button>
        <button type="button" className="btn" onClick={goSchedule}>Jadwalkan</button>
      </div>
      {checkNote ? <p className="banner" role="status">{checkNote}</p> : null}
      {!product ? (
        <Peg tilt="a"><h2>Belum ada produk</h2><p>Isi Produk & Link dulu.</p></Peg>
      ) : (
        <div className="split split-editor">
          <Peg tilt="c" accent="white">
            <h2>Konten induk</h2>
            <form
              ref={formRef}
              onSubmit={(event) => {
                event.preventDefault();
                dispatch({
                  type: 'patch-product',
                  id: product.id,
                  patch: { baseMessage: product.baseMessage },
                });
              }}
            >
              <Field id="prod" label="Produk">
                <select value={product.id} onChange={(event) => setProductId(event.target.value)}>
                  {state.products.map((item) => (
                    <option key={item.id} value={item.id}>{item.title}</option>
                  ))}
                </select>
              </Field>
              <div className="field">
                <label>Media</label>
                <div className="row-actions">
                  {product.mediaNames.map((name) => <span key={name} className="tag" data-kind="info">{name}</span>)}
                  <label className="btn btn-white">
                    + Unggah
                    <input
                      className="sr-only"
                      type="file"
                      accept="image/*,video/*"
                      onChange={(event) => {
                        const name = event.target.files?.[0]?.name;
                        if (!name) return;
                        dispatch({
                          type: 'patch-product',
                          id: product.id,
                          patch: { mediaNames: [...product.mediaNames, name], imageName: product.imageName ?? name },
                        });
                      }}
                    />
                  </label>
                </div>
              </div>
              <Field id="base" label="Pesan utama">
                <textarea
                  rows={4}
                  value={product.baseMessage}
                  onChange={(event) => dispatch({ type: 'patch-product', id: product.id, patch: { baseMessage: event.target.value } })}
                />
              </Field>
              <p className="banner banner-ok">Pengungkapan affiliate otomatis ditambahkan ke setiap varian.</p>
            </form>
          </Peg>
          <Peg tilt="e" accent="cyan">
            <h2>Varian per platform</h2>
            <div className="tabs" role="tablist" aria-label="Platform">
              {PLATFORMS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={item.key === platform.key}
                  onClick={() => setPlatformKey(item.key)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <form onSubmit={save} noValidate aria-busy={action.busy}>
              <fieldset disabled={action.busy} className="stack">
                <div className="row-actions">
                  <Tag kind={platform.mode === 'auto' ? 'auto' : platform.mode === 'conditional' ? 'conditional' : 'manual'}>{modeLabel(platform.mode)}</Tag>
                  <span className="tag">Sub_id: {sub?.ok ? sub.subId : 'belum tersusun'}</span>
                </div>
                <Field
                  id="cap"
                  label={`Caption ${platform.label}`}
                  error={over ? `Gabungan ${finalText.length} karakter. Batas ${platform.captionMax}.` : undefined}
                >
                  <textarea id="cap" rows={5} value={draft} onChange={(event) => setDraft(event.target.value)} />
                </Field>
                <p className={over ? 'field-error' : 'counter'}>{finalText.length} / {platform.captionMax} karakter</p>
                {(platform.key === 'instagram' || platform.key === 'tiktok') ? (
                  <p className="banner">Link di caption tidak bisa diklik di platform ini. Arahkan ke link-in-bio dengan nomor produk.</p>
                ) : null}
                <Field id="when" label="Jadwal">
                  <input type="datetime-local" value={when} onChange={(event) => setWhen(event.target.value)} />
                </Field>
                <button type="submit" className="btn" disabled={action.busy}>{action.busy ? 'Menyimpan…' : 'Simpan caption'}</button>
              </fieldset>
            </form>
            <StatusBanner phase={action.phase} message={action.message} onRetry={() => focusInvalid(formRef.current)} />
            <h3>Pratinjau {platform.label}</h3>
            <p className="preview-body">{draft.trim() || 'Isi caption untuk melihat pratinjau.'}</p>
            <p className="eyebrow">Pengungkapan</p>
            <p>{draft.toLowerCase().includes('affiliate') ? 'Kata affiliate sudah ada di caption.' : DISCLOSURE}</p>
          </Peg>
        </div>
      )}
    </Page>
  );
}
