/**
 * Why a ban was left out of what an edge firewall is told to block.
 */
export const EdgeExclusion = {
  /** A private, loopback, documentation or other special-purpose range (IANA registries), never routed to the site from the internet. */
  Reserved: 'reserved',
  /** One of the addresses configured never to be blocked, such as the server's own. */
  NeverBlock: 'never_block',
  /** On the allow list. */
  Allowed: 'allowed',
  /** A search engine or social network crawler verified by DNS. */
  TrustedBot: 'trusted_bot',
  /** The edge firewall cannot hold it (EdgeBlocklist.normalize() returned null). */
  Unsupported: 'unsupported',
} as const;

export type EdgeExclusion = (typeof EdgeExclusion)[keyof typeof EdgeExclusion];
