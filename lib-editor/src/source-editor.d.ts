import type { SchemaBundle, SchemaDocument, SourceBinding, SourceEditorOptions } from '@kubohiroya/turbowarp-extension-data-editor/schema';
export declare function canonicalBundle(ownerId: string, contractId: string, document: SchemaDocument, ownerSource: {
    path: string;
    symbol: string;
}): SchemaBundle;
export declare function sourceBinding(argument: string, bundle: SchemaBundle, read: (source: string) => unknown, check?: (source: string) => unknown, format?: 'json' | 'yaml', uiSchema?: SourceBinding['variants'][number]['uiSchema']): SourceBinding;
/** Registers the editors again for each project, until the returned owner dispose is called. */
export declare function registerSourceEditors(scratch: unknown, definitions: readonly SourceEditorOptions[]): () => void;
