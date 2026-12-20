/*
 * The Signature Version 4 test suite AWS publishes, as kept in
 * https://github.com/awslabs/aws-c-auth/tree/main/tests/aws-signing-test-suite/v4
 * (get-vanilla, post-vanilla, get-vanilla-query-order-key-case,
 * post-header-key-sort, get-vanilla-with-session-token and
 * post-x-www-form-urlencoded): the credentials, Region, service and time
 * of every case, its request, and the canonical request and signature it
 * expects.
 */
import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { AwsSigV4 } from '../../src/edge/aws-sig-v4.js';
import { InvalidEdgeSettingError } from '../../src/edge/invalid-edge-setting.js';
import { LogicError } from '../../src/errors.js';

const SIGV4_KEY = 'AKIDEXAMPLE';
const SIGV4_SECRET = 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY';
const SIGV4_TIME = '2015-08-30T12:36:00Z';
const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

function sigv4(token: string | null = null): AwsSigV4 {
  return new AwsSigV4(SIGV4_KEY, SIGV4_SECRET, 'us-east-1', 'service', token);
}

describe('AwsSigV4', () => {
  it.each<[string, string, string, Record<string, string>, string, string | null, string, string, string]>([
    [
      'get-vanilla',
      'GET',
      'https://example.amazonaws.com/',
      {},
      '',
      null,
      `GET\n/\n\nhost:example.amazonaws.com\nx-amz-date:20150830T123600Z\n\nhost;x-amz-date\n${EMPTY_SHA256}`,
      'host;x-amz-date',
      '5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31',
    ],
    [
      'post-vanilla',
      'POST',
      'https://example.amazonaws.com/',
      {},
      '',
      null,
      `POST\n/\n\nhost:example.amazonaws.com\nx-amz-date:20150830T123600Z\n\nhost;x-amz-date\n${EMPTY_SHA256}`,
      'host;x-amz-date',
      '5da7c1a2acd57cee7505fc6676e4e544621c30862966e37dddb68e92efbe5d6b',
    ],
    [
      'get-vanilla-query-order-key-case',
      'GET',
      'https://example.amazonaws.com/?Param2=value2&Param1=value1',
      {},
      '',
      null,
      `GET\n/\nParam1=value1&Param2=value2\nhost:example.amazonaws.com\nx-amz-date:20150830T123600Z\n\nhost;x-amz-date\n${EMPTY_SHA256}`,
      'host;x-amz-date',
      'b97d918cfa904a5beff61c982a1b6f458b799221646efd99d3219ec94cdf2500',
    ],
    [
      'post-header-key-sort',
      'POST',
      'https://example.amazonaws.com/',
      { 'My-Header1': 'value1' },
      '',
      null,
      `POST\n/\n\nhost:example.amazonaws.com\nmy-header1:value1\nx-amz-date:20150830T123600Z\n\nhost;my-header1;x-amz-date\n${EMPTY_SHA256}`,
      'host;my-header1;x-amz-date',
      'c5410059b04c1ee005303aed430f6e6645f61f4dc9e1461ec8f8916fdf18852c',
    ],
    [
      'get-vanilla-with-session-token',
      'GET',
      'https://example.amazonaws.com/',
      {},
      '',
      '6e86291e8372ff2a2260956d9b8aae1d763fbf315fa00fa31553b73ebf194267',
      `GET\n/\n\nhost:example.amazonaws.com\nx-amz-date:20150830T123600Z\nx-amz-security-token:6e86291e8372ff2a2260956d9b8aae1d763fbf315fa00fa31553b73ebf194267\n\nhost;x-amz-date;x-amz-security-token\n${EMPTY_SHA256}`,
      'host;x-amz-date;x-amz-security-token',
      '07ec1639c89043aa0e3e2de82b96708f198cceab042d4a97044c66dd9f74e7f8',
    ],
    // The suite signs the body's hash as a header in this case.
    [
      'post-x-www-form-urlencoded',
      'POST',
      'https://example.amazonaws.com/',
      {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': '13',
        'X-Amz-Content-Sha256': '9095672bbd1f56dfc5b65f3e153adc8731a4a654192329106275f4c7b24d0b6e',
      },
      'Param1=value1',
      null,
      'POST\n/\n\ncontent-length:13\ncontent-type:application/x-www-form-urlencoded\nhost:example.amazonaws.com\nx-amz-content-sha256:9095672bbd1f56dfc5b65f3e153adc8731a4a654192329106275f4c7b24d0b6e\nx-amz-date:20150830T123600Z\n\ncontent-length;content-type;host;x-amz-content-sha256;x-amz-date\n9095672bbd1f56dfc5b65f3e153adc8731a4a654192329106275f4c7b24d0b6e',
      'content-length;content-type;host;x-amz-content-sha256;x-amz-date',
      'd3875051da38690788ef43de4db0d8f280229d82040bfac253562e56c3f20e0b',
    ],
  ])(
    'signs the AWS test suite requests (%s)',
    (_name, method, url, headers, body, token, canonical, signedHeaders, signature) => {
      const signed = sigv4(token).sign(method, url, headers, body, new Date(SIGV4_TIME));
      const { Authorization: authorization, ...rest } = signed;

      expect(AwsSigV4.canonicalRequest(method, url, rest, body)).toEqual([canonical, signedHeaders]);
      expect(signed['X-Amz-Date']).toBe('20150830T123600Z');
      expect(authorization).toBe(
        `AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, SignedHeaders=${signedHeaders}, Signature=${signature}`,
      );
    },
  );

  it('signs in UTC whatever the time zone of the clock', () => {
    // 20:36 in Taipei (UTC+8) is 12:36 UTC.
    const taipei = new Date('2015-08-30T20:36:00+08:00');

    expect(sigv4().sign('GET', 'https://example.amazonaws.com/', {}, '', taipei)['Authorization']).toMatch(
      /Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31$/,
    );
  });

  it('builds the canonical form of paths, queries, ports and header values', () => {
    const [canonical] = AwsSigV4.canonicalRequest(
      'get',
      'https://Example.com:8443/a b/%20c?b=2&a=x y&a=1&flag',
      { 'X-Spaced': '  one   two  ' },
      '',
    );

    expect(canonical.split('\n')).toEqual([
      'GET',
      '/a%20b/%2520c',
      'a=1&a=x%20y&b=2&flag=',
      'host:example.com:8443',
      'x-spaced:one two',
      '',
      'host;x-spaced',
      EMPTY_SHA256,
    ]);

    const [bare] = AwsSigV4.canonicalRequest('GET', 'http:///example.com', {}, '');

    expect(bare.split('\n')).toEqual(['GET', '/', '', '', '', EMPTY_SHA256]);

    const [noPath] = AwsSigV4.canonicalRequest('GET', 'https://user:pw@[::1]:443?x=1', { Host: 'given' }, '');

    expect(noPath.split('\n').slice(0, 4)).toEqual(['GET', '/', 'x=1', 'host:given']);

    const [ipv6] = AwsSigV4.canonicalRequest('GET', 'https://[2001:DB8::1]/', {}, '');

    expect(ipv6.split('\n')[3]).toBe('host:[2001:db8::1]');
    expect(AwsSigV4.canonicalRequest('GET', 'not a url', {}, '')[1]).toBe('');
  });

  it.each<[string, [string, string, string, string, (string | null)?], string | null]>([
    ['access key', ['AKID-1', SIGV4_SECRET, 'us-east-1', 'wafv2'], 'aws_access_key_id'],
    ['secret with a space', [SIGV4_KEY, 'se cret', 'us-east-1', 'wafv2'], 'aws_secret_access_key'],
    ['session token with a space', [SIGV4_KEY, SIGV4_SECRET, 'us-east-1', 'wafv2', 'se cret'], 'aws_session_token'],
    ['region', [SIGV4_KEY, SIGV4_SECRET, 'US East', 'wafv2'], 'aws_region'],
    ['service', [SIGV4_KEY, SIGV4_SECRET, 'us-east-1', 'WAF v2'], null],
  ])('refuses malformed credentials without quoting a secret (%s)', (_name, args, key) => {
    try {
      new AwsSigV4(...args);
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidEdgeSettingError);
      expect((error as InvalidEdgeSettingError).key).toBe(key);
      expect((error as Error).message).not.toContain('se cret');

      return;
    }

    throw new Error('Not refused.');
  });

  it('keeps the secret key and session token out of var_dump() and serialize()', () => {
    const signer = sigv4('session-token-value');
    const dump = inspect(signer, { depth: 10, showHidden: true });

    expect(dump).not.toContain(SIGV4_SECRET);
    expect(dump).not.toContain('session-token-value');
    expect(dump).toContain('[redacted]');
    expect(() => JSON.stringify(signer)).toThrow(LogicError);
  });
});
