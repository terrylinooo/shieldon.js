import type { TrustedEdge } from '../enums/trusted-edge.js';
import { EdgeRanges } from '../http/edge-ranges.js';
import type { ProxyRanges } from '../http/proxy-ranges.js';

/**
 * Where the panel reads the edge networks' ranges from, the ones the
 * firewall's trusted-proxy preset trusts (PHP `EdgeRangesStore`, read
 * side): the Edge page lists them, and checks an address against them.
 *
 * @experimental Until the panel edits the ranges: it may change in a minor release.
 */
export interface EdgeRangesSource {
  /** The ranges in force for `edge`; never rejects (a copy that cannot be used falls back to the shipped ranges, with the problem). */
  ranges(edge: TrustedEdge): Promise<ProxyRanges>;
}

/**
 * The ranges EdgeRanges.load() gives: those refreshed into `directory`
 * (as EdgeRanges.write() puts them there), or the ones
 * Shieldon ships, with the problem when a refreshed file could not be
 * used. Give it the directory the firewall's VisitorFactory loads its
 * ranges from, so the panel shows the same; without one, the shipped
 * ranges.
 *
 * @experimental Until the panel edits the ranges: it may change in a minor release.
 */
export class LoadedEdgeRanges implements EdgeRangesSource {
  constructor(private readonly directory: string | null = null) {
    Object.freeze(this);
  }

  ranges(edge: TrustedEdge): Promise<ProxyRanges> {
    return EdgeRanges.load(edge, this.directory);
  }
}
