import { useRef, useState } from 'react';
import { Page, Peg, StatusBanner, Tag } from '../components/ui';
import { useAsyncAction } from '../components/useAsyncAction';
import { parseCommissionCsv, type CsvParse, type ParsedRow } from '../lib/csv';
import { formatRupiah } from '../lib/format';
import { nid } from '../lib/id';
import { publicUrl } from '../lib/publicUrl';
import { useApp } from '../state/store';
import type { Conversion } from '../lib/types';

type LineView = {
  line: number;
  kind: 'siap' | 'tolak';
  orderId: string;
  detail: string;
  commission: string;
};

export function ImporPage() {
  const { state, dispatch } = useApp();
  const action = useAsyncAction();
  const inputRef = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<CsvParse | null>(null);
  const [fileName, setFileName] = useState('');
  const [reading, setReading] = useState(false);

  const existing = new Set(state.conversions.map((row) => row.orderId));
  const fresh: ParsedRow[] = [];
  const views: LineView[] = [];
  if (parsed && !parsed.fileError) {
    for (const row of parsed.rows) {
      if (existing.has(row.orderId)) {
        views.push({
          line: row.line,
          kind: 'tolak',
          orderId: row.orderId,
          detail: `order_id ${row.orderId} sudah ada di papan`,
          commission: formatRupiah(row.commission),
        });
      } else {
        fresh.push(row);
        views.push({
          line: row.line,
          kind: 'siap',
          orderId: row.orderId,
          detail: row.status,
          commission: formatRupiah(row.commission),
        });
      }
    }
    for (const error of parsed.errors) {
      views.push({
        line: error.line,
        kind: 'tolak',
        orderId: '—',
        detail: error.message,
        commission: '—',
      });
    }
    views.sort((a, b) => a.line - b.line);
  }

  function readFile(file: File) {
    setReading(true);
    setParsed(null);
    setFileName(file.name);
    if (file.size > 1_000_000) {
      setReading(false);
      action.setPhase('error');
      action.setMessage('Berkas terlalu besar untuk demo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const result = parseCommissionCsv(text);
      setParsed(result);
      setReading(false);
      if (result.fileError) {
        action.setPhase('error');
        action.setMessage(result.fileError);
        return;
      }
      if (result.rows.length === 0) {
        action.setPhase('error');
        action.setMessage('Tidak ada baris yang lolos. Perbaiki berkas, lalu pilih ulang.');
        return;
      }
      action.setPhase('idle');
      action.setMessage('');
    };
    reader.onerror = () => {
      setReading(false);
      action.setPhase('error');
      action.setMessage('Berkas tidak terbaca.');
    };
    reader.readAsText(file);
  }

  function commit() {
    if (!parsed || parsed.fileError) return;
    const accepted = fresh;
    const rejected = views.filter((item) => item.kind === 'tolak').length;
    void action.run(() => {
      if (accepted.length === 0) {
        return { ok: false, message: 'Tidak ada baris yang lolos untuk dimasukkan.' };
      }
      const importId = nid('imp');
      const rows: Conversion[] = accepted.map((row) => ({
        orderId: row.orderId,
        subId: row.subId,
        status: row.status,
        orderValue: row.orderValue,
        commission: row.commission,
        purchasedAt: row.purchasedAt,
        importId,
      }));
      dispatch({
        type: 'import-rows',
        batch: {
          id: importId,
          fileName,
          kind: 'conversion',
          importedAt: Date.now(),
          accepted: rows.length,
          rejected,
        },
        rows,
      });
      return {
        ok: true,
        message: `${rows.length} baris masuk ke dasbor.${rejected ? ` ${rejected} baris ditolak.` : ''}`,
      };
    });
  }

  const busy = reading || action.busy;

  return (
    <Page
      title="Impor komisi"
      intro="Berkas CSV dibaca di peramban. Kolom yang hilang dan baris rusak dilaporkan di sini, tidak dikirim ke server."
    >
      <div className="split split-impor">
        <Peg tilt="b" accent="white">
          <h2>Berkas</h2>
          <p>Kolom wajib: order_id, sub_id, status, nilai_pesanan, komisi, waktu_pembelian. Pemisah koma. Angka tanpa titik ribuan.</p>
          <div className="row-actions">
            <a className="btn" href={publicUrl('contoh-komisi.csv')} download>
              Unduh CSV bersih
            </a>
            <a className="btn btn-white" href={publicUrl('contoh-komisi-cacat.csv')} download>
              Unduh CSV cacat
            </a>
          </div>
          <form
            className="stack after"
            onSubmit={(event) => {
              event.preventDefault();
              commit();
            }}
            aria-busy={busy}
          >
            <fieldset disabled={busy}>
              <div className="field">
                <label htmlFor="berkas-csv">Berkas CSV</label>
                <input
                  ref={inputRef}
                  id="berkas-csv"
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) readFile(file);
                  }}
                />
              </div>
              <button type="submit" className="btn" disabled={busy || fresh.length === 0}>
                {action.busy ? 'Memasukkan…' : 'Masukkan baris yang lolos'}
              </button>
              {parsed && fresh.length === 0 && !parsed.fileError ? (
                <p className="hint">Tidak ada baris siap masuk.</p>
              ) : null}
            </fieldset>
          </form>
          <StatusBanner
            phase={action.phase}
            message={action.message}
            onRetry={() => inputRef.current?.focus()}
          />
        </Peg>
        <Peg tilt="d" accent="paper">
          <h2>Hasil periksa</h2>
          {!parsed ? <p>Belum ada berkas yang diperiksa.</p> : null}
          {parsed?.fileError ? <p>Periksa pesan di kiri, lalu pilih berkas lain.</p> : null}
          {fileName && parsed && !parsed.fileError ? (
            <p>
              {fileName}: {fresh.length} siap, {views.filter((item) => item.kind === 'tolak').length} ditolak.
            </p>
          ) : null}
        </Peg>
      </div>
      {views.length > 0 ? <Preview views={views} /> : null}
    </Page>
  );
}

function Preview({ views }: { views: LineView[] }) {
  return (
    <Peg tilt="a" accent="white" className="after">
      <h2>Baris</h2>
      <div className="only-desk">
        <table className="sheet">
          <thead>
            <tr>
              <th scope="col">Baris</th>
              <th scope="col">Order</th>
              <th scope="col">Komisi</th>
              <th scope="col">Hasil</th>
            </tr>
          </thead>
          <tbody>
            {views.map((item) => (
              <tr key={`${item.line}-${item.orderId}-${item.detail}`}>
                <td className="mono">{item.line}</td>
                <td className="mono">{item.orderId}</td>
                <td className="mono">{item.commission}</td>
                <td>
                  <Tag kind={item.kind === 'siap' ? 'ok' : 'bad'}>{item.kind === 'siap' ? 'Siap masuk' : 'Ditolak'}</Tag>{' '}
                  {item.detail}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="only-mob cards">
        {views.map((item) => (
          <li key={`m-${item.line}-${item.detail}`} className="mob-card">
            <h3>Baris {item.line}</h3>
            <dl>
              <div>
                <dt>Order</dt>
                <dd className="mono">{item.orderId}</dd>
              </div>
              <div>
                <dt>Komisi</dt>
                <dd className="mono">{item.commission}</dd>
              </div>
              <div>
                <dt>Hasil</dt>
                <dd>
                  <Tag kind={item.kind === 'siap' ? 'ok' : 'bad'}>{item.kind === 'siap' ? 'Siap masuk' : 'Ditolak'}</Tag>{' '}
                  {item.detail}
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </Peg>
  );
}
