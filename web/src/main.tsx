import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter/index.css';
import './styles.css';
import { PrelaunchPage } from './pages/Prelaunch';

// Never bundle the historical wallet flow into a release, even with a stale .env.
if (import.meta.env.DEV && import.meta.env.MODE === 'mock' && import.meta.env.VITE_MOCK_API === '1') {
  void import('./legacy');
} else if (import.meta.env.DEV && import.meta.env.MODE === 'quickdraw') {
  // Local Quick Draw against the stand-in price source. Dev server only.
  void import('./quickdraw');
} else {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <PrelaunchPage />
    </StrictMode>,
  );
}
