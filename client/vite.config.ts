import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command, mode }) => {
  // Fail the build instead of shipping a site that silently talks to the wrong (or no) backend
  if (command === 'build' && mode === 'production') {
    const env = loadEnv(mode, process.cwd(), 'VITE_');
    if (!env.VITE_API_URL) {
      throw new Error('VITE_API_URL is not set. Set it to your backend URL (e.g. https://your-api.onrender.com) in the hosting environment variables and rebuild.');
    }
    if (env.VITE_API_URL !== '/' && !/^https?:\/\//.test(env.VITE_API_URL)) throw new Error('VITE_API_URL must be an absolute URL starting with http:// or https://, or "/" when the host proxies /api to the backend.');
    if (!env.VITE_GOOGLE_CLIENT_ID) console.warn('\n[warning] VITE_GOOGLE_CLIENT_ID is not set: the sign-in page will show a configuration error.\n');
  }
  return {
    plugins: [react()],
    server: { port: 5173 },
    build: { sourcemap: false, chunkSizeWarningLimit: 900 },
    test: { environment: 'jsdom', globals: true, setupFiles: ['src/tests/setup.ts'], css: false },
  };
});
