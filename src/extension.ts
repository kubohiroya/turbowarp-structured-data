import {LOOP_STATE, Observations, runningBlockId, type ObservationSink} from './observation.js';
import {checkSize, editArray} from './collection.js';
import {isStructuredDocumentSourceEnabled, isStructuredDocumentTreeEnabled} from './config.js';
import {createDocumentSourceProjection, createReadonlySchemaResolver} from './document-source.js';
import {EVENT_NAME, eventOf, offerData} from './data-port.js';
import {copyDocumentTree, parseDocumentTreePositions} from './document-tree.js';
import type {SourceDocumentRegistry} from '@kubohiroya/turbowarp-document-data/composition';
import type {ScratchApi, TurboWarpExtension, ScratchBlockUtility} from './runtime-api.js';
import {createFixedInputEditorDefinitions, registerFixedInputEditors} from './fixed-input-editors.js';
import {sourceEditorDefinitions} from './editor-schema.js';
import {registerSourceEditors} from './source-editor.js';
import definitions from './block-definitions.json' with {type: 'json'};
import {
  bindNamedDataRegistryLifecycle,
  installNamedDataRegistry,
  type NamedDataProviderRegistration,
  type NamedDataRegistryService
} from '@kubohiroya/turbowarp-named-data/composition';
import {
  extensionConfig,
  isNamedDataRegistryMvpEnabled,
  isStructuredDataMvpEnabled,
  isStructuredSchemaEnabled
} from './config.js';
import {
  addDraftProperty,
  assertValueMatchesSchema,
  beginSchemaDraft,
  draftToSchemaDocument,
  parseAdditionalProperties,
  parseRequiredFlag,
  parseSchemaDocument,
  parseSchemaReference,
  schemaEntry,
  schemaKey,
  type SchemaDraft,
  type SchemaEntry,
  type SchemaReference
} from './schema.js';
import {
  parseJsonDocument,
  parseYamlDocument,
  renderJsonDocument,
  renderYamlDocument
} from './codecs.js';
import {
  deleteAtPath,
  getAtPath,
  hasAtPath,
  iterationEntries,
  keysAtPath,
  lengthAtPath,
  parseJson as parseJsonValue,
  parsePath,
  scalarToText,
  setAtPath,
  stringifyJson,
  StructuredDataError,
  type IterationEntry,
  type JsonValue
} from './core.js';
import {
  FAILURE_ARGUMENT,
  FAILURE_MENU,
  FAILURE_MODES,
  HIDE_DEFAULT_EXTENSION,
  SOURCE_EDITOR_OPCODES,
  addMissingFailureModes,
  canFail,
  describeFailure,
  failureJapanese,
  failureModeOf,
  failureModeText,
  registerHideDefault,
  type BlocklyLike
} from './failure-mode.js';
import {createFailureNotice, type FailureNotice} from './failure-notice.js';
import {
  STRUCTURED_DATA_NAMESPACE,
  type ObservationCandidate,
  StructuredDataNamedDataProvider,
  type StructuredDataBinding
} from './structured-provider.js';

type BlockTypeName = 'COMMAND' | 'REPORTER' | 'BOOLEAN' | 'LOOP';
type ArgumentTypeName = 'STRING' | 'NUMBER';

interface DefinitionArgument {
  type: ArgumentTypeName;
  defaultValue: string | number;
  menu?: string;
}

interface MenuDefinition {
  acceptReporters: boolean;
  items: readonly string[];
}

interface BlockDefinition {
  opcode: string;
  blockType: BlockTypeName;
  text: string;
  description: string;
  arguments: Record<string, DefinitionArgument>;
}

/** The Japanese label of every block, by opcode. The argument names are the ones saved in projects. */
/**
 * The Japanese labels, by opcode. They are chosen here rather than registered with
 * `Scratch.translate.setup`, which replaces every registered message: extensions bundled into one
 * share that function, and would erase each other's labels.
 */
