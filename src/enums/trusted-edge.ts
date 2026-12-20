import { InvalidArgumentError } from '../errors.js';
import { enumTryFrom } from '../support/enum.js';
import { asciiLower, trim } from '../support/php.js';

/**
 * An edge network the site sits behind, for reading the real client IP
 * (VisitorFactory.forEdge()): its published ranges (EdgeRanges) are the
 * trusted proxies, and its header carries the client's address.
 *
 * - Cloudflare sends CF-Connecting-IP
 *   (https://developers.cloudflare.com/fundamentals/reference/http-headers/).
 * - Amazon CloudFront appends the viewer to X-Forwarded-For; an
 *   Application Load Balancer behind it appends CloudFront's address, so
 *   add the load balancer's subnet to the proxies
 *   (https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html).
 * - Google's external Application Load Balancer appends
 *   "client, load balancer" to X-Forwarded-For, so one entry after the
 *   client is skipped
 *   (https://docs.cloud.google.com/load-balancing/docs/https).
 * - Azure Front Door sends X-Azure-SocketIP, the address that connected
 *   to it, which its SocketAddr WAF rules compare too; X-Azure-ClientIP
 *   can be written by the client
 *   (https://learn.microsoft.com/en-us/azure/frontdoor/front-door-http-headers-protocol).
 */
export const TrustedEdge = {
  Cloudflare: 'cloudflare',
  Aws: 'aws',
  Google: 'google',
  Azure: 'azure',
} as const;

export type TrustedEdge = (typeof TrustedEdge)[keyof typeof TrustedEdge];

/**
 * The edge named `name`, case-insensitive; "gcp" is Google (PHP
 * `TrustedEdge::fromName()`).
 *
 * @throws {InvalidArgumentError} for any other name.
 */
export function trustedEdgeFromName(name: string): TrustedEdge {
  const normalized = asciiLower(trim(name));
  const edge = enumTryFrom(TrustedEdge, normalized === 'gcp' ? 'google' : normalized);

  if (edge === null) {
    throw new InvalidArgumentError(
      `The trusted proxy preset must be cloudflare, aws, google (or gcp) or azure, "${normalized}" given.`,
    );
  }

  return edge;
}

/** The header that carries the client's address (PHP `TrustedEdge::header()`). */
export function trustedEdgeHeader(edge: TrustedEdge): string {
  switch (edge) {
    case TrustedEdge.Cloudflare:
      return 'CF-Connecting-IP';
    case TrustedEdge.Azure:
      return 'X-Azure-SocketIP';
    case TrustedEdge.Aws:
    case TrustedEdge.Google:
      return 'X-Forwarded-For';
  }
}

/**
 * Entries the edge appends to X-Forwarded-For after the client's address:
 * Google's load balancer adds its own (PHP `TrustedEdge::trailingHops()`).
 */
export function trustedEdgeTrailingHops(edge: TrustedEdge): number {
  return edge === TrustedEdge.Google ? 1 : 0;
}

/** The network's name, for messages (PHP `TrustedEdge::label()`). */
export function trustedEdgeLabel(edge: TrustedEdge): string {
  switch (edge) {
    case TrustedEdge.Cloudflare:
      return 'Cloudflare';
    case TrustedEdge.Aws:
      return 'Amazon CloudFront';
    case TrustedEdge.Google:
      return 'Google Cloud Load Balancing';
    case TrustedEdge.Azure:
      return 'Azure Front Door';
  }
}
