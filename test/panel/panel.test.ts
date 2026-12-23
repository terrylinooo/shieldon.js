import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Logo } from '../../src/branding/logo.js';
import type { LogoStore } from '../../src/panel/logo-store.js';
import { RuntimeError, InvalidArgumentError } from '../../src/errors.js';
import { VisitorFactory } from '../../src/http/visitor-factory.js';
import { InMemoryAccountStore } from '../../src/panel/in-memory-account-store.js';
import { Panel } from '../../src/panel/panel.js';
import { PanelAssets } from '../../src/panel/panel-assets.js';
import { shellTexts } from '../../src/panel/shell-texts.js';
import { LogoFiles } from '../fakes/logo-files.js';
import { differences, readCase } from './contract.js';
import { contractOperations, schemaErrors } from './schema.js';
import { bootstrapOf, closeServers, root, SECRET, SEED_NOW, seededPanel, serve, servePanel } from './support.js';

afterEach(async () => {
  await closeServers();
});

const BROWSER = { accept: 'text/html,application/xhtml+xml', 'user-agent': 'ShieldonContract/1.0' };

const API = { accept: 'application/json', 'x-requested-with': 'XMLHttpRequest' };

const manifest = JSON.parse(readFileSync(join(root, 'panel/public/manifest.json'), 'utf8')) as Record<
  string,
  { file: string; css?: string[] }
>;
const entry = manifest['src/main.tsx'] ?? { file: '' };

function fetchFrom(base: string, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(base + path, { redirect: 'manual', ...init, headers: { ...BROWSER, ...(init.headers as Record<string, string>) } });
}

/** A logo store that holds one logo. */
function logoStore(logo: Logo | null): LogoStore {
  return { get: () => Promise.resolve(logo) };
}

describe('the contract cases of the shell and the logo', () => {
  const cases = [
    'getLoginPage',
    'getShellHome',
    'getShellHome--guest',
    'getShellHome--two-factor-setup',
    'getShellPage',
    'getShellPage--guest',
    'getShellPage--nested',
    'getShellPage--two-factor-setup',
    'getLogo',
    'getLogo--guest',
    'getLogo--guest-json',
  ];

  for (const name of cases) {
    it(name, async () => {
      const recorded = readCase(name);
      const { panel, signIn } = await seededPanel();
      const base = await servePanel(panel);
      const cookie = recorded.actor.user === null ? null : await signIn(recorded.actor.user);

      expect(recorded.steps).toHaveLength(1);

      for (const step of recorded.steps) {
        const headers: Record<string, string> = {
          ...(step.request.path.startsWith('/api/') ? API : BROWSER),
          ...(cookie === null ? {} : { cookie }),
          ...Object.fromEntries(Object.entries(step.request.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value])),
        };
        const response = await fetch(`${base}/shieldon${step.request.path}`, {
          method: step.request.method,
          headers,
          redirect: 'manual',
        });

        const text = await response.text();
        expect(differences(step, response, text)).toEqual([]);

        // The status is one the operation documents, and a shell's bootstrap is a ShellBootstrap.
        const operation = contractOperations().find((other) => other.operationId === name.split('--')[0]);
        expect(operation?.statuses).toContain(String(response.status));

        if (response.headers.get('content-type')?.startsWith('text/html') === true && response.status === 200) {
          expect(schemaErrors('ShellBootstrap', bootstrapOf(text))).toEqual([]);
        }
      }
    });
  }
});

