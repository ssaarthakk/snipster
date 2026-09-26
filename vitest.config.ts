import { defineConfig } from 'vitest/config';

// Each package is its own project; coverage is reported but deliberately not gated.
export default defineConfig({
  test: {
    projects: ['packages/*'],
    coverage: { provider: 'v8', reporter: ['text-summary', 'html'] },
  },
});
