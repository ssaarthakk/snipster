import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  // Workspace packages are TypeScript sources, so they are bundled rather than required at runtime.
  main: { build: { externalizeDeps: { exclude: ['@snipster/shared'] } } },
  // Sandboxed preload scripts cannot be ES modules, so the preload is bundled as CommonJS.
  preload: { build: { rollupOptions: { output: { format: 'cjs' } } } },
  renderer: { plugins: [react(), tailwindcss()] },
});
