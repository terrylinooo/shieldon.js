import { describe, expect, it } from 'vitest';
import { Timestamp } from '../../src/clock/timestamp.js';
import { Action } from '../../src/enums/action.js';
import { Reason } from '../../src/enums/reason.js';
import { InvalidArgumentError } from '../../src/errors.js';
import { Verdict } from '../../src/inspection/verdict.js';
import { Visitor } from '../../src/inspection/visitor.js';
import { LogEntry } from '../../src/logs/log-entry.js';
import { LogQuery } from '../../src/logs/log-query.js';
import { byteLength } from '../../src/support/php.js';
import { wellFormed } from '../contracts/log-repository-contract.js';

describe('LogEntry', () => {
  it('records a verdict without the session id', () => {
    const visitor = new Visitor('::ffff:192.0.2.1', {
      userAgent: 'curl/8.0',
      sessionId: 'secret',
      method: 'delete',
      path: '/admin',
    });
    const entry = LogEntry.fromVerdict(
      visitor,
      Verdict.deny(Reason.UserAgentDenied, { detail: 'curl' }),
      Timestamp.at(5),
    );

    expect(entry.ip).toBe('192.0.2.1');
    expect(entry.action).toBe(Action.Deny);
    expect(entry.reason).toBe(Reason.UserAgentDenied);
    expect(entry.detail).toBe('curl');
    expect(entry.method).toBe('DELETE');
    expect(entry.path).toBe('/admin');
    expect(entry.userAgent).toBe('curl/8.0');
    expect(entry.id).toBeNull();
    expect(JSON.stringify(entry)).not.toContain('secret');
    expect(Object.values(entry)).not.toContain('secret');
  });

  it('cuts long text without splitting a character', () => {
    const entry = new LogEntry('192.0.2.1', Action.Deny, null, Timestamp.at(0), {
      userAgent: `a${'é'.repeat(400)}`,
    });

    expect(byteLength(entry.userAgent)).toBe(511);
    expect(wellFormed(entry.userAgent)).toBe(true);
  });

  it('cuts at a character boundary when the cut falls between characters', () => {
    const entry = new LogEntry('192.0.2.1', Action.Deny, null, Timestamp.at(0), { method: 'x'.repeat(20) });

    expect(entry.method).toBe('X'.repeat(LogEntry.MAX_METHOD));
    expect(
      byteLength(
        new LogEntry('192.0.2.1', Action.Deny, null, Timestamp.at(0), { detail: '😀'.repeat(70) }).detail ?? '',
      ),
    ).toBe(252);
  });

  it('replaces invalid UTF-8 and keeps the rest of the text', () => {
    // A lone surrogate is the JavaScript string's counterpart of the PHP test's "\xFF".
    const entry = new LogEntry('192.0.2.1', Action.Deny, null, Timestamp.at(0), { path: '/a&b<\uDC00>"é\'' });

    expect(entry.path).toBe('/a&b<�>"é\'');
  });

  it('rejects an invalid address', () => {
    expect(() => new LogEntry('nope', Action.Deny, null, Timestamp.at(0))).toThrow(InvalidArgumentError);
  });

  it('keeps its id, and refuses an id that is not an integer', () => {
    const entry = new LogEntry('192.0.2.1', Action.Allow, null, new Date(5_500));

    expect(entry.withId(7)).toEqual(
      new LogEntry('192.0.2.1', Action.Allow, null, Timestamp.at(5), { id: 7, method: 'get', userAgent: '' }),
    );
    expect(Object.isFrozen(entry)).toBe(true);
    expect(() => entry.withId(1.5)).toThrow(TypeError);
  });

  it('validates a query', () => {
    expect(() => new LogQuery({ ip: 'nope' })).toThrow(new InvalidArgumentError('"nope" is not a valid IP address.'));
    expect(() => new LogQuery({ limit: 0 })).toThrow(
      new InvalidArgumentError('The limit must be between 1 and 1000, 0 given.'),
    );
    expect(() => new LogQuery({ limit: 1001 })).toThrow(
      new InvalidArgumentError('The limit must be between 1 and 1000, 1001 given.'),
    );
    expect(() => new LogQuery({ offset: -1 })).toThrow(
      new InvalidArgumentError('The offset cannot be negative, -1 given.'),
    );
  });

  it('keeps query times to the second', () => {
    const query = new LogQuery({ ip: '2001:DB8::1', since: new Date(10_900), until: new Date(20_100) });

    expect(query.ip).toBe('2001:db8::1');
    expect(query.since).toEqual(Timestamp.at(10));
    expect(query.until).toEqual(Timestamp.at(20));
    expect(new LogQuery()).toMatchObject({ ip: null, since: null, until: null, limit: 50, offset: 0 });
  });
});