describe('the shell', () => {
  it('holds what the contract lists, the built files as the manifest names them', async () => {
    const { panel } = await seededPanel();
    const base = await servePanel(panel);
    const html = await (await fetchFrom(base, '/shieldon/login')).text();

    expect(html).toMatch(/^<!DOCTYPE html>\n<html lang="en" dir="ltr">/);
    expect(html).toContain('<meta name="robots" content="noindex, nofollow">');
    expect(html).toContain('<meta name="color-scheme" content="light">');
    expect(html).toContain('<link rel="icon" type="image/png" sizes="32x32" href="/shieldon/static/favicon-32.png">');
    expect(html).toContain('<link rel="icon" type="image/svg+xml" sizes="any" href="/shieldon/static/favicon.svg">');
    expect(html).toContain('<link rel="apple-touch-icon" href="/shieldon/static/apple-touch-icon.png">');
    expect(entry.css?.length).toBeGreaterThan(0);

    for (const css of entry.css ?? []) {
      expect(html).toContain(`<link rel="stylesheet" href="/shieldon/static/${css}">`);
    }

    expect(html).toContain(`<script type="module" src="/shieldon/static/${entry.file}"></script>`);
    expect(html).toContain('<div id="shieldon-panel">\n        <p class="shieldon-shell-note">Loading the Shieldon panel…</p>');
    expect(html).toContain('<noscript><p class="shieldon-shell-note">The Shieldon panel needs JavaScript.');
    expect(html).not.toContain('nonce');
    expect(html).not.toMatch(/ style="/);
  });

  it('puts the nonce on every script, style and stylesheet', async () => {
    const { panel } = await seededPanel({ nonce: (req) => (req.headers['x-nonce'] as string | undefined) ?? null });
    const base = await servePanel(panel);
    const html = await (await fetchFrom(base, '/shieldon/login', { headers: { 'x-nonce': 'n0nce"<' } })).text();
    const tags = [...html.matchAll(/<(script|style|link rel="stylesheet")[^>]*>/g)].map((match) => match[0]);

    expect(tags.length).toBe(3 + (entry.css?.length ?? 0));

    for (const tag of tags.filter((tag) => !tag.includes('application/json'))) {
      expect(tag).toContain('nonce="n0nce&quot;&lt;"');
    }

    expect(await (await fetchFrom(base, '/shieldon/login')).text()).not.toContain('nonce');
  });

  it('speaks the server locale until the frontend picks one, right to left for Arabic', async () => {
    for (const [locale, lang, dir, loading] of [
      ['zh_TW', 'zh-TW', 'ltr', '正在載入 Shieldon 管理面板…'],
      ['ar', 'ar', 'rtl', 'جارٍ تحميل لوحة تحكم Shieldon…'],
      ['pt_BR', 'pt-BR', 'ltr', 'Carregando o painel do Shieldon…'],
    ] as const) {
      const { panel } = await seededPanel({ locale });
      const base = await servePanel(panel);
      const html = await (await fetchFrom(base, '/shieldon/login')).text();

      expect(html).toContain(`<html lang="${lang}" dir="${dir}">`);
      expect(html).toContain(loading);
      expect(bootstrapOf(html)).toMatchObject({ locale });
    }
  });

  it('keeps every value of the bootstrap from ending its script element', async () => {
    const { panel } = await seededPanel({ appName: "</script><b>Tom & Jerry's\u2028</b>" });
    const base = await servePanel(panel);
    const html = await (await fetchFrom(base, '/shieldon/login')).text();

    expect(html).not.toContain('</script><b>');
    expect(html).toContain('\\u003c/script\\u003e\\u003cb\\u003eTom \\u0026 Jerry\\u0027s');
    expect(bootstrapOf(html)).toMatchObject({ appName: "</script><b>Tom & Jerry's\u2028</b>" });
  });

  it('names the app, Shieldon when the name is blank', async () => {
    for (const [appName, expected] of [
      [' Example Shop ', 'Example Shop'],
      ['   ', 'Shieldon'],
    ] as const) {
      const { panel } = await seededPanel({ appName });
      const base = await servePanel(panel);

      expect(bootstrapOf(await (await fetchFrom(base, '/shieldon/login')).text())).toMatchObject({ appName: expected });
    }
  });

  it('serves the panel under another path', async () => {
    const { panel, signIn } = await seededPanel({ path: '/admin/firewall' });
    const base = await servePanel(panel);
    const guest = await fetchFrom(base, '/admin/firewall/rules');

    expect(guest.status).toBe(302);
    expect(guest.headers.get('location')).toBe('/admin/firewall/login');
    expect(guest.headers.get('set-cookie')).toContain('Path=/admin/firewall;');

    const page = await fetchFrom(base, '/admin/firewall', { headers: { cookie: await signIn('ada') } });
    const html = await page.text();

    expect(page.status).toBe(200);
    expect(bootstrapOf(html)).toMatchObject({ basePath: '/admin/firewall', apiPath: '/admin/firewall/api' });
    expect(html).toContain(`src="/admin/firewall/static/${entry.file}"`);
    expect((await fetchFrom(base, '/shieldon/login')).status).toBe(418);
  });

  it('gives the dashboard with and without a trailing slash, and nothing outside the pages', async () => {
    const { panel, signIn } = await seededPanel();
    const base = await servePanel(panel);
    const cookie = await signIn('vera');

    // Trailing slashes trimmed, as Laravel matches its routes.
    for (const path of ['/shieldon', '/shieldon/', '/shieldon//', '/shieldon/rules/', '/shieldon/rules//', '/shieldon/components/about', '/shieldon/edge/ranges/aws', '/shieldon/api-docs/mcp']) {
      expect((await fetchFrom(base, path, { headers: { cookie } })).status, path).toBe(200);
    }

    for (const path of ['/shieldon/rules/x', '/shieldon/nope', '/shieldon/edge/AWS', '/shieldon/edge/blocklist/a/b', '/shieldon/static', '/shieldon/login/x']) {
      const response = await fetchFrom(base, path, { headers: { cookie } });

      expect(response.status, path).toBe(404);
      expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(response.headers.get('x-frame-options')).toBe('DENY');
    }

    const json = await fetchFrom(base, '/shieldon/api/dashboard', { headers: { ...API, cookie } });
    expect(json.status).toBe(404);
    expect(await json.json()).toEqual({ message: '' });

    for (const path of ['/shieldonx', '/', '/other/shieldon']) {
      expect((await fetchFrom(base, path)).status, path).toBe(418);
    }
  });

  it('answers HEAD as GET without the body, and other methods with 405', async () => {
    const { panel } = await seededPanel();
    const base = await servePanel(panel);
    const get = await fetchFrom(base, '/shieldon/login');
    const head = await fetchFrom(base, '/shieldon/login', { method: 'HEAD' });

    expect(head.status).toBe(200);
    expect(head.headers.get('content-length')).toBe(get.headers.get('content-length'));
    expect(await head.text()).toBe('');

    for (const path of ['/shieldon/login', '/shieldon/rules', '/shieldon/logo', `/shieldon/static/${entry.file}`]) {
      const posted = await fetchFrom(base, path, { method: 'POST' });

      expect(posted.status, path).toBe(405);
      expect(posted.headers.get('allow')).toBe('GET, HEAD');
      expect(posted.headers.get('set-cookie')).toBeNull();
    }

    const json = await fetchFrom(base, '/shieldon/rules', { method: 'DELETE', headers: { accept: 'application/json' } });
    expect(json.status).toBe(405);
    expect(await json.json()).toEqual({ message: '' });
  });

  it('adds its frame policy beside the one the app set', async () => {
    const { panel } = await seededPanel();
    const base = await serve(async (req, res) => {
      res.setHeader('Content-Security-Policy', "default-src 'self'");
      await panel.handle(req, res);
    });
    const response = await fetchFrom(base, '/shieldon/login');

    expect(response.headers.get('content-security-policy')).toBe("default-src 'self', frame-ancestors 'none'");
  });
});

describe('the session', () => {
  it('starts on the first request: an HttpOnly cookie holding a random id, and a CSRF token that stays', async () => {
    const { panel, sessions } = await seededPanel();
    const base = await servePanel(panel);
    const first = await fetchFrom(base, '/shieldon/login');
    const cookie = first.headers.get('set-cookie') ?? '';
    const token = (bootstrapOf(await first.text()) as { csrfToken: string }).csrfToken;

    expect(cookie).toMatch(/^shieldon_panel_session=[A-Za-z0-9_-]{43}; Path=\/shieldon; HttpOnly; SameSite=Lax$/);
    expect(token).toMatch(/^[A-Za-z0-9_-]{40}$/);
    expect(sessions.size).toBe(1);

    const again = await fetchFrom(base, '/shieldon/login', { headers: { cookie: cookie.split(';')[0] ?? '' } });

    expect(again.headers.get('set-cookie')).toBeNull();
    expect((bootstrapOf(await again.text()) as { csrfToken: string }).csrfToken).toBe(token);
    expect(sessions.size).toBe(1);

    // The store never holds the id itself.
    const id = cookie.slice('shieldon_panel_session='.length, cookie.indexOf(';'));
    expect(await sessions.read(id, SEED_NOW)).toBeNull();
  });

  it('starts a new session for a cookie that is unknown, malformed or expired', async () => {
    const { panel, clock, signIn } = await seededPanel({ sessionMinutes: 10 });
    const base = await servePanel(panel);
    const signedIn = await signIn('ada');

    for (const cookie of [
      `shieldon_panel_session=${'A'.repeat(43)}`,
      'shieldon_panel_session=short',
      'other=1; shieldon_panel_session',
      `other=1; shieldon_panel_session=${'x'.repeat(43)}`,
    ]) {
      const response = await fetchFrom(base, '/shieldon/rules', { headers: { cookie } });

      expect(response.status, cookie).toBe(302);
      expect(response.headers.get('set-cookie'), cookie).toMatch(/^shieldon_panel_session=/);
    }

    expect((await fetchFrom(base, '/shieldon/rules', { headers: { cookie: `a=b; ${signedIn}` } })).status).toBe(200);
    clock.advance(10 * 60);
    expect((await fetchFrom(base, '/shieldon/rules', { headers: { cookie: signedIn } })).status).toBe(302);
  });

  it('lasts session minutes after the last request, not after the first', async () => {
    const { panel, clock, signIn } = await seededPanel({ sessionMinutes: 10 });
    const base = await servePanel(panel);
    const cookie = await signIn('ada');

    for (let i = 0; i < 3; i++) {
      clock.advance(9 * 60);
      expect((await fetchFrom(base, '/shieldon/rules', { headers: { cookie } })).status).toBe(200);
    }
  });

  it('treats a session whose data is unreadable, or whose account is gone, as a guest', async () => {
    const { panel, sessions, signIn } = await seededPanel();
    const base = await servePanel(panel);
    const cookie = await signIn('ada');
    const [key] = [...(sessions as unknown as { sessions: Map<string, unknown> }).sessions.keys()];

    await sessions.write({ key: key ?? '', accountId: 1, data: 'not json', lastSeenAt: SEED_NOW }, SEED_NOW + 60);
    expect((await fetchFrom(base, '/shieldon/rules', { headers: { cookie } })).status).toBe(302);

    await sessions.write({ key: key ?? '', accountId: 1, data: '[1]', lastSeenAt: SEED_NOW }, SEED_NOW + 60);
    expect((await fetchFrom(base, '/shieldon/rules', { headers: { cookie } })).status).toBe(302);

    const gone = await signIn('nobody-here');
    const response = await fetchFrom(base, '/shieldon/rules', { headers: { cookie: gone } });
    expect(response.status).toBe(302);
    // The same session goes on, as a guest's.
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('makes the cookie Secure over TLS, or when told to', async () => {
    const { panel } = await seededPanel({ secureCookie: true });
    const base = await servePanel(panel);

    expect((await fetchFrom(base, '/shieldon/login')).headers.get('set-cookie')).toMatch(/; Secure$/);

    const auto = (await seededPanel()).panel;
    const res = { appendHeader: vi.fn(), setHeader: vi.fn(), end: vi.fn(), statusCode: 0 };
    const req = { method: 'GET', url: '/shieldon/login', headers: {}, socket: { encrypted: true } };

    await auto.handle(req as unknown as IncomingMessage, res as unknown as ServerResponse);
    expect(res.appendHeader).toHaveBeenCalledWith('Set-Cookie', expect.stringMatching(/; Secure$/) as unknown);
  });
});

describe('the built files', () => {
  it('serves the hashed files for good and the favicons for an hour, without a session', async () => {
    const { panel } = await seededPanel();
    const base = await servePanel(panel);
    const script = await fetchFrom(base, `/shieldon/static/${entry.file}`);
    const bytes = new Uint8Array(await script.arrayBuffer());

    expect(script.status).toBe(200);
    expect(script.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(script.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(script.headers.get('x-content-type-options')).toBe('nosniff');
    expect(script.headers.get('x-frame-options')).toBe('DENY');
    expect(script.headers.get('set-cookie')).toBeNull();
    expect(Buffer.from(bytes).equals(readFileSync(join(root, 'panel/public', entry.file)))).toBe(true);

    for (const [file, type] of [
      [entry.css?.[0] ?? '', 'text/css; charset=utf-8'],
      ['favicon.svg', 'image/svg+xml'],
      ['favicon-32.png', 'image/png'],
      ['apple-touch-icon.png', 'image/png'],
    ] as const) {
      const response = await fetchFrom(base, `/shieldon/static/${file}`);

      expect(response.status, file).toBe(200);
      expect(response.headers.get('content-type'), file).toBe(type);
      expect(response.headers.get('cache-control'), file).toBe(
        file.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
      );
    }

    // Twice: the second from memory.
    expect((await fetchFrom(base, `/shieldon/static/${entry.file}`)).status).toBe(200);
    const head = await fetchFrom(base, `/shieldon/static/${entry.file}`, { method: 'HEAD' });
    expect(head.headers.get('content-length')).toBe(String(bytes.length));
  });

  it('serves nothing but the files of the build', async () => {
    const { panel } = await seededPanel();
    const base = await servePanel(panel);

    for (const path of ['manifest.json', 'assets/nope.js', 'assets', '../package.json', '%2e%2e/package.json', '']) {
      expect((await fetchFrom(base, `/shieldon/static/${path}`)).status, path).toBe(404);
    }

    const raw = await new Promise<number>((resolve) => {
      const url = new URL(base);
      httpRequest({ host: url.hostname, port: url.port, path: '/shieldon/static/../../package.json' }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      }).end();
    });
    expect(raw).toBe(404);
  });

  it('reads a file again after a failed read', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'shieldon-panel-'));

    try {
      writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ 'src/main.tsx': { file: 'assets/main-1.js' } }));
      mkdirSync(join(dir, 'assets'));
      writeFileSync(join(dir, 'assets/main-1.js'), 'export {};');
      const panel = new Panel({ secretKey: SECRET, accounts: new InMemoryAccountStore() }, new PanelAssets(dir));
      const base = await servePanel(panel);

      rmSync(join(dir, 'assets/main-1.js'));
      expect((await fetchFrom(base, '/shieldon/static/assets/main-1.js')).status).toBe(500);
      writeFileSync(join(dir, 'assets/main-1.js'), 'export {};');
      expect(await (await fetchFrom(base, '/shieldon/static/assets/main-1.js')).text()).toBe('export {};');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the logo', () => {
  it('is Shieldon\'s own for a guest, and the uploaded one, versioned, for someone signed in', async () => {
    const logo = Logo.fromBytes(LogoFiles.png());
    const { panel, signIn } = await seededPanel({ logos: logoStore(logo) });
    const base = await servePanel(panel);
    const url = `/shieldon/logo?v=${logo.version()}`;

    expect(bootstrapOf(await (await fetchFrom(base, '/shieldon/login')).text())).toMatchObject({
      logo: { url: null, custom: false, max_bytes: 262_144 },
    });

    const cookie = await signIn('vera');
    expect(bootstrapOf(await (await fetchFrom(base, '/shieldon/rules', { headers: { cookie } })).text())).toMatchObject({
      logo: { url, custom: true, max_bytes: 262_144 },
    });
    expect(bootstrapOf(await (await fetchFrom(base, '/shieldon/login', { headers: { cookie } })).text())).toMatchObject({
      logo: { url: null, custom: false },
    });

    const image = await fetchFrom(base, url, { headers: { cookie } });
    const bytes = Buffer.from(await image.arrayBuffer());

    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toBe('image/png');
    expect(image.headers.get('content-disposition')).toBe('inline; filename="logo.png"');
    expect(image.headers.get('x-content-type-options')).toBe('nosniff');
    expect(image.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
    expect(image.headers.get('content-security-policy')).toBe(
      "frame-ancestors 'none', default-src 'none'; style-src 'unsafe-inline'; sandbox",
    );
    expect(createHash('sha256').update(bytes).digest('hex').slice(0, 16)).toBe(logo.version());

    for (const query of ['', '?v=0000000000000000', '?v=']) {
      expect((await fetchFrom(base, `/shieldon/logo${query}`, { headers: { cookie } })).headers.get('cache-control')).toBe(
        'private, no-cache',
      );
    }
  });

  it('is an SVG served so it runs nothing', async () => {
    const { panel, signIn } = await seededPanel({ logos: logoStore(Logo.fromBytes(LogoFiles.SVG)) });
    const base = await servePanel(panel);
    const image = await fetchFrom(base, '/shieldon/logo', { headers: { cookie: await signIn('ada') } });

    expect(image.headers.get('content-type')).toBe('image/svg+xml');
    expect(image.headers.get('content-disposition')).toBe('inline; filename="logo.svg"');
    expect(await image.text()).toBe(LogoFiles.SVG);
  });

  it('is not found while there is none, as JSON for an API client', async () => {
    const { panel, signIn } = await seededPanel({ logos: logoStore(null) });
    const base = await servePanel(panel);
    const response = await fetchFrom(base, '/shieldon/logo', { headers: { ...API, cookie: await signIn('ada') } });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ message: '' });
  });
});

