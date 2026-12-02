import { Component, type ReactNode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { useLocation } from 'react-router-dom';
import { Shell } from './components/Shell';
import { DEMO_LABEL } from './components/ui';
import { BioPage } from './pages/Bio';
import { STORAGE_KEY, StoreProvider } from './state/store';

function basename(): string | undefined {
  const raw = import.meta.env.BASE_URL.replace(/\/$/, '');
  return raw === '' ? undefined : raw;
}

type CrashState = { error: Error | null };

class Boundary extends Component<{ children: ReactNode }, CrashState> {
  state: CrashState = { error: null };

  static getDerivedStateFromError(error: Error): CrashState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <main className="frame">
          <p className="demo-mark">{DEMO_LABEL}</p>
          <h1>Layar ini gagal dimuat</h1>
          <p role="alert">Terjadi kesalahan di demo. Tidak ada data yang dikirim keluar.</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              try {
                localStorage.removeItem(STORAGE_KEY);
              } catch {
                /* muat ulang tetap jalan */
              }
              const base = import.meta.env.BASE_URL || '/';
              window.location.assign(base);
            }}
          >
            Coba lagi
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}

function Frame() {
  const location = useLocation();
  if (location.pathname === '/bio') return <BioPage />;
  return <Shell />;
}

export function App() {
  return (
    <BrowserRouter basename={basename()}>
      <StoreProvider>
        <Boundary>
          <Frame />
        </Boundary>
      </StoreProvider>
    </BrowserRouter>
  );
}
