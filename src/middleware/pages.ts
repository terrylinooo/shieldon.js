import { Html } from '../captcha/html.js';

const e = (value: string): string => Html.escape(value);

/** The texts of the pages, by key; `:time`, `:count` and `:position` are filled in. */
export const PAGE_TEXTS = Object.freeze({
  'challenge.title': 'Please confirm you are human',
  'challenge.heading': 'Unusual activity detected',
  'challenge.message': 'We noticed unusual activity from your network. Please complete the check below to continue.',
  'challenge.submit': 'Continue',
  'challenge.failed': 'That did not work, or the check expired. Please try again.',
  'challenge.reload': 'Get a new check',
  'rejection.title': 'Access denied',
  'rejection.heading': 'Access denied',
  'rejection.message': 'Your request was blocked by the security rules of this site.',
  'queue.title': 'Please wait',
  'queue.heading': 'This site is busy',
  'queue.message': 'Too many people are visiting right now. Please wait a moment and try again.',
  'queue.position': 'Visitors ahead of you: :position',
  'queue.retry': 'Try again',
  wait: 'This ends in about :time.',
  'seconds.one': ':count second',
  'seconds.other': ':count seconds',
  'minutes.one': ':count minute',
  'minutes.other': ':count minutes',
  'hours.one': ':count hour',
  'hours.other': ':count hours',
  contact: 'Think this is a mistake?',
  contact_link: 'Contact the site owner',
  reason: 'Reference:',
  'json.challenge': 'Please confirm you are human.',
  'json.failed': 'The check failed. Please try again.',
  'json.deny': 'Access denied.',
  'json.queue': 'This site is busy. Please try again later.',
});

export type PageTextKey = keyof typeof PAGE_TEXTS;

/** Translated page texts; a key left out keeps its English text. */
export type PageTexts = Partial<Record<PageTextKey, string>>;

/** The languages written right to left, by ISO 639 code. */
const RIGHT_TO_LEFT = ['ar', 'fa', 'he', 'iw', 'ur', 'ps', 'sd', 'ckb', 'ug', 'yi', 'dv'];

/** The scripts written right to left, by ISO 15924 code. */
const RIGHT_TO_LEFT_SCRIPTS = ['arab', 'hebr', 'thaa', 'syrc', 'nkoo', 'adlm', 'rohg'];

/**
 * The direction of a language tag: "ar", "he-IL", "fa_IR"; a script
 * subtag decides when there is one ("az-Arab" is right to left, "ug-Latn"
 * left to right).
 */
export function textDirection(locale: string): 'ltr' | 'rtl' {
  const [language = '', ...rest] = locale.replaceAll('_', '-').toLowerCase().split('-');

  for (const subtag of rest) {
    // Extensions (-u-nu-latn, -x-...) start with a one-letter singleton;
    // script subtags come before them and are four ASCII letters.
    if (subtag.length === 1) {
      break;
    }

    if (/^[a-z]{4}$/.test(subtag)) {
      return RIGHT_TO_LEFT_SCRIPTS.includes(subtag) ? 'rtl' : 'ltr';
    }
  }

  return RIGHT_TO_LEFT.includes(language) ? 'rtl' : 'ltr';
}

/** Looks up a text and fills in its placeholders. */
export type TextLookup = (key: PageTextKey, replace?: Readonly<Record<string, string | number>>) => string;

/** A lookup over translated texts, English for any key they lack. */
export function textLookup(texts: PageTexts): TextLookup {
  return (key, replace = {}) => {
    let text: string = texts[key] ?? PAGE_TEXTS[key];

    for (const [name, value] of Object.entries(replace)) {
      text = text.replaceAll(`:${name}`, String(value));
    }

    return text;
  };
}

/** "45 seconds", "12 minutes", "3 hours": rounded up to the unit. */
export function duration(seconds: number, text: TextLookup): string {
  const [unit, count] =
    seconds < 120
      ? (['seconds', seconds] as const)
      : seconds < 7200
        ? (['minutes', Math.ceil(seconds / 60)] as const)
        : (['hours', Math.ceil(seconds / 3600)] as const);

  return text(`${unit}.${count === 1 ? 'one' : 'other'}`, { count });
}

/** What a page shows besides its own content. */
export interface PageFrame {
  locale: string;
  nonce: string | null;
  text: TextLookup;
  /** Seconds until the ban ends, from Verdict.visibleContext(). */
  retryAfter: number | null;
  contactUrl: string | null;
  /** The reason code, when the pages show it. */
  reason: string | null;
  /** Styles of the CAPTCHA driver, when it has some. */
  styles?: string | null;
}

