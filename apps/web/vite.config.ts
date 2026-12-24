import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import themeBoot from '@kstudio/ui/vite-plugin-theme-boot';

// Fully client-side static site: `vite build` emits ./dist, deploy it to any static host.
export default defineConfig({
  plugins: [react(), themeBoot()],
  base: './', // relative asset paths: works from a sub-path or a plain file host
  server: { port: 5173 },
  build: { target: 'es2022', sourcemap: true },
});
