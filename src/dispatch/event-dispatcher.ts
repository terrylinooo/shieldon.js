import type { EventDispatcherInterface, StoppableEvent } from '../contracts/event-dispatcher.js';

/** A class whose instances (and its subclasses' instances) are events. */
export type EventClass<T extends object = object> = abstract new (...args: never[]) => T;

/** Hears an event; may be async, and is awaited before the next listener runs. */
export type Listener<T extends object = object> = (event: T) => unknown;

/** The listeners of one event class. */
export type ListenerEntry = readonly [EventClass, readonly Listener[]];

/** Listeners per event class: a `Map`, or a list of `[EventClass, listeners]` entries (build them with {@link listen}). */
export type ListenerMap = Iterable<ListenerEntry>;

/** One entry of a {@link ListenerMap}, typed by its event class. */
export function listen<T extends object>(eventClass: EventClass<T>, ...listeners: Listener<T>[]): ListenerEntry {
  // A Listener<T> is only ever called with an instance of eventClass.
  return [eventClass, listeners as unknown as readonly Listener[]];
}

function isStoppable(event: object): event is StoppableEvent {
  return typeof (event as Partial<StoppableEvent>).isPropagationStopped === 'function';
}

/**
 * A minimal event dispatcher for setups without a framework: give it the
 * listeners per event class, pass it to Firewall and the actions. Give it
 * several maps (the alerts' and your own) and it hears them all.
 *
 * A listener registered for a class hears its subclasses too. The listeners
 * of one class run in the order of the maps, and the classes in the order
 * they first appear: with `[[A, a1]], [[B, b1]], [[A, a2]]`, an event that is
 * both an A and a B reaches a1, a2, then b1. What a listener throws rejects
 * the dispatch.
 */
export class EventDispatcher implements EventDispatcherInterface {
  private readonly listeners: ReadonlyMap<EventClass, readonly Listener[]>;

  constructor(...maps: ListenerMap[]) {
    const listeners = new Map<EventClass, Listener[]>();

    for (const map of maps) {
      for (const [eventClass, callables] of map) {
        listeners.set(eventClass, [...(listeners.get(eventClass) ?? []), ...callables]);
      }
    }

    this.listeners = listeners;
  }

  async dispatch<T extends object>(event: T): Promise<T> {
    for (const [eventClass, listeners] of this.listeners) {
      if (!(event instanceof eventClass)) {
        continue;
      }

      for (const listener of listeners) {
        if (isStoppable(event) && event.isPropagationStopped()) {
          return event;
        }

        await listener(event);
      }
    }

    return event;
  }
}
