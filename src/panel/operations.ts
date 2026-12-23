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
 * who may call it, how it tells its paths and what answers it.
 *
 * @internal Not exported from the package root.
 */
export interface Operation<Handler> {
  readonly operationId: string;
  readonly method: OperationMethod;
  /** The contract's path, under the panel's path ("/login", "/{page}"). */
  readonly path: string;
  readonly auth: OperationAuth;
  /**
   * Whether a path under the panel's (without its leading slash or any
   * trailing one: "login", "edge/ranges/aws", "" for the panel's own) is
   * this operation's.
   */
  readonly matches: (page: string) => boolean;
  readonly handler: Handler;
}

/** What the dispatcher found for a request. */
export type Dispatch<Handler> =
  | { found: Operation<Handler> }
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
  const matching = operations.filter((operation) => operation.matches(page));
  const found = matching.find((operation) => operation.method === wanted);

  if (found !== undefined) {
    return { found };
  }

  return matching.length === 0 ? null : { allow: [...new Set(matching.map((operation) => operation.method))] };
}

/**
 * The Allow header of a 405, for the methods a path has: HEAD beside GET.
 *
 * @internal Not exported from the package root.
 */
export function allowHeader(methods: readonly OperationMethod[]): string {
  return methods.flatMap((method) => (method === 'GET' ? ['GET', 'HEAD'] : [method])).join(', ');
}
