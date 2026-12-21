import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { Alert } from '../../src/alerts/alert.js';
import { AlertFailedError } from '../../src/alerts/alert-failed.js';
import { DiscordWebhookSender } from '../../src/alerts/discord-webhook-sender.js';
import { FetchWebhookPoster } from '../../src/alerts/fetch-webhook-poster.js';
import { InvalidAlertSettingError } from '../../src/alerts/invalid-alert-setting.js';
import { Secret } from '../../src/alerts/secret.js';
import { SlackWebhookSender } from '../../src/alerts/slack-webhook-sender.js';
import { TelegramBotSender } from '../../src/alerts/telegram-bot-sender.js';
import { urlParts } from '../../src/alerts/webhook-url.js';
import type { WebhookPoster } from '../../src/contracts/webhook-poster.js';
import { AlertKind } from '../../src/enums/alert-kind.js';
import { InvalidArgumentError, LogicError } from '../../src/errors.js';
import { FakeHttpClient } from '../fakes/fake-http-client.js';

const SLACK_URL = 'https://hooks.slack.com/services/T000/B000/secret-slack';
const DISCORD_URL = 'https://discord.com/api/webhooks/123/secret-discord';
const TELEGRAM_TOKEN = '123456:secret-telegram_TOKEN';

function webhookClient(client: FakeHttpClient): FetchWebhookPoster {
  return new FetchWebhookPoster({ fetch: client.fetch });
}

function sampleAlert(): Alert {
  return new Alert(
    AlertKind.BanEscalated,
    'Site: 192.0.2.1 is now banned for good',
    'A <b>visitor</b> & *friends* @everyone',
    { 'IP address': '192.0.2.1' },
    '192.0.2.1',
  );
}

/** What `run` rejects with; fails the test when it resolves. */
async function failureOf(run: () => Promise<unknown>): Promise<Error> {
  try {
    await run();
  } catch (error) {
    return error as Error;
  }

  throw new Error('No error thrown.');
}

/** The number of code points, as PHP's mb_strlen() counts. */
function characters(text: string): number {
  return Array.from(text).length;
}

/** A body that hands out `chunks` one per read, then ends (or keeps the stream open). */
function chunked(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let next = 0;

  return new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        const chunk = chunks[next++];

        if (chunk === undefined) {
          controller.close();
        } else {
          controller.enqueue(encoder.encode(chunk));
        }
      },
    },
    { highWaterMark: 0 },
  );
}

