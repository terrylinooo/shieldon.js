/*
 * The panel on the contract's seed, for the screenshot harness
 * (contracts/panel/README.md, "A port's screenshots"): seed.json freshly
 * loaded, the clock frozen at its `now`, CSRF checks on, at /shieldon, on
 * the loopback address so that the panel sees the browser as the seed's
 * client (127.0.0.1). Dev only: start it with
 * `node scripts/panel-seed-server.mjs [--port 8710]`, or let
 * scripts/panel-port-screenshots.sh do it.
 *
 * The audit log is a later stage of the panel; until then this server
 * answers the one request of it the harness makes after signing in
 * (GET /api/audit, the newest entry first) from the entries the panel
 * gave its audit trail.
 */
import { createServer } from 'node:http';
import { parseArgs } from 'node:util';
import { loadSeed } from './seed.js';

const { values } = parseArgs({ options: { port: { type: 'string', default: '8710' } } });
const seeded = await loadSeed();

const server = createServer((req, res) => {
  void (async () => {
    if (req.method === 'GET' && (req.url ?? '').split('?')[0] === '/shieldon/api/audit') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ data: seeded.audit.json() }));

      return;
    }

    if (!(await seeded.panel.handle(req, res))) {
      res.statusCode = 404;
      res.end('Not the panel.');
    }
  })().catch((error: unknown) => {
    res.statusCode = 500;
    res.end(error instanceof Error ? error.message : 'failed');
  });
});

server.listen(Number(values.port), '127.0.0.1', () => {
  process.stdout.write(`The panel on the seed: http://127.0.0.1:${values.port}/shieldon (clock at ${seeded.seed.now})\n`);
});
