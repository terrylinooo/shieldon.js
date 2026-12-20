import type { IncomingMessage, ServerResponse } from 'node:http';
import { Shield, type ShieldonOptions } from './shield.js';

/** The `next` of connect and Express: call it to go on, or with an error to fail the request. */
export type NextFunction = (error?: unknown) => void;

/**
 * The firewall as connect / Express middleware (`(req, res, next)`):
 *
 * ```ts
 * app.use(shieldonMiddleware({ firewall, captcha, resolve }));
 * ```
 *
 * A request the firewall lets through goes on to `next()`; a blocked one
 * is answered with the challenge, rejection or queue page. The challenge
 * form's POST is answered here too, whether or not a body parser ran
 * before. A failure of the firewall or a store goes to `next(error)`, so
 * the app's error handler answers it. Put it first, before the routes
 * and the static files it should guard.
 *
 * @throws {InvalidArgumentError} when an option is malformed.
 */
export function shieldonMiddleware(
  options: ShieldonOptions,
): (req: IncomingMessage, res: ServerResponse, next: NextFunction) => void {
  const shield = new Shield(options);

  return (req, res, next) => {
    shield.handle(req, res).then(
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
