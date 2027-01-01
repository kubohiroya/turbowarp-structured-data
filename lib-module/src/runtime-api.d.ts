import type { ExtensionHost } from '@kubohiroya/turbowarp-runtime-adapter/extension';
export type { ExtensionModuleMetadata, ScratchTranslate, TurboWarpExtension } from '@kubohiroya/turbowarp-runtime-adapter/extension';
export interface ScratchBlockUtility {
    thread: object;
    target: object;
    stackFrame: Record<string, unknown>;
    startBranch(branchNumber: number, isLoop: boolean): void;
}
export interface ScratchApi extends ExtensionHost<'LOOP'> {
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
