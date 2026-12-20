import { InvalidArgumentError } from '../../errors.js';
import { Hostname } from '../../net/hostname.js';
import { trim } from '../../support/php.js';
import { Fragments } from './fragments.js';

/**
 * A crawler identified by its user agent and verified by its DNS domains.
 */
export class TrustedBot {
  readonly userAgents: readonly string[];

  readonly domains: readonly string[];

  /**
   * @param userAgents Case-insensitive fragments of the bot's User-Agent.
   * @param domains Domains its crawler hostnames belong to.
   *
   * @throws {InvalidArgumentError} when the name is blank or a list is empty.
   */
  constructor(
    readonly name: string,
    userAgents: Iterable<string>,
    domains: Iterable<string>,
  ) {
    if (trim(name) === '') {
      throw new InvalidArgumentError('A trusted bot needs a name.');
    }

    this.userAgents = Object.freeze(Fragments.from(userAgents, `trusted bot "${name}" user agent`));
    this.domains = Object.freeze(Fragments.from(domains, `trusted bot "${name}" domain`));

    if (this.userAgents.length === 0 || this.domains.length === 0) {
      throw new InvalidArgumentError(`Trusted bot "${name}" needs at least one user agent and one domain.`);
    }

    Object.freeze(this);
  }

  isClaimedBy(userAgent: string): boolean {
    return Fragments.find(userAgent, this.userAgents) !== null;
  }

  owns(hostname: string): boolean {
    return this.domains.some((domain) => Hostname.isWithin(hostname, domain));
  }

  /**
   * The search engines and social networks 2.x trusted, with their
   * documented crawler user agents and reverse DNS domains.
   *
   * Domains that anyone can get a PTR record under (googleusercontent.com,
   * cloud hosting) are left out on purpose.
   */
  static defaults(): TrustedBot[] {
    return [
      new TrustedBot(
        'google',
        [
          'Googlebot',
          'AdsBot-Google',
          'Mediapartners-Google',
          'APIs-Google',
          'Google-InspectionTool',
          'GoogleOther',
          'Storebot-Google',
          'FeedFetcher-Google',
        ],
        ['googlebot.com', 'google.com'],
      ),
      new TrustedBot('bing', ['bingbot', 'msnbot', 'BingPreview', 'adidxbot'], ['search.msn.com']),
      new TrustedBot('yahoo', ['Yahoo! Slurp'], ['crawl.yahoo.net', 'yahoo.com', 'yahoo.net']),
      new TrustedBot('yandex', ['YandexBot', 'yandex.com/bots'], ['yandex.com', 'yandex.net', 'yandex.ru']),
      new TrustedBot('facebook', ['facebookexternalhit', 'facebookcatalog', 'meta-externalagent'], ['fbsv.net']),
      new TrustedBot('twitter', ['Twitterbot'], ['twttr.com']),
    ];
  }
}
