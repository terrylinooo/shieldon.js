import { Html } from '../captcha/html.js';
import { textDirection } from '../middleware/pages.js';
import type { PanelAssets } from './panel-assets.js';
import { shellTexts } from './shell-texts.js';

/** The logo at the top left (the contract's `LogoState`). */
export interface LogoState {
  /** The logo to show; null for Shieldon's own. */
  url: string | null;
  /** Whether a logo was uploaded. */
  custom: boolean;
  /** The largest file the server takes. */
  max_bytes: number;
}

/** What the shell hands the frontend (the contract's `ShellBootstrap`). */
export interface ShellBootstrap {
  basePath: string;
  apiPath: string;
  csrfToken: string | null;
  locale: string;
  appName: string;
  logo: LogoState;
  auth: 'shieldon';
}

/** What the shell is made of. */
export interface ShellOptions {
  assets: PanelAssets;
  /** Where the built files are served: `{panel path}/static/`. */
  assetsUrl: string;
  bootstrap: ShellBootstrap;
  /** The page's Content-Security-Policy nonce, if the site sends one. */
  nonce: string | null;
}

const e = (value: string): string => Html.escape(value);

/**
 * JSON that is safe inside a <script> element: `<`, `>`, `&`, `'` and the
 * line separators as \u escapes (JSON_HEX_TAG | JSON_HEX_AMP |
 * JSON_HEX_APOS in PHP), so no value can end the element early.
 */
function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(
    /[<>&'\u2028\u2029]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

/**
 * The admin panel's HTML shell (PHP `resources/views/panel.blade.php`):
 * every page of the panel, the login page included. It loads the built
 * frontend and hands it its settings as JSON in a
 * `<script type="application/json">`, not an inline script, and has no
 * style attributes, so a Content-Security-Policy without 'unsafe-inline'
 * allows it; with a nonce, every <script>, <style> and stylesheet <link>
 * carries it. The panel is light only.
 *
 * @internal Not exported from the package root.
 */
export function shellHtml(options: ShellOptions): string {
  const { assets, assetsUrl, bootstrap } = options;
  const nonce = Html.nonce(options.nonce);
  const texts = shellTexts(bootstrap.locale);
  const url = (file: string): string => e(assetsUrl + file);
  const styles = assets.styles.map((file) => `    <link rel="stylesheet" href="${url(file)}"${nonce}>\n`).join('');

  return `<!DOCTYPE html>
<html lang="${e(bootstrap.locale.replaceAll('_', '-'))}" dir="${textDirection(bootstrap.locale)}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex, nofollow">
    <meta name="color-scheme" content="light">
    <link rel="icon" type="image/png" sizes="32x32" href="${url(assets.icon)}">
    <link rel="icon" type="image/svg+xml" sizes="any" href="${url(assets.vectorIcon)}">
    <link rel="apple-touch-icon" href="${url(assets.touchIcon)}">
    <title>Shieldon</title>
    <style${nonce}>
        :root { color-scheme: light; }
        .shieldon-shell-note { margin: 1rem; font-family: system-ui, sans-serif; }
    </style>
${styles}</head>
<body>
    <div id="shieldon-panel">
        <p class="shieldon-shell-note">${e(texts.loading)}</p>
    </div>
    <noscript><p class="shieldon-shell-note">${e(texts.noscript)}</p></noscript>
    <script type="application/json" id="shieldon-panel-config">${scriptJson(bootstrap)}</script>
    <script type="module" src="${url(assets.script)}"${nonce}></script>
</body>
</html>
`;
}
