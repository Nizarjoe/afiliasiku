import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Page, Peg, Tag } from '../components/ui';
import { formatRupiah, formatWib } from '../lib/format';
import { summarize, type DayWindow } from '../lib/ringkasan';
import { useApp } from '../state/store';

const TONES = ['pink', 'cyan', 'yellow', 'green', 'orange', 'lilac'] as const;

export function RingkasanPage() {
  const { state, dispatch, reset } = useApp();
  const [days, setDays] = useState<DayWindow>(7);
  const now = Date.now();
  const summary = summarize(state, now, days);
  const maxClick = summary.bars.reduce((peak, bar) => Math.max(peak, bar.clicks), 0);
  const recent = [...state.conversions].sort((a, b) => b.purchasedAt - a.purchasedAt).slice(0, 8);
  const empty = state.products.length === 0 && state.clicks.length === 0;

  return (
    <Page
      title="Ringkasan minggu ini"
      intro="Angka di bawah dihitung dari impor contoh yang tersimpan di papan ini. Bukan tarikan langsung dari Shopee."
    >
      <div className="row-actions">
        <label className="inline-label" htmlFor="periode">
          Periode
          <select
            id="periode"
            value={String(days)}
            onChange={(event) => setDays(event.target.value === '30' ? 30 : 7)}
          >
            <option value="7">7 hari terakhir</option>
            <option value="30">30 hari</option>
          </select>
        </label>
        <Link className="btn" to="/editor">
          + Konten baru
        </Link>
      </div>

      {empty ? (
        <Peg tilt="a" accent="paper">
          <h2>Papan ringkasan kosong</h2>
          <p>Belum ada produk atau impor. Kembalikan data contoh untuk melihat minggu ini.</p>
          <button type="button" className="btn" onClick={reset}>
            Kembalikan data contoh
          </button>
        </Peg>
      ) : (
        <>
          <div className="kpi-row">
            <article className="peg kpi" data-tilt="a" data-accent="yellow" data-span="narrow">
              <p className="eyebrow">Klik (contoh)</p>
              <p className="total-num">{summary.clicks.toLocaleString('id-ID')}</p>
              <p>dari Click Report impor</p>
            </article>
            <article className="peg kpi" data-tilt="b" data-accent="pink" data-span="mid">
              <p className="eyebrow">Pesanan (contoh)</p>
              <p className="total-num">{summary.orders}</p>
              <p>status selesai + tertunda</p>
            </article>
            <article className="peg kpi" data-tilt="c" data-accent="cyan" data-span="wide">
              <p className="eyebrow">Est. komisi (contoh)</p>
              <p className="total-num">{formatRupiah(summary.commission)}</p>
              <p>sebelum PPh dipotong Shopee</p>
            </article>
            <article className="peg kpi" data-tilt="d" data-accent="green" data-span="mid">
              <p className="eyebrow">Posting terbit</p>
              <p className="total-num">
                {summary.published}/{summary.scheduled}
              </p>
              <p>{summary.manualLeft} manual belum ditandai</p>
            </article>
          </div>

          <div className="split split-dash">
            <Peg tilt="e" accent="white">
              <h2>Klik per platform (contoh)</h2>
              <ul className="hbars">
                {summary.bars.map((bar, index) => {
                  const tone = TONES[index % TONES.length] ?? 'pink';
                  const width = maxClick > 0 ? Math.max(bar.clicks > 0 ? 6 : 0, Math.round((bar.clicks / maxClick) * 100)) : 0;
                  return (
                    <li key={bar.key}>
                      <div className="hbars-top">
                        <span>{bar.label}</span>
                        <span className="mono">{bar.clicks}</span>
                      </div>
                      <div className="hbars-track" aria-hidden="true">
                        <span className="hbars-fill" data-tone={tone} style={{ width: `${width}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Peg>
            <Peg tilt="b" accent="paper">
              <h2>Perlu tindakan</h2>
              {summary.dueToday.length > 0 ? (
                <p className="banner banner-bad">
                  {summary.dueToday.length} posting manual berbantu jatuh tempo hari ini: {summary.dueToday.join(', ')}.
                </p>
              ) : (
                <p className="banner banner-ok">Tidak ada posting manual yang jatuh tempo hari ini.</p>
              )}
              {summary.importDays !== null ? (
                <p className="banner">
                  Laporan terakhir diimpor {summary.importDays} hari lalu. Impor ulang dari dashboard Shopee bila ada berkas baru.
                </p>
              ) : (
                <p className="banner">Belum ada berkas laporan di papan ini.</p>
              )}
              <p className="banner banner-ok">
                Aturan anti-spam aktif: maks {state.rules.stage} posting/hari/akun (Tahap {state.rules.stage}), jeda {state.rules.minGapHours} jam, produk sama tidak diulang {state.rules.repeatDays} hari.
              </p>
              <Link className="btn" to="/antrian">
                Buka antrian hari ini
              </Link>
            </Peg>
          </div>

          <Peg tilt="a" accent="white" className="after">
            <h2>Kinerja per produk</h2>
            <div className="only-desk">
              <table className="sheet">
                <thead>
                  <tr>
                    <th scope="col">Produk (contoh)</th>
                    <th scope="col">Platform terbaik</th>
                    <th scope="col">Klik</th>
                    <th scope="col">Pesanan</th>
                    <th scope="col">Komisi</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.products.map((row) => (
                    <tr key={row.id}>
                      <td>{row.title}</td>
                      <td>{row.best}</td>
                      <td className="mono">{row.clicks}</td>
                      <td className="mono">{row.orders}</td>
                      <td className="mono">{formatRupiah(row.commission)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="only-mob cards">
              {summary.products.map((row) => (
                <li key={row.id} className="mob-card">
                  <h3>{row.title}</h3>
                  <dl>
                    <div><dt>Platform terbaik</dt><dd>{row.best}</dd></div>
                    <div><dt>Klik</dt><dd className="mono">{row.clicks}</dd></div>
                    <div><dt>Pesanan</dt><dd className="mono">{row.orders}</dd></div>
                    <div><dt>Komisi</dt><dd className="mono">{formatRupiah(row.commission)}</dd></div>
                  </dl>
                </li>
              ))}
            </ul>
          </Peg>

          <Peg tilt="c" accent="paper" className="after">
            <h2>Pesanan terbaru</h2>
            <p>Delapan pesanan terakhir di papan. Dibatalkan tetap terlihat, tidak masuk jumlah di atas.</p>
            <OrderTable rows={recent} />
          </Peg>

          <Peg tilt="d" accent="white" className="after">
            <h2>Berkas impor</h2>
            {state.imports.length === 0 ? <p>Belum ada berkas.</p> : null}
            <ul className="log">
              {state.imports.map((batch) => (
                <li key={batch.id}>
                  <strong>{batch.fileName}</strong>
                  <Tag kind="info">{batch.kind === 'click' ? 'Klik' : 'Konversi'}</Tag>
                  <span>
                    {batch.accepted} masuk, {batch.rejected} ditolak
                  </span>
                  <time dateTime={new Date(batch.importedAt).toISOString()}>{formatWib(batch.importedAt)}</time>
                  <button type="button" className="btn btn-white" onClick={() => dispatch({ type: 'delete-import', id: batch.id })}>
                    Hapus impor
                  </button>
                </li>
              ))}
            </ul>
          </Peg>
        </>
      )}
    </Page>
  );
}

function OrderTable({ rows }: { rows: { orderId: string; subId: string; status: string; orderValue: number; commission: number; purchasedAt: number }[] }) {
  return (
    <>
      <div className="only-desk">
        <table className="sheet">
          <thead>
            <tr>
              <th scope="col">Order</th>
              <th scope="col">Status</th>
              <th scope="col">Nilai</th>
              <th scope="col">Komisi</th>
              <th scope="col">Waktu</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.orderId}>
                <td className="mono">{row.orderId}</td>
                <td>{row.status}</td>
                <td className="mono">{formatRupiah(row.orderValue)}</td>
                <td className="mono">{formatRupiah(row.commission)}</td>
                <td>{formatWib(row.purchasedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="only-mob cards">
        {rows.map((row) => (
          <li key={row.orderId} className="mob-card">
            <h3 className="mono">{row.orderId}</h3>
            <dl>
              <div><dt>Status</dt><dd>{row.status}</dd></div>
              <div><dt>Komisi</dt><dd className="mono">{formatRupiah(row.commission)}</dd></div>
              <div><dt>Waktu</dt><dd>{formatWib(row.purchasedAt)}</dd></div>
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
