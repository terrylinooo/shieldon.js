import { describe, expect, it } from 'vitest';
import { InvalidArgumentError } from '../../src/errors.js';
import { VisitorFactory } from '../../src/http/visitor-factory.js';

function server(extra: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    REMOTE_ADDR: '203.0.113.10',
    REQUEST_METHOD: 'post',
    REQUEST_URI: '/login?next=%2F#top',
    HTTP_USER_AGENT: 'Mozilla/5.0',
    HTTP_ACCEPT_LANGUAGE: 'en',
    CONTENT_TYPE: 'text/plain',
    PHP_SELF: '/index.php',
    argv: ['ignored'],
    ...extra,
  };
}

describe('VisitorFactory', () => {
  it('builds a visitor from server params', () => {
    const visitor = new VisitorFactory().fromServerParams(server(), 'sess-1');

    expect(visitor.ip).toBe('203.0.113.10');
    expect(visitor.userAgent).toBe('Mozilla/5.0');
    expect(visitor.method).toBe('POST');
    expect(visitor.path).toBe('/login');
    expect(visitor.sessionId).toBe('sess-1');
    expect(visitor.header('Accept-Language')).toBe('en');
    expect(visitor.header('content-type')).toBe('text/plain');
    expect(visitor.header('php-self')).toBeNull();
  });

  // PHP "builds a visitor from the globals": Node has no $_SERVER, so
  // fromGlobals() is not ported; fromServerParams() without a session id
  // stands in for it.
  it('builds a visitor from server params without a session, as from the globals', () => {
    const visitor = new VisitorFactory().fromServerParams(server({ REQUEST_URI: '/from-globals' }));

    expect(visitor.path).toBe('/from-globals');
    expect(visitor.sessionId).toBeNull();
  });

  it('defaults the method and path and handles absolute-form targets', () => {
    const factory = new VisitorFactory();

    expect(factory.fromServerParams({ REMOTE_ADDR: '192.0.2.1' }).path).toBe('/');
    expect(factory.fromServerParams({ REMOTE_ADDR: '192.0.2.1' }).method).toBe('GET');
    expect(factory.fromServerParams({ REMOTE_ADDR: '192.0.2.1', REQUEST_URI: 'http://example.com/a/b?c' }).path).toBe(
      '/a/b',
    );
    expect(factory.fromServerParams({ REMOTE_ADDR: '192.0.2.1', REQUEST_URI: 'http://example.com' }).path).toBe('/');
    expect(factory.fromServerParams({ REMOTE_ADDR: '192.0.2.1', REQUEST_URI: '?x=1' }).path).toBe('/');
    expect(factory.fromServerParams({ REMOTE_ADDR: '192.0.2.1', REQUEST_URI: 'relative/path' }).path).toBe(
      '/relative/path',
    );
  });

  it.each([
    ['missing', {}],
    ['garbage', { REMOTE_ADDR: 'localhost' }],
    ['not a string', { REMOTE_ADDR: ['192.0.2.1'] }],
  ])('fails when there is no usable client address (%s)', (_name, params) => {
    expect(() => new VisitorFactory().fromServerParams(params)).toThrow(InvalidArgumentError);
  });

  it('ignores forwarding headers from untrusted clients', () => {
    const visitor = new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] }).fromServerParams(
      server({ HTTP_X_FORWARDED_FOR: '1.1.1.1' }),
    );

    expect(visitor.ip).toBe('203.0.113.10');
  });

  it('ignores forwarding headers when no proxy is trusted', () => {
    const visitor = new VisitorFactory().fromServerParams(
      server({ REMOTE_ADDR: '10.0.0.1', HTTP_X_FORWARDED_FOR: '1.1.1.1' }),
    );

    expect(visitor.ip).toBe('10.0.0.1');
  });

  it('takes the client from a trusted proxy', () => {
    const visitor = new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] }).fromServerParams(
      server({ REMOTE_ADDR: '10.0.0.1', HTTP_X_FORWARDED_FOR: '198.51.100.7' }),
    );

    expect(visitor.ip).toBe('198.51.100.7');
  });

  it('walks a proxy chain right to left and ignores what the client prepended', () => {
    // The client sent "X-Forwarded-For: 1.1.1.1"; the CDN and the load balancer appended.
    const visitor = new VisitorFactory({ trustedProxies: ['10.0.0.0/8', '192.0.2.0/24'] }).fromServerParams(
      server({ REMOTE_ADDR: '10.0.0.1', HTTP_X_FORWARDED_FOR: '1.1.1.1, 198.51.100.7, 192.0.2.50' }),
    );

    expect(visitor.ip).toBe('198.51.100.7');
  });

  it('stops at the last trusted hop when an entry is malformed', () => {
    const visitor = new VisitorFactory({ trustedProxies: ['10.0.0.0/8', '192.0.2.0/24'] }).fromServerParams(
      server({ REMOTE_ADDR: '10.0.0.1', HTTP_X_FORWARDED_FOR: '1.1.1.1, <script>, 192.0.2.50' }),
    );

    expect(visitor.ip).toBe('192.0.2.50');
  });

  it('uses the left-most hop when every hop is trusted', () => {
    const visitor = new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] }).fromServerParams(
      server({ REMOTE_ADDR: '10.0.0.1', HTTP_X_FORWARDED_FOR: '10.1.1.1, 10.2.2.2' }),
    );

    expect(visitor.ip).toBe('10.1.1.1');
  });

  it('treats an empty forwarding header as absent', () => {
    const visitor = new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] }).fromServerParams(
      server({ REMOTE_ADDR: '10.0.0.1', HTTP_X_FORWARDED_FOR: '' }),
    );

    expect(visitor.ip).toBe('10.0.0.1');
  });

  it('strips ports and brackets and handles IPv6 proxies', () => {
    const factory = new VisitorFactory({ trustedProxies: ['2001:db8:ffff::/48'] });

    expect(
      factory.fromServerParams(
        server({ REMOTE_ADDR: '2001:db8:ffff::1', HTTP_X_FORWARDED_FOR: '[2001:db8::7]:4711, 198.51.100.7:8080' }),
      ).ip,
    ).toBe('198.51.100.7');
    expect(
      factory.fromServerParams(server({ REMOTE_ADDR: '2001:db8:ffff::1', HTTP_X_FORWARDED_FOR: '[2001:db8::7]:4711' }))
        .ip,
    ).toBe('2001:db8::7');
  });

  it('reads RFC 7239 Forwarded headers', () => {
    const visitor = new VisitorFactory({
      trustedProxies: ['10.0.0.0/8'],
      forwardedHeader: 'Forwarded',
    }).fromServerParams(
      server({
        REMOTE_ADDR: '10.0.0.1',
        HTTP_FORWARDED: 'for=1.1.1.1, For="[2001:db8:cafe::17]:4711";proto=https, for=10.0.0.2;by=10.0.0.1',
        HTTP_X_FORWARDED_FOR: '9.9.9.9',
      }),
    );

    expect(visitor.ip).toBe('2001:db8:cafe::17');
  });

  it('treats a Forwarded element without "for" as malformed', () => {
    const visitor = new VisitorFactory({
      trustedProxies: ['10.0.0.0/8'],
      forwardedHeader: 'Forwarded',
    }).fromServerParams(server({ REMOTE_ADDR: '10.0.0.1', HTTP_FORWARDED: 'for=1.1.1.1, proto=https' }));

    expect(visitor.ip).toBe('10.0.0.1');
  });

  it('reads single-address headers such as CF-Connecting-IP', () => {
    const visitor = new VisitorFactory({
      trustedProxies: ['173.245.48.0/20'],
      forwardedHeader: 'CF-Connecting-IP',
    }).fromServerParams(server({ REMOTE_ADDR: '173.245.48.5', HTTP_CF_CONNECTING_IP: '2001:db8::99' }));

    expect(visitor.ip).toBe('2001:db8::99');
  });

  it.each([
    ['bad proxy', ['10.0.0.0/33'], 'X-Forwarded-For'],
    ['bad header', [], 'X-Forwarded-For\r\n'],
    ['header with a trailing newline', [], 'X-Forwarded-For\n'],
  ])('rejects invalid configuration (%s)', (_name, trustedProxies, forwardedHeader) => {
    expect(() => new VisitorFactory({ trustedProxies, forwardedHeader })).toThrow(InvalidArgumentError);
  });

  it('rejects trailing hops out of range', () => {
    expect(() => new VisitorFactory({ trailingHops: 11 })).toThrow(
      new InvalidArgumentError('The trailing hops must be between 0 and 10, 11 given.'),
    );
    expect(() => new VisitorFactory({ trailingHops: -1 })).toThrow(InvalidArgumentError);
  });

  // PHP "builds a visitor from a PSR-7 request": Node has no PSR-7; the
  // middleware hands over a plain request description instead.
  it('builds a visitor from a request description', () => {
    const visitor = new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] }).fromRequest({
      remoteAddress: '10.0.0.1',
      method: 'delete',
      url: 'https://example.com/api/items/7?x=1',
      headers: { 'User-Agent': 'curl/8', 'X-Forwarded-For': ['1.1.1.1', '198.51.100.7'], Cookie: 'ssjd=1' },
      sessionId: 'sess-2',
    });

    expect(visitor.ip).toBe('198.51.100.7');
    expect(visitor.method).toBe('DELETE');
    expect(visitor.path).toBe('/api/items/7');
    expect(visitor.userAgent).toBe('curl/8');
    expect(visitor.cookie('ssjd')).toBe('1');
    expect(visitor.sessionId).toBe('sess-2');
  });

  // PHP "ignores spoofed headers on a PSR-7 request from an untrusted client".
  it('ignores spoofed headers on a request description from an untrusted client', () => {
    const visitor = new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] }).fromRequest({
      remoteAddress: '203.0.113.10',
      method: 'GET',
      url: '/',
      headers: { 'X-Forwarded-For': '1.1.1.1' },
    });

    expect(visitor.ip).toBe('203.0.113.10');
  });

  it('reads headers given as pairs, joins repeated ones, and takes cookies when no Cookie header is sent', () => {
    const factory = new VisitorFactory();
    const visitor = factory.fromRequest({
      remoteAddress: '192.0.2.1',
      headers: [
        ['Accept', 'text/html'],
        ['accept', 'application/json'],
        ['Cookie', 'a=1'],
        ['cookie', 'b=2'],
      ],
      cookies: { ignored: 'yes' },
    });

    expect(visitor.header('accept')).toBe('text/html, application/json');
    expect(visitor.cookie('a')).toBe('1');
    expect(visitor.cookie('b')).toBe('2');
    expect(visitor.cookie('ignored')).toBeNull();
    expect(visitor.method).toBe('GET');
    expect(visitor.path).toBe('/');

    const parsed = factory.fromRequest({
      remoteAddress: '192.0.2.1',
      headers: { 'x-skipped': undefined },
      cookies: { ssjd: '1', theme: 'dark' },
    });

    expect(parsed.header('x-skipped')).toBeNull();
    expect(parsed.header('cookie')).toBe('ssjd=1; theme=dark');
    expect(factory.fromRequest({ remoteAddress: '192.0.2.1' }).headers.size).toBe(0);
    expect(() => factory.fromRequest({ remoteAddress: undefined })).toThrow(InvalidArgumentError);
  });

  it('reads the client address from headers given as a record or a map', () => {
    const factory = new VisitorFactory({ trustedProxies: ['10.0.0.0/8'] });

    expect(factory.clientIpFrom(' 10.0.0.1 ', { 'x-forwarded-for': '198.51.100.7' })).toBe('198.51.100.7');
    expect(factory.clientIpFrom('10.0.0.1', new Map([['x-forwarded-for', '198.51.100.8']]))).toBe('198.51.100.8');
    expect(factory.clientIpFrom('10.0.0.1', {})).toBe('10.0.0.1');
  });
});
