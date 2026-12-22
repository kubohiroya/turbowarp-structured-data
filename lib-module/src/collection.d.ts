import { type JsonValue, type PathSegment } from './core.js';
export declare function checkSize(root: JsonValue): void;
type Edit = {
    kind: 'append';
    value: JsonValue;
} | {
    kind: 'insert';
    index: unknown;
    value: JsonValue;
} | {
    kind: 'swap';
    a: unknown;
    b: unknown;
};
/** Return the original root for a valid identity swap, without issuing a revision. */
export declare function editArray(root: JsonValue, path: readonly PathSegment[], edit: Edit): JsonValue;
export {};
