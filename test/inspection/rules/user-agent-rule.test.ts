import { describe, expect, it } from 'vitest';
import { Reason } from '../../../src/enums/reason.js';
import { InvalidArgumentError } from '../../../src/errors.js';
import { UserAgentRule } from '../../../src/inspection/rules/user-agent-rule.js';
import { Visitor } from '../../../src/inspection/visitor.js';

describe('UserAgentRule', () => {
  it('denies user agents containing a listed fragment, case-insensitively', () => {
    const verdict = new UserAgentRule({ deny: ['AhrefsBot', 'semrush'] }).inspect(
      new Visitor('192.0.2.1', { userAgent: 'Mozilla/5.0 (compatible; SemrushBot/7~bl)' }),
    );

    expect(verdict?.reason).toBe(Reason.UserAgentDenied);
    expect(verdict?.detail).toBe('semrush');
  });

  it('passes other user agents', () => {
    const rule = new UserAgentRule({ deny: ['AhrefsBot'] });

    expect(
      rule.inspect(new Visitor('192.0.2.1', { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Firefox/133.0' })),
    ).toBeNull();
  });

  it('treats fragments as text, not patterns', () => {
    const rule = new UserAgentRule({ deny: ['bot.*(', 'a|b'] });

    expect(rule.inspect(new Visitor('192.0.2.1', { userAgent: 'abot-crawler' }))).toBeNull();
    expect(rule.inspect(new Visitor('192.0.2.1', { userAgent: 'xx bot.*( yy' }))?.detail).toBe('bot.*(');
  });

  it.each(['', '  \t'])('denies an empty or blank user agent only when asked to (%j)', (userAgent) => {
    expect(new UserAgentRule().inspect(new Visitor('192.0.2.1', { userAgent }))).toBeNull();
    expect(new UserAgentRule({ denyEmpty: true }).inspect(new Visitor('192.0.2.1', { userAgent }))?.reason).toBe(
      Reason.UserAgentDenied,
    );
  });

  it('rejects blank fragments, which would match everyone', () => {
    expect(() => new UserAgentRule({ deny: ['curl', ' '] })).toThrow(
      new InvalidArgumentError('Every user agent fragment must be a non-blank string.'),
    );
  });
});
