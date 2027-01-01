import {moduleMetadata} from '@kubohiroya/turbowarp-runtime-adapter/extension';
import {extensionConfig} from './config.js';
import {StructuredDataExtension} from './extension.js';
import type {ExtensionModuleMetadata, ScratchApi} from './runtime-api.js';

export type {
  TurboWarpExtension,
  ScratchTranslate,
  ScratchBlockUtility,
  ScratchApi,
  ExtensionModuleMetadata
} from './runtime-api.js';

/** Static contract: importing this entry never creates or registers an extension. */
export const bundleModuleMetadata: ExtensionModuleMetadata = moduleMetadata(extensionConfig);

/** The caller supplies the member host and owns registration and lifetime. */
export function createExtension(scratch: ScratchApi): StructuredDataExtension {
  return new StructuredDataExtension(scratch);
}
export type {ObservationSink} from './observation.js';
