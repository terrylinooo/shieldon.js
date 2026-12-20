import type { Visitor } from '../inspection/visitor.js';
import type { FormOptions } from './form-options.js';

/** The parsed request body of the challenge form: field names to values (a string, or an array or object for `a[]` names). */
export type CaptchaInput = Readonly<Record<string, unknown>>;

/**
 * A CAPTCHA a challenged visitor solves to prove they are a person.
 *
 * A driver renders its part of the challenge form and later checks what
 * the visitor sent back. Drivers keep no state between the two calls in
 * the process, so the form and the answer may be handled by different
 * processes or servers.
 *
 * Either call may return a promise: a driver that reads a store or asks
 * a provider (every `verify()` of the shipped drivers, the slider's
 * `form()`) is async; callers await both.
 */
export interface CaptchaInterface {
  /**
   * The form fields and scripts of the challenge, as an HTML fragment
   * placed inside a <form method="post">. Every value in it is escaped.
   */
  form(visitor: Visitor, options: FormOptions): string | Promise<string>;

  /**
   * Whether the posted form fields solve the challenge for this visitor.
   * Any error (a missing field, a provider that cannot be reached) is a
   * failure, never a pass.
   */
  verify(visitor: Visitor, input: CaptchaInput): boolean | Promise<boolean>;
}
