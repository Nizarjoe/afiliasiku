import { useState, type FormEvent } from 'react';
import { Field, Page, Peg, StatusBanner } from '../components/ui';
import { useAsyncAction } from '../components/useAsyncAction';

const SAMPLE = /^[a-z0-9._-]+@contoh\.invalid$/i;

export function PrivasiPage() {
  const action = useAsyncAction();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [noted, setNoted] = useState<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = email.trim();
    const problem = SAMPLE.test(value)
      ? undefined
      : 'Demo ini tidak mengirim surat. Gunakan alamat @contoh.invalid, misalnya pemilik@contoh.invalid.';
    setError(problem);
    void action.run(() => {
      if (problem) return { ok: false, message: problem };
      setNoted(value);
      return {
        ok: true,
        message: 'Permintaan contoh dicatat di memori halaman ini saja. Tidak ada email yang keluar.',
      };
    });
  }

  return (
    <Page
      title="Kebijakan privasi"
      intro="Draf berlabel. Bukan kebijakan yang sedang berlaku."
    >
      <Peg tilt="c" accent="white" className="prose-peg">
        <p className="stamp">Teks contoh</p>
        <h2>Status teks</h2>
        <p>
          Lembar ini contoh untuk ditinjau pemilik. Belum disetujui. Jangan tempel ke Meta, Pinterest, atau situs
          publik sebagai kebijakan yang berlaku.
        </p>
        <h2>Pengendali contoh</h2>
        <p>
          Di alat nyata, pengendali data adalah satu pemilik AfiliasiKu, bukan sebuah layanan untuk banyak pelanggan.
          Nama, alamat, dan kontak pada draf ini fiktif: Pemilik AfiliasiKu, pemilik@contoh.invalid.
        </p>
        <h2>Yang disimpan demo ini</h2>
        <p>
          Demo menyimpan produk, caption, jadwal, dan angka impor di memori halaman serta localStorage peramban, kunci{' '}
          <span className="mono">afiliasiku.demo.v1</span>. Tidak ada akun. Tidak ada cookie pelacak. Tidak ada
          pengiriman ke server.
        </p>
        <h2>Yang tidak dilakukan demo ini</h2>
        <ul>
          <li>Tidak masuk ke Shopee, dan tidak mengambil halaman produk.</li>
          <li>Tidak menyimpan token, kata sandi, atau rahasia platform.</li>
          <li>Tidak menghitung klik lewat jaringan. Di alat nyata, hitungan klik direncanakan tanpa IP mentah.</li>
        </ul>
        <h2>Data yang dibahas alat nyata</h2>
        <p>Bila alat sungguhan dibangun, draf ini menyebut jenis data berikut supaya pemilik bisa memutuskan:</p>
        <ul>
          <li>Akun pemilik dan rahasia masuk sekali pakai, disimpan di server, tidak di peramban.</li>
          <li>Token platform yang terenkripsi di server.</li>
          <li>Teks posting, media, dan URL hasil posting.</li>
          <li>Baris laporan komisi yang diimpor pemilik.</li>
          <li>Catatan tindakan: sambung akun, jadwal, impor.</li>
        </ul>
        <h2>Hak subjek data</h2>
        <p>
          Acuan draf: UU Pelindungan Data Pribadi No. 27 Tahun 2022. Akses, perbaikan, dan penghapusan dibahas di alat
          nyata. Demo ini hanya punya tombol reset.
        </p>
        <h2 id="hapus">Penghapusan data</h2>
        <p>
          Di demo, hapus semuanya dengan tombol Reset data contoh di bagian atas. Itu mengosongkan localStorage demo
          dan mengembalikan data contoh. Menutup peramban tidak menghapus localStorage.
        </p>
        <h2>Perubahan</h2>
        <p>Teks contoh bertanggal 1 Desember 2026. Perubahan nanti tetap harus dilabeli sebagai draf sampai pemilik menyetujui.</p>
        <p className="stamp">Bukan kebijakan yang berlaku</p>
      </Peg>

      <Peg tilt="e" accent="pink" className="after prose-peg">
        <h2>Permintaan hapus, contoh</h2>
        {noted ? (
          <p>
            Tercatat untuk sesi ini: <span className="mono">{noted}</span>
          </p>
        ) : (
          <p>Belum ada permintaan pada sesi ini.</p>
        )}
        <form onSubmit={submit} noValidate aria-busy={action.busy}>
          <fieldset disabled={action.busy} className="stack">
            <Field
              id="email-hapus"
              label="Alamat contoh"
              hint="Hanya alamat @contoh.invalid. Surat tidak dikirim."
              error={error}
            >
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="off"
                required
              />
            </Field>
            <button type="submit" className="btn" disabled={action.busy}>
              {action.busy ? 'Mencatat…' : 'Catat permintaan contoh'}
            </button>
          </fieldset>
        </form>
        <StatusBanner
          phase={action.phase}
          message={action.message}
          onRetry={() => document.getElementById('email-hapus')?.focus()}
        />
      </Peg>
    </Page>
  );
}
