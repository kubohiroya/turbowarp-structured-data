import {parseFixedNumberInput} from '@kubohiroya/turbowarp-extension-data-editor';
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
    return parsed.kind === 'valid' && Number.isInteger(parsed.value) && parsed.value >= 1 && parsed.value <= 1000 ? []
      : [{path: '/inputs/MAX', message: 'Maximum must be an integer from 1 to 1000.'}];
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
    contractId: 'turbowarp-structured-data:forEachAtPath.MAX', contractRevision: 'fixed-inputs-v2',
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

interface RuntimeLifetime {
  on?: (event: string, listener: () => void) => void;
  off?: (event: string, listener: () => void) => void;
}

/**
 * Register metadata only; the GUI startup capability owns editor activation.
 * Every project load disposes the runtime, which releases the registrations, but the extension
 * stays loaded for the next project, so they are registered again once that project has loaded.
 * Only the returned owner dispose is final.
 */
export function registerFixedInputEditors(
  scratch: unknown, definitions: readonly FixedInputEditorOptions[], runtimeOverride?: RuntimeLifetime
): () => void {
  const host = scratch as {gui?: {blockEditors?: {apiVersion?: number;
    registerFixedInputEditor?: (options: FixedInputEditorOptions) => () => void}};
    vm?: {runtime?: RuntimeLifetime}};
  const api = host.gui?.blockEditors;
  if (!definitions.length || api?.apiVersion !== 1 || typeof api.registerFixedInputEditor !== 'function') return () => {};
  const runtime = runtimeOverride ?? host.vm?.runtime;
  const removers: (() => void)[] = [];
  let active = true;
  let released = false;
  const release = () => {for (const remove of removers.splice(0).reverse()) remove();};
  const register = () => {
    try {
      for (const definition of definitions) {
        const remove = api.registerFixedInputEditor!.call(api, definition);
        if (typeof remove !== 'function') throw new TypeError('Invalid fixed input registration disposer.');
        removers.push(remove);
      }
    } catch (error) {release(); throw error;}
  };
  const releaseForProjectLoad = () => {
    if (!active || released) return;
    released = true;
    release();
  };
  const restoreAfterProjectLoad = () => {
    if (!active || !released) return;
    register();
    released = false;
  };
  const dispose = () => {
    if (!active) return;
    active = false;
    runtime?.off?.('RUNTIME_DISPOSED', releaseForProjectLoad);
    runtime?.off?.('PROJECT_LOADED', restoreAfterProjectLoad);
    release();
  };
  try {
    register();
    runtime?.on?.('RUNTIME_DISPOSED', releaseForProjectLoad);
    runtime?.on?.('PROJECT_LOADED', restoreAfterProjectLoad);
  } catch (error) {dispose(); throw error;}
  return dispose;
}
