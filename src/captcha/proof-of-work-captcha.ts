import { Timestamp } from '../clock/timestamp.js';
import type { Clock } from '../contracts/clock.js';
import type { CounterStore } from '../contracts/counter-store.js';
import { InvalidArgumentError } from '../errors.js';
import type { Visitor } from '../inspection/visitor.js';
import { safeEqual, sha256Hex } from '../support/crypto.js';
import type { CaptchaInput, CaptchaInterface } from './captcha-interface.js';
import type { FormOptions } from './form-options.js';
import { Html } from './html.js';
import { PROOF_OF_WORK_SCRIPT } from './scripts/proof-of-work.js';
import { between, postedString, randomHex, secretBytes, signature } from './signed-token.js';

/** The settings of a ProofOfWorkCaptcha (PHP named arguments). */
export interface ProofOfWorkCaptchaOptions {
  /** The difficulty: the highest number the browser may have to try. */
  maxNumber?: number;
  /** Seconds a visitor's browser has to solve it and send it; 300 by default. */
  ttl?: number;
}

/**
 * A proof-of-work check: the visitor's browser runs a script that finds a
 * number, then submits the form on its own. Nothing to type or click, no
 * third party, no cookie, and it works on plain-HTTP pages.
 *
 * What it proves is that the client runs JavaScript; the CPU it burns is
 * not the point. A scripted solver (the same search in native code) pays
 * a few milliseconds per token, and solving lifts the challenge and
 * starts the filters' counts over (ResolveChallenge), so such a client
 * is held back only by the challenge route's throttle; escalation does
 * not catch it either, since it solves at once. Sites that must stop
 * scrapers should tighten the challenge route's throttle or use the
 * image CAPTCHA, Turnstile or reCAPTCHA.
 *
 * The server picks a random salt and a secret number n from 0 to
 * `maxNumber`, and publishes challenge = SHA-256(salt . n). The browser
 * tries every number until one hashes to the challenge; the server checks
 * the answer with a single hash. The salt is the token's random nonce.
 *
 * The form carries a signed token instead of server-side state:
 * nonce.expires.max.challenge.mac. One HMAC covers every value before it
 * and the visitor's IP, so no part can be swapped, extended or moved to
 * another address. Forged tokens are refused before the CounterStore is
 * touched. Each token is good for one try: the first answer posted with
 * it spends it, right or wrong, so the server cannot be used to test
 * numbers. The store must be shared by every process, as for the
 * filters. Checking costs one HMAC and one SHA-256, whatever the visitor
 * sends. A token dated up to CLOCK_SKEW seconds beyond the lifetime
 * passes, for servers whose clocks differ a little.
 *
 * The browser script (scripts/proof-of-work.js) computes SHA-256 in plain
 * JavaScript and is inlined with the page's CSP nonce: with a
 * Content-Security-Policy, the page must pass its nonce (FormOptions)
 * or the script is blocked. Until the script runs, the status line says
 * a script should run here and what to do when it does not. After a
 * failed try (`options.retry`) it waits for the visitor to press the
 * button instead of sending the form itself.
 */
export class ProofOfWorkCaptcha implements CaptchaInterface {
  static readonly ANSWER = 'shieldon_pow';

  static readonly TOKEN = 'shieldon_pow_token';

  /**
   * The default difficulty. Worst case, every number tried: about 0.3
   * seconds in desktop Chrome, 1 to 1.5 seconds on a mid-range phone and
   * about 3 on an old low-end one. The average is half of that.
   */
  static readonly DEFAULT_MAX_NUMBER = 250_000;

  /** The lowest difficulty accepted. */
  static readonly MIN_MAX_NUMBER = 1_000;

  /** The highest difficulty accepted: beyond it old phones take minutes. The script has the same limit. */
  static readonly MAX_MAX_NUMBER = 10_000_000;

  /** Seconds a token may be dated beyond the lifetime, for servers whose clocks differ. */
  static readonly CLOCK_SKEW = 5;

  private static readonly TOKEN_PATTERN =
    /^([a-f0-9]{32})\.(\d{1,12})\.(\d{1,8})\.([a-f0-9]{64})\.([A-Za-z0-9_-]{43})$/;

  /** A whole number without leading zeros, no longer than MAX_MAX_NUMBER. */
  private static readonly ANSWER_PATTERN = /^(?:0|[1-9][0-9]{0,7})$/;

  readonly #secret: Uint8Array;

  private readonly maxNumber: number;

  private readonly ttl: number;

