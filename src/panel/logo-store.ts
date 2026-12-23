import type { Logo } from '../branding/logo.js';

/**
 * Where the admin panel keeps the logo uploaded on its Settings screen
 * (PHP `Shieldon\Laravel\Storage\LogoStore`): one logo, its bytes as
 * uploaded. The panel answers `GET {panel path}/logo` with it, and 404
 * while there is none.
 *
 * The upload itself comes in a later stage of the panel; until then the
 * panel's default store holds no logo.
 */
export interface LogoStore {
  /** The logo, or null for Shieldon's own. */
  get(): Promise<Logo | null>;
}
