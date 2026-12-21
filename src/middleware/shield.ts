import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ResolveChallenge } from '../actions/resolve-challenge.js';
import type { CaptchaInterface } from '../captcha/captcha-interface.js';
import { FormOptions } from '../captcha/form-options.js';
import { hasStyles } from '../captcha/has-styles.js';
import { SystemClock } from '../clock/system-clock.js';
import type { Clock } from '../contracts/clock.js';
import type { CounterStore } from '../contracts/counter-store.js';
import { Action } from '../enums/action.js';
import { ChallengeOutcome } from '../enums/challenge-outcome.js';
import { InvalidArgumentError } from '../errors.js';
import type { Firewall } from '../firewall.js';
import { VisitorFactory } from '../http/visitor-factory.js';
import { Window } from '../inspection/filters/window.js';
import type { Verdict } from '../inspection/verdict.js';
import type { Visitor } from '../inspection/visitor.js';
import { IpAddress } from '../net/ip-address.js';
import { InMemoryCounterStore } from '../storage/in-memory-counter-store.js';
import {
  challengePage,
  queuePage,
  rejectionPage,
  textLookup,
  type PageFrame,
  type PageTexts,
  type TextLookup,
} from './pages.js';
import { BodyTooLarge, describeRequest, readForm, requestPath, requestUrl, wantsJson } from './request.js';
import { returnPath } from './return-path.js';

/** A value of the middleware's options, or how to work it out for a request. */
export type PerRequest<T> = T | ((req: IncomingMessage, res: ServerResponse) => T);

/** How many challenge form posts one client may make in a window of time. */
export interface ChallengeLimit {
  /** The posts a client may make in one window, at least 1. */
  attempts: number;
  /** The window's length in seconds, at least 1. */
  seconds: number;
  /**
   * The bits of an IPv6 address that make one client, 1 to 128, as for
   * the filters and the slider CAPTCHA: 64 by default, so a client cannot
   * rotate the addresses of its /64 for a fresh allowance on each.
   */
  ipv6Prefix?: number;
}

/** How the middleware works (see the README for each). */
export interface ShieldonOptions {
  /** The firewall that inspects every request. */
  firewall: Firewall;
  /** Builds the visitor from the request; `new VisitorFactory()` (the client is the socket's address) by default. */
  visitors?: VisitorFactory;
  /**
   * The CAPTCHA a challenged visitor solves, with `resolve` to check the
   * answer. Give both or neither: without them, a challenged visitor gets
   * the rejection page.
   */
  captcha?: CaptchaInterface | null;
  /** Checks a challenged visitor's answer, lifts their temporary ban and resets their counts. */
  resolve?: ResolveChallenge | null;
  /** Where the challenge form posts to; "/shieldon/challenge" by default. */
  challengePath?: string;
  /**
   * How many challenge form posts one client (an IPv4 address, or an IPv6
   * network of `ipv6Prefix` bits, as the filters count) may make, as
   * Laravel's `throttle:10,1` does: 10 a minute by default,
   * `null` for no limit. A client over it gets 429 with Retry-After, and
   * its post is neither read nor checked.
   */
  challengeLimit?: ChallengeLimit | null;
  /**
   * Where the challenge limit is counted: a store kept in this process by
   * default. Pass the firewall's shared store when the app runs as several
   * processes.
   */
  counters?: CounterStore;
  /** The clock of the challenge limit; the system clock by default. */
  clock?: Clock;
  /** The visitor's session id, for the session filters; none by default. */
  sessionId?: (req: IncomingMessage) => string | null | undefined;
  /** The language of the pages and of the CAPTCHA, as a BCP 47 tag; "en" by default. */
  locale?: PerRequest<string>;
  /** The page's Content-Security-Policy nonce, if the site sends one. */
  nonce?: PerRequest<string | null>;
  /** Translated page texts; English for any left out. */
  texts?: PerRequest<PageTexts>;
  /** Translated CAPTCHA texts by key (`image.label`, `pow.working`, ... see FormOptions). */
  captchaTexts?: PerRequest<Readonly<Record<string, string>>>;
  /** A link for a visitor who thinks the block is a mistake: an http(s) or mailto URL, or a path. */
  contactUrl?: string | null;
  /** Whether the pages show the reason code; off by default. */
  showReason?: boolean;
  /** The largest challenge form read, in bytes; 64 KiB by default. */
  maxBodyBytes?: number;
  /** Requests the firewall leaves alone, such as health checks. */
  skip?: (req: IncomingMessage) => boolean;
}