const japanese: Record<string, string> = {
  parseJson: 'JSON [TEXT] を [NAME] として読み込む',
  parseYaml: 'YAML [TEXT] を [NAME] として読み込む',
  copyDocumentTree: '文書 [DOCUMENT] の [LOCATION] を [NAME] にコピーする（[POSITIONS]）',
  toJson: '[NAME] の JSON 表記',
  toYaml: '[NAME] の YAML 表記',
  hasStructuredData: 'データ [NAME] がある',
  deleteStructuredData: 'データ [NAME] を削除する',
  getJsonAtPath: '[NAME] の [PATH] の JSON',
  getTextAtPath: '[NAME] の [PATH] の文字列',
  hasPath: '[NAME] に [PATH] がある',
  typeAtPath: '[NAME] の [PATH] の型',
  copyAtPath: '[FROM] の [SOURCE] を [NAME] の [PATH] にコピーする',
  appendJson: '[NAME] の [PATH] の末尾に JSON [VALUE] を追加する',
  insertJson: '[NAME] の [PATH] の [INDEX] 番目に JSON [VALUE] を挿入する（0から）',
  swapItems: '[NAME] の [PATH] の [A] 番目と [B] 番目を交換する（0から）',
  setJsonAtPath: '[NAME] の [PATH] を JSON [VALUE] にする',
  deleteAtPath: '[NAME] の [PATH] を削除する',
  keysAtPath: '[NAME] の [PATH] のキー一覧',
  lengthAtPath: '[NAME] の [PATH] の配列の長さ',
  forEachAtPath: '[NAME] の [PATH] の項目ごとに繰り返す（最大 [MAX] 件）',
  currentKey: '現在のキー',
  currentIndex: '現在の番号（0から）',
  currentValueJson: '現在の項目の JSON',
  currentJsonAtPath: '現在の項目の [PATH] の JSON',
  currentTextAtPath: '現在の項目の [PATH] の文字列',
  defineSchema: 'Schema [SCHEMA_ID] 版 [VERSION] を JSON [TEXT] で定義する',
  beginSchema: 'Schema [SCHEMA_ID] 版 [VERSION] の定義を始める（定義外のプロパティ [EXTRA]）',
  addSchemaProperty: 'プロパティ [PROPERTY] 型 [TYPE] [REQUIRED] を定義に追加する',
  commitSchema: 'Schema の定義を登録する',
  hasSchema: 'Schema [SCHEMA_ID] 版 [VERSION] がある',
  deleteSchema: 'Schema [SCHEMA_ID] 版 [VERSION] を削除する',
  parseJsonWithSchema: 'JSON [TEXT] を Schema [SCHEMA_ID] 版 [VERSION] で検証して [NAME] として読み込む',
  parseYamlWithSchema: 'YAML [TEXT] を Schema [SCHEMA_ID] 版 [VERSION] で検証して [NAME] として読み込む',
  schemaOf: '[NAME] の Schema',
  lastError: '直前の構造化データのエラー'
};

/** Whether the editor shows Japanese. Read on every call, because the language can change. */
function isJapanese(translate: {readonly language?: string}): boolean {
  return /^ja(?:-|$)/iu.test(translate.language ?? '');
}

interface NamedPathArguments {
  NAME: unknown;
  PATH: unknown;
}

interface LoopState {
  entries: IterationEntry[];
  cursor: number;
  active: boolean;
}

interface ActiveIteration extends IterationEntry {
  index: number;
}

const blockDefinitions = definitions.blocks as readonly BlockDefinition[];
const menuDefinitions = definitions.menus as Readonly<Record<string, MenuDefinition>>;

const FAILURE_OPCODES: ReadonlySet<string> = new Set(
  blockDefinitions.filter(({opcode}) => canFail(opcode)).map(({opcode}) => `${extensionConfig.id}_${opcode}`)
);

/** Blocks that only appear while the startup-fixed schema flag is on. */
const SCHEMA_OPCODES: ReadonlySet<string> = new Set([
  'defineSchema',
  'beginSchema',
  'addSchemaProperty',
  'commitSchema',
  'hasSchema',
  'deleteSchema',
  'parseJsonWithSchema',
  'parseYamlWithSchema',
  'schemaOf'
]);

/** Blocks that only appear while the startup-fixed document tree flag is on. */
const DOCUMENT_TREE_OPCODES: ReadonlySet<string> = new Set(['copyDocumentTree']);

/** Blocks run through a method of this name, so the opcode's own method keeps throwing for API callers. */
const blockMethod = (opcode: string): string => `runBlock_${opcode}`;

export class StructuredDataExtension implements TurboWarpExtension {
  private lastFailure = '';
  /** Set once the editor's Blockly is there; a player has none and shows no warnings. */
  private notice?: FailureNotice;
  private hidesDefaultFailureMode = false;
  private readonly failureModesChecked = new WeakSet<object>();
  private readonly enabled: boolean;
  private disposed = false;
  private readonly releaseRuntimeListeners: () => void;
  private readonly unregisterSourceEditors: () => void;
  private withdrawData?: () => void;
  private readonly unregisterFixedInputEditors: () => void;
  private readonly sourceProjections = new Set<ReturnType<typeof createDocumentSourceProjection>>();
  private registries = new WeakMap<object, Map<string, StructuredDataBinding>>();
  private schemaRegistries = new WeakMap<object, Map<string, SchemaEntry>>();
  private schemaDrafts = new WeakMap<object, SchemaDraft>();
  private iterationStacks = new WeakMap<object, ActiveIteration[]>();
  private readonly observations = new Observations(target => this.registries.get(target));

  public observe(target: object, scope: {targetId: string; cloneId?: string}, sink: ObservationSink): () => void {
    if (this.disposed || !this.enabled) throw new StructuredDataError('DATA_NOT_FOUND', 'Observation unavailable.');
    return this.observations.connect(target, scope, sink);
  }

  private observationEpoch = 0;

