import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// In development the React app runs on :5173 and proxies API + uploads to the FastAPI backend.
// For production, `npm run build` writes frontend/dist which FastAPI serves at http://127.0.0.1:8000/.
// For a subpath deploy (e.g. GitHub Pages project site) set VITE_BASE_PATH=/repo-name/ at build time.
// For a decoupled backend set VITE_API_BASE_URL=https://your-api-host at build time.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const base = env.VITE_BASE_PATH || '/';
  return {
  base,
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true },
      '/uploads': { target: 'http://127.0.0.1:8000', changeOrigin: true },
    },
  },
  preview: { host: '127.0.0.1', port: 4173 },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1600,
    sourcemap: false,
  },
  };
});
