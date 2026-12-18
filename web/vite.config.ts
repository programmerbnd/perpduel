import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5490, strictPort: true },
  preview: { port: 5490, strictPort: true },
});
