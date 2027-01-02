import {extensionConfig} from './config.js';
import {StructuredDataError} from './core.js';

/** The argument every block that can fail carries. Projects save it, so the name and values are fixed. */
export const FAILURE_ARGUMENT = 'ON_ERROR';
export const FAILURE_MENU = 'failureMode';
export const FAILURE_MODES = ['continue', 'stop'] as const;
export type FailureMode = (typeof FAILURE_MODES)[number];

export const failureModeText: Readonly<Record<FailureMode, string>> = {
  continue: 'if it fails, continue',
  stop: 'if it fails, stop this script'
};
/** Japanese by English text. Chosen by the extension, which registers no shared messages. */
export const failureJapanese: Readonly<Record<string, string>> = {
  [failureModeText.continue]: '失敗しても続行する',
  [failureModeText.stop]: '失敗したら止める',
  'When it fails': '失敗したとき',
  'Maximum number of repeats': '繰り返す回数の上限',
  'Structured Data: a block failed': '構造化データ：ブロックが失敗しました',
  Close: '閉じる'
};

/** `last structured data error` reports failures and cannot fail itself. */
export const canFail = (opcode: string): boolean => opcode !== 'lastError';

/**
 * These blocks open the source editor, which writes text inputs only, and a block has one editor.
 * Their setting is chosen on the block itself.
 */
export const SOURCE_EDITOR_OPCODES: ReadonlySet<string> = new Set(['parseJson', 'parseYaml', 'setJsonAtPath']);

/** Blocks saved before the setting existed have no value, and continue. */
export const failureModeOf = (value: unknown): FailureMode => (value === 'stop' ? 'stop' : 'continue');

export interface Failure {
  code: string;
  message: string;
  /** The code and reason, then the data name and path when known. Returned by `last structured data error`. */
  text: string;
}

export function describeFailure(error: unknown, args: Readonly<Record<string, unknown>>): Failure {
  const known = error instanceof StructuredDataError;
  const code = known ? error.code : 'UNKNOWN';
  const message = known ? error.message : `${code}: ${error instanceof Error ? error.message : String(error)}`;
  const name = (known ? error.details.dataName : undefined) ?? args.NAME;
  const path = (known ? error.details.path : undefined) ?? args.PATH;
  const where = [
    ...(name === undefined ? [] : [`name: ${brief(name)}`]),
    ...(path === undefined ? [] : [`path: ${brief(path)}`])
  ];
  return {code, message, text: where.length === 0 ? message : `${message} (${where.join(', ')})`};
}

const brief = (value: unknown): string => {
  const text = String(value);
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
};

interface StoredTarget {
  isOriginal?: boolean;
  blocks?: {_blocks?: Record<string, {opcode: string; fields?: Record<string, unknown>}>};
}

/**
 * Gives blocks saved before the setting existed the value the palette would, because an editor form
 * opens only when the block and the VM hold the same fields. Each sprite is checked once.
 */
export function addMissingFailureModes(
  targets: readonly object[], opcodes: ReadonlySet<string>, checked: WeakSet<object>
): void {
  for (const target of targets) {
    const {isOriginal, blocks} = target as StoredTarget;
    if (isOriginal === false || checked.has(target)) continue;
    checked.add(target);
    for (const block of Object.values(blocks?._blocks ?? {})) {
      if (!opcodes.has(block.opcode) || block.fields?.[FAILURE_ARGUMENT]) continue;
      block.fields = {...block.fields, [FAILURE_ARGUMENT]: {name: FAILURE_ARGUMENT, value: 'continue'}};
    }
  }
}

interface BlocklyField {
  getValue(): string;
  setVisible(visible: boolean): void;
}
interface BlocklyBlock {
  getField(name: string): BlocklyField | null;
  render?: (...args: unknown[]) => unknown;
}
export interface BlocklyLike {
  Extensions?: {ALL_?: Record<string, unknown>; register?(name: string, init: (this: BlocklyBlock) => void): void};
}

export const HIDE_DEFAULT_EXTENSION = `${extensionConfig.id}_hide_default_failure_mode`;

/**
 * Keeps the setting off a block while it has its default, since the block's form edits it, and shows
 * it once it says "stop". Returns false when this Blockly cannot do that; the setting then stays visible.
 */
export function registerHideDefault(blockly: BlocklyLike | undefined): boolean {
  const extensions = blockly?.Extensions;
  if (typeof extensions?.register !== 'function') return false;
  if (extensions.ALL_ && HIDE_DEFAULT_EXTENSION in extensions.ALL_) return true;
  extensions.register(HIDE_DEFAULT_EXTENSION, function (this: BlocklyBlock) {
    const update = () => {
      const field = this.getField(FAILURE_ARGUMENT);
      field?.setVisible(field.getValue() !== 'continue');
    };
    update();
    const render = this.render;
    if (typeof render !== 'function') return;
    // Every way of changing a field, including undo and loading, renders its block afterwards.
    this.render = (...args) => {
      update();
      return render.apply(this, args);
    };
  });
  return true;
}
