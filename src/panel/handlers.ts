import type { IncomingMessage, ServerResponse } from 'node:http';
import type { NextFunction } from '../middleware/connect.js';
import type { RequestListener, ShieldonErrorHandler } from '../middleware/node-handler.js';
import { Panel, type PanelOptions } from './panel.js';

/** The options of shieldonPanelHandler(): the panel's, and what to do on a failure. */
export interface PanelHandlerOptions extends PanelOptions {
  /**
   * Called when a store fails. By default the request is answered with a
   * bare 500 and the error's name and message go to standard error.
   */
  onError?: ShieldonErrorHandler;
}

/** The default failure answer: 500, and a line on standard error. */
function serverError(error: unknown, _req: IncomingMessage, res: ServerResponse): void {
  const described =
    error instanceof Error ? `${error.name}: ${error.message}` : 'a value that is not an Error was thrown';

  process.stderr.write(`The Shieldon panel could not answer a request: ${described}\n`);

  if (!res.headersSent) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, private');
  }

  res.end('Internal Server Error');
}

/** A 404 for a request outside the panel, when no listener takes it. */
function notFound(_req: IncomingMessage, res: ServerResponse): void {
  res.statusCode = 404;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end('Not Found');
}

/**
 * The admin panel as a Node `http` request listener:
 *
 * ```ts
 * http.createServer(shieldonPanelHandler({ secretKey, accounts }, app));
 * ```
 *
 * Requests under the panel's path ("/shieldon") are the panel's; any
 * other goes to `listener`, or gets 404 without one.
 *
 * @throws {InvalidArgumentError} when an option is malformed.
 * @throws {RuntimeError} when the frontend's built files are missing.
 */
export function shieldonPanelHandler(
  options: PanelHandlerOptions,
  listener: RequestListener = notFound,
): (req: IncomingMessage, res: ServerResponse) => void {
  const panel = new Panel(options);
  const onError = options.onError ?? serverError;

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    let answered: boolean;

    try {
      answered = await panel.handle(req, res);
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

/**
 * The admin panel as connect / Express middleware:
 *
 * ```ts
 * app.use(shieldonPanelMiddleware({ secretKey, accounts }));
 * ```
 *
 * It answers every request under the panel's path and passes the others
 * on to `next()`; a failure of a store goes to `next(error)`. It reads
 * the full URL (`req.originalUrl`), so it may be mounted under the panel's
 * path too: `app.use('/shieldon', shieldonPanelMiddleware(options))`.
 *
 * @throws {InvalidArgumentError} when an option is malformed.
 * @throws {RuntimeError} when the frontend's built files are missing.
 */
export function shieldonPanelMiddleware(
  options: PanelOptions,
): (req: IncomingMessage, res: ServerResponse, next: NextFunction) => void {
  const panel = new Panel(options);

  return (req, res, next) => {
    panel.handle(req, res).then(
      (answered) => {
        if (!answered) {
          next();
        }
      },
      (error: unknown) => {
        next(error);
      },
    );
  };
}
