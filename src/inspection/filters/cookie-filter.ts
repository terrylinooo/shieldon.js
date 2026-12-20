import type { Clock } from '../../contracts/clock.js';
import type { CounterStore } from '../../contracts/counter-store.js';
import { Action } from '../../enums/action.js';
import { Reason } from '../../enums/reason.js';
import { StageCost } from '../../enums/stage-cost.js';
import { StageKind } from '../../enums/stage-kind.js';
import { InvalidArgumentError } from '../../errors.js';
import { IpAddress } from '../../net/ip-address.js';
import { assertInt } from '../../support/php.js';
import type { Resettable } from '../resettable.js';
import type { Stage } from '../stage.js';
import { StageDescription } from '../stage-description.js';
import { Verdict } from '../verdict.js';
import type { Visitor } from '../visitor.js';
import { Window } from './window.js';

/** The settings of a CookieFilter (PHP named arguments). */
export interface CookieFilterOptions {
  /** The cookie's name. Default "ssjd". */
  name?: string;
  /** The cookie's value. Default "1". */
  value?: string;
  /** Requests without the cookie a client may make within `window` seconds. Default 5. */
  limit?: number;
  /** Default 3600. */
  window?: number;
  ipv6Prefix?: number;
}

const TOKEN = /^[A-Za-z0-9_-]{1,64}$/;

/** PHP htmlspecialchars(ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'). */
function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/**
 * Challenges clients that do not run JavaScript.
 *
 * How it works:
 *
 * 1. Every HTML page prints script() in its <head>. A browser runs it and
 *    stores the cookie `name`=`value` for 30 days. The server never sets
 *    this cookie itself.
 * 2. Every later request from that browser to the same host carries the
 *    cookie, AJAX/fetch from the page included, and passes this filter.
 * 3. A request without it is counted per client (an IPv4 address or an
 *    IPv6 prefix). Up to `limit` of them within `window` seconds pass: a
 *    first visit has no cookie yet. The next one is challenged (the
 *    CAPTCHA; JSON clients get a 403 with "action": "challenge").
 *
 * So a client that never loads a page with the script (curl, a mobile app,
 * a webhook, another server, a front-end on another host) is challenged
 * after `limit` requests. Keep such routes out of the middleware, or leave
 * this filter off.
 *
 * The cookie is written by JavaScript, so it cannot be HttpOnly; it carries
 * no secret, and a bot that sets it by hand passes: the filter only weeds
 * out clients that run no script at all. It is SameSite=Lax, Secure on
 * HTTPS pages, and set for the current host only (no Domain attribute).
 */
export class CookieFilter implements Stage, Resettable {
  private readonly window: Window;
  private readonly name: string;
  private readonly value: string;
  private readonly limit: number;
  private readonly ipv6Prefix: number;

  /**
   * @throws {InvalidArgumentError} when the name or value is not a plain token or a number is below one.
   */
  constructor(counters: CounterStore, clock: Clock, options: CookieFilterOptions = {}) {
    const { name = 'ssjd', value = '1', limit = 5, window = 3600, ipv6Prefix = 64 } = options;

    IpAddress.assertIpv6Prefix(ipv6Prefix);
    assertInt(limit, 'limit');

    if (!TOKEN.test(name) || !TOKEN.test(value)) {
      throw new InvalidArgumentError(
        'The cookie name and value may only contain letters, digits, "_" and "-" (at most 64).',
      );
    }

    if (limit < 1) {
      throw new InvalidArgumentError(`The cookie limit must be at least 1, ${String(limit)} given.`);
    }

    this.window = new Window(counters, clock, window);
    this.name = name;
    this.value = value;
    this.limit = limit;
    this.ipv6Prefix = ipv6Prefix;
    Object.freeze(this);
  }

  static describe(): StageDescription {
    return new StageDescription({
      id: 'cookie',
      name: 'JavaScript cookie',
      description:
        'Challenges clients that keep requesting pages without the cookie a script sets in the browser: clients that run no JavaScript. Needs the cookie script in your layout, or every visitor is challenged after a few requests; keep routes for scripts and apps out of the middleware. One counter write per request without the cookie.',
      kind: StageKind.Filter,
      verdicts: [Action.Challenge],
      cost: StageCost.Counters,
      settings: ['filters.cookie.'],
    });
  }

  async inspect(visitor: Visitor): Promise<Verdict | null> {
    if (visitor.cookie(this.name) === this.value) {
      return null;
    }

    const [hits, retryAfter] = await this.window.hit('cookie', IpAddress.clientKey(visitor.ip, this.ipv6Prefix));

    if (hits <= this.limit) {
      return null;
    }

    return Verdict.challenge(Reason.MissingJsCookie, {
      context: { limit: this.limit, period: this.window.seconds, retry_after: retryAfter },
    });
  }

  reset(visitor: Visitor): Promise<void> {
    return this.window.forget('cookie', IpAddress.clientKey(visitor.ip, this.ipv6Prefix));
  }

  /**
   * The <script> element that sets the cookie for 30 days. Print it on
   * every page the filter protects, before the page's own scripts, so the
   * cookie is there for the page's first AJAX request. A front-end that
   * is not rendered by the server sets the same cookie itself:
   * document.cookie = "<name>=<value>; path=/; max-age=2592000; SameSite=Lax".
   *
   * @param nonce A Content-Security-Policy nonce, if the page uses one.
   */
  script(nonce: string | null = null): string {
    const nonceAttribute = nonce === null || nonce === '' ? '' : ` nonce="${escapeHtml(nonce)}"`;

    // The name and value are validated tokens, safe inside a JS string.
    return `<script${nonceAttribute}>document.cookie="${this.name}=${this.value}; path=/; max-age=2592000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");</script>`;
  }
}
