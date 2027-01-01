import { type EditorLifetime, type InputEditors } from '@kubohiroya/turbowarp-runtime-adapter/block-editor';
import type { FixedInputEditorOptions } from '@kubohiroya/turbowarp-extension-data-editor';
export declare function createFixedInputEditorDefinitions(translate?: (text: string) => string): readonly FixedInputEditorOptions[];
export declare const fixedInputEditorDefinitions: readonly FixedInputEditorOptions<null>[];
/** Register metadata only; the GUI startup capability owns editor activation. */
export declare const registerFixedInputEditors: (scratch: unknown, definitions: readonly FixedInputEditorOptions[], runtime?: EditorLifetime) => InputEditors;
