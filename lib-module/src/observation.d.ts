import type { ScratchBlockUtility } from './runtime-api.js';
import type { StructuredDataBinding } from './structured-provider.js';
export declare const LOOP_STATE = "structuredDataLoopState";
type Scope = {
    targetId: string;
    cloneId?: string;
};
type Operation = 'snapshot' | 'read' | 'write' | 'insert' | 'delete' | 'swap';
type Header = Scope & {
    name: string;
    threadId: string;
    blockId?: string;
    path: string;
    op: Operation;
};
type Detail = {
    beforeRevision?: string;
    afterRevision?: string;
    error?: {
        code: string;
    };
    diff: unknown;
};
export interface ObservationSink {
    hasSubscribers(target: Scope & {
        name: string;
    }): boolean;
    emit(header: Header, detail: () => Detail): void;
}
declare const operations: {
    readonly parseJson: "write";
    readonly parseYaml: "write";
    readonly parseJsonWithSchema: "write";
    readonly parseYamlWithSchema: "write";
    readonly copyDocumentTree: "write";
    readonly setJsonAtPath: "write";
    readonly copyAtPath: "write";
    readonly appendJson: "insert";
    readonly insertJson: "insert";
    readonly swapItems: "swap";
    readonly deleteStructuredData: "delete";
    readonly deleteAtPath: "delete";
    readonly toJson: "read";
    readonly toYaml: "read";
    readonly hasStructuredData: "read";
    readonly hasPath: "read";
    readonly getJsonAtPath: "read";
    readonly getTextAtPath: "read";
    readonly typeAtPath: "read";
    readonly keysAtPath: "read";
    readonly lengthAtPath: "read";
    readonly forEachAtPath: "read";
    readonly schemaOf: "read";
};
type Code = keyof typeof operations;
type Registry = Map<string, StructuredDataBinding>;
/**
 * The block being run. In the interpreter peekStack() names the enclosing command, while frame.op
 * changes for each nested reporter. Compiled blocks use the stack.
 */
export declare function runningBlockId(running: object): string | undefined;
export declare class Observations {
    private readonly registry;
    private watches;
    private readonly threads;
    private nextThread;
    private sending;
    constructor(registry: (target: object) => Registry | undefined);
    /** Install once before the VM caches primitive methods. Never instrument internal lookups. */
    install(owner: Record<Code, (args: never, util: ScratchBlockUtility) => unknown>): void;
    connect(target: object, scope: Scope, sink: ObservationSink): () => void;
    clear(): void;
    private send;
    private publish;
}
export {};
