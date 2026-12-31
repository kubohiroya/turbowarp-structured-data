import type {JsonValue} from './core.js';

/**
 * How another extension passes structured data on without turning it into text. Values never change once they are
 * stored, since an update puts a new one in their place, so both sides can keep the same object.
 */
export const DATA_PORT = Symbol.for('@kubohiroya/turbowarp-structured-data/data/v1');
/** Offered by Named Values, which handles events. */
export const EVENTS_PORT = Symbol.for('@kubohiroya/turbowarp-named-values/events/v1');

/** The name under which the blocks read the event that the running script handles. */
export const EVENT_NAME = '@event';

export interface DataPort {
  /** The value of this sprite, clone or stage by this name. Undefined without one. It must not be changed. */
  read(target: object, name: string): JsonValue | undefined;
  /** Keeps the value under the name, as `parse JSON` does. The value must not be changed afterwards. */
  write(target: object, name: string, value: JsonValue): void;
}
export interface EventsPort {
  /** The event that this thread handles. Undefined outside a handler. */
  eventOf(thread: object): JsonValue | undefined;
}

type Holder = Record<symbol, unknown>;

/** Offers the port on the runtime; the returned function withdraws it. */
export function offerData(runtime: object | undefined, port: DataPort): () => void {
  if (!runtime) return () => {};
  const holder = runtime as Holder;
  holder[DATA_PORT] = Object.freeze(port);
  return () => {
    if (holder[DATA_PORT] === port) delete holder[DATA_PORT];
  };
}

/** Looked up at each use, as the other extension can be loaded later. */
export const eventOf = (runtime: object | undefined, thread: object): JsonValue | undefined =>
  (runtime as Record<symbol, EventsPort | undefined> | undefined)?.[EVENTS_PORT]?.eventOf(thread);
