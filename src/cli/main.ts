import { parseArgs } from 'node:util';
import { VERSION } from '../firewall.js';
import { ADMIN_USAGE, AdminCommand } from './admin.js';
import { type CliIo, Prompt } from './prompt.js';

const USAGE = `Usage: shieldon <command> [options]

Commands:
  admin <task>     Manage the admin panel's accounts (shieldon admin --help)

Options:
  -h, --help       Show this help
  -v, --version    Show the version
`;

/**
 * The `shieldon` command line: resolves to the exit code.
 *
 * @internal Not exported from the package root.
 */
export async function main(argv: readonly string[], io: CliIo): Promise<number> {
  let parsed;

  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      strict: true,
      options: {
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', short: 'v', default: false },
        name: { type: 'string' },
        role: { type: 'string', default: 'owner' },
        'password-stdin': { type: 'boolean', default: false },
        sqlite: { type: 'string' },
        prefix: { type: 'string' },
        config: { type: 'string' },
      },
    });
  } catch (error) {
    io.stderr.write(`${(error as Error).message}\n\n${USAGE}`);

    return 1;
  }

  const { values, positionals } = parsed;
  const [command, task, username, ...extra] = positionals;

  if (values.version) {
    io.stdout.write(`shieldon ${VERSION}\n`);

    return 0;
  }

  if (command === 'admin' && values.help) {
    io.stdout.write(ADMIN_USAGE);

    return 0;
  }

  if (command === undefined || values.help) {
    (values.help ? io.stdout : io.stderr).write(USAGE);

    return values.help ? 0 : 1;
  }

  if (command !== 'admin') {
    io.stderr.write(`Unknown command "${command}".\n\n${USAGE}`);

    return 1;
  }

  if (extra.length > 0) {
    io.stderr.write(`Unexpected argument "${extra.join(' ')}".\n\n${ADMIN_USAGE}`);

    return 1;
  }

  const prompt = new Prompt(io);

  try {
    return await new AdminCommand(
      {
        task,
        username,
        name: values.name,
        role: values.role,
        passwordStdin: values['password-stdin'],
        sqlite: values.sqlite,
        prefix: values.prefix,
        config: values.config,
      },
      prompt,
      {
        info: (message) => io.stdout.write(`${message}\n`),
        error: (message) => io.stderr.write(`${message}\n`),
      },
    ).run();
  } finally {
    prompt.close();
  }
}
