# Known limitations

[All documentation](README.md)

What this package does not do, or does with a trade-off you should know
about before you rely on it.

- **Bans are per address, counts per network.** Temporary bans and
  escalation are per IP address, while the filters count IPv6 clients per
  `/64` (`ipv6Prefix`). A client rotating addresses inside its `/64` trips
  the filters again at once, since the count is shared, but each new
  address gets its own ban.
- **The firewall fails closed.** If a store is down, requests through the
  middleware fail (500, or `next(error)`) instead of going through
  unchecked.
- **`node:sqlite` is synchronous.** While a statement waits for another
  process's lock, the whole event loop waits with it; see
  [Storage](storage.md). Use MySQL or PostgreSQL for several processes.
- **No admin panel, REST API or MCP server.** Those are part of the
  Laravel integration of the PHP package, which is not ported. The
  actions and settings they use are: see
  [Run-time settings and actions](settings-and-actions.md).
- **The pages are built in.** The middleware's pages are plain HTML with
  translatable texts. For pages of your own, call the `Firewall` directly
  (`firewall.inspect(visitors.fromRequest(...))`) and answer the verdict
  yourself, as [Without a framework](without-a-framework.md) describes.
- **Shieldon never changes the server's own firewall.** To drop banned
  clients before Node runs, use the
  [edge firewalls](without-a-framework.md#edge-firewall).

## See also

- [PORTING.md](../PORTING.md): every intentional difference from PHP.
