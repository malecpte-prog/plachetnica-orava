import { defineConfig } from 'vite';

// Relatívne cesty, aby build fungoval v Capacitore (Android) aj v Tauri (Windows).
export default defineConfig({
  base: './',
  // verzia hry (CI nastaví APP_VERSION, napr. 0.1.17) – podľa nej hra hľadá novšiu verziu na GitHube
  define: { __APP_VERSION__: JSON.stringify(process.env.APP_VERSION || 'dev') },
  server: { port: 5173, strictPort: true },
  build: { outDir: 'dist', target: 'es2022', chunkSizeWarningLimit: 2000 },
});
