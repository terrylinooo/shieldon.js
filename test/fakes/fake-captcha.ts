import type { CaptchaInput, CaptchaInterface } from '../../src/captcha/captcha-interface.js';

/** Passes the answer "human" and records how often it was asked. */
export class FakeCaptcha implements CaptchaInterface {
  verified = 0;

  form(): string {
    return '<input name="answer" aria-label="Answer">';
  }

  verify(_visitor: unknown, input: CaptchaInput): boolean {
    this.verified++;

    return input['answer'] === 'human';
  }
}
