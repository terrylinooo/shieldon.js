import type { FormPoster } from '../../src/contracts/form-poster.js';

/** Answers every post with a fixed reply and records what was posted. */
export class FakeFormPoster implements FormPoster {
  readonly posts: [string, Readonly<Record<string, string>>][] = [];

  constructor(public reply: Record<string, unknown> | null = { success: true }) {}

  post(url: string, fields: Readonly<Record<string, string>>): Promise<Record<string, unknown> | null> {
    this.posts.push([url, fields]);

    return Promise.resolve(this.reply);
  }
}
