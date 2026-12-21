import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from 'esbuild';
import { defineConfig, type DefaultTheme, type LocaleConfig } from 'vitepress';
import type { LocaleFile } from './locales/schema';

const SITE_URL = 'https://terrylinooo.github.io/shieldon.js/';
const REPO = 'https://github.com/terrylinooo/shieldon.js';
const BRANCH = 'main';

const here = dirname(fileURLToPath(import.meta.url));
const docsRoot = dirname(here);
const VERSION: string = JSON.parse(readFileSync(join(docsRoot, '..', 'package.json'), 'utf8')).version;

// Locale path prefix -> hreflang. English is the root; a locale is built once
// docs/.vitepress/locales/<code>.ts exists, and its pages once docs/<code>/guide/ does.
const HREFLANG: Record<string, string> = {
  '': 'en',
  'zh-tw': 'zh-TW',
  'zh-cn': 'zh-CN',
  ja: 'ja',
  ko: 'ko',
  fr: 'fr',
  de: 'de',
  es: 'es',
  pt: 'pt-BR',
  it: 'it',
  ru: 'ru',
  tr: 'tr',
  vi: 'vi',
  id: 'id',
  ar: 'ar',
};

// The guide's pages by sidebar group, in order: the slugs are the file names
// under guide/ (index is README.md), the labels come from each locale file.
const GROUPS: {
  key: keyof LocaleFile['themeConfig']['sidebar'];
  pages: (keyof LocaleFile['themeConfig']['pages'])[];
}[] = [
  {
    key: 'gettingStarted',
    pages: ['index', 'installation', 'how-it-works', 'configuration', 'middleware', 'frameworks'],
  },
  {
    key: 'protection',
    pages: ['rule-components', 'honeypot', 'scanner-probes', 'cross-site-bans', 'javascript-cookie', 'captcha'],
  },
  {
    key: 'operations',
    pages: ['storage', 'alerts', 'edge-firewalls', 'fail2ban', 'several-servers', 'known-limitations'],
  },
  { key: 'beyond', pages: ['extending'] },
];

/** Evaluates a locale file (TypeScript, with only a type import) without a TypeScript loader. */
async function loadLocale(code: string): Promise<LocaleFile> {
  const source = readFileSync(join(here, 'locales', `${code === '' ? 'root' : code}.ts`), 'utf8');
  const { code: js } = await transform(source, { loader: 'ts', format: 'esm' });
  const module = (await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)) as {
    default: LocaleFile;
  };
  return module.default;
}

/** Replaces "{version}" in every string of a value. */
function withVersion<T>(value: T): T {
  return JSON.parse(JSON.stringify(value).replaceAll('{version}', VERSION)) as T;
}

const codes = Object.keys(HREFLANG).filter((code) => code === '' || existsSync(join(here, 'locales', `${code}.ts`)));
const files = new Map<string, LocaleFile>();
for (const code of codes) {
  files.set(code, withVersion(await loadLocale(code)));
}

/** The guide's prefix for a locale: its own pages once translated, English ones until then. */
const guideOf = (code: string): string =>
  code !== '' && existsSync(join(docsRoot, code, 'guide')) ? `/${code}/guide/` : '/guide/';

