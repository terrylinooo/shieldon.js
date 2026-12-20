import { randomInt } from 'node:crypto';
import { InvalidArgumentError, RuntimeError } from '../errors.js';
import { assertInt } from '../support/php.js';
import { Trap } from './trap.js';
import { TrapSet } from './trap-set.js';

/**
 * The random numbers TrapGenerator draws (PHP `Random\Randomizer`). The
 * default draws from the CSPRNG (node:crypto); tests give a seeded one.
 */
export interface Randomizer {
  /** A whole number from `min` to `max`, both included. */
  getInt(min: number, max: number): number;
  /** A shuffled copy of `items`. */
  shuffleArray<T>(items: readonly T[]): T[];
}

/** The CSPRNG Randomizer: node:crypto randomInt(), Fisher-Yates for shuffles. */
export const cryptoRandomizer: Randomizer = Object.freeze({
  getInt(min: number, max: number): number {
    return randomInt(min, max + 1);
  },
  shuffleArray<T>(items: readonly T[]): T[] {
    const shuffled = [...items];

    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = randomInt(0, i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j] as T, shuffled[i] as T];
    }

    return shuffled;
  },
});

/** What generate() makes the traps of (PHP named arguments). */
export interface GenerateOptions {
  /** Lower case letters, digits and "-"; empty or left out for KEYWORDS. */
  keywords?: readonly string[];
  /** Whether a path may be used; every path may when left out. */
  allowed?: ((path: string) => boolean) | null;
  /** When the traps were made; now when left out. */
  now?: Date | null;
}

const TEMPLATES: Readonly<Record<string, readonly string[]>> = {
  payment: [
    '{p}/payments/{hex}/capture',
    '{p}/payments/intents/{hex}/confirm',
    '{p}/payment-methods/{id}/verify',
    '{p}/payments/{id}/refunds',
  ],
  order: [
    '{p}/orders/{id}/refund',
    '{p}/orders/{hex}/fulfillment',
    '{p}/orders/export/{hex}',
    '{p}/orders/{id}/cancel',
  ],
  user: [
    '{p}/users/{id}/payment-methods',
    '{p}/users/{id}/sessions/revoke',
    '{p}/users/{hex}/impersonate',
    '{p}/users/{id}/api-tokens',
  ],
  'apple-pay': [
    '{p}/payments/apple-pay/validate-merchant/{hex}',
    '/checkout/apple-pay/session/{hex}',
    '{p}/wallets/apple-pay/{id}/merchant-session',
  ],
  paypal: [
    '/checkout/paypal/capture/{hex}',
    '{p}/paypal/orders/{hex}/authorize',
    '{p}/payments/paypal/webhook/{hex}',
    '/paypal/ipn/{hex}',
  ],
  'google-pay': [
    '{p}/payments/google-pay/{hex}/token',
    '/checkout/google-pay/payment-data/{hex}',
    '{p}/wallets/google-pay/{id}/session',
  ],
  invoice: [
    '/internal/invoices/export/{hex}',
    '{p}/invoices/{id}/pdf',
    '{p}/invoices/{hex}/mark-paid',
    '{p}/billing/invoices/{id}/void',
  ],
  checkout: ['/checkout/{hex}/complete', '{p}/checkout/sessions/{hex}', '{p}/cart/{hex}/checkout'],
  refund: ['{p}/refunds/{id}/approve', '/internal/refunds/{hex}/process', '{p}/orders/{id}/refunds/{hex}'],
  wallet: ['{p}/wallet/{id}/withdraw', '{p}/wallets/{hex}/balance', '{p}/wallet/transfer/{hex}'],
  billing: ['{p}/billing/{hex}/portal', '{p}/billing/accounts/{id}/charge', '/internal/billing/reconcile/{hex}'],
  card: ['{p}/cards/{id}/tokenize', '{p}/cards/{hex}/reveal', '{p}/payment-cards/{id}/cvc-check'],
  subscription: [
    '{p}/subscriptions/{id}/cancel',
    '{p}/subscriptions/{hex}/upgrade',
    '{p}/subscriptions/{id}/invoices/{hex}',
  ],
  payout: ['{p}/payouts/{hex}/release', '/internal/payouts/{id}/batch', '{p}/payouts/{id}/bank-account'],
  account: ['{p}/accounts/{id}/close', '{p}/account/{hex}/recovery-codes', '{p}/accounts/{id}/transfer-ownership'],
  admin: [
    '/internal/admin/users/{id}/export',
    '/_internal/admin/{hex}/audit',
    '{p}/admin/feature-flags/{hex}',
    '/internal/staff/{hex}/impersonate',
  ],
};

/** For a keyword without templates of its own. */
const GENERAL: readonly string[] = [
  '{p}/{k}/{id}/export',
  '{p}/{k}/{hex}/sync',
  '/internal/{k}/{id}/{hex}',
  '{p}/{k}/{hex}/confirm',
];

const PREFIXES: readonly string[] = [
  '/api',
  '/api/{v}',
  '/api/{v}',
  '/api/{v}',
  '/{v}',
  '/rest/{v}',
  '/internal/api',
  '/api/internal',
];

const VERSIONS: readonly string[] = ['v1', 'v1', 'v2', 'v2', 'v3'];

/** Segments of a path that say nothing about what it does, left out of its name. */
const PLAIN: readonly string[] = ['api', 'rest', 'internal', '_internal', 'v1', 'v2', 'v3'];

