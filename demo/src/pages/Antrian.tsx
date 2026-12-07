import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Field, Page, Peg, StatusBanner, Tag, focusInvalid } from '../components/ui';
import { useAsyncAction } from '../components/useAsyncAction';
import { findViolations } from '../lib/antispam';
import { applyDisclosure, substantive } from '../lib/caption';
import { copyText } from '../lib/clipboard';
import {
  daysInMonth,
  mondayIndex,
  monthLabel,
  pad2,
  parseWibLocal,
  shiftMonth,
  toWibLocalInput,
  wibParts,
  ymd,
} from '../lib/dates';
import { formatWib } from '../lib/format';
import { nid } from '../lib/id';
import { deliveryMode, modeLabel, PLATFORMS, PLATFORM_INITIAL, platformByKey, type PlatformKey } from '../lib/platforms';
import { queueLabel } from '../lib/ringkasan';
import { useApp } from '../state/store';
import type { Schedule } from '../lib/types';
import { useLocation } from 'react-router-dom';

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

type Prefill = { productId?: string; platform?: PlatformKey; caption?: string; when?: string };

function cellId(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function AntrianPage() {
  const { state, dispatch } = useApp();
  const location = useLocation();
  const prefill = (location.state ?? null) as Prefill | null;
  const action = useAsyncAction();
  const formRef = useRef<HTMLFormElement>(null);
  const timeRef = useRef<HTMLInputElement>(null);
  const today = wibParts(Date.now());
  const [cursor, setCursor] = useState({ year: today.year, month: today.month });
  const [selected, setSelected] = useState(ymd(today));
  const [productId, setProductId] = useState(prefill?.productId ?? state.products[0]?.id ?? '');
  const [platformKey, setPlatformKey] = useState<PlatformKey>(prefill?.platform ?? 'instagram');
  const [when, setWhen] = useState(prefill?.when ?? toWibLocalInput(Date.now()));
  const [caption, setCaption] = useState(prefill?.caption ?? '');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!prefill?.productId) return;
    if (prefill.productId) setProductId(prefill.productId);
    if (prefill.platform) setPlatformKey(prefill.platform);
    if (prefill.caption) setCaption(prefill.caption);
    if (prefill.when) setWhen(prefill.when);
  }, [prefill]);

  const product = state.products.find((item) => item.id === productId);
  const platform = platformByKey(platformKey);

  const cells = useMemo(() => {
    const lead = mondayIndex(cursor.year, cursor.month);
    const count = daysInMonth(cursor.year, cursor.month);
    const prev = shiftMonth(cursor.year, cursor.month, -1);
    const next = shiftMonth(cursor.year, cursor.month, 1);
    const prevCount = daysInMonth(prev.year, prev.month);
    const out: { year: number; month: number; day: number; inMonth: boolean }[] = [];
    for (let i = lead - 1; i >= 0; i -= 1) out.push({ year: prev.year, month: prev.month, day: prevCount - i, inMonth: false });
    for (let day = 1; day <= count; day += 1) out.push({ year: cursor.year, month: cursor.month, day, inMonth: true });
    const filled = lead + count;
    let extra = 1;
    while ((filled + extra - 1) % 7 !== 0) {
      out.push({ year: next.year, month: next.month, day: extra, inMonth: false });
      extra += 1;
    }
    return out;
  }, [cursor]);

  const selectedItems = state.schedules.filter((item) => ymd(wibParts(item.runAt)) === selected).sort((a, b) => a.runAt - b.runAt);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(() => {
      if (!product || !platform) return { ok: false, message: 'Pilih produk dan platform dulu.' };
      const at = parseWibLocal(when);
      if (at === null) return { ok: false, message: 'Ditolak. Waktu tayang tidak terbaca sebagai waktu WIB.' };
      if (!substantive(caption)) return { ok: false, message: 'Caption kurang dari 20 karakter. Penjadwal menolak posting tanpa teks.' };
      const finalText = applyDisclosure(caption);
      if (finalText.length > platform.captionMax) {
        return { ok: false, message: `Caption melewati batas ${platform.label} (${finalText.length}/${platform.captionMax}).` };
      }
      const link = state.links.filter((item) => item.productId === product.id && item.platform === platform.key).sort((a, b) => b.createdAt - a.createdAt)[0];
      const href = link?.customLink || link?.exampleUrl;
      if (!href) return { ok: false, message: `Belum ada sub_id ${platform.label} untuk ${product.title}. Buat dulu di Produk & Link.` };
      const violations = findViolations(
        state.schedules.map((item) => ({ id: item.id, productId: item.productId, accountKey: item.platform, runAt: item.runAt, caption: item.caption })),
        { productId: product.id, productLabel: product.title, accountKey: platform.key, runAt: at, caption: finalText },
        {
          minGapMs: state.rules.minGapHours * 3_600_000,
          repeatMs: state.rules.repeatDays * 86_400_000,
          maxPerDay: state.rules.stage,
          blockIdentical: state.rules.blockIdentical,
        },
      );
      if (violations.length > 0) return { ok: false, message: violations.map((item) => item.message).join('\n') };
      const mode = deliveryMode(platform);
      const schedule: Schedule = {
        id: nid('s'),
        productId: product.id,
        platform: platform.key,
        runAt: at,
        caption: finalText,
        link: href,
        mode,
        status: mode === 'manual' ? 'due_manual' : 'queued',
        postedUrl: null,
        postedAt: null,
      };
      dispatch({ type: 'add-schedule', schedule });
      setSelected(ymd(wibParts(at)));
      const parts = wibParts(at);
      setCursor({ year: parts.year, month: parts.month });
      return { ok: true, message: 'Jadwal masuk. Tidak ada pelanggaran jeda, ulang produk, atau batas tahap.' };
    });
  }

  const reminder = state.rules.reminder === 'telegram_browser' ? 'Telegram bot + notifikasi browser' : 'Hanya notifikasi browser';

  return (
    <Page title="Kalender & antrian" intro="Satu layar untuk melihat hari, menyalin kit manual, dan menolak jadwal yang melanggar aturan.">
      <div className="row-actions legend">
        <Tag kind="auto">Otomatis</Tag>
        <Tag kind="manual">Manual berbantu</Tag>
        <Tag kind="conditional">Bersyarat</Tag>
      </div>
      <div className="split split-cal">
        <Peg tilt="a" accent="white">
          <div className="cal-head">
            <h2>{monthLabel(cursor.year, cursor.month)}</h2>
            <div className="row-actions">
              <button type="button" className="btn btn-white" onClick={() => setCursor((cur) => shiftMonth(cur.year, cur.month, -1))}>Bulan sebelumnya</button>
              <button type="button" className="btn btn-white" onClick={() => { setCursor({ year: today.year, month: today.month }); setSelected(ymd(today)); }}>Hari ini</button>
              <button type="button" className="btn btn-white" onClick={() => setCursor((cur) => shiftMonth(cur.year, cur.month, 1))}>Bulan berikutnya</button>
            </div>
          </div>
          <div className="month" role="group" aria-label={`Bulan ${monthLabel(cursor.year, cursor.month)}`}>
            {WEEKDAYS.map((name) => <div key={name} className="dow">{name}</div>)}
            {cells.map((cell) => {
              const key = cellId(cell.year, cell.month, cell.day);
              const items = state.schedules.filter((item) => ymd(wibParts(item.runAt)) === key);
              return (
                <button
                  key={key}
                  type="button"
                  className="day"
                  data-out={cell.inMonth ? 'false' : 'true'}
                  data-selected={key === selected ? 'true' : 'false'}
                  aria-pressed={key === selected}
                  aria-current={key === ymd(today) ? 'date' : undefined}
                  onClick={() => setSelected(key)}
                >
                  <span>{cell.day}</span>
                  {items.map((item) => (
                    <span key={item.id} className="cal-mark">{PLATFORM_INITIAL[item.platform]}</span>
                  ))}
                </button>
              );
            })}
          </div>
        </Peg>
        <Peg tilt="b" accent="yellow">
          <h2>Jadwalkan</h2>
          <p className="hint">Jeda {state.rules.minGapHours} jam, ulang produk {state.rules.repeatDays} hari, tahap {state.rules.stage} ({state.rules.stage} posting/hari/akun).</p>
          <form ref={formRef} onSubmit={save} noValidate aria-busy={action.busy} aria-label="Jadwalkan posting">
            <fieldset disabled={action.busy} className="stack">
              <Field id="produk-jadwal" label="Produk">
                <select value={product?.id ?? ''} onChange={(event) => setProductId(event.target.value)}>
                  {state.products.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                </select>
              </Field>
              <Field id="platform-jadwal" label="Platform">
                <select value={platform?.key ?? 'instagram'} onChange={(event) => setPlatformKey(event.target.value as PlatformKey)}>
                  {PLATFORMS.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
                </select>
              </Field>
              <Field id="waktu-jadwal" label="Waktu tayang (WIB)">
                <input ref={timeRef} type="datetime-local" value={when} onChange={(event) => setWhen(event.target.value)} required />
              </Field>
              <Field id="caption-jadwal" label="Caption">
                <textarea rows={4} value={caption} onChange={(event) => setCaption(event.target.value)} />
              </Field>
              <button type="submit" className="btn" disabled={action.busy}>{action.busy ? 'Memeriksa…' : 'Jadwalkan'}</button>
            </fieldset>
          </form>
          <StatusBanner phase={action.phase} message={action.message} onRetry={() => { timeRef.current?.focus(); focusInvalid(formRef.current); }} />
        </Peg>
      </div>

      <h2 id="antrian-hari" className="after">Antrian {selected}</h2>
      <p className="hint">Pengingat posting manual: {reminder}. Demo tidak mengirim pesan.</p>
      {note ? <p className="banner" role="status">{note}</p> : null}
      {selectedItems.length === 0 ? <Peg tilt="d" accent="paper"><h2>Antrian kosong</h2><p>Tidak ada posting pada tanggal ini.</p></Peg> : null}
      <div className="stack-loose">
        {selectedItems.map((item) => (
          <QueueCard key={item.id} item={item} onNote={setNote} />
        ))}
      </div>
    </Page>
  );
}

function QueueCard({ item, onNote }: { item: Schedule; onNote: (message: string) => void }) {
  const { state, dispatch } = useApp();
  const [askUrl, setAskUrl] = useState(false);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const product = state.products.find((row) => row.id === item.productId);
  const platform = platformByKey(item.platform);
  const manual = item.mode === 'manual' || platform?.mode === 'conditional';
  const label = queueLabel(item, Date.now());

  function downloadMedia() {
    const names = product?.mediaNames ?? [];
    const body = names.length
      ? names.map((name) => `Media contoh: ${name}\nProduk: ${product?.title ?? ''}\n`).join('\n')
      : 'Tidak ada berkas media pada produk ini.\n';
    const blob = new Blob([body], { type: 'text/plain' });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = names[0] ? `${names[0]}.txt` : 'media-contoh.txt';
    anchor.click();
    URL.revokeObjectURL(href);
    onNote('Mengunduh media (contoh).');
  }

  return (
    <article className="peg queue-card" data-tilt="c" data-accent={manual ? 'pink' : 'white'} data-account={item.platform} data-product={item.productId}>
      <p className="queue-time">{formatWib(item.runAt).split(',')[1]?.trim() ?? formatWib(item.runAt)}</p>
      <div>
        <div className="row-actions">
          <Tag kind={platform?.mode === 'auto' ? 'auto' : platform?.mode === 'conditional' ? 'conditional' : 'manual'}>{platform?.label}</Tag>
          <Tag kind={platform?.mode === 'auto' ? 'auto' : platform?.mode === 'conditional' ? 'conditional' : 'manual'}>{platform ? modeLabel(platform.mode) : item.mode}</Tag>
        </div>
        <h3>{product?.title}</h3>
        <p className="mono">{item.caption}</p>
        {manual && item.status === 'due_manual' ? (
          <div className="row-actions">
            <button type="button" className="btn" onClick={() => { void copyText(`${item.caption}\n${item.link}`).then((ok) => onNote(ok ? 'Teks disalin.' : 'Salin gagal. Pilih teks di kartu, lalu salin manual.')); }}>
              {item.platform === 'x' ? 'Salin teks X' : item.platform === 'whatsapp' ? 'Salin teks WhatsApp' : 'Salin caption + link'}
            </button>
            <button type="button" className="btn btn-cyan" onClick={downloadMedia}>Unduh media</button>
            <button type="button" className="btn btn-white" onClick={() => onNote(`Membuka ${platform?.label ?? 'aplikasi'} (contoh). Demo tidak meninggalkan halaman ini.`)}>
              Buka {platform?.label}
            </button>
            <button type="button" className="btn btn-white" onClick={() => setAskUrl(true)}>Tandai sudah diposting</button>
          </div>
        ) : (
          <Tag kind={label === 'Terbit otomatis' || label === 'Sudah diposting' ? 'ok' : 'info'}>{label}</Tag>
        )}
        {askUrl ? (
          <form
            className="stack after"
            onSubmit={(event) => {
              event.preventDefault();
              try {
                const parsed = new URL(url.trim());
                if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protokol');
              } catch {
                setError('Isi URL postingan yang valid (http atau https).');
                return;
              }
              dispatch({ type: 'mark-posted', id: item.id, url: url.trim(), at: Date.now() });
              onNote('Ditandai sudah diposting.');
              setAskUrl(false);
            }}
          >
            <Field id={`url-${item.id}`} label="URL postingan" error={error || undefined}>
              <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="Tempel URL postingan (contoh)" />
            </Field>
            <button type="submit" className="btn">Simpan</button>
          </form>
        ) : null}
        {item.postedUrl ? <p><a href={item.postedUrl} rel="noopener noreferrer">{item.postedUrl}</a></p> : null}
      </div>
    </article>
  );
}
