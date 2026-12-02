import { useMemo, useState } from 'react';
import { Page, Peg, StatusBanner, Tag } from '../components/ui';
import { useAsyncAction } from '../components/useAsyncAction';
import { nid } from '../lib/id';
import {
  CLICK_SAMPLE,
  CONVERSION_SAMPLE,
  applyMapping,
  fieldChoices,
  fieldLabel,
  guessMapping,
  readMatrix,
  type ColumnField,
} from '../lib/importMap';
import { publicUrl } from '../lib/publicUrl';
import type { ImportKind } from '../lib/types';
import { useApp } from '../state/store';

export function ImporPage() {
  const { state, dispatch } = useApp();
  const action = useAsyncAction();
  const [kind, setKind] = useState<ImportKind>('conversion');
  const [fileName, setFileName] = useState('');
  const [matrix, setMatrix] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, ColumnField>>({});
  const [saveTemplate, setSaveTemplate] = useState(true);
  const [dragging, setDragging] = useState(false);

  const headers = matrix[0]?.map((cell) => cell.trim()) ?? [];
  const existing = useMemo(() => {
    if (kind === 'click') return new Set(state.clicks.map((row) => `${row.subId}|${row.day}`));
    return new Set(state.conversions.map((row) => row.orderId));
  }, [kind, state.clicks, state.conversions]);
  const parsed = matrix.length > 0 ? applyMapping(matrix, mapping, kind, existing) : null;

  function loadMatrix(name: string, next: string[][]) {
    const head = next[0]?.map((cell) => cell.trim()) ?? [];
    const saved = state.templates.find((item) => item.kind === kind && head.every((header) => header in item.map));
    setFileName(name);
    setMatrix(next);
    setMapping(saved?.map ?? guessMapping(head, kind));
    action.setPhase('idle');
    action.setMessage('');
  }

  async function readFile(file: File) {
    action.setPhase('submitting');
    try {
      if (file.size > 2_000_000) {
        action.setPhase('error');
        action.setMessage('Berkas terlalu besar untuk demo.');
        return;
      }
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.xlsx')) {
        const XLSX = await import('xlsx');
        const book = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        const sheetName = book.SheetNames[0];
        const sheet = sheetName ? book.Sheets[sheetName] : undefined;
        if (!sheet) {
          action.setPhase('error');
          action.setMessage('Lembar pertama XLSX kosong.');
          return;
        }
        const rows = XLSX.utils.sheet_to_json<(string | number | null)[]>(sheet, { header: 1, raw: false });
        loadMatrix(file.name, rows.map((row) => (Array.isArray(row) ? row : []).map((cell) => String(cell ?? ''))));
        return;
      }
      loadMatrix(file.name, readMatrix(await file.text()));
    } catch {
      action.setPhase('error');
      action.setMessage('Berkas tidak terbaca. Coba CSV atau XLSX.');
    }
  }

  function useSample() {
    const text = kind === 'click' ? CLICK_SAMPLE : CONVERSION_SAMPLE;
    loadMatrix(kind === 'click' ? 'laporan-klik-contoh.csv' : 'laporan-konversi-contoh.csv', readMatrix(text));
  }

  function commit() {
    if (!parsed || parsed.fileError) return;
    void action.run(() => {
      const importId = nid('imp');
      if (kind === 'click') {
        if (parsed.clicks.length === 0) return { ok: false, message: 'Tidak ada baris klik yang lolos.' };
        dispatch({
          type: 'import-clicks',
          batch: { id: importId, fileName, kind, importedAt: Date.now(), accepted: parsed.clicks.length, rejected: parsed.errors.length },
          rows: parsed.clicks.map((row) => ({ id: nid('klik'), subId: row.subId, day: row.day, clicks: row.clicks, importId })),
        });
      } else {
        if (parsed.conversions.length === 0) return { ok: false, message: 'Tidak ada baris yang lolos untuk dimasukkan.' };
        dispatch({
          type: 'import-rows',
          batch: { id: importId, fileName, kind, importedAt: Date.now(), accepted: parsed.conversions.length, rejected: parsed.errors.length },
          rows: parsed.conversions.map((row) => ({ ...row, importId })),
        });
      }
      if (saveTemplate) {
        dispatch({ type: 'save-template', template: { id: nid('tpl'), name: fileName || 'template', kind, map: mapping } });
      }
      const accepted = kind === 'click' ? parsed.clicks.length : parsed.conversions.length;
      return { ok: true, message: `${accepted} baris diimpor, ${parsed.errors.length} ditolak.` };
    });
  }

  return (
    <Page title="Impor laporan Shopee" intro="Pilih jenis laporan, jatuhkan berkas, lalu sesuaikan kolom. Baris rusak tetap terlihat dan tidak masuk.">
      <p className="banner banner-bad">Format kolom ekspor Shopee belum terverifikasi. Karena itu pemetaan kolom bisa diatur dan disimpan sebagai template.</p>
      <div className="split split-impor">
        <Peg tilt="b" accent="white">
          <h2>1. Pilih file</h2>
          <div className="field">
            <label htmlFor="rtype">Jenis laporan</label>
            <select id="rtype" value={kind} onChange={(event) => { setKind(event.target.value === 'click' ? 'click' : 'conversion'); setMatrix([]); }}>
              <option value="conversion">Laporan konversi</option>
              <option value="click">Laporan klik</option>
            </select>
          </div>
          <div
            className={`drop ${dragging ? 'is-hot' : ''}`}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              const file = event.dataTransfer.files[0];
              if (file) void readFile(file);
            }}
          >
            Tarik file CSV/XLSX ke sini
            <div className="row-actions" style={{ justifyContent: 'center' }}>
              <button type="button" className="btn" onClick={useSample}>Pakai file contoh</button>
              <label className="btn btn-white">
                Pilih berkas
                <input className="sr-only" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => { const file = event.target.files?.[0]; if (file) void readFile(file); }} />
              </label>
            </div>
          </div>
          <div className="row-actions">
            <a className="btn btn-white" href={publicUrl('contoh-komisi.csv')} download>Unduh CSV bersih</a>
            <a className="btn btn-white" href={publicUrl('contoh-komisi-cacat.csv')} download>Unduh CSV cacat</a>
          </div>
          <StatusBanner phase={action.phase} message={action.message} onRetry={() => document.getElementById('rtype')?.focus()} />
        </Peg>
        <Peg tilt="d" accent="paper">
          <h2>2. Pemetaan kolom</h2>
          {headers.length === 0 ? <p>Muat file untuk melihat kolom.</p> : null}
          {fileName ? <p className="mono">{fileName}</p> : null}
          {headers.map((header) => (
            <div key={header} className="map-row">
              <span className="tag">{header}</span>
              <label className="sr-only" htmlFor={`map-${header}`}>Petakan {header}</label>
              <select
                id={`map-${header}`}
                value={mapping[header] ?? 'ignore'}
                onChange={(event) => setMapping((current) => ({ ...current, [header]: event.target.value as ColumnField }))}
              >
                {fieldChoices(kind).map((field) => <option key={field} value={field}>{fieldLabel(field)}</option>)}
              </select>
            </div>
          ))}
          {headers.length > 0 ? (
            <label className="choice">
              <input type="checkbox" checked={saveTemplate} onChange={(event) => setSaveTemplate(event.target.checked)} />
              Simpan sebagai template
            </label>
          ) : null}
          {parsed?.fileError ? <p className="field-error" role="alert">{parsed.fileError}</p> : null}
          <button type="button" className="btn" disabled={action.busy || !parsed || Boolean(parsed.fileError) || (kind === 'click' ? parsed.clicks.length === 0 : parsed.conversions.length === 0)} onClick={commit}>
            {action.busy ? 'Memasukkan…' : `Impor ${kind === 'click' ? parsed?.clicks.length ?? 0 : parsed?.conversions.length ?? 0} baris`}
          </button>
        </Peg>
      </div>
      {parsed && !parsed.fileError ? <Preview parsed={parsed} kind={kind} /> : null}
    </Page>
  );
}

function Preview({
  parsed,
  kind,
}: {
  kind: ImportKind;
  parsed: ReturnType<typeof applyMapping>;
}) {
  const lines = [
    ...parsed.conversions.map((row) => ({ line: row.line, kind: 'siap' as const, text: `${row.orderId} · ${row.subId} · ${row.status} · ${row.commission}` })),
    ...parsed.clicks.map((row) => ({ line: row.line, kind: 'siap' as const, text: `${row.subId} · ${row.day} · ${row.clicks} klik` })),
    ...parsed.errors.map((row) => ({ line: row.line, kind: 'tolak' as const, text: row.message })),
  ].sort((a, b) => a.line - b.line);
  return (
    <Peg tilt="a" accent="white" className="after">
      <h2>Pratinjau {kind === 'click' ? 'klik' : 'konversi'}</h2>
      <ul className="log">
        {lines.map((row) => (
          <li key={`${row.line}-${row.text}`}>
            <strong>Baris {row.line}</strong>
            <Tag kind={row.kind === 'siap' ? 'ok' : 'bad'}>{row.kind === 'siap' ? 'Siap masuk' : 'Ditolak'}</Tag>
            <span>{row.text}</span>
          </li>
        ))}
      </ul>
    </Peg>
  );
}
