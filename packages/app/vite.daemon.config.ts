// The installed app's daemon (Phase 12): the daemon and everything it imports (core, shared, zod)
// in one plain-JavaScript file. Node doesn't strip TypeScript types inside an installed app's
// packages, and one file has no workspace links to resolve. Node's own modules stay external.
import { builtinModules } from 'node:module';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    ssr: '../daemon/src/main.ts',
    outDir: 'out/daemon',
    emptyOutDir: true,
    target: 'node24',
    minify: false,
    rollupOptions: {
      external: [...builtinModules, /^node:/],
      output: { format: 'es', entryFileNames: 'main.js', inlineDynamicImports: true },
    },
  },
  ssr: { noExternal: true, target: 'node' },
});
