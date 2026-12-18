import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative paths so the build works under https://<user>.github.io/<repo>/ and on any domain.
  base: './',
  build: {
    target: 'es2022',
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
