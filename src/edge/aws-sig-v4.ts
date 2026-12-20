import { createHmac } from 'node:crypto';
import { Secret } from '../alerts/secret.js';
import { sha256Hex } from '../support/crypto.js';
import { rawUrlDecode, rawUrlEncode, trim } from '../support/php.js';
import { InvalidEdgeSettingError } from './invalid-edge-setting.js';

/** The parts of a URL PHP's parse_url() gives, or null where it gives false. */
interface UrlParts {
  host: string;
  port: string | null;
  path: string;
  query: string | null;
}

/**
 * The parts of an absolute URL as PHP's parse_url() reads them: the raw
 * text, nothing decoded or normalised (the WHATWG URL parser would encode
 * a space in the path, and the path would be encoded twice). A URL with a
 * scheme but an empty host ("http:///x") is not one, as in PHP.
 */
function parseUrl(url: string): UrlParts | null {
  const match = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/([^/?#]*)([^?#]*)(?:\?([^#]*))?/.exec(url);

  if (match === null) {
    return null;
  }

  const authority = match[1] ?? '';
  const hostPort = authority.slice(authority.lastIndexOf('@') + 1);
  const parts = /^(\[[^\]]*\]|[^:]*)(?::([0-9]*))?$/.exec(hostPort);
  const host = parts?.[1] ?? '';

  if (host === '') {
    return null;
  }

  const port = parts?.[2];

  return {
    host,
    port: port === undefined || port === '' ? null : port,
    path: match[2] ?? '',
    query: match[3] ?? null,
  };
}

function hmac(key: string | Uint8Array, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

/** "20150830T123600Z" (PHP format('Ymd\THis\Z') in UTC). */
function amzDate(time: Date): string {
  return time
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

/**
 * AWS Signature Version 4 for a request in the Authorization header, as
 * the AWS documentation describes it
 * (https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv-create-signed-request.html),
 * checked against the AWS test suite (test/edge/aws-sig-v4.test.ts).
 *
 * Every header given is signed, with the host and X-Amz-Date (and
 * X-Amz-Security-Token for temporary credentials). The body's SHA-256 is
 * part of the canonical request but not sent as a header, as the
 * services other than S3 expect. Signing is pure: sign() takes the time
 * and does no I/O.
 */
export class AwsSigV4 {
  static readonly ALGORITHM = 'AWS4-HMAC-SHA256';

  private readonly secretAccessKey: Secret;

  private readonly sessionToken: Secret | null;

  /**
   * @param accessKeyId "AKIA..." or, for temporary credentials, "ASIA...".
   * @param sessionToken For temporary credentials (an assumed role).
   * @throws {InvalidEdgeSettingError} when a credential, the region or the service is malformed; the message never quotes a secret.
   */
  constructor(
    readonly accessKeyId: string,
    secretAccessKey: string,
    readonly region: string,
    readonly service: string,
    sessionToken: string | null = null,
  ) {
    if (!/^\w{1,128}$/.test(accessKeyId)) {
      throw new InvalidEdgeSettingError(
        'The AWS access key id must be 1 to 128 letters and digits.',
        'aws_access_key_id',
      );
    }

    if (!/^[\x21-\x7E]{1,256}$/.test(secretAccessKey)) {
      throw new InvalidEdgeSettingError(
        'The AWS secret access key must be printable ASCII without spaces.',
        'aws_secret_access_key',
      );
    }

    if (sessionToken !== null && !/^[\x21-\x7E]{1,4096}$/.test(sessionToken)) {
      throw new InvalidEdgeSettingError(
        'The AWS session token must be printable ASCII without spaces.',
        'aws_session_token',
      );
    }

    if (!/^[a-z]{2}(-[a-z]+)+-\d{1,2}$/.test(region)) {
      throw new InvalidEdgeSettingError('The AWS region must look like "us-east-1".', 'aws_region');
    }

    if (!/^[a-z0-9-]{1,64}$/.test(service)) {
      throw new InvalidEdgeSettingError('The AWS service name must be lower-case letters, digits and hyphens.');
    }

    this.secretAccessKey = new Secret(secretAccessKey);
    this.sessionToken = sessionToken === null ? null : new Secret(sessionToken);
    Object.freeze(this);
  }

  /**
   * The headers to send: `headers` with X-Amz-Date, X-Amz-Security-Token
   * for temporary credentials, and Authorization.
   *
   * @param headers Signed, every one; the host is taken from `url`.
   */
  sign(
    method: string,
    url: string,
    headers: Readonly<Record<string, string>>,
    body: string,
    now: Date,
  ): Record<string, string> {
    const date = amzDate(now);
    const day = date.slice(0, 8);
    const signed: Record<string, string> = { ...headers, 'X-Amz-Date': date };

    if (this.sessionToken !== null) {
      signed['X-Amz-Security-Token'] = this.sessionToken.reveal();
    }

    const [canonical, signedHeaders] = AwsSigV4.canonicalRequest(method, url, signed, body);
    const scope = `${day}/${this.region}/${this.service}/aws4_request`;
    const toSign = `${AwsSigV4.ALGORITHM}\n${date}\n${scope}\n${sha256Hex(canonical)}`;
    let key = hmac(`AWS4${this.secretAccessKey.reveal()}`, day);
    key = hmac(key, this.region);
    key = hmac(key, this.service);
    key = hmac(key, 'aws4_request');

    signed['Authorization'] =
      `${AwsSigV4.ALGORITHM} Credential=${this.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${createHmac('sha256', key).update(toSign).digest('hex')}`;

    return signed;
  }

  /**
   * The canonical request and the signed header names of a request.
   *
   * @param headers The host is added from `url` when missing.
   */
  static canonicalRequest(
    method: string,
    url: string,
    headers: Readonly<Record<string, string>>,
    body: string,
  ): [string, string] {
    const parts = parseUrl(url);
    const path = parts === null || parts.path === '' ? '/' : parts.path;
    const query = parts?.query ?? '';
    const canonicalHeaders = new Map<string, string>();

    for (const [name, value] of Object.entries(headers)) {
      canonicalHeaders.set(name.toLowerCase(), trim(value.replace(/ +/g, ' ')));
    }

    if (!canonicalHeaders.has('host') && parts !== null) {
      canonicalHeaders.set('host', parts.host.toLowerCase() + (parts.port === null ? '' : `:${parts.port}`));
    }

    const sorted = [...canonicalHeaders].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const signed = sorted.map(([name]) => name).join(';');
    const lines = sorted.map(([name, value]) => `${name}:${value}\n`).join('');

    const canonical = [
      method.toUpperCase(),
      AwsSigV4.canonicalPath(path),
      AwsSigV4.canonicalQuery(query),
      lines,
      signed,
      sha256Hex(body),
    ].join('\n');

    return [canonical, signed];
  }

  /** Each segment of the path URI-encoded once more, as every service but S3 expects. */
  private static canonicalPath(path: string): string {
    return path
      .split('/')
      .map((segment) => rawUrlEncode(segment))
      .join('/');
  }

  /** The parameters encoded by RFC 3986 and sorted by name, then value. */
  private static canonicalQuery(query: string): string {
    if (query === '') {
      return '';
    }

    const pairs = query.split('&').map((pair): [string, string] => {
      const equals = pair.indexOf('=');
      const name = equals === -1 ? pair : pair.slice(0, equals);
      const value = equals === -1 ? '' : pair.slice(equals + 1);

      return [rawUrlEncode(rawUrlDecode(name)), rawUrlEncode(rawUrlDecode(value))];
    });

    const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
    pairs.sort((a, b) => compare(a[0], b[0]) || compare(a[1], b[1]));

    return pairs.map(([name, value]) => `${name}=${value}`).join('&');
  }
}