  /**
   * @param secret At least 16 bytes, kept on the server.
   *
   * @throws {InvalidArgumentError} when an option is out of range.
   */
  constructor(
    secret: string | Uint8Array,
    private readonly counters: CounterStore,
    private readonly clock: Clock,
    options: ProofOfWorkCaptchaOptions = {},
  ) {
    const maxNumber = options.maxNumber ?? ProofOfWorkCaptcha.DEFAULT_MAX_NUMBER;
    const ttl = options.ttl ?? 300;

    this.#secret = secretBytes(secret, 'The proof-of-work CAPTCHA secret must be at least 16 bytes long.');

    if (
      !Number.isSafeInteger(maxNumber) ||
      maxNumber < ProofOfWorkCaptcha.MIN_MAX_NUMBER ||
      maxNumber > ProofOfWorkCaptcha.MAX_MAX_NUMBER
    ) {
      throw new InvalidArgumentError(
        `The proof-of-work CAPTCHA difficulty must be between ${String(ProofOfWorkCaptcha.MIN_MAX_NUMBER)} and ${String(ProofOfWorkCaptcha.MAX_MAX_NUMBER)}, ${String(maxNumber)} given.`,
      );
    }

    if (!Number.isSafeInteger(ttl) || ttl < 1) {
      throw new InvalidArgumentError(
        `The proof-of-work CAPTCHA lifetime must be at least one second, ${String(ttl)} given.`,
      );
    }

    this.maxNumber = maxNumber;
    this.ttl = ttl;
    Object.freeze(this);
  }

  /**
   * The challenge's values and texts in data attributes, a status line
   * the script takes over, the answer and token fields and the inlined
   * script. Until the script runs, the status line covers both reasons
   * it may not (JavaScript off, or blocked by the page's CSP), so there
   * is no separate <noscript> message to contradict it.
   */
  form(visitor: Visitor, options: FormOptions): string {
    const nonce = randomHex(16);
    const max = String(this.maxNumber);
    const challenge = sha256Hex(`${nonce}${String(between(0, this.maxNumber))}`);
    const expires = String(Timestamp.of(this.clock.now()) + this.ttl);
    const token = [nonce, expires, max, challenge, this.mac(nonce, expires, max, challenge, visitor.ip)].join('.');
    const text = (key: string, defaultText: string): string => Html.escape(options.text(key, defaultText));

    return (
      `<div class="shieldon-pow-captcha" data-salt="${nonce}" data-challenge="${challenge}" data-max="${max}" data-submit="${options.retry ? 'manual' : 'auto'}"` +
      ` data-working="${text('pow.working', 'Checking your browser…')}" data-done="${text('pow.done', 'Done. Continuing…')}"` +
      ` data-ready="${text('pow.ready', 'Done. Press the button to continue.')}" data-failed="${text('pow.failed', 'Your browser could not finish the check. Send the form to try a new one.')}">` +
      `<p class="shieldon-pow-status" role="status" aria-live="polite">${text(
        'pow.blocked',
        "This check runs a script in your browser. If this message stays, JavaScript is off or blocked: turn it on and reload the page, or, if it is on, the site's security settings are blocking the check; please contact the site.",
      )}</p>` +
      `<input type="hidden" name="${ProofOfWorkCaptcha.ANSWER}" value="">` +
      `<input type="hidden" name="${ProofOfWorkCaptcha.TOKEN}" value="${token}">` +
      `</div>${Html.script(PROOF_OF_WORK_SCRIPT, options.nonce)}`
    );
  }

  async verify(visitor: Visitor, input: CaptchaInput): Promise<boolean> {
    const answer = postedString(input, ProofOfWorkCaptcha.ANSWER);
    const token = postedString(input, ProofOfWorkCaptcha.TOKEN);
    const parts = token === null ? null : ProofOfWorkCaptcha.TOKEN_PATTERN.exec(token);

    if (answer === null || !ProofOfWorkCaptcha.ANSWER_PATTERN.test(answer) || parts === null) {
      return false;
    }

    const [, nonce = '', expires = '', max = '', challenge = '', mac = ''] = parts;
    const left = Number(expires) - Timestamp.of(this.clock.now());

    if (
      left <= 0 ||
      left > this.ttl + ProofOfWorkCaptcha.CLOCK_SKEW ||
      !safeEqual(this.mac(nonce, expires, max, challenge, visitor.ip), mac)
    ) {
      return false;
    }

    // Spend the token before comparing, so each costs a full search
    // and the server cannot be asked whether a number is right.
    if ((await this.counters.increment(`shieldon:captcha:pow:${nonce}`, left)) !== 1) {
      return false;
    }

    return Number(answer) <= Number(max) && safeEqual(challenge, sha256Hex(`${nonce}${answer}`));
  }

  private mac(...values: string[]): string {
    return signature(this.#secret, 'shieldon-pow-captcha-v1', values);
  }
}