const STYLE = `
:root {
  --bg: #f1f5f9; --card: #ffffff; --text: #0f172a; --muted: #475569;
  --border: #cbd5e1; --accent: #1d4ed8; --accent-text: #ffffff;
  --error-bg: #fef2f2; --error-text: #991b1b; --focus: #f59e0b;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0b1120; --card: #111827; --text: #e5e7eb; --muted: #9ca3af;
    --border: #374151; --accent: #93c5fd; --accent-text: #0b1120;
    --error-bg: #450a0a; --error-text: #fecaca; --focus: #fbbf24;
  }
}
* { box-sizing: border-box; }
body {
  margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
  padding: 1.5rem; background: var(--bg); color: var(--text);
  font: 1rem/1.6 system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "PingFang TC", "Microsoft JhengHei", sans-serif;
}
main {
  width: 100%; max-width: 32rem; padding: 2rem; border: 1px solid var(--border);
  border-radius: 0.75rem; background: var(--card);
}
h1 { margin: 0 0 0.75rem; font-size: 1.5rem; line-height: 1.3; }
p { margin: 0 0 1rem; }
.muted { color: var(--muted); font-size: 0.9375rem; }
a { color: var(--accent); text-underline-offset: 0.15em; }
a:focus-visible, button:focus-visible, input:focus-visible {
  outline: 3px solid var(--focus); outline-offset: 2px;
}
.error {
  padding: 0.75rem 1rem; border-radius: 0.5rem;
  background: var(--error-bg); color: var(--error-text);
}
form { margin: 1.5rem 0 1rem; }
label { display: block; margin: 0.75rem 0 0.25rem; font-weight: 600; }
input[type="text"] {
  width: 100%; max-width: 16rem; padding: 0.5rem 0.75rem; font: inherit; letter-spacing: 0.15em;
  color: var(--text); background: var(--card); border: 1px solid var(--muted); border-radius: 0.375rem;
}
.shieldon-image-captcha img {
  display: block; max-width: 100%; height: auto; border: 1px solid var(--border); border-radius: 0.375rem;
}
.button {
  display: inline-block; margin-top: 1rem; padding: 0.625rem 1.25rem; border: 0; border-radius: 0.375rem;
  font: inherit; font-weight: 600; text-decoration: none; cursor: pointer;
  background: var(--accent); color: var(--accent-text);
}
.button:disabled { opacity: 0.6; cursor: progress; }
code { font-size: 0.875rem; }
`;

/** The shared frame of the pages around `content`, which must be escaped HTML already. */
export function layout(title: string, content: string, frame: PageFrame): string {
  const { text } = frame;
  // "</" escaped, so a driver's CSS cannot end the element.
  const styles =
    frame.styles === undefined || frame.styles === null ? '' : frame.styles.replace(/<\/style/gi, '<\\/style');
  const footer = [
    frame.retryAfter === null
      ? ''
      : `<p class="muted">${e(text('wait', { time: duration(frame.retryAfter, text) }))}</p>`,
    frame.contactUrl === null
      ? ''
      : `<p class="muted">${e(text('contact'))} <a href="${e(frame.contactUrl)}">${e(text('contact_link'))}</a></p>`,
    frame.reason === null ? '' : `<p class="muted">${e(text('reason'))} <code dir="ltr">${e(frame.reason)}</code></p>`,
  ].join('');

  return `<!DOCTYPE html>
<html lang="${e(frame.locale)}" dir="${textDirection(frame.locale)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="data:,">
<title>${e(title)}</title>
<style${Html.nonce(frame.nonce)}>${STYLE}${styles}</style>
</head>
<body>
<main>
${content}${footer}
</main>
</body>
</html>
`;
}

/** The challenge page: the CAPTCHA's form, which posts to `action` and sends the visitor back to `returnTo`. */
export function challengePage(
  form: string,
  action: string,
  returnTo: string,
  failed: boolean,
  frame: PageFrame,
): string {
  const { text } = frame;

  return layout(
    text('challenge.title'),
    `<h1>${e(text('challenge.heading'))}</h1>
<p>${e(text('challenge.message'))}</p>
${failed ? `<p class="error" role="alert">${e(text('challenge.failed'))}</p>\n` : ''}<form method="post" action="${e(action)}">
<input type="hidden" name="return" value="${e(returnTo)}">
${form}
<button type="submit" class="button">${e(text('challenge.submit'))}</button>
</form>
<p class="muted"><a href="${e(returnTo)}">${e(text('challenge.reload'))}</a></p>
`,
    frame,
  );
}

/** The rejection page. */
export function rejectionPage(frame: PageFrame): string {
  const { text } = frame;

  return layout(
    text('rejection.title'),
    `<h1>${e(text('rejection.heading'))}</h1>
<p>${e(text('rejection.message'))}</p>
`,
    frame,
  );
}

/** The queue page, with the visitor's place in the queue when the verdict gives one. */
export function queuePage(position: number | null, frame: PageFrame): string {
  const { text } = frame;

  return layout(
    text('queue.title'),
    `<h1>${e(text('queue.heading'))}</h1>
<p>${e(text('queue.message'))}</p>
${position === null ? '' : `<p role="status">${e(text('queue.position', { position }))}</p>\n`}<a class="button" href="">${e(text('queue.retry'))}</a>
`,
    frame,
  );
}