function themeOf(code: string, file: LocaleFile): DefaultTheme.Config & { home: unknown } {
  const t = file.themeConfig;
  const guide = guideOf(code);
  const page = (slug: string): string => (slug === 'index' ? guide : `${guide}${slug}`);

  return {
    home: { ...file.home, dir: file.dir },
    nav: [
      { text: t.nav.gettingStarted, link: page('installation') },
      { text: t.nav.protection, link: page('rule-components') },
      { text: t.nav.operations, link: page('edge-firewalls') },
      {
        text: `v${VERSION}`,
        items: [
          { text: t.nav.documentationIndex, link: page('index') },
          { text: t.nav.changelog, link: `${REPO}/blob/${BRANCH}/CHANGELOG.md` },
          { text: t.nav.porting, link: `${REPO}/blob/${BRANCH}/PORTING.md` },
          {
            text: t.nav.otherLanguages,
            items: [
              { text: 'PHP', link: 'https://terrylinooo.github.io/shieldon/' },
              { text: 'Python', link: 'https://github.com/terrylinooo/shieldon.py' },
              { text: 'Go', link: 'https://github.com/terrylinooo/shieldon.go' },
            ],
          },
        ],
      },
    ],
    sidebar: {
      [guide]: GROUPS.map((group, index) => ({
        text: t.sidebar[group.key],
        collapsed: index > 0,
        items: group.pages.map((slug) => ({ text: t.pages[slug], link: page(slug) })),
      })),
    },
    editLink: { pattern: `${REPO}/edit/${BRANCH}/docs/:path`, text: t.editLink },
    footer: t.footer,
    outline: { label: t.outline },
    docFooter: t.docFooter,
    darkModeSwitchLabel: t.darkModeSwitchLabel,
    lightModeSwitchTitle: t.lightModeSwitchTitle,
    darkModeSwitchTitle: t.darkModeSwitchTitle,
    sidebarMenuLabel: t.sidebarMenuLabel,
    returnToTopLabel: t.returnToTopLabel,
    langMenuLabel: t.langMenuLabel,
    notFound: t.notFound,
  };
}

const locales: LocaleConfig<DefaultTheme.Config> = {};
const searchLocales: Record<string, { translations: DefaultTheme.LocalSearchTranslations }> = {};
for (const [code, file] of files) {
  locales[code === '' ? 'root' : code] = {
    label: file.label,
    lang: file.lang,
    dir: file.dir,
    title: file.title,
    description: file.description,
    ...(code === '' ? {} : { link: `/${code}/` }),
    themeConfig: themeOf(code, file),
  };
  const s = file.themeConfig.search;
  searchLocales[code === '' ? 'root' : code] = {
    translations: {
      button: { buttonText: s.buttonText, buttonAriaLabel: s.buttonAriaLabel },
      modal: {
        noResultsText: s.noResultsText,
        resetButtonTitle: s.resetButtonTitle,
        backButtonTitle: s.backButtonTitle,
        displayDetails: s.displayDetails,
        footer: { selectText: s.selectText, navigateText: s.navigateText, closeText: s.closeText },
      },
    },
  };
}

// guide/README.md (GitHub shows it as the folder's page) is the guide's index on the site.
const rewrites: Record<string, string> = {};
for (const code of codes) {
  const prefix = code === '' ? '' : `${code}/`;
  if (existsSync(join(docsRoot, prefix, 'guide', 'README.md'))) {
    rewrites[`${prefix}guide/README.md`] = `${prefix}guide/index.md`;
  }
}

// Every page the site builds, as VitePress names it after the rewrites.
const builtPages = new Set<string>();
(function collect(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || ['node_modules', 'public', 'scripts', 'images'].includes(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      collect(path);
    } else if (entry.name.endsWith('.md')) {
      builtPages.add(
        relative(docsRoot, path)
          .split('\\')
          .join('/')
          .replace(/(^|\/)README\.md$/, '$1index.md'),
      );
    }
  }
})(docsRoot);

const pageUrl = (relativePath: string): string =>
  SITE_URL + relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '.html');

/** The same page in every locale that has it: hreflang alternates plus x-default (English). */
function alternates(relativePath: string): { hreflang: string; url: string }[] {
  const prefix = Object.keys(HREFLANG).find((code) => code !== '' && relativePath.startsWith(`${code}/`));
  const key = prefix ? relativePath.slice(prefix.length + 1) : relativePath;
  const links: { hreflang: string; url: string }[] = [];
  for (const [code, hreflang] of Object.entries(HREFLANG)) {
    const page = code === '' ? key : `${code}/${key}`;
    if (builtPages.has(page)) {
      links.push({ hreflang, url: pageUrl(page) });
    }
  }
  if (links.length > 1 && builtPages.has(key)) {
    links.push({ hreflang: 'x-default', url: pageUrl(key) });
  }
  return links.length > 1 ? links : [];
}

