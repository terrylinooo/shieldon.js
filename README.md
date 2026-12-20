# shieldon

**Work in progress.** A TypeScript port of
[Shieldon](https://github.com/terrylinooo/shieldon) 3.x Core, the web
application firewall for PHP, to Node.js.

- ESM only, Node.js 22.13 or later, written in strict TypeScript.
- No runtime dependencies: only `node:` builtins.
- I/O (DNS, HTTP, storage, cache) is asynchronous and sits behind small
  interfaces you can replace.

The port follows the PHP code as the source of truth. Progress, conventions
and every intentional difference from PHP are tracked in
[PORTING.md](PORTING.md). Nothing is ready to use yet.

## Development

```sh
npm ci
sh scripts/check.sh   # format, lint, type check, architecture, tests (100 % coverage), build
```

## License

MIT, see [LICENSE](LICENSE).
