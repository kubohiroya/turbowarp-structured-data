import {parseFixedNumberInput, registerFixedInputDefinitions} from '@kubohiroya/turbowarp-extension-data-editor';
import type {FixedInputBinding, FixedInputEditorOptions} from '@kubohiroya/turbowarp-extension-data-editor';
import {extensionConfig} from './config.js';
import definitions from './block-definitions.json' with {type: 'json'};
import {
  FAILURE_ARGUMENT, FAILURE_MODES, SOURCE_EDITOR_OPCODES, canFail, failureModeText, type FailureMode
} from './failure-mode.js';
import {failureModeSchemaBundle, fixedInputSchemaBundle} from './fixed-input-schema.js';


const maximumBinding: FixedInputBinding = {argument: 'MAX', schemaBundle: fixedInputSchemaBundle,
  control: {kind: 'number', label: 'MAX'},
  read(value) {
    if (typeof value !== 'string' && typeof value !== 'number') throw new TypeError('Expected a literal maximum.');
    if (typeof value === 'string' && value.trim() === '') throw new TypeError('Blank maximum stays readonly.');
    // Existing nonempty finite Number aliases may project; no-op saving retains the exact raw token.
    const number = Number(value);
    if (!Number.isFinite(number)) throw new TypeError('Maximum must be finite.');
    return number;
  },
  encode(value) {
    const parsed = parseFixedNumberInput(value);
    if (parsed.kind !== 'valid') throw new TypeError('Expected a finite numeric token.');
    return parsed.token;
  },
  validateCandidate(value) {
    const parsed = parseFixedNumberInput(value);
    return parsed.kind === 'valid' && Number.isSafeInteger(parsed.value) && parsed.value >= 1 ? []
      : [{path: '/inputs/MAX', message: 'Maximum must be an integer of 1 or more.'}];
  }
};

/** Labels follow the editor's language; the saved values do not. */
const failureModeBinding = (translate: (text: string) => string): FixedInputBinding => ({
  argument: FAILURE_ARGUMENT, schemaBundle: failureModeSchemaBundle,
  control: {kind: 'enum', label: translate('When it fails'),
    choices: FAILURE_MODES.map(value => ({value, label: translate(failureModeText[value])}))},
  read(value) {
    if (typeof value !== 'string') throw new TypeError('Expected a failure mode.');
    return value;
  },
  encode(value) {
    if (!isFailureMode(value)) throw new TypeError('Unsupported failure mode.');
    return value;
  },
  validateCandidate: value => isFailureMode(value) ? []
    : [{path: `/inputs/${FAILURE_ARGUMENT}`, message: 'Unsupported failure mode.'}]
});

const isFailureMode = (value: unknown): value is FailureMode => (FAILURE_MODES as readonly unknown[]).includes(value);

const validationContext = () => ({consumerId: extensionConfig.id, nowMs: Date.now(), settings: null});

export function createFixedInputEditorDefinitions(
  translate: (text: string) => string = text => text
): readonly FixedInputEditorOptions[] {
  const failureMode = failureModeBinding(translate);
  return [{
    apiVersion: 1, extensionId: extensionConfig.id, editorId: 'forEachAtPath-fixed-inputs',
    opcodes: [`${extensionConfig.id}_forEachAtPath`],
    contractId: 'turbowarp-structured-data:forEachAtPath.MAX', contractRevision: 'fixed-inputs-v3',
    bindings: [maximumBinding, failureMode], validationContext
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
