#!/usr/bin/env node
/**
 * The `shieldon` executable (package.json "bin"): `npx shieldon admin create`.
 *
 * @internal Not exported from the package root.
 */
import { main } from './main.js';

process.exitCode = await main(process.argv.slice(2), process);
