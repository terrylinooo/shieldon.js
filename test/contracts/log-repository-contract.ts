import { describe, expect, it } from 'vitest';
import { Timestamp } from '../../src/clock/timestamp.js';
import type { LogRepository } from '../../src/contracts/log-repository.js';
import { Action } from '../../src/enums/action.js';
import { Reason } from '../../src/enums/reason.js';
import { LogEntry } from '../../src/logs/log-entry.js';
import { LogQuery } from '../../src/logs/log-query.js';
import { byteLength } from '../../src/support/php.js';

export interface LogRepositoryFixture {
  logs: LogRepository;
}

function at(offset = 0): Date {
  return Timestamp.at(1_700_000_000 + offset);
}

function entry(
  ip: string,
  offset: number,
  action: Action = Action.Challenge,
  reason: Reason | null = Reason.MinutelyLimit,
): LogEntry {
  return new LogEntry(ip, action, reason, at(offset), {
    detail: 'detail',
    method: 'GET',
    path: '/page',
    userAgent: 'Mozilla/5.0',
  });
}

/** Whether text survives a UTF-8 round trip: no lone surrogate (PHP `preg_match('//u', $text)`). */
export function wellFormed(text: string): boolean {
  return Buffer.from(text, 'utf8').toString('utf8') === text;
}

function withoutIds(entries: readonly LogEntry[]): [string, number, Action][] {
  return entries.map((e) => [e.ip, Timestamp.of(e.occurredAt), e.action]);
}

/**
 * The tests every LogRepository passes (PHP logRepositoryContract()).
 *
 * `fixture` gives the repository under test, set up afresh before each
 * test by the caller.
 */
export function logRepositoryContract(fixture: () => LogRepositoryFixture): void {
  describe('LogRepository contract', () => {
    it('reads nothing from an empty log', async () => {
      const { logs } = fixture();

      expect(await logs.query(new LogQuery())).toEqual([]);
      expect(await logs.count(new LogQuery())).toBe(0);
    });

    it('stores an entry exactly as given and assigns it an id', async () => {
      const { logs } = fixture();
      const stored = new LogEntry('2001:db8::1', Action.Deny, Reason.UserAgentDenied, at(), {
        detail: 'matched "Ahrefs"',
        method: 'post',
        path: '/search?q=日本語',
        userAgent: 'AhrefsBot/7.0 (+http://ahrefs.com/robot/)',
      });
      await logs.append(stored);
      await logs.append(new LogEntry('192.0.2.1', Action.Allow, null, at()));

      const [second, first] = await logs.query(new LogQuery());

      expect(first).toEqual(stored.withId(Number(first?.id)));
      expect(first?.method).toBe('POST');
      expect(second?.reason).toBeNull();
      expect(second?.detail).toBeNull();
      expect(second?.id).toBeGreaterThan(first?.id ?? Infinity);
    });

    it('stores visitor-controlled text that is too long or not UTF-8', async () => {
      const { logs } = fixture();
      // A lone surrogate is the JavaScript string's counterpart of the PHP
      // test's invalid UTF-8 bytes ("\xC3\x28").
      await logs.append(
        new LogEntry('192.0.2.1', Action.Deny, Reason.HeaderDenied, at(), {
          detail: 'd'.repeat(300),
          method: 'GET',
          path: `/${'p'.repeat(3000)}`,
          userAgent: `bad \uD800( bytes ${'é'.repeat(400)}`,
        }),
      );

      const [stored] = await logs.query(new LogQuery());

      expect(byteLength(stored?.detail ?? '')).toBe(LogEntry.MAX_DETAIL);
      expect(byteLength(stored?.path ?? '')).toBe(LogEntry.MAX_PATH);
      expect(byteLength(stored?.userAgent ?? '')).toBeLessThanOrEqual(LogEntry.MAX_USER_AGENT);
      expect(wellFormed(stored?.userAgent ?? '\uD800')).toBe(true);
      expect(stored?.userAgent.startsWith('bad �( bytes é')).toBe(true);
    });

    it('reads entries newest first and pages through them', async () => {
      const { logs } = fixture();
      await logs.append(entry('192.0.2.1', 0));
      await logs.append(entry('192.0.2.2', 10));
      await logs.append(entry('192.0.2.3', 10));
      await logs.append(entry('192.0.2.4', 5));

      expect(withoutIds(await logs.query(new LogQuery()))).toEqual([
        ['192.0.2.3', 1_700_000_010, Action.Challenge],
        ['192.0.2.2', 1_700_000_010, Action.Challenge],
        ['192.0.2.4', 1_700_000_005, Action.Challenge],
        ['192.0.2.1', 1_700_000_000, Action.Challenge],
      ]);
      expect(withoutIds(await logs.query(new LogQuery({ limit: 2, offset: 1 })))).toEqual([
        ['192.0.2.2', 1_700_000_010, Action.Challenge],
        ['192.0.2.4', 1_700_000_005, Action.Challenge],
      ]);
      expect(await logs.count(new LogQuery({ limit: 1 }))).toBe(4);
    });

    it('filters by address, action, reason and time', async () => {
      const { logs } = fixture();
      await logs.append(entry('192.0.2.1', 0));
      await logs.append(entry('192.0.2.1', 10, Action.Deny, Reason.IpDenied));
      await logs.append(entry('2001:db8::1', 20, Action.Queue, Reason.OnlineLimitReached));
      await logs.append(entry('192.0.2.2', 30, Action.Challenge, Reason.DailyLimit));

      const cases: [LogQuery, [string, number, Action][]][] = [
        [
          new LogQuery({ ip: '192.0.2.1' }),
          [
            ['192.0.2.1', 1_700_000_010, Action.Deny],
            ['192.0.2.1', 1_700_000_000, Action.Challenge],
          ],
        ],
        [new LogQuery({ ip: '2001:DB8:0::1' }), [['2001:db8::1', 1_700_000_020, Action.Queue]]],
        [
          new LogQuery({ action: Action.Challenge }),
          [
            ['192.0.2.2', 1_700_000_030, Action.Challenge],
            ['192.0.2.1', 1_700_000_000, Action.Challenge],
          ],
        ],
        [new LogQuery({ reason: Reason.IpDenied }), [['192.0.2.1', 1_700_000_010, Action.Deny]]],
        [
          new LogQuery({ since: at(10), until: at(30) }),
          [
            ['2001:db8::1', 1_700_000_020, Action.Queue],
            ['192.0.2.1', 1_700_000_010, Action.Deny],
          ],
        ],
        [new LogQuery({ ip: '192.0.2.1', action: Action.Challenge, since: at(1) }), []],
      ];

      for (const [query, expected] of cases) {
        expect(withoutIds(await logs.query(query))).toEqual(expected);
        expect(await logs.count(query)).toBe(expected.length);
      }
    });

    it('prunes entries older than a cutoff', async () => {
      const { logs } = fixture();
      await logs.append(entry('192.0.2.1', -10));
      await logs.append(entry('192.0.2.2', -1));
      await logs.append(entry('192.0.2.3', 0));

      expect(await logs.prune(at())).toBe(2);
      expect(await logs.prune(at())).toBe(0);
      expect(withoutIds(await logs.query(new LogQuery()))).toEqual([['192.0.2.3', 1_700_000_000, Action.Challenge]]);
    });
  });
}
