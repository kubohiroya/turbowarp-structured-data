import type { FixedInputEditorOptions } from '@kubohiroya/turbowarp-extension-data-editor';
export declare function createFixedInputEditorDefinitions(translate?: (text: string) => string): readonly FixedInputEditorOptions[];
export declare const fixedInputEditorDefinitions: readonly FixedInputEditorOptions<null>[];
/** Registers the editors again for each project, until the returned owner dispose is called. */
export declare function registerFixedInputEditors(scratch: unknown, definitions: readonly FixedInputEditorOptions[], runtimeOverride?: unknown): () => void;
