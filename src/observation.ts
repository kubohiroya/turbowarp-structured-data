import type {ScratchBlockUtility} from './runtime-api.js';
import {cloneJson, StructuredDataError} from './core.js';
import type {StructuredDataBinding} from './structured-provider.js';

export const LOOP_STATE = 'structuredDataLoopState';

type Scope = {targetId: string; cloneId?: string};
type Operation = 'snapshot' | 'read' | 'write' | 'insert' | 'delete' | 'swap';
type Header = Scope & {name: string; threadId: string; blockId?: string; path: string; op: Operation};
type Detail = {beforeRevision?: string; afterRevision?: string; error?: {code: string}; diff: unknown};
export interface ObservationSink {
  hasSubscribers(target: Scope & {name: string}): boolean;
  emit(header: Header, detail: () => Detail): void;
}

const operations = {
  parseJson: 'write', parseYaml: 'write', parseJsonWithSchema: 'write', parseYamlWithSchema: 'write',
  copyDocumentTree: 'write', setJsonAtPath: 'write', copyAtPath: 'write',
  appendJson: 'insert', insertJson: 'insert', swapItems: 'swap',
  deleteStructuredData: 'delete', deleteAtPath: 'delete',
  toJson: 'read', toYaml: 'read', hasStructuredData: 'read', hasPath: 'read',
  getJsonAtPath: 'read', getTextAtPath: 'read', typeAtPath: 'read', keysAtPath: 'read',
  lengthAtPath: 'read', forEachAtPath: 'read', schemaOf: 'read'
} as const;
type Code = keyof typeof operations;
type Args = {NAME: unknown; PATH?: unknown; FROM?: unknown; SOURCE?: unknown; A?: unknown; B?: unknown; INDEX?: unknown};
type Watch = {sink: ObservationSink; scope: Scope};
type Registry = Map<string, StructuredDataBinding>;

/**
 * The block being run. In the interpreter peekStack() names the enclosing command, while frame.op
 * changes for each nested reporter. Compiled blocks use the stack.
 */
export function runningBlockId(running: object): string | undefined {
  const thread = running as {
    isCompiled?: boolean;
    peekStack?(): string;
    peekStackFrame?(): {op?: {id?: string}} | null;
  };
  const activeId = thread.isCompiled ? undefined : thread.peekStackFrame?.()?.op?.id;
  return activeId || thread.peekStack?.();
}

export class Observations {
  private watches = new WeakMap<object, Set<Watch>>();
  private readonly threads = new WeakMap<object, string>();
  private nextThread = 0;
  private sending = false;

  public constructor(private readonly registry: (target: object) => Registry | undefined) {}

  /** Install once before the VM caches primitive methods. Never instrument internal lookups. */
  public install(owner: Record<Code, (args: never, util: ScratchBlockUtility) => unknown>): void {
    for (const opcode of Object.keys(operations) as Code[]) {
      const run = owner[opcode].bind(owner);
      owner[opcode] = (args: never, util: ScratchBlockUtility) => {
        const watches = this.watches.get(util.target);
        if (!watches?.size || this.sending) return run(args, util);
        // A VM loop re-enters the same primitive after each branch. Its entries are
        // read only on the first invocation, even if the binding changes later.
        if (opcode === 'forEachAtPath' && util.stackFrame[LOOP_STATE]) return run(args, util);
        const input: Args = args;
        const name = String(input.NAME).trim();
        const before = this.registry(util.target)?.get(name);
        const source = opcode === 'copyAtPath' ? this.registry(util.target)?.get(String(input.FROM).trim()) : undefined;
        let failure: unknown;
        try {
          return run(args, util);
        } catch (error) {
          failure = error;
          throw error;
        } finally {
          this.publish(watches, name, util, opcode, input, before, source, failure);
        }
      };
    }
  }

  public connect(target: object, scope: Scope, sink: ObservationSink): () => void {
    const watches = this.watches.get(target) ?? new Set<Watch>();
    const watch = {scope: {...scope}, sink};
    watches.add(watch);
    this.watches.set(target, watches);
    this.sending = true;
    try {
      this.registry(target)?.forEach((binding, name) => {
        this.send(watch, {name, op: 'snapshot', threadId: 'initial', path: '$'}, () => ({
          afterRevision: String(binding.revision), diff: {value: cloneJson(binding.value)}
        }));
      });
    } finally {
      this.sending = false;
    }
    return () => { watches.delete(watch); };
  }

  public clear(): void {
    this.watches = new WeakMap();
  }

  private send(watch: Watch, header: Omit<Header, keyof Scope>, detail: () => Detail): void {
    try {
      const event = {...watch.scope, ...header};
      if (watch.sink.hasSubscribers(event)) watch.sink.emit(event, detail);
    } catch {
      // An observer must never replace a block result or error.
    }
  }

  private publish(
    watches: Set<Watch>, name: string, util: ScratchBlockUtility, opcode: Code, args: Args,
    before?: StructuredDataBinding, source?: StructuredDataBinding, failure?: unknown
  ): void {
    this.sending = true;
    try {
      const after = this.registry(util.target)?.get(name);
      const threadId = this.threads.get(util.thread) ?? String(++this.nextThread);
      this.threads.set(util.thread, threadId);
      const blockId = runningBlockId(util.thread);
      const op = operations[opcode];
      const header = {op, name, threadId, path: String(args.PATH ?? '$'), ...(blockId ? {blockId} : {})};
      for (const watch of watches) {
        this.send(watch, header, () => ({
          ...(before && {beforeRevision: String(before.revision)}),
          ...(after && {afterRevision: String(after.revision)}),
          ...(failure !== undefined && {error: {code: failure instanceof StructuredDataError ? failure.code : 'UNKNOWN'}}),
          diff: {
            opcode,
            ...(op === 'swap' && {indices: [Number(args.A), Number(args.B)]}),
            ...(opcode === 'insertJson' && {index: Number(args.INDEX)}),
            ...(opcode === 'copyAtPath' && {from: {
              name: String(args.FROM).trim(), path: String(args.SOURCE),
              ...(source && {revision: String(source.revision)})
            }}),
            ...(before !== after && (after ? {value: cloneJson(after.value)} : {deleted: true}))
          }
        }));
      }
    } catch {
      // Runtime metadata can be unavailable during teardown.
    } finally {
      this.sending = false;
    }
  }
}
