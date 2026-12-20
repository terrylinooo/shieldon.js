import type { Reason } from '../enums/reason.js';
import { InvalidArgumentError } from '../errors.js';
import { asciiLower, trim } from '../support/php.js';
import { BanRequest } from './ban-request.js';
import { TrustedBot } from './rules/trusted-bot.js';
import { Verdict } from './verdict.js';
import type { Visitor } from './visitor.js';

/** The rest of a Tripwire (PHP named arguments). */
export interface TripwireOptions {
  /** TrustedBot instances whose unverified claim gets a short ban only; none by default. */
  crawlers?: Iterable<TrustedBot>;
  /** Whether a request made for another site bans too (see the class). */
  banCrossSite?: boolean;
}

/** The Sec-Fetch-Site values of a request a site's own script, or the visitor, made. */
const OWN = ['same-origin', 'none'];

/** The Sec-Fetch-Mode values of a script's fetch() or XMLHttpRequest. */
const SCRIPTED = ['cors', 'same-origin'];

/** The Sec-Fetch-Site values of a request made for another site, or another origin of it. */
const OTHER_SITE = ['cross-site', 'same-site'];

function value(header: string | null): string {
  return asciiLower(trim(header ?? ''));
}

/**
 * What a request for a URL no visitor of the site asks for gets: a deny,
 * and a ban (a BanRequest) when the client made the request on its own.
 * The stages that guard such URLs share it: the honeypot (decoy URLs
 * hidden in the site's scripts) and the scanner probes (paths
 * vulnerability scanners try, such as /.env or /wp-login.php).
 *
 * Such URLs are public, so a request a browser makes for another site is
 * denied but not banned by default: anyone could put the URL in an <img>
 * or a link on their page and have its visitors banned. A browser says
 * where a request comes from (Sec-Fetch-Site), what it is for
 * (Sec-Fetch-Dest), how it is made (Sec-Fetch-Mode) and whether it is a
 * prefetch (Sec-Purpose). bannable() bans:
 *
 * - a request without any Sec-Fetch header (scanners, scripts and
 *   command-line clients), unless it is a prefetch;
 * - a script's fetch from the site itself: Site same-origin or none,
 *   Dest empty, Mode cors or same-origin, and no Sec-Purpose. That leaves
 *   out an <a ping> or a <link rel=prefetch> on the site's own pages
 *   (Mode no-cors, or a Sec-Purpose), which a sanitizer letting users
 *   post HTML might allow;
 * - with `banCrossSite`, also any request that says it was made for
 *   another site (Site cross-site) or another origin of the same site
 *   (same-site), whatever its Dest, Mode and Sec-Purpose.
 *
 * `banCrossSite` is the trade-off between the two ways the headers can be
 * turned. They are the client's word: off (the default), a scanner that
 * sends Sec-Fetch-Site: cross-site with every request is never banned,
 * though each of its requests is still denied and logged. On, that
 * scanner is banned, and so is every visitor of a page that embeds the
 * URL (an <img>, a link ping, a prefetch), on any site. A browser too old
 * to send the headers (before 2023 for Safari) is banned either way.
 *
 * The switch catches only a naive scanner that forges cross-site. One
 * that sends what a typed address sends (Sec-Fetch-Site: none,
 * Sec-Fetch-Dest: document, Sec-Fetch-Mode: navigate) is denied and
 * logged but never banned, whatever `banCrossSite` says: a person typing
 * or pasting the URL sends the same, and is not banned for it.
 *
 * A client that claims to be one of `crawlers` (by its user agent) but
 * reached the stage unverified (the trusted crawlers' DNS lookup budget
 * was spent, or the lookup failed) is banned for CLAIMED_CRAWLER_SECONDS
 * at most, so a real crawler is not shut out for long and a scanner
 * borrowing its name still is. Pass crawlers only when the trusted
 * crawlers' stage runs above the stage and denies impostors: otherwise
 * anyone may claim a name.
 *
 * Neither the stage nor this stores anything: the Firewall stores the
 * ban (RequestedBans), which also keeps internal addresses and manual
 * bans out of it.
 */
export class Tripwire {
  /** The longest ban of a client that claims to be a trusted crawler. */
  static readonly CLAIMED_CRAWLER_SECONDS = 600;

  readonly crawlers: readonly TrustedBot[];

  readonly banCrossSite: boolean;

  /**
   * @param ban The ban a bannable request asks for.
   *
   * @throws {InvalidArgumentError} when a crawler is not a TrustedBot.
   */
  constructor(
    readonly ban: BanRequest,
    options: TripwireOptions = {},
  ) {
    const list: TrustedBot[] = [];

    for (const bot of options.crawlers ?? []) {
      if (!(bot instanceof TrustedBot)) {
        throw new InvalidArgumentError('Trusted crawlers must be TrustedBot instances.');
      }

      list.push(bot);
    }

    this.crawlers = Object.freeze(list);
    this.banCrossSite = options.banCrossSite ?? false;
    Object.freeze(this);
  }

  /**
   * The verdict for a request that tripped the wire: a deny for `reason`
   * saying `detail`, with the ban when the request is bannable.
   */
  trip(visitor: Visitor, reason: Reason, detail: string): Verdict {
    if (!Tripwire.bannable(visitor, this.banCrossSite)) {
      return Verdict.deny(reason, {
        detail: `${detail}, ${Tripwire.headers(visitor)}: a browser's request, not banned`,
      });
    }

    for (const bot of this.crawlers) {
      if (bot.isClaimedBy(visitor.userAgent)) {
        const seconds = Math.min(
          this.ban.seconds ?? Tripwire.CLAIMED_CRAWLER_SECONDS,
          Tripwire.CLAIMED_CRAWLER_SECONDS,
        );

        return Verdict.deny(reason, {
          detail: `${detail}, claims ${bot.name} unverified`,
          ban: new BanRequest(seconds, this.ban.after, this.ban.within),
        });
      }
    }

    return Verdict.deny(reason, { detail, ban: this.ban });
  }

  /**
   * Whether the request may be banned: it sends no Sec-Fetch header and
   * is no prefetch, or says it is the site's own script fetching, not a
   * prefetch, or (with `banCrossSite`) says it was made for another site.
   */
  static bannable(visitor: Visitor, banCrossSite = false): boolean {
    const site = visitor.header('sec-fetch-site');
    const destination = visitor.header('sec-fetch-dest');
    const mode = visitor.header('sec-fetch-mode');
    const prefetch = visitor.header('sec-purpose') !== null;

    if (site === null && destination === null && mode === null) {
      return !prefetch;
    }

    if (banCrossSite && OTHER_SITE.includes(value(site))) {
      return true;
    }

    return OWN.includes(value(site)) && value(destination) === 'empty' && SCRIPTED.includes(value(mode)) && !prefetch;
  }

  /** The Sec-Fetch headers as the log shows them: "-" for one not sent. */
  private static headers(visitor: Visitor): string {
    const purpose = visitor.header('sec-purpose');

    return (
      `Sec-Fetch-Site ${visitor.header('sec-fetch-site') ?? '-'}, ` +
      `Sec-Fetch-Dest ${visitor.header('sec-fetch-dest') ?? '-'}, ` +
      `Sec-Fetch-Mode ${visitor.header('sec-fetch-mode') ?? '-'}` +
      (purpose === null ? '' : `, Sec-Purpose ${purpose}`)
    );
  }
}
