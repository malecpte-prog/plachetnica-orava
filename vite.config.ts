import { defineConfig } from 'vite';

// Relatívne cesty, aby build fungoval v Capacitore (Android) aj v Tauri (Windows).
export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: true },
  build: { outDir: 'dist', target: 'es2022', chunkSizeWarningLimit: 2000 },
});
