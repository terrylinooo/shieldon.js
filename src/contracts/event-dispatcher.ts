/**
 * Event dispatch, the counterpart of PHP's PSR-14 interfaces (the PSR
 * name `EventDispatcherInterface` is kept, so the `EventDispatcher` class
 * that implements it keeps the PHP class name).
 *
 * Listeners may do I/O (an alert is an HTTP request), so dispatch() is
 * asynchronous: it resolves with the event once every listener has run,
 * in order, each awaited before the next.
 */
export interface EventDispatcherInterface {
  dispatch<T extends object>(event: T): Promise<T>;
}

/** An event that can tell the dispatcher to call no further listeners (PSR-14 `StoppableEventInterface`). */
export interface StoppableEvent {
  isPropagationStopped(): boolean;
}
