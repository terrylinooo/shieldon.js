/**
 * The shape every locale file must have, derived from the English one:
 * a locale file ends with `satisfies LocaleFile`, so a missing key, an
 * extra key or a wrong type fails type-checking (npm run docs:check).
 */
import type root from './root';

export type LocaleFile = typeof root;
