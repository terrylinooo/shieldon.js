import type { ShippedRanges } from '../edge-ranges.js';

// google: copied from Shieldon's src/Core/Http/EdgeRanges/google.php, as
// EdgeRanges::export() wrote it; a site refreshes its own copy with
// EdgeRanges.write() (see PORTING.md).

export const shipped: ShippedRanges = {
  updated: '2026-12-11',
  source: 'https://docs.cloud.google.com/load-balancing/docs/https',
  ranges: ['35.191.0.0/16', '130.211.0.0/22', '2600:2d00:1:1::/64'],
};
