import { describe, expect, it } from 'vitest';
import { Reason } from '../../../src/enums/reason.js';
import { InvalidArgumentError } from '../../../src/errors.js';
import { HeaderRule, type HeaderRuleOptions } from '../../../src/inspection/rules/header-rule.js';
import { Visitor } from '../../../src/inspection/visitor.js';

function browserHeaders(extra: Readonly<Record<string, string>> = {}): Record<string, string> {
  return { Accept: 'text/html', 'Accept-Language': 'en', 'Accept-Encoding': 'gzip', ...extra };
}

describe('HeaderRule', () => {
  it('denies a header containing a listed fragment', () => {
    const rule = new HeaderRule({ deny: { 'X-Scanner': ['sqlmap', 'nikto'], Via: 'evil-proxy' } });

    expect(rule.inspect(new Visitor('192.0.2.1', { headers: { 'x-scanner': 'Nikto/2.5' } }))?.reason).toBe(
      Reason.HeaderDenied,
    );
    expect(rule.inspect(new Visitor('192.0.2.1', { headers: { Via: '1.1 EVIL-PROXY' } }))?.detail).toBe('via');
    expect(rule.inspect(new Visitor('192.0.2.1', { headers: { Via: '1.1 cdn' } }))).toBeNull();
    expect(rule.inspect(new Visitor('192.0.2.1'))).toBeNull();
  });

  it('denies a request missing a required header', () => {
    const rule = new HeaderRule({ require: ['Accept', 'Accept-Language', 'Accept-Encoding'] });

    expect(rule.inspect(new Visitor('192.0.2.1', { headers: browserHeaders() }))).toBeNull();

    const verdict = rule.inspect(
      new Visitor('192.0.2.1', { headers: { Accept: 'text/html', 'Accept-Encoding': 'gzip' } }),
    );

    expect(verdict?.reason).toBe(Reason.HeaderDenied);
    expect(verdict?.detail).toBe('missing accept-language');
  });

  it('treats a blank required header as missing', () => {
    const rule = new HeaderRule({ require: ['Accept-Language'] });

    expect(rule.inspect(new Visitor('192.0.2.1', { headers: { 'Accept-Language': '  ' } }))?.reason).toBe(
      Reason.HeaderDenied,
    );
  });

  it('does nothing without configuration', () => {
    expect(new HeaderRule().inspect(new Visitor('192.0.2.1'))).toBeNull();
  });

  it.each<[string, HeaderRuleOptions]>([
    ['blank deny name', { deny: { ' ': 'x' } }],
    ['blank fragment', { deny: { Via: '' } }],
    ['blank required name', { require: [''] }],
    ['non-string required name', { require: [42] as unknown as string[] }],
  ])('rejects blank header names and fragments (%s)', (_name, options) => {
    expect(() => new HeaderRule(options)).toThrow(InvalidArgumentError);
  });
});
