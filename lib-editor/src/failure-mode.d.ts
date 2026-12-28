/** The argument every block that can fail carries. Projects save it, so the name and values are fixed. */
export declare const FAILURE_ARGUMENT = "ON_ERROR";
export declare const FAILURE_MENU = "failureMode";
export declare const FAILURE_MODES: readonly ["continue", "stop"];
export type FailureMode = (typeof FAILURE_MODES)[number];
export declare const failureModeText: Readonly<Record<FailureMode, string>>;
/** Japanese by English text. Chosen by the extension, which registers no shared messages. */
export declare const failureJapanese: Readonly<Record<string, string>>;
/** `last structured data error` reports failures and cannot fail itself. */
export declare const canFail: (opcode: string) => boolean;
/**
 * These blocks open the source editor, which writes text inputs only, and a block has one editor.
 * Their setting is chosen on the block itself.
 */
export declare const SOURCE_EDITOR_OPCODES: ReadonlySet<string>;
/** Blocks saved before the setting existed have no value, and continue. */
export declare const failureModeOf: (value: unknown) => FailureMode;
export interface Failure {
    code: string;
    message: string;
    /** The code and reason, then the data name and path when known. Returned by `last structured data error`. */
    text: string;
}
export declare function describeFailure(error: unknown, args: Readonly<Record<string, unknown>>): Failure;
/**
 * Gives blocks saved before the setting existed the value the palette would, because an editor form
 * opens only when the block and the VM hold the same fields. Each sprite is checked once.
 */
export declare function addMissingFailureModes(targets: readonly object[], opcodes: ReadonlySet<string>, checked: WeakSet<object>): void;
interface BlocklyField {
    getValue(): string;
    setVisible(visible: boolean): void;
}
interface BlocklyBlock {
    getField(name: string): BlocklyField | null;
    render?: (...args: unknown[]) => unknown;
}
export interface BlocklyLike {
    Extensions?: {
        ALL_?: Record<string, unknown>;
        register?(name: string, init: (this: BlocklyBlock) => void): void;
    };
}
export declare const HIDE_DEFAULT_EXTENSION: string;
/**
 * Keeps the setting off a block while it has its default, since the block's form edits it, and shows
 * it once it says "stop". Returns false when this Blockly cannot do that; the setting then stays visible.
 */
export declare function registerHideDefault(blockly: BlocklyLike | undefined): boolean;
export {};
