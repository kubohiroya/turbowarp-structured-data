import {registerBlockEditors} from '@kubohiroya/turbowarp-extension-data-editor';
import type {SchemaBundle, SchemaDocument, SchemaJsonValue, SourceBinding, SourceEditorOptions} from '@kubohiroya/turbowarp-extension-data-editor/schema';

export function canonicalBundle(ownerId: string, contractId: string, document: SchemaDocument, ownerSource: {path: string; symbol: string}): SchemaBundle {
  const path = `schemas/${contractId}.schema.json`;
  const source = {repository: ownerId, path};
  return {
    identity: {ownerId, contractId, revision: 'source-forms-v1', variantId: 'default'},
    dialect: '2020-12',
    root: {retrievalUri: `https://kubohiroya.github.io/${ownerId}/schemas/${contractId}.schema.json`, document,
      artifact: {role: 'canonical-schema', source}},
    resources: [], provenance: {canonicalSources: [source, {repository: ownerId, ...ownerSource}], generatedFiles: [], referenceSchemas: [], generationSources: []}
  };
}

export function sourceBinding(argument: string, bundle: SchemaBundle,
  read: (source: string) => unknown, check: (source: string) => unknown = read,
  format: 'json' | 'yaml' = 'json', uiSchema?: SourceBinding['variants'][number]['uiSchema']): SourceBinding {
  return {
    argument,
    variants: [{variantId: 'default', format, schemaBundle: bundle, ...(uiSchema ? {uiSchema} : {})}],
    decode(source) {return {source, format, variantId: 'default', data: read(source) as SchemaJsonValue};},
    validateSource(source, context) {
      try {read(source);}
      catch {return {source, result: {kind: 'invalid', diagnostics: [{code: 'source-decode-invalid'}]}};}
      try {
        const descriptors = Object.getOwnPropertyDescriptors(context);
        if (typeof descriptors.consumerId?.value !== 'string' ||
            typeof descriptors.nowMs?.value !== 'number' || !Number.isFinite(descriptors.nowMs.value) ||
            !descriptors.settings || !('value' in descriptors.settings)) {
          return {source, result: {kind: 'execution-error', diagnostics: [{code: 'owner-context-invalid'}]}};
        }
      } catch {return {source, result: {kind: 'execution-error', diagnostics: [{code: 'owner-context-invalid'}]}};}
      // The GUI checks Schema constraints; the owner checks the exact source without compiling.
      try {check(source);}
      catch {return {source, result: {kind: 'invalid', diagnostics: [{code: 'source-owner-invalid'}]}};}
      return {source, result: {kind: 'valid', diagnostics: []}};
    }
  };
}

/** Registers the editors again for each project, until the returned owner dispose is called. */
export function registerSourceEditors(scratch: unknown, definitions: readonly SourceEditorOptions[]): () => void {
  const runtime = (scratch as {vm?: {runtime?: unknown}}).vm?.runtime;
  return (definitions.length ? registerBlockEditors(scratch, runtime, {sourceEditors: () => definitions}) : undefined)
    ?.dispose ?? (() => {});
}
