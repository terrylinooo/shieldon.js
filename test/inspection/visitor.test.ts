import { describe, expect, it } from 'vitest';
import { InvalidArgumentError } from '../../src/errors.js';
import { Visitor } from '../../src/inspection/visitor.js';

describe('Visitor', () => {
  it('normalizes header names to lower case', () => {
    const visitor = new Visitor('203.0.113.7', { headers: { 'User-Agent': 'curl/8', 'X-Custom': 'yes' } });

    expect(visitor.header('user-agent')).toBe('curl/8');
    expect(visitor.header('X-CUSTOM')).toBe('yes');
    expect(visitor.header('missing')).toBeNull();
  });

  it('accepts IPv6 addresses', () => {
    expect(new Visitor('2001:db8::1').ip).toBe('2001:db8::1');
  });

  it('keeps the IP in canonical form, so every spelling is one visitor', () => {
    expect(new Visitor('2001:DB8:0:0:0:0:0:1').ip).toBe('2001:db8::1');
    expect(new Visitor('::ffff:203.0.113.7').ip).toBe('203.0.113.7');
  });

  it('rejects an invalid IP address', () => {
    expect(() => new Visitor('not-an-ip')).toThrow(InvalidArgumentError);
  });

  it('reads cookies from the raw Cookie header', () => {
    const visitor = new Visitor('203.0.113.7', { headers: { Cookie: 'a=1; ssjd = 2 ;b=x=y; ssjd=3; flag' } });

    expect(visitor.cookie('ssjd')).toBe('2');
    expect(visitor.cookie('b')).toBe('x=y');
    expect(visitor.cookie('flag')).toBeNull();
    expect(visitor.cookie('missing')).toBeNull();
    expect(visitor.cookie('')).toBeNull();
    expect(new Visitor('203.0.113.7').cookie('a')).toBeNull();
  });

  it('takes its headers as a Map too, and is frozen', () => {
    const visitor = new Visitor('203.0.113.7', { headers: new Map([['X-Custom', 'yes']]) });

    expect(visitor.header('x-custom')).toBe('yes');
    expect(Object.isFrozen(visitor)).toBe(true);
  });

  it('keeps its headers read-only, even past a cast', () => {
    const source = new Map([['X-Custom', 'yes']]);
    const visitor = new Visitor('203.0.113.7', { headers: source, userAgent: 'test' });
    const headers = visitor.headers as unknown as Record<string, unknown>;

    source.set('X-Custom', 'changed');

    expect(headers['set']).toBeUndefined();
    expect(headers['delete']).toBeUndefined();
    expect(headers['clear']).toBeUndefined();
    expect(Object.isFrozen(visitor.headers)).toBe(true);
    expect(visitor.header('X-Custom')).toBe('yes');
  });

  it('reads its headers like a map', () => {
    const visitor = new Visitor('203.0.113.7', { headers: { 'X-A': '1', 'X-B': '2' } });
    const seen: [string, string, boolean][] = [];

    visitor.headers.forEach(function (this: unknown, value, key, map) {
      seen.push([key, value, map === visitor.headers && this === 'context']);
    }, 'context');

    expect(visitor.headers.size).toBe(2);
    expect(visitor.headers.has('x-a')).toBe(true);
    expect(visitor.headers.get('x-b')).toBe('2');
    expect([...visitor.headers]).toEqual([
      ['x-a', '1'],
      ['x-b', '2'],
    ]);
    expect([...visitor.headers.entries()]).toEqual([...visitor.headers]);
    expect([...visitor.headers.keys()]).toEqual(['x-a', 'x-b']);
    expect([...visitor.headers.values()]).toEqual(['1', '2']);
    expect(seen).toEqual([
      ['x-a', '1', true],
      ['x-b', '2', true],
    ]);
    expect(Object.prototype.toString.call(visitor.headers)).toBe('[object ReadonlyMapView]');
  });
});
