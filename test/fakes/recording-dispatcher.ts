import type { EventDispatcherInterface } from '../../src/contracts/event-dispatcher.js';

/** Keeps every event it is given, in order, and calls no listener. */
export class RecordingDispatcher implements EventDispatcherInterface {
  readonly events: object[] = [];

  dispatch<T extends object>(event: T): Promise<T> {
    this.events.push(event);

    return Promise.resolve(event);
  }
}
