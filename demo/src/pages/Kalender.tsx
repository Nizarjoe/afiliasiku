import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Field, Page, Peg, StatusBanner, Tag, focusInvalid } from '../components/ui';
import { useAsyncAction } from '../components/useAsyncAction';
import { findViolations } from '../lib/antispam';
import { applyDisclosure, substantive } from '../lib/caption';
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
import { deliveryMode, platformByKey, PLATFORMS, type PlatformKey } from '../lib/platforms';
import { useApp } from '../state/store';
import type { Schedule } from '../lib/types';

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function cellId(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function scheduleDay(epoch: number): string {
  return ymd(wibParts(epoch));
}

export function KalenderPage() {
  const { state, dispatch } = useApp();
  const action = useAsyncAction();
  const formRef = useRef<HTMLFormElement>(null);
  const timeRef = useRef<HTMLInputElement>(null);
  const today = wibParts(Date.now());
  const [cursor, setCursor] = useState({ year: today.year, month: today.month });
  const [selected, setSelected] = useState(ymd(today));
  const [productId, setProductId] = useState(state.products[0]?.id ?? '');
  const [platformKey, setPlatformKey] = useState<PlatformKey>('instagram');
  const [when, setWhen] = useState(() => toWibLocalInput(Date.now()));
  const [caption, setCaption] = useState('');

  useEffect(() => {
    if (!state.products.some((item) => item.id === productId)) {
      setProductId(state.products[0]?.id ?? '');
    }
  }, [state.products, productId]);

  const product = state.products.find((item) => item.id === productId);
  const platform = platformByKey(platformKey);

  useEffect(() => {
    if (!product || !platform) {
      setCaption('');
      return;
    }
    const found = state.variants.find(
      (item) => item.productId === product.id && item.platform === platform.key,
    );
    setCaption(found?.caption ?? '');
  }, [product, platform, state.variants]);

  const cells = useMemo(() => {
    const lead = mondayIndex(cursor.year, cursor.month);
    const count = daysInMonth(cursor.year, cursor.month);
    const prev = shiftMonth(cursor.year, cursor.month, -1);
    const next = shiftMonth(cursor.year, cursor.month, 1);
    const prevCount = daysInMonth(prev.year, prev.month);
    const out: { year: number; month: number; day: number; inMonth: boolean }[] = [];
    for (let i = lead - 1; i >= 0; i -= 1) {
      out.push({ year: prev.year, month: prev.month, day: prevCount - i, inMonth: false });
    }
    for (let day = 1; day <= count; day += 1) {
      out.push({ year: cursor.year, month: cursor.month, day, inMonth: true });
    }
    const filled = lead + count;
    let extra = 1;
    while ((filled + extra - 1) % 7 !== 0) {
      out.push({ year: next.year, month: next.month, day: extra, inMonth: false });
      extra += 1;
    }
    return out;
  }, [cursor]);

  const selectedItems = state.schedules
    .filter((item) => scheduleDay(item.runAt) === selected)
    .sort((a, b) => a.runAt - b.runAt);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void action.run(() => {
      if (!product || !platform) return { ok: false, message: 'Pilih produk dan platform dulu.' };
      const at = parseWibLocal(when);
      if (at === null) return { ok: false, message: 'Ditolak. Waktu tayang tidak terbaca sebagai waktu WIB.' };
      if (!substantive(caption)) {
        return { ok: false, message: 'Caption kurang dari 20 karakter. Penjadwal menolak posting tanpa teks.' };
      }
      const finalText = applyDisclosure(caption);
      if (finalText.length > platform.captionMax) {
        return {
          ok: false,
          message: `Caption melewati batas contoh ${platform.label} (${finalText.length}/${platform.captionMax}).`,
        };
      }
      const link = state.links
        .filter((item) => item.productId === product.id && item.platform === platform.key)
        .sort((a, b) => b.createdAt - a.createdAt)[0];
      if (!link) {
        return {
          ok: false,
          message: `Belum ada sub_id ${platform.label} untuk ${product.title}. Buat dulu di katalog.`,
        };
      }
      const violations = findViolations(
        state.schedules.map((item) => ({
          id: item.id,
          productId: item.productId,
          accountKey: item.platform,
          runAt: item.runAt,
        })),
        {
          productId: product.id,
          productLabel: product.title,
          accountKey: platform.key,
          runAt: at,
        },
      );
      if (violations.length > 0) {
        return { ok: false, message: violations.map((item) => item.message).join('\n') };
      }
      const mode = deliveryMode(platform);
      const schedule: Schedule = {
        id: nid('s'),
        productId: product.id,
        platform: platform.key,
        runAt: at,
        caption: finalText,
        link: link.exampleUrl,
        mode,
        status: mode === 'manual' ? 'due_manual' : 'queued',
        postedUrl: null,
        postedAt: null,
      };
      dispatch({ type: 'add-schedule', schedule });
      setSelected(scheduleDay(at));
      const parts = wibParts(at);
      setCursor({ year: parts.year, month: parts.month });
      return {
        ok: true,
        message: 'Jadwal masuk. Tidak ada pelanggaran jeda 3 jam atau ulang produk 7 hari.',
      };
    });
  }

  return (
    <Page
      title="Kalender"
      intro="Penjadwal menolak jeda di bawah 3 jam dan pengulangan produk yang sama dalam 7 hari pada akun yang sama."
    >
      <div className="split split-cal">
        <div>
          <Peg tilt="a" accent="white">
            <div className="cal-head">
              <h2>{monthLabel(cursor.year, cursor.month)}</h2>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn btn-white"
                  onClick={() => setCursor((cur) => shiftMonth(cur.year, cur.month, -1))}
                >
                  Bulan sebelumnya
                </button>
                <button
                  type="button"
                  className="btn btn-white"
                  onClick={() => {
                    setCursor({ year: today.year, month: today.month });
                    setSelected(ymd(today));
                  }}
                >
                  Hari ini
                </button>
                <button
                  type="button"
                  className="btn btn-white"
                  onClick={() => setCursor((cur) => shiftMonth(cur.year, cur.month, 1))}
                >
                  Bulan berikutnya
                </button>
              </div>
            </div>
            <div className="month" role="group" aria-label={`Bulan ${monthLabel(cursor.year, cursor.month)}`}>
              {WEEKDAYS.map((name) => (
                <div key={name} className="dow">
                  {name}
                </div>
              ))}
              {cells.map((cell) => {
                const key = cellId(cell.year, cell.month, cell.day);
                const count = state.schedules.filter((item) => scheduleDay(item.runAt) === key).length;
                const isToday = key === ymd(today);
                return (
                  <button
                    key={key}
                    type="button"
                    className="day"
                    data-out={cell.inMonth ? 'false' : 'true'}
                    data-selected={key === selected ? 'true' : 'false'}
                    aria-pressed={key === selected}
                    aria-current={isToday ? 'date' : undefined}
                    onClick={() => setSelected(key)}
                  >
                    <span>{cell.day}</span>
                    {count > 0 ? (
                      <span className="count">
                        {count}
                        <span className="sr-only"> posting</span>
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </Peg>
          <Peg tilt="d" accent="paper">
            <h2>Antrian {selected}</h2>
            {selectedItems.length === 0 ? <p>Tidak ada posting pada tanggal ini.</p> : null}
            <ul className="log">
              {selectedItems.map((item) => {
                const plat = platformByKey(item.platform);
                const title = state.products.find((productItem) => productItem.id === item.productId)?.title ?? item.productId;
                return (
                  <li key={item.id} data-account={item.platform} data-product={item.productId}>
                    <strong>{title}</strong>
                    <Tag kind={item.mode === 'auto' ? 'auto' : 'manual'}>{plat?.label ?? item.platform}</Tag>
                    <time dateTime={new Date(item.runAt).toISOString()}>{formatWib(item.runAt)}</time>
                    <span>{item.status === 'due_manual' ? 'Menunggu posting manual' : item.status === 'posted_manual' ? 'Sudah diposting manual' : 'Terjadwal'}</span>
                  </li>
                );
              })}
            </ul>
          </Peg>
        </div>
        <div>
          <Peg tilt="b" accent="yellow">
            <h2>Aturan yang ditegakkan</h2>
            <ul>
              <li>Jeda minimal 3 jam antar posting pada akun yang sama.</li>
              <li>Produk yang sama tidak dijadwalkan ulang ke akun yang sama dalam 7 hari.</li>
            </ul>
            <p className="hint">Batas harian per tahap tidak disimulasikan di demo ini. Caption identik ditolak di editor.</p>
          </Peg>
          <Peg tilt="e" accent="white">
            <h2>Jadwalkan</h2>
            {state.products.length === 0 || !platform ? (
              <p>Tidak ada produk di papan.</p>
            ) : (
              <form ref={formRef} onSubmit={save} noValidate aria-busy={action.busy} aria-label="Jadwalkan posting">
                <fieldset disabled={action.busy} className="stack">
                  <Field id="produk-jadwal" label="Produk">
                    <select value={product?.id ?? ''} onChange={(event) => setProductId(event.target.value)}>
                      {state.products.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field id="platform-jadwal" label="Platform">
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
                  <Field id="waktu-jadwal" label="Waktu tayang (WIB)">
                    <input
                      ref={timeRef}
                      type="datetime-local"
                      value={when}
                      onChange={(event) => setWhen(event.target.value)}
                      required
                    />
                  </Field>
                  <Field id="caption-jadwal" label="Caption" hint="Pengungkapan affiliate ditambahkan saat jadwal masuk.">
                    <textarea rows={5} value={caption} onChange={(event) => setCaption(event.target.value)} required />
                  </Field>
                  <button type="submit" className="btn" disabled={action.busy}>
                    {action.busy ? 'Memeriksa…' : 'Jadwalkan'}
                  </button>
                </fieldset>
              </form>
            )}
            <StatusBanner
              phase={action.phase}
              message={action.message}
              onRetry={() => {
                timeRef.current?.focus();
                focusInvalid(formRef.current);
              }}
            />
          </Peg>
        </div>
      </div>
    </Page>
  );
}
