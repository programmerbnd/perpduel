// Entry for the local Quick Draw page. Loaded only by `npm run dev:quickdraw`
// (vite dev server, mode quickdraw). The release build never includes it.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './quickdraw/quickdraw.css';
import { QuickDrawPage } from './quickdraw/QuickDrawPage';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QuickDrawPage />
  </StrictMode>,
);
