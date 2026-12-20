import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    // A committed it.only would silently drop every other case.
    allowOnly: false,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['text', 'lcov'],
      // One uncovered line fails the gate, as in the PHP project.
      thresholds: {
        lines: 100,
        statements: 100,
        functions: 100,
      },
    },
  },
});
