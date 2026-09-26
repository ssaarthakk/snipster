import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: {},
  // Sandboxed preload scripts cannot be ES modules, so the preload is bundled as CommonJS.
  preload: { build: { rollupOptions: { output: { format: 'cjs' } } } },
  renderer: { plugins: [react(), tailwindcss()] },
});