const HEX = '0123456789abcdef';

/** How many paths may be refused per trap before giving up. */
const TRIES = 50;

function ucfirst(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * Makes decoy URLs that look like the endpoints a scanner hopes to find
 * in a site's scripts: payments, orders, users, wallets, invoices.
 *
 * Each keyword ("paypal", "invoice") has templates of real-looking
 * paths; a keyword without any gets general ones built around it. Every
 * template holds a random id or hexadecimal token, and the prefix and
 * API version are picked at random too, so each site's set is its own
 * and a scanner cannot keep a list of Shieldon's decoys to skip:
 *
 *     /api/v2/payments/apple-pay/validate-merchant/7f3a9c2e
 *     /checkout/paypal/capture/b81d04f6a2
 *     /internal/invoices/export/3e9a1c77
 *     /api/users/482107/payment-methods
 *
 * The paths are in lower case, and `allowed` refuses any path the app
 * already uses (its routes, the panel), which is then made again.
 */
export class TrapGenerator {
  static readonly MAX_COUNT = 100;

  /** The keywords used when none are given. */
  static readonly KEYWORDS: readonly string[] = Object.freeze([
    'payment',
    'order',
    'user',
    'apple-pay',
    'paypal',
    'google-pay',
    'invoice',
    'checkout',
    'refund',
    'wallet',
    'billing',
    'card',
    'subscription',
    'payout',
    'account',
    'admin',
  ]);

  constructor(private readonly random: Randomizer = cryptoRandomizer) {}

  /**
   * @throws {InvalidArgumentError} when the count is not between 1 and MAX_COUNT or a keyword does not fit.
   * @throws {RuntimeError} when `allowed` refuses too many paths in a row.
   */
  generate(count: number, options: GenerateOptions = {}): TrapSet {
    assertInt(count, 'count');

    if (count < 1 || count > TrapGenerator.MAX_COUNT) {
      throw new InvalidArgumentError(
        `Make between 1 and ${String(TrapGenerator.MAX_COUNT)} traps, ${String(count)} asked.`,
      );
    }

    const given = options.keywords ?? [];
    const unique = [...new Set(given.length === 0 ? TrapGenerator.KEYWORDS : given)];

    for (const keyword of unique) {
      if (!Trap.FAMILY.test(keyword)) {
        throw new InvalidArgumentError(
          `"${keyword}" is not a keyword: use lower case letters, digits and "-", 32 at most.`,
        );
      }
    }

    // Spread over the keywords, in a random order, so a short set does
    // not always start with the same ones.
    const keywords = this.random.shuffleArray(unique);
    const traps = new Map<string, Trap>();
    const allowed = options.allowed ?? null;
    let refused = 0;

    while (traps.size < count) {
      const keyword = keywords[traps.size % keywords.length] ?? '';
      const [path, name] = this.path(keyword);

      if (traps.has(path) || (allowed !== null && !allowed(path))) {
        if (++refused > TRIES * count) {
          throw new RuntimeError(
            `Gave up after ${String(refused)} paths were taken or refused; make fewer traps or give other keywords.`,
          );
        }

        continue;
      }

      traps.set(path, new Trap(path, keyword, name));
    }

    return new TrapSet(traps.values(), options.now ?? new Date());
  }

  /** A path for `keyword` and its name. */
  private path(keyword: string): [string, string] {
    // Own keys only: "constructor" is a valid family and must not reach Object.prototype.
    const templates = (Object.hasOwn(TEMPLATES, keyword) ? TEMPLATES[keyword] : undefined) ?? GENERAL;
    const template = (templates[this.random.getInt(0, templates.length - 1)] ?? '').replaceAll('{k}', keyword);
    const prefix = PREFIXES[this.random.getInt(0, PREFIXES.length - 1)] ?? '';

    const path = template.replace(/\{(p|hex|id)\}/g, (_match, token: string) => {
      switch (token) {
        case 'p':
          return prefix.replaceAll('{v}', this.version());
        case 'hex':
          return this.hex(this.random.getInt(6, 10));
        default:
          return String(this.random.getInt(10_000, 9_999_999));
      }
    });

    return [path, TrapGenerator.nameOf(template)];
  }

  /**
   * A camelCase JavaScript name made of what a template says the path
   * does: "{p}/payments/apple-pay/validate-merchant/{hex}" is
   * "paymentsApplePayValidateMerchant". The prefix, ids and tokens are
   * left out, so two traps may share a name; the build tells them
   * apart.
   */
  private static nameOf(template: string): string {
    const words: string[] = [];

    for (const segment of template.split('/')) {
      if (segment === '' || segment.startsWith('{') || PLAIN.includes(segment)) {
        continue;
      }

      for (const word of segment.split(/[^a-z0-9]+/).filter((part) => part !== '')) {
        words.push(words.length === 0 ? word : ucfirst(word));
      }
    }

    const name = words.join('');

    return name === '' || /^[0-9]/.test(name) ? `endpoint${ucfirst(name)}` : name;
  }

  private hex(length: number): string {
    let hex = '';

    for (let i = 0; i < length; i++) {
      hex += HEX.charAt(this.random.getInt(0, 15));
    }

    return hex;
  }

  private version(): string {
    return VERSIONS[this.random.getInt(0, VERSIONS.length - 1)] ?? '';
  }
}
