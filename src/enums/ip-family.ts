/**
 * The IP version of an address or range. Some edge firewalls keep the two
 * apart (AWS WAF has one IP set per version).
 */
export const IpFamily = {
  V4: 'ipv4',
  V6: 'ipv6',
} as const;

export type IpFamily = (typeof IpFamily)[keyof typeof IpFamily];
