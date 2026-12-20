import type { IncomingMessage, ServerResponse } from 'node:http';
import { Shield, type ShieldonOptions } from './shield.js';

/** A Node `http` request listener, as `http.createServer()` takes one. */
export type RequestListener = (req: IncomingMessage, res: ServerResponse) => unknown;

/** What to do when the firewall or a store fails; the request was not answered yet. */
export type ShieldonErrorHandler = (error: unknown, req: IncomingMessage, res: ServerResponse) => unknown;

/** The options of shieldonHandler(): the middleware's, and what to do on a failure. */
export interface ShieldonHandlerOptions extends ShieldonOptions {
  /**
   * Called when the firewall or a store fails. By default the request is
   * answered with a bare 500 and the error's name and message (Shieldon's
   * own messages never hold a secret) go to standard error. If `onError`
   * itself throws or rejects, the default answer is given instead, with its error.
   */
  onError?: ShieldonErrorHandler;
}

/** The default failure answer: 500, and a line on standard error. */
function serverError(error: unknown, _req: IncomingMessage, res: ServerResponse): void {
  const described =
    error instanceof Error ? `${error.name}: ${error.message}` : 'a value that is not an Error was thrown';

  process.stderr.write(`Shieldon could not inspect a request: ${described}\n`);

  if (!res.headersSent) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, private');
  }

  res.end('Internal Server Error');
}

/**
 * Puts the firewall in front of a Node `http` request listener:
 *
 * ```ts
 * http.createServer(shieldonHandler({ firewall, captcha, resolve }, (req, res) => { ... }));
 * ```
 *
 * A request the firewall lets through goes to `listener`; a blocked one is
 * answered with the challenge, rejection or queue page, and never reaches
 * it. The challenge form's POST is answered here too.
 *
 * A listener that throws or rejects is not caught: it fails as it would
 * without the firewall in front of it.
 *
 * @throws {InvalidArgumentError} when an option is malformed.
 */
export function shieldonHandler(
  options: ShieldonHandlerOptions,
  listener: RequestListener,
): (req: IncomingMessage, res: ServerResponse) => void {
  const shield = new Shield(options);
  const onError = options.onError ?? serverError;

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    let answered: boolean;

    try {
      answered = await shield.handle(req, res);
    } catch (error) {
      try {
        await onError(error, req, res);
      } catch (failure) {
        serverError(failure, req, res);
      }

      return;
    }

    if (!answered) {
      await listener(req, res);
    }
  };

  return (req, res) => {
    void handle(req, res);
  };
}
