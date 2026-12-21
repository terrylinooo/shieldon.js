#!/usr/bin/env node
/**
 * Checks a translation of the documentation against the English one.
 *
 *   npm run docs:check -- zh-tw    one locale
 *   npm run docs:check -- root     the English pages: links and markdown only
 *   npm run docs:check -- --all    every locale; one not translated yet fails
 *
 * For a locale <code> it checks:
 * - docs/<code>/guide/ has the same files as docs/guide/, and docs/<code>/index.md exists;
 * - readmes/README.<code>.md exists;
 * - each page (and the README) has as many headings of each level and as many code
 *   blocks as the English one, and the code blocks are identical;
 * - every relative link resolves, and a link to a page stays within the locale;
 * - the rendered markdown has no literal "**" (bold markers markdown-it did not take);
 * - docs/.vitepress/locales/<code>.ts satisfies the schema derived from root.ts (tsc),
 *   with the arrays as long as the English ones.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transform } from 'esbuild';
import MarkdownIt from 'markdown-it';
import ts from 'typescript';

const docs = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(docs, '..');
const localesDir = join(docs, '.vitepress', 'locales');

const LOCALES = ['zh-tw', 'zh-cn', 'ja', 'ko', 'fr', 'de', 'es', 'pt', 'it', 'ru', 'tr', 'vi', 'id', 'ar'];

const md = new MarkdownIt({ html: true });

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('Usage: npm run docs:check -- <code> | root | --all');
  console.error(`Locales: root, ${LOCALES.join(', ')}`);
  process.exit(2);
}
const all = args.includes('--all');
const codes = all ? ['root', ...LOCALES] : args;

const rel = (path) => relative(repo, path).split(sep).join('/');
const mdFiles = (dir) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((name) => name.endsWith('.md'))
        .sort()
    : [];

/** The headings per level and the code blocks of a markdown file. */
function outline(path) {
  const tokens = md.parse(readFileSync(path, 'utf8'), {});
  const headings = {};
  const fences = [];
  for (const token of tokens) {
    if (token.type === 'heading_open') headings[token.tag] = (headings[token.tag] ?? 0) + 1;
    if (token.type === 'fence' || token.type === 'code_block') fences.push(token.content);
  }
  return { headings, fences };
}

/** Problems with the headings and code blocks of a translated file against the English one. */
function compareOutline(english, translated) {
  const problems = [];
  const a = outline(english);
  const b = outline(translated);
  for (const level of new Set([...Object.keys(a.headings), ...Object.keys(b.headings)])) {
    if ((a.headings[level] ?? 0) !== (b.headings[level] ?? 0)) {
      problems.push(`${level} headings: ${b.headings[level] ?? 0}, English has ${a.headings[level] ?? 0}`);
    }
  }
  if (a.fences.length !== b.fences.length) {
    problems.push(`code blocks: ${b.fences.length}, English has ${a.fences.length}`);
  } else {
    a.fences.forEach((fence, index) => {
      if (fence !== b.fences[index]) {
        problems.push(`code block ${index + 1} differs from the English one`);
      }
    });
  }
  return problems;
}

/** Every link and image target of a markdown file. */
function links(path) {
  const targets = [];
  const walk = (tokens) => {
    for (const token of tokens) {
      if (token.type === 'link_open') targets.push(token.attrGet('href'));
      if (token.type === 'image') targets.push(token.attrGet('src'));
      if (token.type === 'html_inline' || token.type === 'html_block') {
        for (const m of token.content.matchAll(/\s(?:href|src)="([^"]+)"/g)) targets.push(m[1]);
      }
      if (token.children) walk(token.children);
    }
  };
  walk(md.parse(readFileSync(path, 'utf8'), {}));
  return targets.filter(Boolean);
}

/** Problems with the relative links of a file; `home` is the directory its pages must stay in. */
function checkLinks(path, home) {
  const problems = [];
  for (const href of links(path)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('#') || href.startsWith('/')) continue;
    const target = resolve(dirname(path), decodeURIComponent(href.split('#')[0]));
    if (!existsSync(target)) {
      // The language bar links every README translation, including those not written yet.
      const pending = /(^|\/)readmes\/README\.([a-z-]+)\.md$/.exec(target.split(sep).join('/'));
      if (pending === null || !LOCALES.includes(pending[2]) || existsSync(join(localesDir, `${pending[2]}.ts`))) {
        problems.push(`broken link ${href}`);
      }
    } else if (
      home !== null &&
      target.endsWith('.md') &&
      target.startsWith(docs + sep) &&
      !target.startsWith(home + sep)
    ) {
      problems.push(`link ${href} leaves the locale (to ${rel(target)})`);
    }
  }
  return problems;
}

/** Problems with the rendered markdown: bold or italic markers left as text. */
function checkRendered(path) {
  const html = md
    .render(readFileSync(path, 'utf8'))
    .replace(/<pre[\s\S]*?<\/pre>/g, '')
    .replace(/<code>[\s\S]*?<\/code>/g, '');
  const problems = [];
  html.split('\n').forEach((line) => {
    if (line.includes('**')) problems.push(`literal "**" in the rendered page: ${line.trim().slice(0, 100)}`);
  });
  return problems;
}

