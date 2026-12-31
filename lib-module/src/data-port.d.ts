import type { JsonValue } from './core.js';
/**
 * How another extension passes structured data on without turning it into text. Values never change once they are
 * stored, since an update puts a new one in their place, so both sides can keep the same object.
 */
export declare const DATA_PORT: unique symbol;
/** Offered by Named Values, which handles events. */
export declare const EVENTS_PORT: unique symbol;
/** The name under which the blocks read the event that the running script handles. */
export declare const EVENT_NAME = "@event";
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
/** Offers the port on the runtime; the returned function withdraws it. */
export declare function offerData(runtime: object | undefined, port: DataPort): () => void;
/** Looked up at each use, as the other extension can be loaded later. */
export declare const eventOf: (runtime: object | undefined, thread: object) => JsonValue | undefined;
