import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import themeBoot from '@kstudio/ui/vite-plugin-theme-boot';

// Tauri expects a fixed dev port and does not want Vite to clear the Rust compiler output.
export default defineConfig({
  plugins: [react(), themeBoot()],
  clearScreen: false,
  server: { port: 1421, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  envPrefix: ['VITE_', 'TAURI_ENV_*'],
  build: {
    target: 'chrome105', // WebView2 (Windows 10/11)
    minify: process.env.TAURI_ENV_DEBUG ? false : 'esbuild',
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
});