describe('the ShellBootstrap check', () => {
  it('finds what breaks the schema', () => {
    const good = {
      basePath: '/shieldon',
      apiPath: '/shieldon/api',
      csrfToken: null,
      locale: 'en',
      appName: 'Shieldon',
      logo: { url: null, custom: false, max_bytes: 1 },
      auth: 'shieldon',
    };

    expect(schemaErrors('ShellBootstrap', good)).toEqual([]);
    expect(schemaErrors('ShellBootstrap', { ...good, auth: 'other', extra: 1, logo: { url: 1, custom: false, max_bytes: 0 } })).toEqual([
      'ShellBootstrap.logo.url: integer, not string or null',
      'ShellBootstrap.logo.max_bytes: below 1',
      'ShellBootstrap.auth: "other" is none of ["shieldon","gate"]',
      'ShellBootstrap.extra: not in the schema',
    ]);
    expect(schemaErrors('ShellBootstrap', { basePath: '/shieldon' })).toHaveLength(6);
    expect(schemaErrors('ShellBootstrap', undefined)).toEqual(['ShellBootstrap: undefined, not object']);
    expect(schemaErrors('Nothing', {})).toEqual(['Nothing: unknown #/components/schemas/Nothing']);
  });
});

describe('expecting JSON', () => {
  it('as Laravel decides: an XMLHttpRequest that takes anything, or a first Accept type of JSON', async () => {
    const { panel } = await seededPanel();
    const base = await servePanel(panel);
    const cases: [Record<string, string>, number][] = [
      [{ accept: 'application/json' }, 401],
      [{ accept: 'application/problem+json, text/html' }, 401],
      [{ accept: 'text/html, application/json' }, 302],
      [{ accept: '', 'x-requested-with': 'XMLHttpRequest' }, 401],
      [{ accept: '*/*', 'x-requested-with': 'XMLHttpRequest' }, 401],
      // Symfony compares X-Requested-With exactly.
      [{ accept: '*/*', 'x-requested-with': 'xmlhttprequest' }, 302],
      // Only the most wanted type counts, after sorting by q.
      [{ accept: 'text/html;q=0.9, *;q=0.1', 'x-requested-with': 'XMLHttpRequest' }, 302],
      [{ accept: 'text/html, */*; q=0.01', 'x-requested-with': 'XMLHttpRequest' }, 302],
      [{ accept: 'text/html;q=0.5, */*', 'x-requested-with': 'XMLHttpRequest' }, 401],
      [{ accept: 'text/html;q=0.5, application/json;q=0.9' }, 401],
      [{ accept: 'text/html;q=0.5, application/json;q=junk' }, 302],
      [{ accept: 'application/json;q=0.5, text/html;q=0.5' }, 401],
      [{ accept: 'application/json;q=0.5, text/html;Q = 0.5' }, 401],
      [{ accept: 'application/json;q=0.4, text/html, application/json' }, 302],
      [{ accept: ' , ;q=1', 'x-requested-with': 'XMLHttpRequest' }, 401],
      // Laravel's pjax() is PHP's `== true`: any value but "" and "0".
      [{ accept: '*/*', 'x-requested-with': 'XMLHttpRequest', 'x-pjax': 'false' }, 302],
      [{ accept: '*/*', 'x-requested-with': 'XMLHttpRequest', 'x-pjax': '0' }, 401],
      [{ accept: '*/*', 'x-requested-with': 'XMLHttpRequest', 'x-pjax': '' }, 401],
      [{ accept: 'text/html', 'x-requested-with': 'XMLHttpRequest' }, 302],
      [{ accept: '*/*', 'x-requested-with': 'XMLHttpRequest', 'x-pjax': 'true' }, 302],
      [{ accept: '*/*' }, 302],
    ];

    for (const [headers, status] of cases) {
      expect((await fetchFrom(base, '/shieldon/rules', { headers })).status, JSON.stringify(headers)).toBe(status);
    }
  });
});

