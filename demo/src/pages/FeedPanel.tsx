import { useState, type FormEvent } from 'react';
import { Peg } from '../components/ui';

export function FeedPanel() {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem('feed');
    const file = input instanceof HTMLInputElement ? input.files?.[0] : undefined;
    if (!file) {
      setNote('Pilih berkas CSV.');
      return;
    }
    setBusy(true);
    setNote('');
    try {
      const response = await fetch('/api/admin/feed', {
        method: 'POST',
        headers: { 'content-type': 'text/csv', 'content-length': String(file.size) },
        body: file,
      });
      if (response.status === 401) {
        setNote('Masuk lewat Cloudflare Access dulu. Berkas tidak diunggah.');
        return;
      }
      if (response.status === 202) {
        const data = (await response.json()) as { id: string };
        setNote(`CSV diterima. Impor ${data.id} diproses per langkah, tanpa membuka halaman Shopee.`);
        return;
      }
      setNote('CSV ditolak. Periksa kolom product_name, price, dan product_link.');
    } catch {
      setNote('Worker tidak terjangkau.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Peg tilt="e" accent="cyan">
      <h2>Product Feed</h2>
      <p>Unggah CSV dari dashboard afiliasi. Gambar hanya diambil dari CDN yang tertulis di berkas.</p>
      <form className="stack" onSubmit={(event) => void submit(event)}>
        <label htmlFor="feed">Berkas CSV</label>
        <input id="feed" name="feed" type="file" accept=".csv,text/csv" />
        <button type="button" className="btn" disabled={busy} onClick={(event) => event.currentTarget.form?.requestSubmit()}>
          Unggah CSV
        </button>
      </form>
      {note ? <p className="banner" role="status">{note}</p> : null}
    </Peg>
  );
}
