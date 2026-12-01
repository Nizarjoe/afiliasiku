import { useEffect, useState } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { DEMO_LABEL } from './ui';
import { useApp } from '../state/store';
import { KatalogPage } from '../pages/Katalog';
import { EditorPage } from '../pages/Editor';
import { KalenderPage } from '../pages/Kalender';
import { ManualPage } from '../pages/Manual';
import { ImporPage } from '../pages/Impor';
import { DasborPage } from '../pages/Dasbor';
import { BioPage } from '../pages/Bio';
import { PrivasiPage } from '../pages/Privasi';
import { Page } from './ui';

const LINKS = [
  { to: '/', label: 'Katalog', end: true },
  { to: '/editor', label: 'Editor', end: false },
  { to: '/kalender', label: 'Kalender', end: false },
  { to: '/manual', label: 'Manual', end: false },
  { to: '/impor', label: 'Impor', end: false },
  { to: '/dasbor', label: 'Dasbor', end: false },
  { to: '/bio', label: 'Nomor bio', end: false },
  { to: '/privasi', label: 'Privasi', end: false },
];

export function Shell() {
  const { reset, saveError, retrySave } = useApp();
  const [armed, setArmed] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setArmed(false);
  }, [location.pathname]);

  return (
    <>
      <a className="skip" href="#isi">
        Langsung ke isi
      </a>
      <header className="mast">
        <div className="frame mast-frame">
          <p className="demo-mark">{DEMO_LABEL}</p>
          <div className="mast-top">
            <div>
              <NavLink to="/" className="wordmark" end>
                AfiliasiKu
              </NavLink>
              <p className="mast-note">Alat internal satu pemilik. Papan ini berisi data contoh.</p>
            </div>
            <div className="mast-actions">
              {armed ? (
                <>
                  <button type="button" className="btn btn-pink" onClick={reset}>
                    Ya, kembalikan
                  </button>
                  <button type="button" className="btn btn-white" onClick={() => setArmed(false)}>
                    Batal
                  </button>
                </>
              ) : (
                <button type="button" className="btn" onClick={() => setArmed(true)}>
                  Reset data contoh
                </button>
              )}
            </div>
          </div>
          {saveError ? (
            <div className="banner banner-bad" role="alert">
              <p>{saveError}</p>
              <button type="button" className="btn btn-white" onClick={retrySave}>
                Coba lagi
              </button>
            </div>
          ) : null}
          <nav className="nav" aria-label="Bagian demo">
            {LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => (isActive ? 'nav-link is-active' : 'nav-link')}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main id="isi" className="frame" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<KatalogPage />} />
          <Route path="/editor" element={<EditorPage />} />
          <Route path="/kalender" element={<KalenderPage />} />
          <Route path="/manual" element={<ManualPage />} />
          <Route path="/impor" element={<ImporPage />} />
          <Route path="/dasbor" element={<DasborPage />} />
          <Route path="/bio" element={<BioPage />} />
          <Route path="/privasi" element={<PrivasiPage />} />
          <Route
            path="*"
            element={
              <Page title="Halaman tidak ada" intro="Jalur ini tidak ada di papan demo.">
                <p>
                  <NavLink to="/" className="btn">
                    Kembali ke katalog
                  </NavLink>
                </p>
              </Page>
            }
          />
        </Routes>
      </main>
      <footer>
        <div className="frame foot">
          <p>Demo statis. Tidak ada akun, tidak ada panggilan ke Shopee, tidak ada data yang keluar dari peramban ini.</p>
        </div>
      </footer>
    </>
  );
}
