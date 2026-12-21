# Known limitations

[All documentation](README.md)

What Shieldon for JavaScript does not do, or does with a trade-off you should know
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
- **DNS lookups wait on the resolver.** The trusted crawler and rDNS
  rules wait for an answer (up to `SystemResolver`'s `timeout`, 2 seconds
  by default, per try) before the request goes on. The lookup budgets and
  `CachedResolver` bound them; keep the timeout short, or run a local
  caching resolver.
- **No admin panel, REST API or MCP server.** Those are part of the
  Laravel integration of the PHP package, which is not ported. The
  actions, settings, order check and components they use are: see
  [Configuration](configuration.md) and
  [Rule components](rule-components.md).
- **Components** cannot read the query string or the body (a `Visitor`
  holds neither).
- **The pages are built in.** The middleware's pages are plain HTML with
  translatable texts. For pages of your own, call the `Firewall` directly
  and answer the verdict yourself; see
  [The middleware](middleware.md#answering-the-verdict-yourself).
- **Shieldon never changes the server's own firewall.** Node.js must not
  run as root, so nftables and iptables are left alone by design. To drop
  banned clients before Node.js runs, use the
  [edge firewalls](edge-firewalls.md), or [fail2ban](fail2ban.md) on a
  single server reached directly.

## See also

- [PORTING.md](../../PORTING.md): every intentional difference from PHP.
- [CHANGELOG.md](../../CHANGELOG.md).
