import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RuntimeError } from '../errors.js';

/** A built file the panel serves. */
export interface PanelAsset {
  /** The file on disk. */
  file: string;
  contentType: string;
  /** Whether its name carries a hash of its content, so it can be cached for good. */
  immutable: boolean;
}

/** Vite's entry of the panel (PHP `PanelAssets::ENTRY`). */
const ENTRY = 'src/main.tsx';

const MANIFEST = 'manifest.json';

/** The favicons, copied by Vite from the frontend's public/ beside the manifest, under fixed names. */
const VECTOR_ICON = 'favicon.svg';
const ICON = 'favicon-32.png';
const TOUCH_ICON = 'apple-touch-icon.png';

const TYPES: Readonly<Record<string, string>> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

/**
 * The frontend's build, committed and shipped in the package beside dist/
 * (panel/public): built from panel/resources/panel by `npm run build`
 * there, so an app never needs Node tooling for it.
 */
const BUILD = fileURLToPath(new URL('../../panel/public/', import.meta.url));

/**
 * The admin panel's built files, as Vite's manifest names them (PHP
 * `PanelAssets`): the entry script and its stylesheets for the shell, and
 * every file of the build the panel serves under `{panel path}/static/`.
 * The build ships in the package and does not change while the app runs,
 * so the manifest is read once.
 */
export class PanelAssets {
  /** The URL path under the panel's path the files are served from. */
  static readonly PREFIX = '/static/';

  readonly script: string;

  readonly styles: readonly string[];

  readonly vectorIcon = VECTOR_ICON;

  readonly icon = ICON;

  readonly touchIcon = TOUCH_ICON;

  private readonly files: ReadonlyMap<string, PanelAsset>;

  /**
   * @param directory The build: the package's own by default.
   * @throws {RuntimeError} when the manifest is missing or names no entry script.
   */
  constructor(readonly directory: string = BUILD) {
    let manifest: unknown;

    try {
      manifest = JSON.parse(readFileSync(join(directory, MANIFEST), 'utf8'));
    } catch (error) {
      throw new RuntimeError(
        `The admin panel's built files are missing or unreadable (${join(directory, MANIFEST)}): reinstall the shieldon package.`,
        { cause: error },
      );
    }

    const entry = (manifest as Partial<Record<string, { file?: unknown; css?: unknown }>> | null)?.[ENTRY];

    if (typeof entry?.file !== 'string') {
      throw new RuntimeError(`The admin panel's manifest names no "${ENTRY}" entry: reinstall the shieldon package.`);
    }

    this.script = entry.file;
    this.styles = Array.isArray(entry.css)
      ? entry.css.filter((file): file is string => typeof file === 'string')
      : [];

    const files = new Map<string, PanelAsset>();

    for (const found of readdirSync(directory, { recursive: true, withFileTypes: true })) {
      const file = join(found.parentPath, found.name);
      const name = relative(directory, file).split(sep).join('/');
      const contentType = TYPES[extname(name)];

      if (found.isFile() && name !== MANIFEST && contentType !== undefined) {
        files.set(name, { file, contentType, immutable: name.startsWith('assets/') });
      }
    }

    this.files = files;
    Object.freeze(this);
  }

  /** The file a path under PREFIX names (`assets/main-B3xcYvt1.js`), if the build has it. */
  find(name: string): PanelAsset | null {
    return this.files.get(name) ?? null;
  }
}