  public listObservationCandidates(target: object): readonly ObservationCandidate[] {
    if (this.disposed || !this.enabled) return [];
    const candidates: ObservationCandidate[] = [];
    for (const [name, {revision, schemaRef}] of this.registries.get(target) ?? []) {
      const reference = Object.freeze({
        namespace: STRUCTURED_DATA_NAMESPACE, kind: 'structured' as const, scope: 'target' as const, name,
        ...(schemaRef && {schemaRef: Object.freeze({id: schemaRef.id, version: schemaRef.version})})
      });
      candidates.push(Object.freeze({reference, revision: `${this.observationEpoch}/${revision}`, observable: true}));
    }
    return Object.freeze(candidates);
  }

  private nextRevision = 1;
  private readonly namedDataProvider?: StructuredDataNamedDataProvider;
  private readonly namedDataRegistry?: NamedDataRegistryService;
  private readonly namedDataRegistration?: NamedDataProviderRegistration;
  private readonly unbindNamedDataRegistryLifecycle?: () => void;

  public constructor(
    private readonly scratch: ScratchApi,
    enabled = isStructuredDataMvpEnabled(),
    namedDataEnabled = isNamedDataRegistryMvpEnabled(),
    private readonly schemaEnabled = isStructuredSchemaEnabled(),
    private readonly documentSourceEnabled = isStructuredDocumentSourceEnabled(),
    private readonly documentTreeEnabled = isStructuredDocumentTreeEnabled()
  ) {
    this.enabled = enabled;
    if (enabled) this.observations.install(this);
    for (const block of blockDefinitions) this.installBlock(block);
    this.unregisterSourceEditors = registerSourceEditors(this.scratch, enabled ? sourceEditorDefinitions : []);
    const runtime = this.scratch.vm?.runtime;
    const onDispose = () => this.clearRuntimeState();
    const onStop = () => this.clearRuntimeState();
    const onStart = () => this.clearFailures();
    const onLoad = () => {
      onStop();
      if (!enabled) return;
      this.clearFailures();
      this.addMissingFailureModes();
    };
    const onChange = () => this.addMissingFailureModes();
    this.releaseRuntimeListeners = () => {
      runtime?.off?.('RUNTIME_DISPOSED', onDispose);
      runtime?.off?.('PROJECT_STOP_ALL', onStop);
      runtime?.off?.('PROJECT_LOADED', onLoad);
      runtime?.off?.('PROJECT_START', onStart);
      runtime?.off?.('PROJECT_CHANGED', onChange);
    };
    let unregisterFixed = () => {};
    try {
      unregisterFixed = registerFixedInputEditors(this.scratch,
        enabled ? createFixedInputEditorDefinitions(text => this.failureText(text)) : []);
      this.unregisterFixedInputEditors = unregisterFixed;
      if (namedDataEnabled) {
        this.namedDataProvider = new StructuredDataNamedDataProvider({
          listObservationCandidates: target => this.listObservationCandidates(target),
          get: (target, name) => this.registries.get(target)?.get(name)
        });
        if (runtime) {
          this.namedDataRegistry = installNamedDataRegistry(runtime);
          this.namedDataRegistration = this.namedDataRegistry.registerProvider(
            this.namedDataProvider,
            {lifetime: 'persistent'}
          );
          this.unbindNamedDataRegistryLifecycle = bindNamedDataRegistryLifecycle(
            runtime,
            this.namedDataRegistry
          );
        }
      }
      runtime?.on?.('RUNTIME_DISPOSED', onDispose);
      runtime?.on?.('PROJECT_LOADED', onLoad);
      if (enabled) {
        runtime?.on?.('PROJECT_START', onStart);
        runtime?.on?.('PROJECT_CHANGED', onChange);
      }
      runtime?.on?.('PROJECT_STOP_ALL', onStop);
    } catch (error) {
      this.releaseRuntimeListeners();
      unregisterFixed();
      this.unregisterSourceEditors();
      this.unbindNamedDataRegistryLifecycle?.();
      void this.namedDataRegistration?.unregister().catch(() => {});
      throw error;
    }
    if (enabled) {
      this.withdrawData = offerData(runtime, {
        read: (target, name) => this.registryFor(target).get(name)?.value,
        write: (target, name, value) => {
          checkSize(value);
          this.setBinding(target, this.name(name), value, 'json');
        }
      });
      this.addMissingFailureModes();
      this.connectEditor();
    }
  }

  /** Runs once the editor has its Blockly. Nothing here is needed to run a project. */
  private connectEditor(): void {
    this.scratch.gui?.getBlockly?.().then(blockly => {
      if (this.disposed) return;
      if (typeof document !== 'undefined') {
        this.notice = createFailureNotice(document, {
          title: this.failureText('Structured Data: a block failed'),
          close: this.failureText('Close')
        });
      }
      // Without the forms, the setting on the block is the only place to choose it.
      const editors = this.scratch.gui?.blockEditors;
      if (editors?.apiVersion !== 1 || typeof editors.registerFixedInputEditor !== 'function') return;
      this.hidesDefaultFailureMode = registerHideDefault(blockly as BlocklyLike);
      if (!this.hidesDefaultFailureMode) return;
      // Rejected when the extension is not registered yet; getInfo() then runs after this anyway.
      this.scratch.vm?.extensionManager?.refreshBlocks?.(extensionConfig.id)?.catch(() => undefined);
    }).catch(() => undefined);
  }

