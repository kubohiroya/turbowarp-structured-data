export declare const STRUCTURED_DATA_MVP_DEFAULT = false;
export declare const NAMED_DATA_REGISTRY_MVP_DEFAULT = false;
export declare const NAMED_DATA_SCHEMA_REF_DEFAULT = false;
export declare const STRUCTURED_SCHEMA_DEFAULT = false;
export declare const STRUCTURED_DOCUMENT_SOURCE_DEFAULT = false;
export declare const STRUCTURED_DOCUMENT_TREE_DEFAULT = false;
export declare function isNamedDataSchemaRefEnabled(source?: {
    __TW_NAMED_DATA_FEATURE_FLAGS__?: {
        NAMED_DATA_SCHEMA_REF?: unknown;
    };
}): boolean;
export declare function isStructuredDataMvpEnabled(source?: {
    STRUCTURED_DATA_MVP?: unknown;
}): boolean;
export declare function isNamedDataRegistryMvpEnabled(source?: {
    NAMED_DATA_REGISTRY_MVP?: unknown;
}): boolean;
export declare function isStructuredSchemaEnabled(source?: {
    STRUCTURED_SCHEMA?: unknown;
}): boolean;
/** Read once by the extension constructor; pure source adapters remain explicit opt-in APIs. */
export declare function isStructuredDocumentSourceEnabled(source?: {
    STRUCTURED_DOCUMENT_SOURCE?: unknown;
}): boolean;
/** Read once by the extension constructor; the document tree copy block needs MVP and this flag. */
export declare function isStructuredDocumentTreeEnabled(source?: {
    STRUCTURED_DOCUMENT_TREE?: unknown;
}): boolean;
export declare const extensionConfig: {
    id: string;
    slug: string;
    name: string;
    description: string;
    author: string;
    license: string;
    docsURI: string;
    blockIconURI: string;
    unsandboxed: boolean;
};
