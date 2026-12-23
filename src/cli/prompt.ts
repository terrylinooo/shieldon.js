import { createInterface, type Interface } from 'node:readline';
import { Writable } from 'node:stream';

/** The streams a command runs with: the process's, or a test's. */
export interface CliIo {
  stdin: NodeJS.ReadableStream & { isTTY?: boolean };
  stdout: NodeJS.WritableStream;
  stderr: NodeJS.WritableStream;
}

/**
 * Reads the lines a command asks for, through one node:readline
 * interface over standard input, so that piped lines are never lost
 * between two questions. A secret is read without echo: on a terminal,
 * readline takes the keys itself (raw mode) and writes them to an output
 * that is muted while the secret is typed.
 *
 * @internal Not exported from the package root.
 */
export class Prompt {
  private readonly lines: string[] = [];

  private readonly waiting: ((line: string | null) => void)[] = [];

  private closed = false;

  private muted = false;

  private readonly readline: Interface;

  constructor(private readonly io: CliIo) {
    const output = new Writable({
      write: (chunk: Buffer | string, _encoding, done) => {
        if (!this.muted) {
          io.stdout.write(chunk);
        }

        done();
      },
    });

    this.readline = createInterface({ input: io.stdin, output, terminal: io.stdin.isTTY === true });
    this.readline.on('line', (line) => {
      const waiter = this.waiting.shift();

      if (waiter === undefined) {
        this.lines.push(line);
      } else {
        waiter(line);
      }
    });
    // Ctrl+C on a terminal in raw mode: give up, as the shell would.
    this.readline.on('SIGINT', () => {
      this.readline.close();
    });
    this.readline.on('close', () => {
      this.closed = true;

      for (const waiter of this.waiting.splice(0)) {
        waiter(null);
      }
    });
  }

  /** Whether standard input is a terminal someone types at. */
  get interactive(): boolean {
    return this.io.stdin.isTTY === true;
  }

  /** The next line of standard input, or null at its end. */
  line(): Promise<string | null> {
    const line = this.lines.shift();

    if (line !== undefined || this.closed) {
      return Promise.resolve(line ?? null);
    }

    return new Promise((resolve) => {
      this.waiting.push(resolve);
    });
  }

  /** Ask a question and read the answer; null at the end of input. */
  async ask(question: string): Promise<string | null> {
    this.io.stdout.write(`${question}: `);

    return this.line();
  }

  /** Ask for a secret and read it without echo; null at the end of input. */
  async secret(question: string): Promise<string | null> {
    this.io.stdout.write(`${question}: `);
    this.muted = true;

    try {
      return await this.line();
    } finally {
      this.muted = false;
      this.io.stdout.write('\n');
    }
  }

  close(): void {
    this.readline.close();
  }
}