  private failureText(text: string): string {
    const {translate} = this.scratch;
    if (!translate) return text;
    return (isJapanese(translate) ? failureJapanese[text] : undefined) ?? translate(text);
  }

  private addMissingFailureModes(): void {
    addMissingFailureModes(this.scratch.vm?.runtime?.targets ?? [], FAILURE_OPCODES, this.failureModesChecked);
  }

  private clearFailures(): void {
    this.lastFailure = '';
    this.notice?.clear();
  }

  private installBlock({opcode, blockType}: BlockDefinition): void {
    const methods = this as unknown as Record<string, (args: Record<string, unknown>, util: ScratchBlockUtility) => unknown>;
    methods[blockMethod(opcode)] = (args, util) => {
      if (!canFail(opcode)) return methods[opcode]!(args, util);
      // A stage monitor reads its block all the time; it neither reports nor clears failures.
      const monitored = (util.thread as {updateMonitor?: boolean}).updateMonitor === true;
      // Coming back to a loop after its body must keep a failure from the body.
      const resumed = opcode === 'forEachAtPath' && Boolean(util.stackFrame[LOOP_STATE]);
      try {
        const result = methods[opcode]!(args, util);
        if (!monitored && !resumed) this.lastFailure = '';
        return result;
      } catch (error) {
        if (!monitored) this.reportFailure(error, args, util);
        return blockType === 'BOOLEAN' ? false : blockType === 'REPORTER' ? '' : undefined;
      }
    };
  }

  private reportFailure(error: unknown, args: Record<string, unknown>, util: ScratchBlockUtility): void {
    const failure = describeFailure(error, args);
    this.lastFailure = failure.text;
    const runtime = this.scratch.vm?.runtime;
    // Read before stopping, which empties the thread's stack.
    const blockId = runningBlockId(util.thread);
    if (failureModeOf(args[FAILURE_ARGUMENT]) === 'stop') runtime?.sequencer?.retireThread(util.thread);
    if (!this.notice) return;
    const sprite = (util.target as {getName?(): string}).getName?.();
    const isNew = this.notice.show(`${blockId ?? ''}/${failure.code}`, sprite ? `${sprite}: ${failure.text}` : failure.text);
    if (!blockId || !(isNew || (util.thread as {stackClick?: boolean}).stackClick)) return;
    try {
      runtime?.visualReport?.(util.target, blockId, failure.text);
    } catch {
      // The block may be gone from the workspace. A warning must not break the running script.
    }
  }

  /** Explicitly project preserved source into this extension's transient target bindings. */
  public createSourceProjection(documents: SourceDocumentRegistry) {
    if (this.disposed || !this.enabled || !this.documentSourceEnabled) throw new StructuredDataError('DATA_NOT_FOUND', 'Structured data is unavailable.');
    const projection = createDocumentSourceProjection({documents,
      publish: (target, name, value, format) => this.store(target, name, value, format)});
    this.sourceProjections.add(projection);
    return projection;
  }

  public getSchemaResolver(target: object) {
    this.requireSchemaSupport();
    return createReadonlySchemaResolver(reference => this.disposed ? undefined : this.schemaRegistries.get(target)?.get(schemaKey(reference)));
  }

  public getNamedDataProvider(): StructuredDataNamedDataProvider | undefined {
    return this.namedDataProvider;
  }

  public getNamedDataRegistry(): NamedDataRegistryService | undefined {
    return this.namedDataRegistry;
  }