const DEFAULT_CHALLENGE_PATH = '/shieldon/challenge';

const DEFAULT_MAX_BODY = 65_536;

/** Laravel's `throttle:10,1`, the PHP integration's default for the challenge route. */
const DEFAULT_CHALLENGE_LIMIT: ChallengeLimit = { attempts: 10, seconds: 60 };

/** What a client over the challenge limit is told, as Laravel's throttle tells it. */
const TOO_MANY = 'Too Many Attempts.';

/** The verdict the firewall gave each request it let through, for the app's own use. */
const VERDICTS = new WeakMap<IncomingMessage, Verdict>();

/** The requests inspected so far, so a request passed through two middlewares is inspected once. */
const INSPECTED = new WeakSet<IncomingMessage>();

/**
 * The verdict the firewall gave a request it let through (an allow), or
 * undefined for one it has not inspected.
 */
export function verdictOf(req: IncomingMessage): Verdict | undefined {
  return VERDICTS.get(req);
}

function perRequest<T>(value: PerRequest<T> | undefined, fallback: T, req: IncomingMessage, res: ServerResponse): T {
  if (value === undefined) {
    return fallback;
  }

  return typeof value === 'function' ? (value as (req: IncomingMessage, res: ServerResponse) => T)(req, res) : value;
}

/**
 * The firewall in front of a Node HTTP server, without any framework:
 * handle() inspects a request and, when the firewall blocks it, answers
 * it with the challenge, rejection or queue page (or JSON for a client
 * that asks for JSON). It also answers the challenge form's POST, and
 * sends a visitor who solves the CAPTCHA back to the page they asked for.
 *
 * Visitors see only Verdict.visibleContext() (`retry_after`,
 * `position`); `retry_after` also becomes a Retry-After header. The
 * reason code is shown only with `showReason`, the verdict's detail
 * never. The pages are never cached.
 *
 * `shieldonHandler()` (a Node `http` request listener) and
 * `shieldonMiddleware()` (connect / Express) wrap it.
 */
export class Shield {
  private readonly visitors: VisitorFactory;

  private readonly challengePath: string;

  private readonly contactUrl: string | null;

  private readonly maxBodyBytes: number;

  private readonly attempts: number;

  private readonly ipv6Prefix: number;

  private readonly window: Window | null;

