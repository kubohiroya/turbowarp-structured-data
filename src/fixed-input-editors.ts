import {fixedChoiceBinding, fixedNumberBinding, registerFixedInputDefinitions} from '@kubohiroya/turbowarp-extension-data-editor';
import type {FixedInputBinding, FixedInputEditorOptions} from '@kubohiroya/turbowarp-extension-data-editor';
import {extensionConfig} from './config.js';
import definitions from './block-definitions.json' with {type: 'json'};
import {
  FAILURE_ARGUMENT, FAILURE_MODES, SOURCE_EDITOR_OPCODES, canFail, failureModeText
} from './failure-mode.js';
import {failureModeSchemaBundle, fixedInputSchemaBundle} from './fixed-input-schema.js';

/** Labels follow the editor's language; the saved values do not. */
const maximumBinding = (translate: (text: string) => string): FixedInputBinding => fixedNumberBinding({
  argument: 'MAX', schemaBundle: fixedInputSchemaBundle, label: translate('Maximum number of repeats'),
  validate: value => Number.isSafeInteger(Number(value)) && Number(value) >= 1
});

const failureModeBinding = (translate: (text: string) => string): FixedInputBinding => fixedChoiceBinding({
  argument: FAILURE_ARGUMENT, schemaBundle: failureModeSchemaBundle, label: translate('When it fails'),
  choices: FAILURE_MODES.map(value => ({value, label: translate(failureModeText[value])}))
});

const validationContext = () => ({consumerId: extensionConfig.id, nowMs: Date.now(), settings: null});

export function createFixedInputEditorDefinitions(
  translate: (text: string) => string = text => text
): readonly FixedInputEditorOptions[] {
  const failureMode = failureModeBinding(translate);
  return [{
    apiVersion: 1, extensionId: extensionConfig.id, editorId: 'forEachAtPath-fixed-inputs',
    opcodes: [`${extensionConfig.id}_forEachAtPath`],
    contractId: 'turbowarp-structured-data:forEachAtPath.MAX', contractRevision: 'fixed-inputs-v3',
    bindings: [maximumBinding(translate), failureMode], validationContext
  }, {
    apiVersion: 1, extensionId: extensionConfig.id, editorId: 'failure-mode-fixed-inputs',
    // One editor per block: the loop has its own above, and the source editor owns the others.
    opcodes: definitions.blocks.map(({opcode}) => opcode)
      .filter(opcode => canFail(opcode) && opcode !== 'forEachAtPath' && !SOURCE_EDITOR_OPCODES.has(opcode))
      .map(opcode => `${extensionConfig.id}_${opcode}`),
    contractId: 'turbowarp-structured-data:failureMode', contractRevision: 'fixed-inputs-v1',
    bindings: [failureMode], validationContext
  }];
}

export const fixedInputEditorDefinitions = createFixedInputEditorDefinitions();

/** Registers the editors again for each project, until the returned owner dispose is called. */
export function registerFixedInputEditors(
  scratch: unknown, definitions: readonly FixedInputEditorOptions[], runtimeOverride?: unknown
): () => void {
  const runtime = runtimeOverride ?? (scratch as {vm?: {runtime?: unknown}} | undefined)?.vm?.runtime;
  return (definitions.length ? registerFixedInputDefinitions(scratch, runtime, definitions) : undefined) ?? (() => {});
}
