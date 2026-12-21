import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    // A committed it.only would silently drop every other case.
    allowOnly: false,
    // The CAPTCHA tests decode, scale and encode pictures in pure
    // TypeScript: the heaviest take 1 to 3 s under coverage on a laptop,
    // and a busy CI runner may be several times slower. Four times
    // vitest's default (5 s) leaves room for that, for every test file,
    // without hiding a test that hangs.
    testTimeout: 20_000,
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