  /**
   * @throws {InvalidArgumentError} when the challenge path, the contact URL,
   *   the body limit or the challenge limit is malformed, or when only one
   *   of `captcha` and `resolve` is given.
   */
  constructor(private readonly options: ShieldonOptions) {
    this.visitors = options.visitors ?? new VisitorFactory();
    this.challengePath = options.challengePath ?? DEFAULT_CHALLENGE_PATH;
    this.contactUrl = options.contactUrl ?? null;
    this.maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY;

    if (returnPath(this.challengePath) !== this.challengePath || /[?#]/.test(this.challengePath)) {
      throw new InvalidArgumentError('The challenge path must be a path on this site, such as "/shieldon/challenge".');
    }

    if (this.contactUrl !== null && !/^(?:https?:\/\/|mailto:|\/)/i.test(this.contactUrl)) {
      throw new InvalidArgumentError('The contact URL must be an http(s) or mailto URL, or a path.');
    }

    if (!Number.isSafeInteger(this.maxBodyBytes) || this.maxBodyBytes < 1) {
      throw new InvalidArgumentError('The largest challenge form read must be a whole number of bytes, at least 1.');
    }

    if (((options.captcha ?? null) === null) !== ((options.resolve ?? null) === null)) {
      throw new InvalidArgumentError('Give both the CAPTCHA and the challenge resolver, or neither.');
    }

    const limit = options.challengeLimit === undefined ? DEFAULT_CHALLENGE_LIMIT : options.challengeLimit;

    if (limit !== null && [limit.attempts, limit.seconds].some((value) => !Number.isSafeInteger(value) || value < 1)) {
      throw new InvalidArgumentError(
        'The challenge limit takes whole numbers of attempts and seconds, each at least 1.',
      );
    }

    this.ipv6Prefix = limit?.ipv6Prefix ?? 64;

    if (!Number.isSafeInteger(this.ipv6Prefix) || this.ipv6Prefix < 1 || this.ipv6Prefix > 128) {
      throw new InvalidArgumentError('The challenge limit takes an IPv6 prefix of 1 to 128 bits.');
    }

    this.attempts = limit?.attempts ?? 0;
    this.window =
      limit === null
        ? null
        : new Window(
            options.counters ?? new InMemoryCounterStore(options.clock),
            options.clock ?? new SystemClock(),
            limit.seconds,
          );

    Object.freeze(this);
  }

  /**
   * Inspects the request, or handles the challenge form's POST.
   *
   * @returns true when the response was sent (the request was blocked, or
   *   was the challenge form); false when the app should answer it.
   * @throws (rejects) when the firewall or a store fails: nothing was sent.
   */
  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    if (INSPECTED.has(req) || this.options.skip?.(req) === true) {
      return false;
    }

    INSPECTED.add(req);

    if (req.method === 'POST' && requestPath(req) === this.challengePath) {
      await this.answerChallenge(req, res);

      return true;
    }

    const verdict = await this.options.firewall.inspect(this.visitors.fromRequest(this.describe(req)));

    if (verdict.isAllowed()) {
      VERDICTS.set(req, verdict);

      return false;
    }

    await this.respond(req, res, verdict);

    return true;
  }

  private describe(req: IncomingMessage): ReturnType<typeof describeRequest> {
    return describeRequest(req, this.options.sessionId?.(req) ?? null);
  }

  private async respond(req: IncomingMessage, res: ServerResponse, verdict: Verdict): Promise<void> {
    switch (verdict.action) {
      case Action.Challenge: {
        const captcha = this.options.captcha ?? null;

        if (captcha !== null) {
          await this.challenge(req, res, captcha, returnPath(requestUrl(req)), verdict);

          return;
        }

        this.page(req, res, 'deny', 403, verdict);

        return;
      }
      case Action.Queue:
        this.page(req, res, 'queue', 503, verdict);

        return;
      default:
        this.page(req, res, 'deny', 403, verdict);
    }
  }

  /** The challenge form's POST: check the answer, then send the visitor on. */
  private async answerChallenge(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const visitor = this.visitors.fromRequest(this.describe(req));

    if (await this.throttled(req, res, visitor)) {
      return;
    }

    const { captcha, resolve } = this.options;

    if (captcha === undefined || captcha === null || resolve === undefined || resolve === null) {
      this.page(req, res, 'deny', 403, null);

      return;
    }

    let input: Record<string, unknown>;

    try {
      input = await readForm(req, this.maxBodyBytes);
    } catch (error) {
      if (error instanceof BodyTooLarge) {
        this.send(res, 413, 'text/plain; charset=utf-8', 'Payload Too Large', {});

        return;
      }

      throw error;
    }

    const returnTo = returnPath(input['return']);
    const outcome = await resolve.run(visitor, captcha, input);

    if (outcome === ChallengeOutcome.Failed) {
      await this.challenge(req, res, captcha, returnTo, null);

      return;
    }

    if (outcome === ChallengeOutcome.Denied) {
      this.page(req, res, 'deny', 403, null);

      return;
    }

    if (wantsJson(req)) {
      this.send(res, 200, 'application/json', JSON.stringify({ passed: true, redirect: returnTo }), {});

      return;
    }

    res.setHeader('Location', returnTo);
    this.send(res, 303, 'text/plain; charset=utf-8', 'See Other', {});
  }

