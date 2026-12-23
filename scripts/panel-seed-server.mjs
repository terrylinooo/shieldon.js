// Dev only: serve the admin panel on the contract's seed, for the
// screenshot harness (test/panel/seed-server.ts says what it serves).
//
//   node scripts/panel-seed-server.mjs [--port 8710]
import './ts-hooks.mjs';

await import('../test/panel/seed-server.ts');
