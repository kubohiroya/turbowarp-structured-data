import settings from './extension-config.json' with {type: 'json'};

export const STRUCTURED_DATA_MVP_DEFAULT = false;
export const NAMED_DATA_REGISTRY_MVP_DEFAULT = false;
export const NAMED_DATA_SCHEMA_REF_DEFAULT = false;
export const STRUCTURED_SCHEMA_DEFAULT = false;
export const STRUCTURED_DOCUMENT_SOURCE_DEFAULT = false;
export const STRUCTURED_DOCUMENT_TREE_DEFAULT = false;

export function isNamedDataSchemaRefEnabled(
  source: {__TW_NAMED_DATA_FEATURE_FLAGS__?: {NAMED_DATA_SCHEMA_REF?: unknown}} =
    globalThis as {__TW_NAMED_DATA_FEATURE_FLAGS__?: {NAMED_DATA_SCHEMA_REF?: unknown}}
): boolean {
  const value = source.__TW_NAMED_DATA_FEATURE_FLAGS__?.NAMED_DATA_SCHEMA_REF;
  return value === undefined
    ? NAMED_DATA_SCHEMA_REF_DEFAULT
    : value === true || value === 'true';
}

export function isStructuredDataMvpEnabled(
  source: {STRUCTURED_DATA_MVP?: unknown} = globalThis as {STRUCTURED_DATA_MVP?: unknown}
): boolean {
  const value = source.STRUCTURED_DATA_MVP;
  return value === undefined ? STRUCTURED_DATA_MVP_DEFAULT : value === true || value === 'true';
}

export function isNamedDataRegistryMvpEnabled(
  source: {NAMED_DATA_REGISTRY_MVP?: unknown} = globalThis as {
    NAMED_DATA_REGISTRY_MVP?: unknown;
  }
): boolean {
  const value = source.NAMED_DATA_REGISTRY_MVP;
  return value === undefined ? NAMED_DATA_REGISTRY_MVP_DEFAULT : value === true || value === 'true';
}

export function isStructuredSchemaEnabled(
  source: {STRUCTURED_SCHEMA?: unknown} = globalThis as {STRUCTURED_SCHEMA?: unknown}
): boolean {
  const value = source.STRUCTURED_SCHEMA;
  return value === undefined ? STRUCTURED_SCHEMA_DEFAULT : value === true || value === 'true';
}

/** Read once by the extension constructor; pure source adapters remain explicit opt-in APIs. */
export function isStructuredDocumentSourceEnabled(
  source: {STRUCTURED_DOCUMENT_SOURCE?: unknown} = globalThis as {STRUCTURED_DOCUMENT_SOURCE?: unknown}
): boolean {
  const value = source.STRUCTURED_DOCUMENT_SOURCE;
  return value === undefined ? STRUCTURED_DOCUMENT_SOURCE_DEFAULT : value === true || value === 'true';
}

/** Read once by the extension constructor; the document tree copy block needs MVP and this flag. */
export function isStructuredDocumentTreeEnabled(
  source: {STRUCTURED_DOCUMENT_TREE?: unknown} = globalThis as {STRUCTURED_DOCUMENT_TREE?: unknown}
): boolean {
  const value = source.STRUCTURED_DOCUMENT_TREE;
  return value === undefined ? STRUCTURED_DOCUMENT_TREE_DEFAULT : value === true || value === 'true';
}

export const extensionConfig = settings;