  public async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.observations.clear();
    for (const projection of this.sourceProjections) projection.dispose();
    this.sourceProjections.clear();
    this.releaseRuntimeListeners();
    this.withdrawData?.();
    this.unregisterFixedInputEditors();
    this.unregisterSourceEditors();
    this.clearFailures();
    await this.namedDataRegistration?.unregister();
    this.unbindNamedDataRegistryLifecycle?.();
  }

  public getInfo(): Record<string, unknown> {
    const visible = this.enabled
      ? blockDefinitions.filter(
          (block) =>
            (this.schemaEnabled || !SCHEMA_OPCODES.has(block.opcode)) &&
            (this.documentTreeEnabled || !DOCUMENT_TREE_OPCODES.has(block.opcode))
        )
      : [];
    const menuIds = new Set(
      visible.flatMap((block) => Object.values(block.arguments).flatMap((argument) => argument.menu ?? []))
    );
    const failureMenu = {
      acceptReporters: false,
      items: FAILURE_MODES.map(value => ({text: this.failureText(failureModeText[value]), value}))
    };
    return {
      id: extensionConfig.id,
      name: this.scratch.translate(definitions.extensionName),
      docsURI: extensionConfig.docsURI,
      blockIconURI: extensionConfig.blockIconURI,
      blocks: visible.map((block) => this.toScratchBlock(block)),
      menus: {
        ...Object.fromEntries(
          [...menuIds].map((id) => {
            const menu = menuDefinitions[id];
            if (!menu) throw new Error(`Unknown menu: ${id}`);
            return [id, {acceptReporters: menu.acceptReporters, items: [...menu.items]}];
          })
        ),
        ...(visible.length === 0 ? {} : {[FAILURE_MENU]: failureMenu})
      }
    };
  }

  public parseJson(args: {TEXT: unknown; NAME: unknown}, util: ScratchBlockUtility): void {
    this.store(
      util.target,
      args.NAME,
      parseJsonDocument(this.scratch.Cast.toString(args.TEXT)),
      'json'
    );
  }

  public parseYaml(args: {TEXT: unknown; NAME: unknown}, util: ScratchBlockUtility): void {
    this.store(
      util.target,
      args.NAME,
      parseYamlDocument(this.scratch.Cast.toString(args.TEXT)),
      'yaml'
    );
  }

  /**
   * Copies a Document Data subtree into a named value exactly as `parse JSON` binds one: the same
   * target-local name, replacement, stop-time clearing, and a schema the old value carried is dropped.
   * Every check and the copy finish before the binding changes, so a failure keeps the old value.
   */
  public copyDocumentTree(
    args: {DOCUMENT: unknown; LOCATION: unknown; POSITIONS: unknown; NAME: unknown},
    util: ScratchBlockUtility
  ): void {
    this.requireDocumentTreeSupport();
    const name = this.name(args.NAME);
    const documentName = this.scratch.Cast.toString(args.DOCUMENT).trim();
    if (documentName.length === 0) {
      throw new StructuredDataError('INVALID_NAME', 'Document name cannot be empty.');
    }
    const value = copyDocumentTree({
      scope: this.scratch.vm,
      target: util.target,
      documentName,
      location: this.scratch.Cast.toString(args.LOCATION),
      positions: parseDocumentTreePositions(this.scratch.Cast.toString(args.POSITIONS))
    });
    this.setBinding(util.target, name, value, 'json');
  }

  public toJson(args: {NAME: unknown}, util: ScratchBlockUtility): string {
    return renderJsonDocument(this.requireData(util, args.NAME));
  }

  public toYaml(args: {NAME: unknown}, util: ScratchBlockUtility): string {
    return renderYamlDocument(this.requireData(util, args.NAME));
  }

  public hasStructuredData(args: {NAME: unknown}, util: ScratchBlockUtility): boolean {
    const name = this.name(args.NAME);
    return name === EVENT_NAME ? this.eventOf(util.thread) !== undefined : this.registryFor(util.target).has(name);
  }

  public deleteStructuredData(args: {NAME: unknown}, util: ScratchBlockUtility): void {
    const registry = this.registryFor(util.target);
    const name = this.name(args.NAME);
    this.refuseEvent(name);
    if (!registry.delete(name)) this.dataNotFound(name);
  }

  public getJsonAtPath(args: NamedPathArguments, util: ScratchBlockUtility): string {
    return stringifyJson(
      getAtPath(this.requireData(util, args.NAME), this.path(args.PATH))
    );
  }

  public getTextAtPath(args: NamedPathArguments, util: ScratchBlockUtility): string {
    return scalarToText(
      getAtPath(this.requireData(util, args.NAME), this.path(args.PATH))
    );
  }

  public hasPath(args: NamedPathArguments, util: ScratchBlockUtility): boolean {
    return hasAtPath(this.requireData(util, args.NAME), this.path(args.PATH));
  }

  public typeAtPath(args: NamedPathArguments, util: ScratchBlockUtility): string {
    const value = getAtPath(this.requireData(util, args.NAME), this.path(args.PATH));
    return value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  }

  public copyAtPath(
    args: NamedPathArguments & {FROM: unknown; SOURCE: unknown}, util: ScratchBlockUtility
  ): void {
    const source = getAtPath(this.requireData(util, args.FROM), this.path(args.SOURCE));
    const name = this.name(args.NAME);
    const root = this.requireDataByName(util, name);
    this.commitEdit(util.target, name, setAtPath(root, this.path(args.PATH), source));
  }

  public appendJson(args: NamedPathArguments & {VALUE: unknown}, util: ScratchBlockUtility): void {
    this.edit(args, util, {kind: 'append', value: parseJsonDocument(this.scratch.Cast.toString(args.VALUE))});
  }

  public insertJson(
    args: NamedPathArguments & {INDEX: unknown; VALUE: unknown}, util: ScratchBlockUtility
  ): void {
    this.edit(args, util, {
      kind: 'insert', index: args.INDEX, value: parseJsonDocument(this.scratch.Cast.toString(args.VALUE))
    });
  }

  public swapItems(args: NamedPathArguments & {A: unknown; B: unknown}, util: ScratchBlockUtility): void {
    this.edit(args, util, {kind: 'swap', a: args.A, b: args.B});
  }

  private edit(args: NamedPathArguments, util: ScratchBlockUtility, edit: Parameters<typeof editArray>[2]): void {
    const name = this.name(args.NAME);
    const root = this.requireDataByName(util, name);
    const candidate = editArray(root, this.path(args.PATH), edit);
    if (candidate !== root) this.commitEdit(util.target, name, candidate);
  }

  private commitEdit(target: object, name: string, candidate: JsonValue): void {
    checkSize(candidate);
    this.assertCandidate(target, name, candidate);
    this.setBinding(target, name, candidate);
  }

  public setJsonAtPath(
    args: NamedPathArguments & {VALUE: unknown},
    util: ScratchBlockUtility
  ): void {
    const name = this.name(args.NAME);
    const updated = setAtPath(
      this.requireDataByName(util, name),
      this.path(args.PATH),
      parseJsonValue(this.scratch.Cast.toString(args.VALUE))
    );
    this.assertCandidate(util.target, name, updated);
    this.setBinding(util.target, name, updated);
  }

  public deleteAtPath(args: NamedPathArguments, util: ScratchBlockUtility): void {
    const name = this.name(args.NAME);
    const updated = deleteAtPath(
      this.requireDataByName(util, name),
      this.path(args.PATH)
    );
    this.assertCandidate(util.target, name, updated);
    this.setBinding(util.target, name, updated);
  }

  public keysAtPath(args: NamedPathArguments, util: ScratchBlockUtility): string {
    return JSON.stringify(
      keysAtPath(this.requireData(util, args.NAME), this.path(args.PATH))
    );
  }

  public lengthAtPath(args: NamedPathArguments, util: ScratchBlockUtility): number {
    return lengthAtPath(this.requireData(util, args.NAME), this.path(args.PATH));
  }

  public forEachAtPath(
    args: NamedPathArguments & {MAX: unknown},
    util: ScratchBlockUtility
  ): void {
    let state = util.stackFrame[LOOP_STATE] as LoopState | undefined;
    const stack = this.stackFor(util.thread);

    if (!state) {
      state = {
        entries: iterationEntries(
          this.requireData(util, args.NAME),
          this.path(args.PATH),
          this.scratch.Cast.toNumber(args.MAX)
        ),
        cursor: 0,
        active: false
      };
      util.stackFrame[LOOP_STATE] = state;
    } else if (state.active) {
      if (stack.at(-1)?.index === state.cursor) stack.pop();
      state.cursor += 1;
      state.active = false;
    }

    const entry = state.entries[state.cursor];
    if (!entry) {
      delete util.stackFrame[LOOP_STATE];
      if (stack.length === 0) this.iterationStacks.delete(util.thread);
      return;
    }

    stack.push({...entry, index: state.cursor});
    state.active = true;
    util.startBranch(1, true);
  }

  public currentKey(_args: Record<string, never>, util: ScratchBlockUtility): string {
    return this.currentIteration(util.thread).key;
  }

  public currentIndex(_args: Record<string, never>, util: ScratchBlockUtility): number {
    return this.currentIteration(util.thread).index;
  }

  public currentValueJson(_args: Record<string, never>, util: ScratchBlockUtility): string {
    return stringifyJson(this.currentIteration(util.thread).value);
  }

  public currentJsonAtPath(args: {PATH: unknown}, util: ScratchBlockUtility): string {
    return stringifyJson(this.currentValueAt(util.thread, args.PATH));
  }

  public currentTextAtPath(args: {PATH: unknown}, util: ScratchBlockUtility): string {
    return scalarToText(this.currentValueAt(util.thread, args.PATH));
  }

  public defineSchema(
    args: {SCHEMA_ID: unknown; VERSION: unknown; TEXT: unknown},
    util: ScratchBlockUtility
  ): void {
    this.requireSchemaSupport();
    const reference = parseSchemaReference(args.SCHEMA_ID, args.VERSION);
    const document = parseSchemaDocument(this.scratch.Cast.toString(args.TEXT), reference);
    this.schemaRegistryFor(util.target).set(schemaKey(reference), schemaEntry(reference, document));
  }

  public beginSchema(
    args: {SCHEMA_ID: unknown; VERSION: unknown; EXTRA: unknown},
    util: ScratchBlockUtility
  ): void {
    this.requireSchemaSupport();
    const reference = parseSchemaReference(args.SCHEMA_ID, args.VERSION);
    const additionalProperties = parseAdditionalProperties(
      this.scratch.Cast.toString(args.EXTRA),
      reference
    );
    this.schemaDrafts.set(util.target, beginSchemaDraft(reference, additionalProperties));
  }

  public addSchemaProperty(
    args: {PROPERTY: unknown; TYPE: unknown; REQUIRED: unknown},
    util: ScratchBlockUtility
  ): void {
    this.requireSchemaSupport();
    const draft = this.requireDraft(util.target);
    addDraftProperty(
      draft,
      this.scratch.Cast.toString(args.PROPERTY),
      this.scratch.Cast.toString(args.TYPE),
      parseRequiredFlag(this.scratch.Cast.toString(args.REQUIRED), draft.reference)
    );
  }

  public commitSchema(_args: Record<string, never>, util: ScratchBlockUtility): void {
    this.requireSchemaSupport();
    const draft = this.requireDraft(util.target);
    const entry = schemaEntry(draft.reference, draftToSchemaDocument(draft));
    this.schemaRegistryFor(util.target).set(schemaKey(draft.reference), entry);
    this.schemaDrafts.delete(util.target);
  }

  public hasSchema(
    args: {SCHEMA_ID: unknown; VERSION: unknown},
    util: ScratchBlockUtility
  ): boolean {
    this.requireSchemaSupport();
    return this.schemaRegistryFor(util.target).has(
      schemaKey(parseSchemaReference(args.SCHEMA_ID, args.VERSION))
    );
  }

  public deleteSchema(
    args: {SCHEMA_ID: unknown; VERSION: unknown},
    util: ScratchBlockUtility
  ): void {
    this.requireSchemaSupport();
    const reference = parseSchemaReference(args.SCHEMA_ID, args.VERSION);
    if (!this.schemaRegistryFor(util.target).delete(schemaKey(reference))) {
      this.schemaNotFound(reference);
    }
  }

  public parseJsonWithSchema(
    args: {TEXT: unknown; NAME: unknown; SCHEMA_ID: unknown; VERSION: unknown},
    util: ScratchBlockUtility
  ): void {
    this.storeWithSchema(args, util, parseJsonDocument, 'json');
  }

  public parseYamlWithSchema(
    args: {TEXT: unknown; NAME: unknown; SCHEMA_ID: unknown; VERSION: unknown},
    util: ScratchBlockUtility
  ): void {
    this.storeWithSchema(args, util, parseYamlDocument, 'yaml');
  }

  public schemaOf(args: {NAME: unknown}, util: ScratchBlockUtility): string {
    this.requireSchemaSupport();
    const name = this.name(args.NAME);
    const binding = this.registryFor(util.target).get(name);
    if (binding === undefined) this.dataNotFound(name);
    const reference = binding.schemaRef;
    return stringifyJson(
      reference === undefined ? {} : {id: reference.id, version: reference.version}
    );
  }

  public lastError(): string {
    return this.lastFailure;
  }

  /** Parses a document and binds it only when the whole value matches the referenced Schema. */
  private storeWithSchema(
    args: {TEXT: unknown; NAME: unknown; SCHEMA_ID: unknown; VERSION: unknown},
    util: ScratchBlockUtility,
    decode: (source: string) => JsonValue,
    nativeRepresentation: 'json' | 'yaml'
  ): void {
    this.requireSchemaSupport();
    const reference = parseSchemaReference(args.SCHEMA_ID, args.VERSION);
    const entry = this.requireSchema(util.target, reference);
    const name = this.name(args.NAME);
    const candidate = decode(this.scratch.Cast.toString(args.TEXT));
    assertValueMatchesSchema(candidate, entry, name);
    this.setBinding(util.target, name, candidate, nativeRepresentation, entry.reference);
  }

  /**
   * Checks a candidate for a schema-bound binding before it replaces the stored value. Every path
   * writer builds its candidate immutably, so a rejection leaves the previous binding untouched.
   */
  private assertCandidate(target: object, name: string, candidate: JsonValue): void {
    const reference = this.registryFor(target).get(name)?.schemaRef;
    if (reference === undefined) return;
    assertValueMatchesSchema(candidate, this.requireSchema(target, reference), name);
  }

  private requireSchema(target: object, reference: SchemaReference): SchemaEntry {
    const entry = this.schemaRegistryFor(target).get(schemaKey(reference));
    if (entry === undefined) this.schemaNotFound(reference);
    return entry;
  }

  private requireDraft(target: object): SchemaDraft {
    const draft = this.schemaDrafts.get(target);
    if (!draft) {
      throw new StructuredDataError(
        'INVALID_SCHEMA',
        'No schema definition is open; use the begin schema block first.'
      );
    }
    return draft;
  }

  private schemaRegistryFor(target: object): Map<string, SchemaEntry> {
    let registry = this.schemaRegistries.get(target);
    if (!registry) {
      registry = new Map();
      this.schemaRegistries.set(target, registry);
    }
    return registry;
  }

  private requireDocumentTreeSupport(): void {
    if (this.enabled && this.documentTreeEnabled) return;
    throw new StructuredDataError(
      'DATA_NOT_FOUND',
      'Copying document trees is off; set STRUCTURED_DATA_MVP and STRUCTURED_DOCUMENT_TREE before the extension loads.'
    );
  }

  private requireSchemaSupport(): void {
    if (this.schemaEnabled) return;
    throw new StructuredDataError(
      'INVALID_SCHEMA',
      'Schema support is off; set STRUCTURED_SCHEMA before the extension loads.'
    );
  }

  private schemaNotFound(reference: SchemaReference): never {
    throw new StructuredDataError(
      'SCHEMA_NOT_FOUND',
      `Schema does not exist: ${schemaKey(reference)}`,
      {schemaId: reference.id, schemaVersion: reference.version}
    );
  }

  private store(
    target: object,
    rawName: unknown,
    value: JsonValue,
    nativeRepresentation: 'json' | 'yaml'
  ): void {
    this.setBinding(target, this.name(rawName), value, nativeRepresentation);
  }

  private requireData(util: ScratchBlockUtility, rawName: unknown): JsonValue {
    return this.requireDataByName(util, this.name(rawName));
  }

  private requireDataByName({target, thread}: ScratchBlockUtility, name: string): JsonValue {
    if (name === EVENT_NAME) {
      const event = this.eventOf(thread);
      if (event === undefined) throw new StructuredDataError('DATA_NOT_FOUND', `${EVENT_NAME} is only there while a script handles an event.`);
      return event;
    }
    const binding = this.registryFor(target).get(name);
    if (binding === undefined) this.dataNotFound(name);
    return binding.value;
  }

  private eventOf(thread: object): JsonValue | undefined {
    return eventOf(this.scratch.vm?.runtime, thread);
  }

  /** All receivers of an event share it, so nothing can take its place or change it. */
  private refuseEvent(name: string): void {
    if (name === EVENT_NAME) throw new StructuredDataError('INVALID_NAME', `${EVENT_NAME} is the event being handled, and cannot be changed.`);
  }

  private registryFor(target: object): Map<string, StructuredDataBinding> {
    let registry = this.registries.get(target);
    if (!registry) {
      registry = new Map();
      this.registries.set(target, registry);
    }
    return registry;
  }

  private setBinding(
    target: object,
    name: string,
    value: JsonValue,
    nativeRepresentation?: 'json' | 'yaml',
    schemaRef?: SchemaReference
  ): void {
    this.refuseEvent(name);
    const registry = this.registryFor(target);
    const previous = registry.get(name);
    const retainedRepresentation =
      nativeRepresentation ?? previous?.nativeRepresentation ?? 'json';
    // A plain parse rebinds the name from scratch and drops any schema the old value carried;
    // a path update keeps the binding's schema so later candidates stay checked.
    const retainedSchemaRef =
      schemaRef ?? (nativeRepresentation === undefined ? previous?.schemaRef : undefined);
    registry.set(name, {
      value,
      revision: this.nextRevision,
      nativeRepresentation: retainedRepresentation,
      ...(retainedSchemaRef === undefined ? {} : {schemaRef: retainedSchemaRef})
    });
    this.nextRevision += 1;
  }

  private name(value: unknown): string {
    const name = this.scratch.Cast.toString(value).trim();
    if (name.length === 0) {
      throw new StructuredDataError('INVALID_NAME', 'Structured data name cannot be empty.');
    }
    return name;
  }

  private dataNotFound(name: string): never {
    throw new StructuredDataError('DATA_NOT_FOUND', `Structured data does not exist: ${name}`);
  }

  private currentIteration(thread: object): ActiveIteration {
    const current = this.iterationStacks.get(thread)?.at(-1);
    if (!current) {
      throw new StructuredDataError(
        'ITERATION_CONTEXT_REQUIRED',
        'This reporter is only valid inside an active iteration.'
      );
    }
    return current;
  }

  /** Reads a path relative to the innermost entry; the loop context is checked before the path. */
  private currentValueAt(thread: object, rawPath: unknown): JsonValue {
    const {value} = this.currentIteration(thread);
    return getAtPath(value, this.path(rawPath));
  }

  private stackFor(thread: object): ActiveIteration[] {
    let stack = this.iterationStacks.get(thread);
    if (!stack) {
      stack = [];
      this.iterationStacks.set(thread, stack);
    }
    return stack;
  }

  private path(value: unknown) {
    return parsePath(this.scratch.Cast.toString(value));
  }

  private clearRuntimeState(): void {
    this.observations.clear();
    for (const projection of this.sourceProjections) projection.clear();
    this.namedDataProvider?.clearSession();
    this.registries = new WeakMap();
    this.schemaRegistries = new WeakMap();
    this.schemaDrafts = new WeakMap();
    this.iterationStacks = new WeakMap();
    this.observationEpoch += 1;
    this.nextRevision = 1;
  }

  private toScratchBlock(block: BlockDefinition): Record<string, unknown> {
    const failing = canFail(block.opcode);
    return {
      opcode: block.opcode,
      func: blockMethod(block.opcode),
      blockType: this.scratch.BlockType[block.blockType],
      text: ((isJapanese(this.scratch.translate) ? japanese[block.opcode] : undefined) ?? this.scratch.translate(block.text))
        + (failing ? ` [${FAILURE_ARGUMENT}]` : ''),
      ...(failing && this.hidesDefaultFailureMode && !SOURCE_EDITOR_OPCODES.has(block.opcode)
        ? {extensions: [HIDE_DEFAULT_EXTENSION]} : {}),
      arguments: Object.fromEntries(
        Object.entries(block.arguments).map(([name, argument]) => [
          name,
          {
            type: this.scratch.ArgumentType[argument.type],
            defaultValue: argument.defaultValue,
            ...(argument.menu === undefined ? {} : {menu: argument.menu})
          }
        ] as [string, unknown]).concat(failing ? [[FAILURE_ARGUMENT, {
          type: this.scratch.ArgumentType.STRING, defaultValue: 'continue', menu: FAILURE_MENU
        }]] : [])
      )
    };
  }
}
