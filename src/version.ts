/**
 * The package version, kept equal to package.json by test/version.test.ts.
 *
 * Placeholder module for stage 0: it gives the coverage gate something to
 * measure until the first ported code lands. PHP keeps its version in
 * Firewall::VERSION; the port moves it to Firewall in stage 4 and keeps this
 * export as an alias.
 */
export const VERSION = '0.0.0';

/**
 * Whether a semantic version is before 1.0.0 or carries a pre-release tag.
 *
 * @internal Stage 0 placeholder with no PHP counterpart. Not exported from
 * the package root; deleted when this module moves to Firewall in stage 4.
 */
export function isPreRelease(version: string = VERSION): boolean {
  return version.startsWith('0.') || version.includes('-');
}