  /**
   * Counts the post against the client's challenge limit and, when it is
   * over, answers 429 with Retry-After.
   *
   * @returns true when the client was over the limit and was answered.
   */
  private async throttled(req: IncomingMessage, res: ServerResponse, visitor: Visitor): Promise<boolean> {
    if (this.window === null) {
      return false;
    }

    const [hits, retryAfter] = await this.window.hit('challenge', IpAddress.clientKey(visitor.ip, this.ipv6Prefix));

    if (hits <= this.attempts) {
      return false;
    }

    const [type, body] = wantsJson(req)
      ? ['application/json', JSON.stringify({ message: TOO_MANY })]
      : ['text/plain; charset=utf-8', TOO_MANY];

    this.send(res, 429, type, body, { retry_after: retryAfter });

    return true;
  }

  /**
   * The challenge page: 403 with the verdict, or 422 again after a wrong
   * answer (`verdict` null), with a new CAPTCHA either way.
   */
  private async challenge(
    req: IncomingMessage,
    res: ServerResponse,
    captcha: CaptchaInterface,
    returnTo: string,
    verdict: Verdict | null,
  ): Promise<void> {
    const failed = verdict === null;
    const status = failed ? 422 : 403;

    if (wantsJson(req)) {
      this.json(req, res, Action.Challenge, failed ? 'json.failed' : 'json.challenge', status, verdict);

      return;
    }

    const frame = this.frame(req, res, verdict);
    const form = await captcha.form(
      this.visitors.fromRequest(this.describe(req)),
      new FormOptions({
        locale: frame.locale,
        nonce: frame.nonce,
        text: perRequest(this.options.captchaTexts, {}, req, res),
        retry: failed,
      }),
    );

    frame.styles = hasStyles(captcha) ? captcha.styles() : null;
    this.html(res, status, verdict, challengePage(form, this.challengePath, returnTo, failed, frame));
  }

  private page(
    req: IncomingMessage,
    res: ServerResponse,
    kind: 'deny' | 'queue',
    status: number,
    verdict: Verdict | null,
  ): void {
    if (wantsJson(req)) {
      this.json(req, res, kind === 'queue' ? Action.Queue : Action.Deny, `json.${kind}`, status, verdict);

      return;
    }

    const frame = this.frame(req, res, verdict);
    const position = verdict?.visibleContext()['position'];

    this.html(
      res,
      status,
      verdict,
      kind === 'queue' ? queuePage(typeof position === 'number' ? position : null, frame) : rejectionPage(frame),
    );
  }

  private frame(req: IncomingMessage, res: ServerResponse, verdict: Verdict | null): PageFrame {
    const retryAfter = verdict?.visibleContext()['retry_after'];

    return {
      locale: new FormOptions({ locale: perRequest(this.options.locale, 'en', req, res) }).locale,
      nonce: perRequest(this.options.nonce, null, req, res),
      text: this.texts(req, res),
      retryAfter: typeof retryAfter === 'number' ? retryAfter : null,
      contactUrl: this.contactUrl,
      reason: this.reason(verdict),
    };
  }

  private texts(req: IncomingMessage, res: ServerResponse): TextLookup {
    return textLookup(perRequest(this.options.texts, {}, req, res));
  }

  private reason(verdict: Verdict | null): string | null {
    return this.options.showReason === true ? (verdict?.reason ?? null) : null;
  }

  private json(
    req: IncomingMessage,
    res: ServerResponse,
    action: Action,
    message: 'json.challenge' | 'json.failed' | 'json.deny' | 'json.queue',
    status: number,
    verdict: Verdict | null,
  ): void {
    const visible = verdict?.visibleContext() ?? {};
    const reason = this.reason(verdict);
    const body = {
      message: this.texts(req, res)(message),
      action,
      ...visible,
      ...(reason === null ? {} : { reason }),
    };

    this.send(res, status, 'application/json', JSON.stringify(body), visible);
  }

  private html(res: ServerResponse, status: number, verdict: Verdict | null, html: string): void {
    this.send(res, status, 'text/html; charset=utf-8', html, verdict?.visibleContext() ?? {});
  }

  private send(
    res: ServerResponse,
    status: number,
    type: string,
    body: string,
    visible: Readonly<Record<string, number | string>>,
  ): void {
    res.statusCode = status;
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Content-Length', Buffer.byteLength(body));

    if (visible['retry_after'] !== undefined) {
      res.setHeader('Retry-After', String(visible['retry_after']));
    }

    res.end(body);
  }
}
