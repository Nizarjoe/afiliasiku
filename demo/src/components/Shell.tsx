import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { DEMO_LABEL, Page } from './ui';
import { useApp } from '../state/store';
import { RingkasanPage } from '../pages/Ringkasan';
import { ProdukPage } from '../pages/Produk';
import { EditorPage } from '../pages/Editor';
import { AntrianPage } from '../pages/Antrian';
import { ImporPage } from '../pages/Impor';
import { AkunPage } from '../pages/Akun';
import { PrivasiPage } from '../pages/Privasi';
import { MingguPage } from '../pages/Minggu';

const LINKS = [
  { no: '01', to: '/', label: 'Ringkasan', end: true },
  { no: '02', to: '/produk', label: 'Produk & Link', end: false },
  { no: '03', to: '/editor', label: 'Editor Konten', end: false },
  { no: '04', to: '/antrian', label: 'Kalender & Antrian', end: false },
  { no: '05', to: '/impor', label: 'Impor Laporan', end: false },
  { no: '06', to: '/bio', label: 'Link-in-bio publik', end: false },
  { no: '07', to: '/akun', label: 'Akun Platform', end: false },
  { no: '08', to: '/privasi', label: 'Privasi', end: false },
  { no: '09', to: '/minggu', label: 'Rencana minggu', end: false },
];

export function Shell() {
  const { reset, saveError, retrySave } = useApp();
  const [armed, setArmed] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setArmed(false);
  }, [location.pathname]);

  return (
    <div className="app-shell">
      <a className="skip" href="#isi">Lewati ke konten</a>
      <aside className="side">
        <p className="demo-mark">{DEMO_LABEL}</p>
        <NavLink to="/" className="wordmark" end>AfiliasiKu</NavLink>
        <p className="mast-note">Alat internal satu pemilik.</p>
        <nav className="side-nav" aria-label="Bagian demo">
          {LINKS.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? 'nav-link is-active' : 'nav-link')}>
              <span className="nav-num">{item.no}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="mast-actions">
          {armed ? (
            <>
              <button type="button" className="btn btn-pink" onClick={reset}>Ya, kembalikan</button>
              <button type="button" className="btn btn-white" onClick={() => setArmed(false)}>Batal</button>
            </>
          ) : (
            <button type="button" className="btn" onClick={() => setArmed(true)}>Reset data contoh</button>
          )}
        </div>
        {saveError ? (
          <div className="banner banner-bad" role="alert">
            <p>{saveError}</p>
            <button type="button" className="btn btn-white" onClick={retrySave}>Coba lagi</button>
          </div>
        ) : null}
        <p className="side-note">Demo statis. Angka ini data contoh. Tidak terhubung ke Shopee.</p>
      </aside>
      <div className="app-main">
        <main id="isi" className="frame" tabIndex={-1}>
          <Routes>
            <Route path="/" element={<RingkasanPage />} />
            <Route path="/produk" element={<ProdukPage />} />
            <Route path="/editor" element={<EditorPage />} />
            <Route path="/antrian" element={<AntrianPage />} />
            <Route path="/manual" element={<Navigate to="/antrian" replace />} />
            <Route path="/impor" element={<ImporPage />} />
            <Route path="/akun" element={<AkunPage />} />
            <Route path="/privasi" element={<PrivasiPage />} />
            <Route path="/privacy" element={<Navigate to="/privasi" replace />} />
            <Route path="/data-deletion" element={<Navigate to="/privasi" replace />} />
            <Route path="/minggu" element={<MingguPage />} />
            <Route path="/dasbor" element={<Navigate to="/" replace />} />
            <Route path="/kalender" element={<Navigate to="/antrian" replace />} />
            <Route
              path="*"
              element={
                <Page title="Halaman tidak ada" intro="Jalur ini tidak ada di papan demo.">
                  <NavLink to="/" className="btn">Kembali ke ringkasan</NavLink>
                </Page>
              }
            />
          </Routes>
        </main>
        <footer>
          <div className="frame foot">
            <p>Demo statis. Tidak ada akun sungguhan, tidak ada panggilan ke Shopee, tidak ada data yang keluar dari peramban ini.</p>
          </div>
        </footer>
      </div>
    </div>
  );
}