describe('alert senders', () => {
  it('posts a Slack message in plain text blocks, with markup escaped in the notification text', async () => {
    const client = new FakeHttpClient();

    await new SlackWebhookSender(webhookClient(client), SLACK_URL).send(sampleAlert());

    const request = client.requests[0];

    expect(request?.init.method).toBe('POST');
    expect(request?.url).toBe(SLACK_URL);
    expect(request?.init.headers).toEqual({ 'Content-Type': 'application/json', Accept: 'application/json' });
    expect(request?.init.redirect).toBe('manual');
    expect(request?.init.signal).toBeInstanceOf(AbortSignal);
    expect(client.lastJson()).toEqual({
      text: 'Site: 192.0.2.1 is now banned for good\nA &lt;b&gt;visitor&lt;/b&gt; &amp; *friends* @everyone\nIP address: 192.0.2.1',
      blocks: [
        {
          type: 'header',
          text: { type: 'plain_text', text: 'Site: 192.0.2.1 is now banned for good', emoji: false },
        },
        {
          type: 'section',
          text: {
            type: 'plain_text',
            text: 'A <b>visitor</b> & *friends* @everyone\nIP address: 192.0.2.1',
            emoji: false,
          },
        },
      ],
      unfurl_links: false,
      unfurl_media: false,
    });
    expect(Object.keys(client.lastJson())).toEqual(['text', 'blocks', 'unfurl_links', 'unfurl_media']);
  });

  it("leaves out the Slack blocks that would have no text and keeps the rest within Slack's limits", () => {
    expect(SlackWebhookSender.payload(new Alert(null, '', ''))).toStrictEqual({
      text: '\n',
      unfurl_links: false,
      unfurl_media: false,
    });
    expect(SlackWebhookSender.payload(new Alert(null, 'S', ' \n')).blocks).toHaveLength(1);

    const blocks = SlackWebhookSender.payload(new Alert(null, 's'.repeat(200), 'i'.repeat(4000))).blocks ?? [];

    expect(characters(blocks[0]?.text.text ?? '')).toBe(SlackWebhookSender.HEADER_LENGTH);
    expect(characters(blocks[1]?.text.text ?? '')).toBe(SlackWebhookSender.SECTION_LENGTH);
  });

  it('posts a Discord message that pings no one and previews no links, with Markdown escaped', async () => {
    const client = new FakeHttpClient();

    await new DiscordWebhookSender(webhookClient(client), DISCORD_URL).send(sampleAlert());

    expect(client.requests[0]?.url).toBe(DISCORD_URL);
    expect(client.lastJson()).toEqual({
      content:
        '**Site: 192.0.2.1 is now banned for good**\nA \\<b\\>visitor\\</b\\> & \\*friends\\* @everyone\nIP address: 192.0.2.1',
      allowed_mentions: { parse: [] },
      flags: DiscordWebhookSender.SUPPRESS_EMBEDS,
    });
  });

  it.each([
    ['heading', '# Big', '\\# Big'],
    ['small text', '-# small', '\\-# small'],
    ['list', '- one\n  + two', '\\- one\n  \\+ two'],
    ['ordered list', '12. twelve', '12\\. twelve'],
    ['mention and timestamp', 'hi <@123> at <t:1700000000>', 'hi \\<@123\\> at \\<t:1700000000\\>'],
    ['not at the start of a line', 'a - b # c 1. d', 'a - b # c 1. d'],
    [
      'links left whole',
      'Site: https://my_site.example/a*b and http://x.example/_y_ *z*',
      'Site: https://my_site.example/a*b and http://x.example/_y_ \\*z\\*',
    ],
    ['a link ends at a tag', 'see https://a_b.example<@1>', 'see https://a_b.example\\<@1\\>'],
    ['a line starts after a newline only, as PHP reads ^', 'a\r- b # c', 'a\r- b # c'],
    ['a link ends at ASCII whitespace only', 'https://a.example/_b_ *c*', 'https://a.example/_b_ *c*'],
  ])('escapes Discord headings, lists and tags (%s)', (_name, intro, escaped) => {
    const { content } = DiscordWebhookSender.payload(new Alert(null, 'S', intro));

    expect(content).toBe(`**S**\n${escaped}`);
  });

  it('cuts a long Discord subject before setting it in bold, so it stays bold', () => {
    const { content } = DiscordWebhookSender.payload(new Alert(null, 's'.repeat(3000), 'intro'));

    expect(content).toBe(`**${'s'.repeat(DiscordWebhookSender.SUBJECT_LENGTH - 1)}…**\nintro`);
  });

  it('keeps Slack, Discord and Telegram messages within their limits', () => {
    const long = new Alert(null, 'S', 'x'.repeat(50_000));

    expect(characters(SlackWebhookSender.payload(long).text)).toBe(SlackWebhookSender.MAX_LENGTH);
    expect(characters(DiscordWebhookSender.payload(long).content)).toBe(DiscordWebhookSender.MAX_LENGTH);
    expect(characters(TelegramBotSender.payload(long, '-1001').text)).toBe(TelegramBotSender.MAX_LENGTH);
  });

  it('sends a Telegram message as plain text through the bot API', async () => {
    const client = new FakeHttpClient();

    await new TelegramBotSender(webhookClient(client), TELEGRAM_TOKEN, '-100123').send(sampleAlert());

    expect(client.requests[0]?.url).toBe(`https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`);
    expect(client.lastJson()).toEqual({
      chat_id: '-100123',
      text: sampleAlert().text(),
      link_preview_options: { is_disabled: true },
    });
  });

  it('accepts a public channel name as the Telegram chat', async () => {
    const client = new FakeHttpClient();

    await new TelegramBotSender(webhookClient(client), TELEGRAM_TOKEN, '@shieldon_alerts').send(sampleAlert());

    expect(client.lastJson()['chat_id']).toBe('@shieldon_alerts');
  });

  it.each<[string, (poster: WebhookPoster) => unknown, string, string]>([
    [
      'slack over http',
      (http) => new SlackWebhookSender(http, 'http://hooks.slack.com/secret'),
      'The Slack webhook URL must be an https URL.',
      'slack_webhook_url',
    ],
    [
      'slack without host',
      (http) => new SlackWebhookSender(http, 'https:///secret'),
      'The Slack webhook URL must be an https URL.',
      'slack_webhook_url',
    ],
    [
      'slack with a port that is not a number',
      (http) => new SlackWebhookSender(http, 'https://hooks.slack.com:secret/x'),
      'The Slack webhook URL must be an https URL.',
      'slack_webhook_url',
    ],
    [
      'slack with a port out of range',
      (http) => new SlackWebhookSender(http, 'https://hooks.slack.com:65536/secret'),
      'The Slack webhook URL must be an https URL.',
      'slack_webhook_url',
    ],
    [
      'discord not a URL',
      (http) => new DiscordWebhookSender(http, 'secret'),
      'The Discord webhook URL must be an https URL.',
      'discord_webhook_url',
    ],
    [
      'telegram token',
      (http) => new TelegramBotSender(http, 'secret token', '1'),
      'The Telegram bot token must look like "123456:ABC-DEF...".',
      'telegram_bot_token',
    ],
    [
      'telegram chat',
      (http) => new TelegramBotSender(http, TELEGRAM_TOKEN, 'secret chat'),
      'The Telegram chat id must be a number or a public channel\'s "@name".',
      'telegram_chat_id',
    ],
    [
      'telegram name too short',
      (http) => new TelegramBotSender(http, TELEGRAM_TOKEN, '@abcd'),
      'The Telegram chat id must be a number or a public channel\'s "@name".',
      'telegram_chat_id',
    ],
    [
      'telegram API over http',
      (http) => new TelegramBotSender(http, TELEGRAM_TOKEN, '1', 'http://secret.example'),
      'The Telegram Bot API URL must be an https URL.',
      'telegram_api_base',
    ],
    [
      'telegram API with credentials',
      (http) => new TelegramBotSender(http, TELEGRAM_TOKEN, '1', 'https://user:secret@proxy.example'),
      'The Telegram Bot API URL must not carry a user name or password; put the credentials in the HTTP client instead.',
      'telegram_api_base',
    ],
    [
      'slack with a user name',
      (http) => new SlackWebhookSender(http, 'https://secret@hooks.slack.com/services/T0/B0/x'),
      'The Slack webhook URL must not carry a user name or password; put the credentials in the HTTP client instead.',
      'slack_webhook_url',
    ],
  ])('refuses malformed settings without quoting them, naming the setting (%s)', (_name, build, message, key) => {
    let thrown: unknown = null;

    try {
      build(webhookClient(new FakeHttpClient()));
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(InvalidAlertSettingError);
    expect(thrown).toBeInstanceOf(InvalidArgumentError);
    expect((thrown as InvalidAlertSettingError).message).toBe(message);
    expect((thrown as InvalidAlertSettingError).key).toBe(key);
    expect((thrown as InvalidAlertSettingError).message).not.toContain('secret');
  });

  it('accepts an https URL with a port, in any case of its scheme', () => {
    expect(
      () => new SlackWebhookSender(webhookClient(new FakeHttpClient()), 'HTTPS://hooks.example:8443/x'),
    ).not.toThrow();
    expect(urlParts('https://[2001:db8::1]:443/a?b=c#d')).toEqual({
      scheme: 'https',
      userInfo: null,
      host: '[2001:db8::1]',
      path: '/a',
      query: 'b=c',
    });
    expect(urlParts('https://host:/x')?.host).toBe('host');
  });

  class UnexpectedValueError extends Error {}

  it.each<[string, (poster: WebhookPoster) => Promise<void>, (() => Response) | Error, string]>([
    [
      'slack status',
      (http) => new SlackWebhookSender(http, SLACK_URL).send(sampleAlert()),
      () => new Response(null, { status: 404 }),
      'Slack answered with HTTP 404.',
    ],
    [
      'discord redirect',
      (http) => new DiscordWebhookSender(http, DISCORD_URL).send(sampleAlert()),
      () => new Response(null, { status: 302 }),
      'Discord answered with HTTP 302.',
    ],
    [
      'telegram network',
      (http) => new TelegramBotSender(http, TELEGRAM_TOKEN, '1').send(sampleAlert()),
      new (class extends Error {})(`Could not reach https://api.telegram.org/bot${TELEGRAM_TOKEN}`),
      'Telegram could not be reached.',
    ],
    [
      'network error',
      (http) => new SlackWebhookSender(http, SLACK_URL).send(sampleAlert()),
      new TypeError(`fetch failed: Could not resolve host for ${SLACK_URL}`),
      'Slack could not be reached (network error).',
    ],
    [
      'timeout',
      (http) => new DiscordWebhookSender(http, DISCORD_URL).send(sampleAlert()),
      new DOMException(`The operation for ${DISCORD_URL} was aborted due to timeout`, 'TimeoutError'),
      'Discord could not be reached (network error).',
    ],
    [
      'named exception',
      (http) => new TelegramBotSender(http, TELEGRAM_TOKEN, '1').send(sampleAlert()),
      new UnexpectedValueError(`TLS failed for https://api.telegram.org/bot${TELEGRAM_TOKEN}`),
      'Telegram could not be reached (UnexpectedValueError).',
    ],
  ])('reports failures without the URL or token (%s)', async (_name, send, answer, message) => {
    const error = await failureOf(() => send(webhookClient(new FakeHttpClient(answer))));

    expect(error).toBeInstanceOf(AlertFailedError);
    expect(error.message).toBe(message);
    expect(error.cause).toBeUndefined();
    expect(error.message).not.toContain('secret');
  });

  it('reports a client that throws something that is not an error, without quoting it', async () => {
    const poster = new FetchWebhookPoster({ fetch: () => Promise.reject(new Error(SLACK_URL)) });
    const thrower = new FetchWebhookPoster({
      fetch: () => {
        // eslint-disable-next-line @typescript-eslint/only-throw-error -- a client of your own may throw anything
        throw `cannot reach ${SLACK_URL}`;
      },
    });

    expect((await failureOf(() => poster.post('Slack', SLACK_URL, {}))).message).toBe(
      'Slack could not be reached (Error).',
    );
    expect((await failureOf(() => thrower.post('Slack', SLACK_URL, {}))).message).toBe('Slack could not be reached.');
  });

  it('reads an error answer that is not UTF-8 as plain text, as json_decode() refuses it', async () => {
    const body = new TextEncoder().encode('{"ok": false, "description": "Bad ##"}');
    body.set([0xff, 0xfe], body.indexOf(0x23));
    const error = await failureOf(() =>
      webhookClient(new FakeHttpClient(() => new Response(body, { status: 400 }))).post('Telegram', SLACK_URL, {}),
    );

    expect(error.message).toBe('Telegram answered with HTTP 400: {"ok": false, "description": "Bad \uFFFD\uFFFD"}');
    expect(AlertFailedError.status('Telegram', 400, new TextEncoder().encode('{"description": "Bad"}')).message).toBe(
      'Telegram answered with HTTP 400: Bad',
    );
  });

  it('reads only the start of an error answer', async () => {
    // Read whole, the second line would make it a page rather than a one-line explanation.
    const body = `${'y'.repeat(FetchWebhookPoster.MAX_ERROR_BODY)}\nsecond line`;
    const error = await failureOf(() =>
      webhookClient(new FakeHttpClient(() => new Response(body, { status: 502 }))).post('Slack', SLACK_URL, {}),
    );

    expect(error.message).toBe(`Slack answered with HTTP 502: ${'y'.repeat(AlertFailedError.MAX_DETAIL - 1)}…`);
  });

  it.each<[string, () => Response]>([
    ['not readable', () => new Response(null, { status: 500 })],
    [
      'failing',
      () =>
        new Response(
          new ReadableStream({
            pull() {
              throw new Error('Stream is detached');
            },
          }),
          { status: 500 },
        ),
    ],
  ])('reports a refusal whose answer cannot be read (%s)', async (_name, answer) => {
    const error = await failureOf(() => webhookClient(new FakeHttpClient(answer)).post('Slack', SLACK_URL, {}));

    expect(error.message).toBe('Slack answered with HTTP 500.');
  });

  it.each([
    [
      'until the end',
      ['{"description":"Bad ', 'Request: chat not found"}'],
      'Telegram answered with HTTP 400: Bad Request: chat not found',
    ],
    ['with an empty read', ['invalid', '', '_token'], 'Telegram answered with HTTP 400: invalid_token'],
  ])('reads an error answer that arrives in pieces (%s)', async (_name, chunks, message) => {
    const client = new FakeHttpClient(() => new Response(chunked(chunks), { status: 400 }));
    const error = await failureOf(() => webhookClient(client).post('Telegram', SLACK_URL, {}));

    expect(error.message).toBe(message);
  });

  it('stops reading an error answer at its limit', async () => {
    let pulls = 0;
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          pulls++;
          controller.enqueue(new TextEncoder().encode((pulls === 1 ? 'a' : 'b').repeat(4000)));
        },
        cancel() {
          cancelled = true;
        },
      },
      { highWaterMark: 0 },
    );

    const error = await failureOf(() =>
      webhookClient(new FakeHttpClient(() => new Response(stream, { status: 500 }))).post('Slack', SLACK_URL, {}),
    );

    expect(error.message).toMatch(/^Slack answered with HTTP 500: aaa/);
    expect(pulls).toBe(2);
    expect(cancelled).toBe(true);
  });

  it('names the channel of a failure', () => {
    expect(AlertFailedError.status('Slack', 500).channel).toBe('Slack');
  });

  it('reports a request that cannot be built without the URL', async () => {
    const client = new FakeHttpClient();
    const error = await failureOf(() => webhookClient(client).post('Slack', 'https://exa mple.com/secret', {}));

    expect(error.message).toBe('Slack: the request could not be built; check the webhook URL or token.');
    expect(client.requests).toEqual([]);
  });

  it('posts to a Telegram Bot API server of your own', async () => {
    const client = new FakeHttpClient();

    await new TelegramBotSender(webhookClient(client), TELEGRAM_TOKEN, '@abcde', 'https://tg.example.com/').send(
      sampleAlert(),
    );

    expect(client.requests[0]?.url).toBe(`https://tg.example.com/bot${TELEGRAM_TOKEN}/sendMessage`);
  });

  it('counts the Telegram limit in UTF-16 code units, as Telegram does', () => {
    const { text } = TelegramBotSender.payload(new Alert(null, 'S', '🔥'.repeat(3000)), '1');

    expect(text.length).toBeLessThanOrEqual(TelegramBotSender.MAX_LENGTH);
    expect(text.endsWith('🔥…')).toBe(true);
  });

  it.each([
    ['inside an entity', SlackWebhookSender.MAX_LENGTH - 6, 'x…'],
    ['after a whole entity', SlackWebhookSender.MAX_LENGTH - 8, 'x&amp;…'],
  ])("leaves no half entity where Slack's limit cuts the notification text (%s)", (_name, xs, end) => {
    // "S" and its newline take 2 characters; 39,999 are kept before the "…".
    const { text } = SlackWebhookSender.payload(new Alert(null, 'S', `${'x'.repeat(xs)}&&&`));

    expect(text.endsWith(end)).toBe(true);
    expect(characters(text)).toBeLessThanOrEqual(SlackWebhookSender.MAX_LENGTH);
  });

  it("leaves no lone backslash where Discord's limit cuts an escape", () => {
    // "**S**" and its newline take 6 characters; the cut falls inside the first escaped "*".
    const intro = `${'x'.repeat(DiscordWebhookSender.MAX_LENGTH - 8)}*****`;
    const { content } = DiscordWebhookSender.payload(new Alert(null, 'S', intro));

    expect(content.endsWith('x…')).toBe(true);
    expect(characters(content)).toBeLessThanOrEqual(DiscordWebhookSender.MAX_LENGTH);
  });

  it("keeps an escaped backslash whole where Discord's limit cuts after it", () => {
    const intro = `${'x'.repeat(DiscordWebhookSender.MAX_LENGTH - 9)}\\\\\\`;
    const { content } = DiscordWebhookSender.payload(new Alert(null, 'S', intro));

    expect(content.endsWith('x\\\\…')).toBe(true);
  });

  it.each<[string, Record<string, unknown>]>([
    ['not a number', { text: Number.NaN }],
    ['an infinity', { text: { nested: Number.POSITIVE_INFINITY } }],
    ['a bigint', { text: 1n }],
  ])('reports a payload that cannot be encoded as a request that cannot be built (%s)', async (_name, payload) => {
    const error = await failureOf(() => webhookClient(new FakeHttpClient()).post('Slack', SLACK_URL, payload));

    expect(error.message).toBe('Slack: the request could not be built; check the webhook URL or token.');
  });

  it('writes a lone surrogate as U+FFFD, as json_encode() does with JSON_INVALID_UTF8_SUBSTITUTE', async () => {
    const client = new FakeHttpClient();

    await webhookClient(client).post('Slack', SLACK_URL, { text: 'a\uD800b', n: 1 });

    expect(client.requests[0]?.init.body).toBe('{"text":"a�b","n":1}');
  });

  it.each([
    [
      'telegram',
      'Telegram',
      `https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`,
      '{"ok":false,"error_code":400,"description":"Bad Request: chat not found"}',
      'Telegram answered with HTTP 400: Bad Request: chat not found',
    ],
    [
      'telegram quoting the token',
      'Telegram',
      `https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`,
      `{"description":"Unauthorized: bot${TELEGRAM_TOKEN} or secret-telegram_TOKEN"}`,
      'Telegram answered with HTTP 400: Unauthorized: [redacted]:[redacted] or [redacted]',
    ],
    [
      'discord',
      'Discord',
      DISCORD_URL,
      '{"message":"Cannot send an empty message\\nat https://discord.com/api/webhooks/123/secret-discord","code":50006}',
      'Discord answered with HTTP 400: Cannot send an empty message at [redacted]',
    ],
    ['slack plain text', 'Slack', SLACK_URL, 'invalid_payload\n', 'Slack answered with HTTP 400: invalid_payload'],
    ['html error page', 'Slack', SLACK_URL, '<html>\n<body>secret</body></html>', 'Slack answered with HTTP 400.'],
    ['json without an explanation', 'Discord', DISCORD_URL, '{"code":0}', 'Discord answered with HTTP 400.'],
    ['a json list', 'Discord', DISCORD_URL, '["secret"]', 'Discord answered with HTTP 400.'],
    ['a json string, read as plain text', 'Slack', SLACK_URL, '"down"', 'Slack answered with HTTP 400: "down"'],
    [
      'long explanation',
      'Telegram',
      'https://api.telegram.org/bot1:x/sendMessage',
      `{"description":"${'y'.repeat(300)}"}`,
      `Telegram answered with HTTP 400: ${'y'.repeat(AlertFailedError.MAX_DETAIL - 1)}…`,
    ],
  ])(
    "keeps the service's explanation of a refusal, without the secrets (%s)",
    async (_name, channel, url, body, message) => {
      const client = new FakeHttpClient(() => new Response(body, { status: 400 }));
      const error = await failureOf(() => webhookClient(client).post(channel, url, {}));

      expect(error.message).toBe(message);
      expect(error.message).not.toContain('secret');
    },
  );

  it('keeps an explanation as it is when there is no URL to hide', () => {
    expect(AlertFailedError.status('Custom', 503, 'down for maintenance').message).toBe(
      'Custom answered with HTTP 503: down for maintenance',
    );
    // parse_url() fails on the port: only the whole URL is hidden.
    expect(
      AlertFailedError.status(
        'Custom',
        503,
        'see https://x.example:99999/secret-path',
        'https://x.example:99999/secret-path',
      ).message,
    ).toBe('Custom answered with HTTP 503: see [redacted]');
  });

  it('hides the secrets from var_dump and print_r', () => {
    const poster = webhookClient(new FakeHttpClient());
    const dump = inspect(
      [
        new SlackWebhookSender(poster, SLACK_URL),
        new DiscordWebhookSender(poster, DISCORD_URL),
        new TelegramBotSender(poster, TELEGRAM_TOKEN, '-1001'),
      ],
      { depth: 10, showHidden: true },
    );

    expect(dump).not.toContain('secret');
    expect(dump).toContain('[redacted]');
    expect(dump).toContain('-1001');
  });

  it.each<[string, (poster: WebhookPoster) => unknown]>([
    ['slack', (poster) => new SlackWebhookSender(poster, SLACK_URL)],
    ['discord', (poster) => new DiscordWebhookSender(poster, DISCORD_URL)],
    ['telegram', (poster) => new TelegramBotSender(poster, TELEGRAM_TOKEN, '-1001')],
  ])('refuses to be serialized, which would write the secret out (%s)', (_name, sender) => {
    const built = sender(webhookClient(new FakeHttpClient()));

    expect(() => JSON.stringify(built)).toThrow(
      new LogicError(
        'A secret (a webhook URL, bot token or API token) is not serialized; build its owner again from the configuration.',
      ),
    );
  });

  it('keeps a secret out of print_r and serialize, and hands it over when asked', () => {
    const secret = new Secret(SLACK_URL);
    const dump = inspect(secret, { showHidden: true });

    expect(secret.reveal()).toBe(SLACK_URL);
    expect(dump).toContain('[redacted]');
    expect(dump).not.toContain('secret');
    expect(String(secret)).toBe('[redacted]');
    expect(() => JSON.stringify(secret)).toThrow(LogicError);
  });
});