const OG_IMAGE = `${SITE_URL}og-card.png`;

export default defineConfig({
  base: process.env['VITEPRESS_BASE'] ?? '/shieldon.js/',
  appearance: 'dark',
  title: 'Shieldon',
  description: files.get('')!.description,
  srcExclude: ['scripts/**', 'package.json', 'package-lock.json'],
  rewrites,
  cleanUrls: false,
  lastUpdated: false,
  markdown: {
    config(md) {
      // The guide's links are written for GitHub; on the site, the guide's README is its index
      // and the pages outside docs/ are on GitHub.
      md.core.ruler.after('inline', 'rewrite-doc-links', (state) => {
        for (const token of state.tokens) {
          if (token.type !== 'inline' || !token.children) continue;
          for (const child of token.children) {
            if (child.type !== 'link_open') continue;
            const href = child.attrGet('href');
            if (!href) continue;
            if (/^(\.\/)?README\.md(#.*)?$/.test(href)) {
              child.attrSet('href', href.replace(/^(\.\/)?README\.md/, './index.md'));
            } else if (/^(\.\.\/)+README\.md(#.*)?$/.test(href)) {
              child.attrSet('href', `${REPO}#readme`);
            } else if (/^(\.\.\/)+readmes\/README\.[a-z-]+\.md(#.*)?$/.test(href)) {
              // A translated guide links to its own translation of the README.
              child.attrSet('href', href.replace(/^(\.\.\/)+/, `${REPO}/blob/${BRANCH}/`));
            } else if (/^(\.\.\/)+(PORTING|CHANGELOG|LICENSE)(\.md)?(#.*)?$/.test(href)) {
              const m = href.match(/(PORTING\.md|CHANGELOG\.md|LICENSE)(#.*)?$/)!;
              child.attrSet('href', `${REPO}/blob/${BRANCH}/${m[1]}${m[2] ?? ''}`);
            }
          }
        }
      });
    },
  },
  sitemap: {
    hostname: SITE_URL,
    transformItems(items) {
      return items.map((item) => {
        const page = item.url === '' ? 'index.md' : item.url.replace(/\/$/, '/index.md').replace(/\.html$/, '.md');
        const links = alternates(page).map(({ hreflang, url }) => ({ lang: hreflang, url }));
        return links.length > 0 ? { ...item, links } : item;
      });
    },
  },
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/shieldon.js/logo.svg' }],
    ['meta', { name: 'theme-color', content: '#0f3d33' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: 'Shieldon for JavaScript' }],
    ['meta', { property: 'og:image', content: OG_IMAGE }],
    ['meta', { property: 'og:image:width', content: '1200' }],
    ['meta', { property: 'og:image:height', content: '630' }],
    [
      'meta',
      { property: 'og:image:alt', content: 'Shieldon — Application-Layer WAF for JavaScript / TypeScript (Node.js)' },
    ],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:creator', content: '@terrylinooo' }],
    ['meta', { name: 'twitter:image', content: OG_IMAGE }],
  ],
  transformHead({ pageData, title, description }) {
    const url = pageUrl(pageData.relativePath);
    return [
      ['link', { rel: 'canonical', href: url }],
      ...alternates(pageData.relativePath).map(
        ({ hreflang, url: href }) => ['link', { rel: 'alternate', hreflang, href }] as [string, Record<string, string>],
      ),
      ['meta', { property: 'og:url', content: url }],
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { name: 'twitter:title', content: title }],
      ['meta', { name: 'twitter:description', content: description }],
    ];
  },
  locales,
  themeConfig: {
    logo: '/logo.svg',
    siteTitle: false,
    search: { provider: 'local', options: { locales: searchLocales } },
    socialLinks: [
      { icon: 'github', link: REPO },
      { icon: 'x', link: 'https://x.com/terrylinooo' },
    ],
  },
});
