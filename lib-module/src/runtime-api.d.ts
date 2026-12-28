export interface TurboWarpExtension {
    getInfo(): Record<string, unknown>;
}
export interface ScratchTranslate {
    /** The language the editor shows, when the host tells it. */
    readonly language?: string;
    (text: string): string;
    (message: {
        default: string;
        description?: string;
    }, placeholders?: Record<string, string | number>): string;
}
export interface ScratchBlockUtility {
    thread: object;
    target: object;
    stackFrame: Record<string, unknown>;
    startBranch(branchNumber: number, isLoop: boolean): void;
}
export interface ScratchApi {
    extensions: {
        unsandboxed: boolean;
        register(extension: TurboWarpExtension): void;
    };
    BlockType: Record<'COMMAND' | 'REPORTER' | 'BOOLEAN' | 'HAT' | 'LOOP', string>;
    ArgumentType: Record<'STRING' | 'NUMBER' | 'BOOLEAN', string>;
    Cast: {
        toString(value: unknown): string;
        toNumber(value: unknown): number;
        toBoolean(value: unknown): boolean;
    };
    translate: ScratchTranslate;
    vm?: {
        runtime?: {
            on(event: string, listener: () => void): void;
            off?(event: string, listener: () => void): void;
            targets?: readonly object[];
            sequencer?: {
                retireThread(thread: object): void;
            };
            /** Shows a value beside a block of the sprite being edited. */
            visualReport?(target: object, blockId: string, value: unknown): void;
        };
        extensionManager?: {
            refreshBlocks?(extensionId: string): Promise<unknown>;
        };
    };
    gui?: {
        getBlockly?(): Promise<unknown>;
        blockEditors?: {
            apiVersion?: number;
            registerFixedInputEditor?: unknown;
        };
    };
}
export interface ExtensionModuleMetadata {
    readonly formatVersion: 1;
    readonly id: string;
    readonly unsandboxed: 'required' | 'optional' | 'not-needed';
}
