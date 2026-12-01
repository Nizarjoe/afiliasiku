import { Page, Peg, StatusBanner, Tag } from '../components/ui';
import { useAsyncAction } from '../components/useAsyncAction';
import { formatRupiah, formatWib, formatWibDate } from '../lib/format';
import { platformFromSubId } from '../lib/platforms';
import { commissionByPlatform, commissionTotal, countedConversions } from '../lib/stats';
import { useApp } from '../state/store';

const TONES = ['yellow', 'cyan', 'green', 'orange', 'pink', 'lilac'] as const;

export function DasborPage() {
  const { state, dispatch, reset } = useApp();
  const action = useAsyncAction();
  const rows = [...state.conversions].sort((a, b) => b.purchasedAt - a.purchasedAt);
  const counted = countedConversions(rows);
  const total = commissionTotal(rows);
  const bars = commissionByPlatform(rows);
  const max = bars.reduce((peak, item) => Math.max(peak, item.total), 0);
  const times = counted.map((row) => row.purchasedAt);
  const start = times.length ? Math.min(...times) : null;
  const end = times.length ? Math.max(...times) : null;
  const empty = state.imports.length === 0 && state.conversions.length === 0;

  function reload() {
    void action.run(() => {
      if (empty) return { ok: false, message: 'Tidak ada impor untuk dihitung.' };
      return { ok: true, message: `Jumlah dihitung ulang: ${formatRupiah(total)}.` };
    });
  }

  function remove(id: string) {
    void action.run(() => {
      const batch = state.imports.find((item) => item.id === id);
      if (!batch) return { ok: false, message: 'Impor tidak ditemukan.' };
      dispatch({ type: 'delete-import', id });
      return { ok: true, message: `${batch.fileName} dihapus dari dasbor.` };
    });
  }

  return (
    <Page
      title="Dasbor komisi"
      intro="Jumlah dihitung dari baris impor yang lolos. Mata uang Rupiah. Waktu dalam WIB. Dibatalkan tidak masuk jumlah."
    >
      {empty ? (
        <Peg tilt="a" accent="paper">
          <h2>Papan komisi kosong</h2>
          <p>Belum ada impor. Unggah CSV di halaman impor, atau kembalikan data contoh.</p>
          <div className="row-actions">
            <button type="button" className="btn" onClick={reload} disabled={action.busy}>
              {action.busy ? 'Menghitung…' : 'Muat ulang'}
            </button>
            <button type="button" className="btn btn-white" onClick={reset}>
              Kembalikan data contoh
            </button>
          </div>
          <StatusBanner phase={action.phase} message={action.message} onRetry={reload} />
        </Peg>
      ) : (
        <>
          <div className="split split-dash">
            <Peg tilt="b" accent="yellow">
              <p className="eyebrow">Komisi</p>
              <p className="total-num">{formatRupiah(total)}</p>
              <p>
                {counted.length} pesanan dijumlahkan
                {rows.length !== counted.length ? ` · ${rows.length - counted.length} dibatalkan` : ''}.
              </p>
              {start !== null && end !== null ? (
                <p>
                  Periode {formatWibDate(start)} – {formatWibDate(end)} WIB.
                </p>
              ) : null}
              <button type="button" className="btn btn-white" onClick={reload} disabled={action.busy}>
                {action.busy ? 'Menghitung…' : 'Muat ulang'}
              </button>
              <StatusBanner phase={action.phase} message={action.message} onRetry={reload} />
            </Peg>
            <Peg tilt="d" accent="white">
              <h2>Per platform</h2>
              {bars.length === 0 ? <p>Tidak ada komisi yang dijumlahkan.</p> : null}
              <ul className="hbars">
                {bars.map((item, index) => {
                  const tone = TONES[index % TONES.length] ?? 'yellow';
                  const width = max > 0 ? Math.max(6, Math.round((item.total / max) * 100)) : 0;
                  return (
                    <li key={item.key}>
                      <div className="hbars-top">
                        <span>{item.label}</span>
                        <span className="mono">{formatRupiah(item.total)}</span>
                      </div>
                      <div className="hbars-track" aria-hidden="true">
                        <span className="hbars-fill" data-tone={tone} style={{ width: `${width}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Peg>
          </div>

          <Peg tilt="a" accent="white" className="after">
            <h2>Pesanan</h2>
            <div className="only-desk">
              <table className="sheet">
                <thead>
                  <tr>
                    <th scope="col">Order</th>
                    <th scope="col">Platform</th>
                    <th scope="col">Status</th>
                    <th scope="col">Nilai</th>
                    <th scope="col">Komisi</th>
                    <th scope="col">Waktu</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const platform = platformFromSubId(row.subId);
                    return (
                      <tr key={row.orderId}>
                        <td className="mono">{row.orderId}</td>
                        <td>{platform?.label ?? 'Lainnya'}</td>
                        <td>
                          <Tag kind={row.status === 'dibatalkan' ? 'bad' : row.status === 'tertunda' ? 'info' : 'ok'}>
                            {row.status}
                          </Tag>
                        </td>
                        <td className="mono">{formatRupiah(row.orderValue)}</td>
                        <td className="mono">{formatRupiah(row.commission)}</td>
                        <td>{formatWib(row.purchasedAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <ul className="only-mob cards">
              {rows.map((row) => {
                const platform = platformFromSubId(row.subId);
                return (
                  <li key={row.orderId} className="mob-card">
                    <h3 className="mono">{row.orderId}</h3>
                    <dl>
                      <div>
                        <dt>Platform</dt>
                        <dd>{platform?.label ?? 'Lainnya'}</dd>
                      </div>
                      <div>
                        <dt>Status</dt>
                        <dd>{row.status}</dd>
                      </div>
                      <div>
                        <dt>Nilai</dt>
                        <dd className="mono">{formatRupiah(row.orderValue)}</dd>
                      </div>
                      <div>
                        <dt>Komisi</dt>
                        <dd className="mono">{formatRupiah(row.commission)}</dd>
                      </div>
                      <div>
                        <dt>Waktu</dt>
                        <dd>{formatWib(row.purchasedAt)}</dd>
                      </div>
                    </dl>
                  </li>
                );
              })}
            </ul>
          </Peg>

          <Peg tilt="e" accent="paper" className="after">
            <h2>Berkas impor</h2>
            <ul className="log">
              {state.imports.map((batch) => (
                <li key={batch.id}>
                  <strong>{batch.fileName}</strong>
                  <span>
                    {batch.accepted} masuk, {batch.rejected} ditolak
                  </span>
                  <time dateTime={new Date(batch.importedAt).toISOString()}>{formatWib(batch.importedAt)}</time>
                  <button
                    type="button"
                    className="btn btn-white"
                    disabled={action.busy}
                    onClick={() => remove(batch.id)}
                  >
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
