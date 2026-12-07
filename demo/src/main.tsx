import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/700.css';
import '@fontsource/space-mono/400.css';
import '@fontsource/space-mono/700.css';
import { App } from './App';
import './tokens.css';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('Akar halaman tidak ada.');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
