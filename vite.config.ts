import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const server = { target: 'http://127.0.0.1:5174', ws: true, headers: { 'x-front-key': 'dev' } };

export default defineConfig({
  root: 'client',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': new URL('./client/src', import.meta.url).pathname,
      '@shared': new URL('./shared', import.meta.url).pathname,
    },
  },
  // `npm run dev` starts Vite for the pages and Node for the server. The API and short links go to the server.
  server: { port: 5173, strictPort: true, proxy: { '/api': server, '^/(?!(?:dashboard|visitors|privacy)$)[A-Za-z0-9-]{1,24}$': server } },
  build: { outDir: '../dist', emptyOutDir: true },
});
