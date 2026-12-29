import type {SchemaBundle} from '@kubohiroya/turbowarp-extension-data-editor/schema';
import document from '../schemas/block-editor-fixed-inputs.schema.json' with {type: 'json'};

const source = {repository: 'turbowarp-structured-data', path: 'schemas/block-editor-fixed-inputs.schema.json',
  symbol: '#/$defs/forEachAtPath/properties/MAX'};

/** The on-disk owner Schema is canonical; this is its single-field projection. */
export const fixedInputSchemaBundle: SchemaBundle = {
  identity: {ownerId: 'turbowarp-structured-data', contractId: 'forEachAtPath.MAX', revision: 'fixed-inputs-v2', variantId: 'default'},
  dialect: '2020-12',
  root: {retrievalUri: 'https://kubohiroya.github.io/turbowarp-structured-data/schemas/forEachAtPath-MAX.schema.json',
    document: document.$defs.forEachAtPath.properties.MAX, artifact: {role: 'canonical-schema', source}},
  resources: [],
  provenance: {canonicalSources: [source, {repository: 'turbowarp-structured-data', path: 'src/core.ts', symbol: 'iterationEntries'}],
    generatedFiles: [{repository: 'turbowarp-structured-data', path: 'docs/schemas/block-editor-fixed-inputs.schema.json'}], referenceSchemas: [], generationSources: [{repository: 'turbowarp-structured-data', path: 'scripts/generate-fixed-input-docs.mjs'}]}
};

const failureSource = {...source, symbol: '#/$defs/failureMode/properties/ON_ERROR'};

/** What a block does when it fails. Shared by every block that can fail. */
export const failureModeSchemaBundle: SchemaBundle = {
  ...fixedInputSchemaBundle,
  identity: {ownerId: 'turbowarp-structured-data', contractId: 'failureMode.ON_ERROR', revision: 'fixed-inputs-v1', variantId: 'default'},
  root: {retrievalUri: 'https://kubohiroya.github.io/turbowarp-structured-data/schemas/failureMode-ON_ERROR.schema.json',
    document: document.$defs.failureMode.properties.ON_ERROR, artifact: {role: 'canonical-schema', source: failureSource}},
  provenance: {...fixedInputSchemaBundle.provenance,
    canonicalSources: [failureSource, {repository: 'turbowarp-structured-data', path: 'src/failure-mode.ts', symbol: 'FAILURE_MODES'}]}
};
