import { describe, expect, it } from 'vitest';
import { RequestPath } from '../../src/http/request-path.js';
import { Visitor } from '../../src/inspection/visitor.js';

describe('RequestPath', () => {
  it.each([
    ['as it is', '/admin/users', '/admin/users'],
    ['the root', '/', '/'],
    ['empty', '', '/'],
    ['percent-encoded', '/%61dmin', '/admin'],
    ['decoded once only', '/%2561dmin', '/%61dmin'],
    ['an encoded slash', '/admin%2Fusers', '/admin/users'],
    ['doubled slashes', '//admin///users', '/admin/users'],
    ['a dot segment', '/./admin/.', '/admin'],
    ['a parent segment', '/x/../admin', '/admin'],
    ['an encoded parent segment', '/x/%2E%2E/admin', '/admin'],
    ['never above the root', '/../../admin', '/admin'],
    ['a trailing slash', '/admin/', '/admin'],
    ['a query string', '/admin?x=/y', '/admin'],
    ['a fragment', '/admin#top', '/admin'],
    ['an encoded question mark stays', '/a%3Fb', '/a?b'],
    ['a space', '/my%20page', '/my page'],
    ['a lone percent sign', '/100%', '/100%'],
  ])('gives the path the application routes (%s)', (_name, path, route) => {
    expect(RequestPath.normalize(path)).toBe(route);
    expect(new Visitor('192.0.2.1', { path }).normalizedPath).toBe(route);
  });

  it.each([
    ['as it is', '/admin/users', '/admin/users'],
    ['the root', '/', '/'],
    ['empty', '', '/'],
    ['percent-encoded', '/%61dmin', '/admin'],
    ['decoded once only', '/%2561dmin', '/%61dmin'],
    ['the trailing slash trimmed', '/admin/', '/admin'],
    ['every trailing slash trimmed', '/admin//', '/admin'],
    ['a leading doubled slash kept', '//admin', '//admin'],
    ['an encoded trailing slash kept', '/admin%2F', '/admin/'],
    ['an encoded leading slash kept', '/%2Fadmin', '//admin'],
    ['inner doubled slashes kept', '/admin//users', '/admin//users'],
    ['a dot segment kept', '/webhooks/./x', '/webhooks/./x'],
    ['a parent segment kept', '/x/../admin', '/x/../admin'],
    ['an encoded parent segment decoded, kept', '/x/%2E%2E/admin', '/x/../admin'],
    ['a query string', '/admin/?x=/y', '/admin'],
  ])('gives the path the router matches, with "//", "." and ".." left in (%s)', (_name, path, routed) => {
    expect(RequestPath.routed(path)).toBe(routed);
    expect(new Visitor('192.0.2.1', { path }).routerPath).toBe(routed);
  });

  it('keeps an encoded byte order mark as part of the segment, as rawurldecode() does', () => {
    expect(RequestPath.routed('%EF%BB%BFadmin')).toBe('\uFEFFadmin');
    expect(RequestPath.routed('/%EF%BB%BFadmin')).toBe('/\uFEFFadmin');
    expect(RequestPath.normalize('%EF%BB%BF..')).toBe('/\uFEFF..');
    expect(RequestPath.normalize('/x/%EF%BB%BF../admin')).toBe('/x/\uFEFF../admin');
  });

  it('keeps the path as requested next to both readings', () => {
    const visitor = new Visitor('192.0.2.1', { path: '/x/../%61dmin/' });

    expect(visitor.path).toBe('/x/../%61dmin/');
    expect(visitor.routerPath).toBe('/x/../admin');
    expect(visitor.normalizedPath).toBe('/admin');
  });
});
