import { describe, expect, it } from 'vitest';
import { Hostname } from '../../src/net/hostname.js';

describe('Hostname', () => {
  it.each([
    ['subdomain', 'crawl-66-249-66-1.googlebot.com', 'googlebot.com', true],
    ['leading dot in domain', 'crawl.googlebot.com', '.googlebot.com', true],
    ['the domain itself', 'googlebot.com', 'googlebot.com', true],
    ['case and trailing dot', 'Crawl.GoogleBot.COM.', 'googlebot.com', true],
    ['look-alike suffix', 'evilgooglebot.com', 'googlebot.com', false],
    ['domain as a label inside', 'googlebot.com.evil.example', 'googlebot.com', false],
    ['empty hostname', '', 'googlebot.com', false],
    ['empty domain', 'googlebot.com', '.', false],
  ])('matches a domain and its subdomains only (%s)', (_, hostname, domain, expected) => {
    expect(Hostname.isWithin(hostname, domain)).toBe(expected);
  });

  it('lower-cases ASCII letters only, as PHP strtolower() does', () => {
    expect(Hostname.normalize(' ÉXAMPLE.COM. ')).toBe('Éxample.com');
  });
});
