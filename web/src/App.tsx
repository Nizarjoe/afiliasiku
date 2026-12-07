import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";

type BioLink = { id: string; label: string; url: string };
type Bio = { title: string; links: BioLink[] };
type Health = {
  ok: boolean;
  lastCronAt: number | null;
  lastCronAgeMs: number | null;
  quota: { storedBytes: number; classA: number; classB: number };
};

const path = window.location.pathname;

function Shell(props: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-xl px-5 py-10">
      <header className="mb-8 border-b border-line pb-4">
        <p className="text-sm text-pine">AfiliasiKu</p>
        <nav className="mt-2 flex gap-4 text-sm">
          <a href="/">Beranda</a>
          <a href="/bio">Bio</a>
          <a href="/admin">Kesehatan</a>
          <a href="/privacy">Privasi</a>
          <a href="/data-deletion">Hapus data</a>
        </nav>
      </header>
      {props.children}
    </main>
  );
}

function Home() {
  return (
    <Shell>
      <h1 className="text-3xl">Jadwal posting afiliasi Shopee</h1>
      <p className="mt-4 leading-7">
        Alat ini menyimpan jadwal, media, dan status terbit untuk satu pemilik. Login admin memakai
        Cloudflare Access. Pengunjung bio hanya membaca snapshot KV.
      </p>
    </Shell>
  );
}

function Bio() {
  const query = useQuery({
    queryKey: ["bio"],
    queryFn: async (): Promise<Bio> => {
      const response = await fetch("/api/public/bio");
      if (!response.ok) throw new Error("bio failed");
      return response.json() as Promise<Bio>;
    },
  });
  return (
    <Shell>
      <h1 className="text-3xl">{query.data?.title || "Tautan afiliasi"}</h1>
      {query.isLoading ? <p className="mt-4">Membaca snapshot.</p> : null}
      {query.isError ? <p className="mt-4">Snapshot bio tidak terbaca.</p> : null}
      <ul className="mt-6 divide-y divide-line border border-line">
        {(query.data?.links ?? []).map((link) => (
          <li key={link.id}>
            <a className="block px-4 py-3" href={link.url}>
              {link.label}
            </a>
          </li>
        ))}
      </ul>
      {query.data && query.data.links.length === 0 ? <p className="mt-4">Belum ada tautan.</p> : null}
    </Shell>
  );
}

function Admin() {
  const query = useQuery({
    queryKey: ["health"],
    queryFn: async (): Promise<Health> => {
      const response = await fetch("/api/admin/health");
      if (!response.ok) throw new Error(String(response.status));
      return response.json() as Promise<Health>;
    },
  });
  return (
    <Shell>
      <h1 className="text-3xl">Kesehatan</h1>
      {query.isLoading ? <p className="mt-4">Memeriksa worker.</p> : null}
      {query.isError ? (
        <p className="mt-4">Pemeriksaan menolak permintaan. Halaman admin butuh JWT Cloudflare Access.</p>
      ) : null}
      {query.data ? (
        <dl className="mt-6 grid grid-cols-2 gap-3 text-sm">
          <dt>Cron terakhir</dt>
          <dd>{query.data.lastCronAt === null ? "belum ada" : new Date(query.data.lastCronAt).toISOString()}</dd>
          <dt>Usia cron</dt>
          <dd>{query.data.lastCronAgeMs === null ? "belum ada" : `${query.data.lastCronAgeMs} ms`}</dd>
          <dt>R2 tersimpan</dt>
          <dd>{query.data.quota.storedBytes} byte</dd>
          <dt>Class A / B</dt>
          <dd>
            {query.data.quota.classA} / {query.data.quota.classB}
          </dd>
        </dl>
      ) : null}
    </Shell>
  );
}

function Privacy() {
  return (
    <Shell>
      <h1 className="text-3xl">Privasi</h1>
      <p className="mt-4 leading-7">
        Data jadwal, caption, dan token platform tersimpan di D1 pada akun Cloudflare pemilik.
        Caption dan token tidak ditulis ke log. Snapshot bio publik tidak menyertakan token.
      </p>
    </Shell>
  );
}

function DataDeletion() {
  return (
    <Shell>
      <h1 className="text-3xl">Hapus data</h1>
      <p className="mt-4 leading-7">
        Permintaan hapus dikirim ke email pemilik yang terdaftar di Cloudflare Access. Tidak ada
        formulir di halaman ini.
      </p>
    </Shell>
  );
}

export function App() {
  if (path.startsWith("/admin")) return <Admin />;
  if (path.startsWith("/bio")) return <Bio />;
  if (path === "/privacy") return <Privacy />;
  if (path === "/data-deletion") return <DataDeletion />;
  return <Home />;
}