async function loadLocale(code) {
  const source = readFileSync(join(localesDir, `${code}.ts`), 'utf8');
  const { code: js } = await transform(source, { loader: 'ts', format: 'esm' });
  return (await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)).default;
}

/** Problems where the shape of a locale value differs from the English one (array lengths, keys). */
function compareShape(english, translated, at = '') {
  const problems = [];
  if (Array.isArray(english)) {
    if (!Array.isArray(translated)) return [`${at}: not an array`];
    if (english.length !== translated.length) {
      problems.push(`${at}: ${translated.length} items, English has ${english.length}`);
    }
    english.forEach((item, index) => {
      if (index < translated.length) problems.push(...compareShape(item, translated[index], `${at}[${index}]`));
    });
  } else if (english !== null && typeof english === 'object') {
    if (translated === null || typeof translated !== 'object') return [`${at}: not an object`];
    for (const key of Object.keys(english)) {
      if (!(key in translated)) problems.push(`${at}.${key}: missing`);
      else problems.push(...compareShape(english[key], translated[key], `${at}.${key}`));
    }
    for (const key of Object.keys(translated)) {
      if (!(key in english)) problems.push(`${at}.${key}: not in English`);
    }
  }
  return problems;
}

/** Type-checks a locale file against schema.ts. */
function typeCheck(code) {
  const file = join(localesDir, `${code}.ts`);
  const program = ts.createProgram([file], {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    skipLibCheck: true,
  });
  const problems = ts.getPreEmitDiagnostics(program).map((d) => {
    const where = d.file
      ? `${rel(d.file.fileName)}:${d.file.getLineAndCharacterOfPosition(d.start ?? 0).line + 1}`
      : '';
    return `tsc ${where} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`;
  });
  const source = readFileSync(file, 'utf8');
  if (!/satisfies\s+LocaleFile/.test(source)) {
    problems.push(`${rel(file)} must end its default export with "satisfies LocaleFile"`);
  }
  return problems;
}

async function checkLocale(code) {
  const report = new Map();
  const add = (file, problems) => {
    if (problems.length > 0) report.set(file, [...(report.get(file) ?? []), ...problems]);
  };

  if (code === 'root') {
    for (const name of mdFiles(join(docs, 'guide'))) {
      const path = join(docs, 'guide', name);
      add(rel(path), [...checkLinks(path, join(docs, 'guide')), ...checkRendered(path)]);
    }
    add('README.md', [...checkLinks(join(repo, 'README.md'), null), ...checkRendered(join(repo, 'README.md'))]);
    return { translated: true, report };
  }

  const localeFile = join(localesDir, `${code}.ts`);
  const guide = join(docs, code, 'guide');
  const readme = join(repo, 'readmes', `README.${code}.md`);
  if (!existsSync(localeFile) && !existsSync(guide) && !existsSync(readme)) {
    return { translated: false, report };
  }

  // The files.
  const english = mdFiles(join(docs, 'guide'));
  const translated = mdFiles(guide);
  for (const name of english.filter((n) => !translated.includes(n))) add(`docs/${code}/guide/${name}`, ['missing']);
  for (const name of translated.filter((n) => !english.includes(n)))
    add(`docs/${code}/guide/${name}`, ['not in English']);
  if (!existsSync(join(docs, code, 'index.md'))) add(`docs/${code}/index.md`, ['missing (the home page)']);
  if (!existsSync(readme)) add(rel(readme), ['missing']);
  if (!existsSync(localeFile)) add(rel(localeFile), ['missing']);

  // The pages.
  for (const name of translated.filter((n) => english.includes(n))) {
    const path = join(guide, name);
    add(rel(path), [
      ...compareOutline(join(docs, 'guide', name), path),
      ...checkLinks(path, join(docs, code)),
      ...checkRendered(path),
    ]);
  }
  if (existsSync(join(docs, code, 'index.md')))
    add(`docs/${code}/index.md`, checkRendered(join(docs, code, 'index.md')));
  if (existsSync(readme)) {
    add(rel(readme), [
      ...compareOutline(join(repo, 'README.md'), readme),
      ...checkLinks(readme, null),
      ...checkRendered(readme),
    ]);
  }

  // The locale file.
  if (existsSync(localeFile)) {
    add(rel(localeFile), typeCheck(code));
    try {
      add(rel(localeFile), compareShape(await loadLocale('root'), await loadLocale(code), code));
    } catch (error) {
      add(rel(localeFile), [`cannot be loaded: ${error.message}`]);
    }
  }

  return { translated: true, report };
}

let failed = false;
for (const code of codes) {
  if (code !== 'root' && !LOCALES.includes(code)) {
    console.error(`${code}: unknown locale (root, ${LOCALES.join(', ')})`);
    failed = true;
    continue;
  }
  const { translated, report } = await checkLocale(code);
  if (!translated) {
    console.log(`${code}: not translated yet`);
    if (all) failed = true;
    continue;
  }
  if (report.size === 0) {
    console.log(`${code}: ok`);
    continue;
  }
  failed = true;
  console.log(`${code}:`);
  for (const [file, problems] of report) {
    console.log(`  ${file}`);
    for (const problem of problems) console.log(`    - ${problem}`);
  }
}

process.exit(failed ? 1 : 0);