describe('FetchWebhookPoster', () => {
  it.each([0, -1, 1.5, Number.NaN, FetchWebhookPoster.MAX_TIMEOUT + 1])('refuses a timeout of %s', (timeout) => {
    expect(() => new FetchWebhookPoster({ timeout })).toThrow(InvalidArgumentError);
  });

  it('gives up when the service takes longer than the timeout', async () => {
    const slow = new FetchWebhookPoster({
      timeout: 10,
      fetch: (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(init.signal?.reason as Error);
          });
        }),
    });

    expect((await failureOf(() => slow.post('Slack', SLACK_URL, {}))).message).toBe(
      'Slack could not be reached (network error).',
    );
  });

  it('uses the global fetch by default, and lets the body of a 2xx answer go', async () => {
    const original = globalThis.fetch;
    let cancelled = false;
    const body = new ReadableStream({
      cancel() {
        cancelled = true;
      },
    });

    globalThis.fetch = () => Promise.resolve(new Response(body, { status: 200 }));

    try {
      await new FetchWebhookPoster().post('Slack', SLACK_URL, { text: 'x' });
    } finally {
      globalThis.fetch = original;
    }

    expect(cancelled).toBe(true);
  });

  it('counts an answer whose body cannot be let go as delivered', async () => {
    const response = new Response('ok', { status: 200 });
    // A body already being read cannot be cancelled: cancel() rejects.
    response.body?.getReader();

    await expect(
      new FetchWebhookPoster({ fetch: () => Promise.resolve(response) }).post('Slack', SLACK_URL, {}),
    ).resolves.toBeUndefined();
  });
});
