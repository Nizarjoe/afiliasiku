import { useState } from 'react';
import { Page, Peg, Tag } from '../components/ui';

type Item = {
  id: string;
  platform: string;
  wibDay: string;
  caption: string;
  status: string;
  rejectReason: string | null;
};

type Batch = {
  id: string;
  weekStart: string;
  status: string;
  items: Item[];
};

async function postJson(path: string, body: unknown): Promise<Response> {
  return fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function MingguPage() {
  const [batch, setBatch] = useState<Batch | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function draft() {
    setBusy(true);
    setNote('');
    try {
      const response = await postJson('/api/admin/batches/week', {});
      if (response.status === 401) {
        setNote('Masuk lewat Cloudflare Access dulu. Papan contoh di halaman lain tidak memakai server.');
        return;
      }
      if (!response.ok) {
        setNote('Draf minggu tidak tersusun.');
        return;
      }
      const data = (await response.json()) as Batch;
      setBatch(data);
      setNote(data.status === 'draft' ? 'Draf tersusun. Belum ada yang masuk antrian.' : 'Batch ini sudah pernah disetujui.');
    } catch {
      setNote('Worker tidak terjangkau dari halaman ini.');
    } finally {
      setBusy(false);
    }
  }

  async function approve() {
    if (!batch) return;
    setBusy(true);
    try {
      const response = await postJson(`/api/admin/batches/${batch.id}/approve`, {});
      if (!response.ok) {
        setNote('Persetujuan ditolak.');
        return;
      }
      const data = (await response.json()) as { queued: number; held: number };
      const fresh = await fetch(`/api/admin/batches/${batch.id}`);
      if (fresh.ok) setBatch((await fresh.json()) as Batch);
      setNote(`Disetujui. ${data.queued} masuk antrian. ${data.held} ditahan.`);
    } catch {
      setNote('Persetujuan tidak terkirim.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page
      title="Rencana minggu"
      intro="Susun draf tujuh hari. Antrian hanya terisi setelah seluruh batch disetujui."
    >
      <Peg tilt="b" accent="yellow">
        <h2>Batch mingguan</h2>
        <p>Aturan fase 1: satu posting per platform per hari WIB, jeda 3 jam, produk yang sama tidak diulang 7 hari.</p>
        <div className="row-actions">
          <button type="button" className="btn" disabled={busy} onClick={() => void draft()}>
            Susun draf
          </button>
          <button type="button" className="btn btn-green" disabled={busy || !batch || batch.status === 'approved'} onClick={() => void approve()}>
            Setujui batch
          </button>
        </div>
        {note ? <p className="banner" role="status">{note}</p> : null}
      </Peg>
      {batch ? (
        <Peg tilt="c" accent="white">
          <h2>Pekan {batch.weekStart}</h2>
          <p><Tag kind={batch.status === 'approved' ? 'ok' : 'info'}>{batch.status === 'approved' ? 'Disetujui' : 'Draf'}</Tag></p>
          {batch.items.length === 0 ? <p>Tidak ada slot yang lolos aturan.</p> : null}
          <ul className="stack">
            {batch.items.map((item) => (
              <li key={item.id}>
                <span className="mono">{item.wibDay}</span> {item.platform}{' '}
                <Tag kind={item.status === 'queued' ? 'ok' : item.status === 'rejected' ? 'bad' : 'info'}>{item.status}</Tag>
                <p>{item.caption}</p>
                {item.rejectReason ? <p className="field-error">{item.rejectReason}</p> : null}
              </li>
            ))}
          </ul>
        </Peg>
      ) : null}
    </Page>
  );
}