describe('Panel', () => {
  it('refuses malformed options', () => {
    const accounts = new InMemoryAccountStore();

    for (const [options, message] of [
      [{ secretKey: 'short' }, 'at least 32 characters'],
      [{ path: '/' }, 'path'],
      [{ path: 'shieldon' }, 'path'],
      [{ path: '/shieldon/' }, 'path'],
      [{ path: '/a b' }, 'path'],
      [{ sessionMinutes: 0 }, 'session minutes'],
      [{ sessionMinutes: 1.5 }, 'session minutes'],
      [{ cookieName: 'a;b' }, 'cookie name'],
      [{ cookieName: '' }, 'cookie name'],
    ] as const) {
      expect(() => new Panel({ secretKey: SECRET, accounts, ...options }), message).toThrow(InvalidArgumentError);
      expect(() => new Panel({ secretKey: SECRET, accounts, ...options }), message).toThrow(message);
    }

    const panel = new Panel({ secretKey: SECRET, accounts, cookieName: 'my-session', path: '/a/b.c~d' });
    expect(panel.path).toBe('/a/b.c~d');
    expect(panel.secrets.open(panel.secrets.seal('x'))).toBe('x');
  });

  it('reads the client address as the firewall does, trusted proxies included', async () => {
    const { panel: plain } = await seededPanel();
    const { panel: proxied } = await seededPanel({ visitors: new VisitorFactory({ trustedProxies: ['127.0.0.1'] }) });
    const req = {
      method: 'GET',
      url: '/',
      headers: { 'x-forwarded-for': '203.0.113.9' },
      socket: { remoteAddress: '127.0.0.1' },
    } as unknown as IncomingMessage;

    expect(plain.clientIp(req)).toBe('127.0.0.1');
    expect(proxied.clientIp(req)).toBe('203.0.113.9');
  });

  it('reads the URL a mount point took its prefix off', async () => {
    const { panel } = await seededPanel();
    const res = { appendHeader: vi.fn(), setHeader: vi.fn(), end: vi.fn(), statusCode: 0 };
    const req = { method: 'GET', url: '/login', originalUrl: '/shieldon/login', headers: {}, socket: {} };

    await expect(panel.handle(req as unknown as IncomingMessage, res as unknown as ServerResponse)).resolves.toBe(true);
    expect(res.statusCode).toBe(200);
  });

  it('answers a request without a method or URL as a GET of the site root: not the panel\'s', async () => {
    const { panel } = await seededPanel();
    const res = { appendHeader: vi.fn(), setHeader: vi.fn(), end: vi.fn(), statusCode: 0 };

    await expect(panel.handle({ headers: {}, socket: {} } as unknown as IncomingMessage, res as unknown as ServerResponse)).resolves.toBe(false);
  });
});

