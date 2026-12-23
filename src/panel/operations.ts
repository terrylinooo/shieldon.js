import type { RouteLimit } from './throttle.js';

/**
 * Who may call an operation, as the contract's `x-shieldon-auth` says:
 * anyone, someone signed in even before the second factor their role
 * requires is set up, or someone signed in and set up.
 */
export type OperationAuth = 'guest' | 'setup' | 'signed_in';

/** The methods of the contract's operations. */
export type OperationMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/**
 * One operation of the panel's contract (contracts/panel/openapi.json),
 * as the panel routes it: the contract's method, path and operationId,
 * who may call it (`x-shieldon-auth`), the permissions it needs
 * (`x-shieldon-permission`), whether it needs sudo mode
 * (`x-shieldon-sudo`) and its rate limit (`x-shieldon-throttle`), how it
 * tells its paths and what answers it. Panel.handle() checks them all,
 * in one order, before the handler runs.
 *
 * @internal Not exported from the package root.
 */
export interface Operation<Handler> {
  readonly operationId: string;
  readonly method: OperationMethod;
  /** The contract's path, under the panel's path ("/login", "/{page}"). */
  readonly path: string;
  readonly auth: OperationAuth;
  /** The permissions it needs, all of them; empty for none. */
  readonly permissions: readonly string[];
  /** Whether it needs the password or a code given within the last 15 minutes. */
  readonly sudo: boolean;
  /** Its rate limit; null for none. */
  readonly throttle: RouteLimit | null;
  /**
   * The parameters of a path under the panel's (without its leading slash
   * or any trailing one: "login", "edge/ranges/aws", "" for the panel's
   * own), by the names of the contract's path (`{page}`), when the path is
   * this operation's; null when it is not.
   */
  readonly match: (page: string) => PathParams | null;
  readonly handler: Handler;
}

/** The parameters of an operation's path by name (`/api/rules/{ip}`: `ip`), URL-decoded. */
export type PathParams = Readonly<Record<string, string>>;

const PARAMETER = /\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

/**
 * The matcher of a contract path (Operation.match): its literal parts as
 * they are; each `{name}` one segment (no slash), or what `where` gives
 * for it, as Laravel's `->where()` (a pattern without anchors). A
 * parameter is URL-decoded; a path whose parameter does not decode is no
 * match.
 *
 * @internal Not exported from the package root.
 */
export function pathMatcher(
  path: string,
  where: Readonly<Record<string, string>> = {},
): (page: string) => PathParams | null {
  const page = path.slice(1);
  const names: string[] = [];
  let source = '';
  let last = 0;

  for (const found of page.matchAll(PARAMETER)) {
    const [whole, name = ''] = found;
    names.push(name);
    source += `${escape(page.slice(last, found.index))}(?<${name}>${where[name] ?? '[^/]+'})`;
    last = found.index + whole.length;
  }

  const pattern = new RegExp(`^${source}${escape(page.slice(last))}$`);

  return (candidate) => {
    const found = pattern.exec(candidate);

    if (found === null) {
      return null;
    }

    const groups = found.groups ?? {};

    try {
      return Object.fromEntries(names.map((name) => [name, decodeURIComponent(groups[name] ?? '')]));
    } catch {
      return null;
    }
  };
}

function escape(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** An operation's row as the contract gives it, with `where` for its path's parameters. */
export interface OperationSpec {
  readonly operationId: string;
  readonly method: OperationMethod;
  readonly path: string;
  readonly auth: OperationAuth;
  readonly permissions?: readonly string[];
  readonly sudo?: boolean;
  readonly throttle?: RouteLimit | null;
  /** Patterns, without anchors, of the path's parameters narrower than one segment (Laravel's `->where()`). */
  readonly where?: Readonly<Record<string, string>>;
}

/**
 * One row of the operations table: the contract's fields (no permission,
 * no sudo mode and no rate limit unless given) and the handler.
 *
 * @internal Not exported from the package root.
 */
export function operation<Handler>(spec: OperationSpec, handler: Handler): Operation<Handler> {
  return {
    operationId: spec.operationId,
    method: spec.method,
    path: spec.path,
    auth: spec.auth,
    permissions: spec.permissions ?? [],
    sudo: spec.sudo ?? false,
    throttle: spec.throttle ?? null,
    match: pathMatcher(spec.path, spec.where),
    handler,
  };
}

/** What the dispatcher found for a request. */
export type Dispatch<Handler> =
  | { found: Operation<Handler>; params: PathParams }
  /** The path is an operation's, the method none's: the methods it has, for Allow. */
  | { allow: OperationMethod[] }
  | null;

/**
 * The operation of the table that answers `method` on `page`: the first
 * that matches, so a catch-all goes last, as the contract asks of
 * getShellPage. HEAD is answered as GET is.
 *
 * @internal Not exported from the package root.
 */
export function dispatch<Handler>(
  operations: readonly Operation<Handler>[],
  method: string,
  page: string,
): Dispatch<Handler> {
  const wanted = method === 'HEAD' ? 'GET' : method;
  const allow = new Set<OperationMethod>();

  for (const operation of operations) {
    const params = operation.match(page);

    if (params !== null) {
      if (operation.method === wanted) {
        return { found: operation, params };
      }

      allow.add(operation.method);
    }
  }

  return allow.size === 0 ? null : { allow: [...allow] };
}

/**
 * The Allow header of a 405, for the methods a path has: HEAD beside GET.
 *
 * @internal Not exported from the package root.
 */
export function allowHeader(methods: readonly OperationMethod[]): string {
  return methods.flatMap((method) => (method === 'GET' ? ['GET', 'HEAD'] : [method])).join(', ');
}