describe('PanelAssets', () => {
  function build(files: Record<string, string>): string {
    const dir = mkdtempSync(join(tmpdir(), 'shieldon-assets-'));

    for (const [name, content] of Object.entries(files)) {
      mkdirSync(join(dir, name, '..'), { recursive: true });
      writeFileSync(join(dir, name), content);
    }

    return dir;
  }

  it('reads the package\'s own build', () => {
    const assets = new PanelAssets();

    expect(assets.script).toBe(entry.file);
    expect(assets.styles).toEqual(entry.css);
    expect(assets.find(entry.file)).toMatchObject({ contentType: 'text/javascript; charset=utf-8', immutable: true });
    expect(assets.find('favicon.svg')).toMatchObject({ immutable: false });
    expect(assets.find('manifest.json')).toBeNull();
    expect(Object.isFrozen(assets)).toBe(true);
  });

  it('takes the stylesheets that are strings, and skips the files it has no type for', () => {
    const dir = build({
      'manifest.json': JSON.stringify({ 'src/main.tsx': { file: 'assets/a.js', css: ['assets/a.css', 3] } }),
      'assets/a.js': '',
      'assets/a.css': '',
      'notes.txt': '',
      'fonts/x.woff2': '',
    });

    try {
      const assets = new PanelAssets(dir);

      expect(assets.styles).toEqual(['assets/a.css']);
      expect(assets.find('notes.txt')).toBeNull();
      expect(assets.find('fonts/x.woff2')).toMatchObject({ contentType: 'font/woff2', immutable: false });
      expect(new PanelAssets(build({ 'manifest.json': JSON.stringify({ 'src/main.tsx': { file: 'a.js' } }) })).styles).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails at once when the build is missing or names no entry', () => {
    for (const files of [
      {},
      { 'manifest.json': '{' },
      { 'manifest.json': 'null' },
      { 'manifest.json': '{"src/other.tsx": {"file": "a.js"}}' },
      { 'manifest.json': '{"src/main.tsx": {"file": 1}}' },
    ]) {
      const dir = build(files);

      try {
        expect(() => new PanelAssets(dir), JSON.stringify(files)).toThrow(RuntimeError);
        expect(() => new PanelAssets(dir)).toThrow('reinstall the shieldon package');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });
});

describe('shellTexts', () => {
  it('takes the exact locale, else its language, else English', () => {
    expect(shellTexts('zh_TW').loading).toBe('正在載入 Shieldon 管理面板…');
    expect(shellTexts('zh-tw').loading).toBe('正在載入 Shieldon 管理面板…');
    expect(shellTexts('zh_CN').loading).toBe('正在加载 Shieldon 管理面板…');
    expect(shellTexts('de_AT').loading).toBe('Shieldon-Panel wird geladen…');
    expect(shellTexts('FR').loading).toBe('Chargement du panneau Shieldon…');
    expect(shellTexts('xx').loading).toBe('Loading the Shieldon panel…');
    expect(shellTexts('').noscript).toBe('The Shieldon panel needs JavaScript. Turn it on and reload the page.');

    for (const locale of ['en', 'ar', 'de', 'es', 'fr', 'id', 'it', 'ja', 'ko', 'pt_BR', 'ru', 'tr', 'vi', 'zh_CN', 'zh_TW']) {
      expect(shellTexts(locale).loading, locale).toContain('Shieldon');
      expect(shellTexts(locale).noscript, locale).toContain('JavaScript');
    }
  });
});
