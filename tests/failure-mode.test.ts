import {afterEach, expect, it, vi} from 'vitest';
import {StructuredDataExtension} from '../src/extension.js';
import {HIDE_DEFAULT_EXTENSION, registerHideDefault} from '../src/failure-mode.js';

afterEach(() => vi.unstubAllGlobals());

type Run = (args: Record<string, unknown>, util: unknown) => unknown;
interface Info {
  blocks: {opcode: string; func: string; text: string; extensions?: string[]; arguments: Record<string, unknown>}[];
  menus: Record<string, {items: unknown[]}>;
}

/** Just enough of a page for the notice, whose looks are checked in a browser instead. */
function fakeDocument() {
  const element = (): Record<string, unknown> => {
    const children: Record<string, unknown>[] = [];
    const self: Record<string, unknown> = {
      style: {}, dataset: {}, children, setAttribute: (name: string, value: string) => {self[name] = value;},
      addEventListener: (_type: string, listener: () => void) => {self.click = listener;},
      append: (...items: Record<string, unknown>[]) => {
        for (const item of items) children.push(Object.assign(item, {remove: () => children.splice(children.indexOf(item), 1)}));
      },
      get firstElementChild() {return children[0];}
    };
    return self;
  };
  const body = element();
  const stack = () => (body.children as Record<string, unknown>[])[0];
  const notice = () => (stack()?.children as Record<string, unknown>[] | undefined)?.[0];
  return {
    page: {createElement: element, createElementNS: element, getElementById: () => stack() ?? null, body},
    lines: () => ((notice()?.children as Record<string, unknown>[] | undefined)?.[1]?.children as {textContent: string}[] ?? [])
      .map(({textContent}) => textContent),
    closeButton: () => (notice()!.children as Record<string, unknown>[])[2]!
  };
}

function setup({editor = false, blockly = undefined as unknown, targets = [] as object[], forms = true} = {}) {
  const listeners = new Map<string, () => void>();
  const page = fakeDocument();
  const retireThread = vi.fn();
  const visualReport = vi.fn();
  const refreshBlocks = vi.fn(async () => undefined);
  if (editor) vi.stubGlobal('document', page.page);
  const scratch = {
    BlockType: {COMMAND: 'command', REPORTER: 'reporter', BOOLEAN: 'boolean', LOOP: 'loop'},
    ArgumentType: {STRING: 'string', NUMBER: 'number'}, Cast: {toString: String, toNumber: Number},
    translate: (text: string) => text,
    ...(editor ? {gui: {getBlockly: async () => blockly,
      ...(forms ? {blockEditors: {apiVersion: 1, registerFixedInputEditor: () => () => {}}} : {})}} : {}),
    vm: {extensionManager: {refreshBlocks}, runtime: {
      targets, visualReport, sequencer: {retireThread},
      on: (event: string, listener: () => void) => {listeners.set(event, listener);}, off() {}
    }}
  };
  const extension = new StructuredDataExtension(scratch as unknown as typeof Scratch, true);
  const util = {target: {getName: () => 'Cat'}, stackFrame: {} as Record<string, unknown>, startBranch: vi.fn(),
    thread: {peekStack: () => 'block-1'} as Record<string, unknown>};
  const info = () => extension.getInfo() as unknown as Info;
  const run = (opcode: string, args: Record<string, unknown> = {}, using: unknown = util) => {
    const {func} = info().blocks.find(block => block.opcode === opcode)!;
    return (extension as unknown as Record<string, Run>)[func]!(args, using);
  };
  return {extension, info, run, util, listeners, retireThread, visualReport, refreshBlocks, page, lastError: () => run('lastError')};
}
const ready = () => new Promise(resolve => setTimeout(resolve));

it('continues by default with an empty result, keeps the data, and reports the reason until a success', () => {
  const {run, lastError, util, retireThread} = setup();
  run('parseJson', {TEXT: '{"a":1}', NAME: 'data'});
  expect(lastError()).toBe('');
  expect(run('parseJson', {TEXT: '{', NAME: 'data'})).toBeUndefined();
  expect(lastError()).toMatch(/^INVALID_JSON: .*\(name: data\)$/u);
  expect(run('toJson', {NAME: 'data'})).toBe('{"a":1}');
  expect(lastError()).toBe('');
  expect(run('getJsonAtPath', {NAME: 'data', PATH: '$.b', ON_ERROR: 'continue'})).toBe('');
  expect(lastError()).toMatch(/^PATH_NOT_FOUND: .*name: data, path: \$\.b\)$/u);
  expect(run('hasStructuredData', {NAME: ''})).toBe(false);
  expect(lastError()).toMatch(/^INVALID_NAME/u);
  expect(run('forEachAtPath', {NAME: 'missing', PATH: '$', MAX: 1})).toBeUndefined();
  expect(util.startBranch).not.toHaveBeenCalled();
  expect(lastError()).toMatch(/^DATA_NOT_FOUND/u);
  expect(retireThread).not.toHaveBeenCalled();
});

it('stops only the script that failed when asked to', () => {
  const {run, lastError, util, retireThread} = setup();
  expect(run('toJson', {NAME: 'missing', ON_ERROR: 'stop'})).toBe('');
  expect(retireThread.mock.calls).toEqual([[util.thread]]);
  expect(lastError()).toMatch(/^DATA_NOT_FOUND/u);
});

it('still throws from the methods other code calls directly', () => {
  const {extension, util} = setup();
  expect(() => extension.toJson({NAME: 'missing'}, util as never)).toThrow('DATA_NOT_FOUND');
});

it('keeps a failure from a loop body when the loop comes round again', () => {
  const {run, lastError, util} = setup();
  run('parseJson', {TEXT: '[1]', NAME: 'data'});
  const loop = {NAME: 'data', PATH: '$', MAX: 5};
  run('forEachAtPath', loop);
  run('toJson', {NAME: 'missing'}, {...util, stackFrame: {}});
  run('forEachAtPath', loop);
  expect(lastError()).toMatch(/^DATA_NOT_FOUND/u);
});

it('ignores monitors, and clears at the green flag and on loading', () => {
  const {run, lastError, util, listeners} = setup();
  const monitor = {...util, thread: {updateMonitor: true}};
  expect(run('toJson', {NAME: 'missing'}, monitor)).toBe('');
  expect(lastError()).toBe('');
  for (const event of ['PROJECT_START', 'PROJECT_LOADED']) {
    run('toJson', {NAME: 'missing'});
    run('hasStructuredData', {NAME: 'x'}, monitor);
    expect(lastError()).not.toBe('');
    listeners.get(event)!();
    expect(lastError()).toBe('');
  }
});

it('warns in the editor once per block and error, and again after the green flag', async () => {
  const {run, page, util, visualReport, listeners} = setup({editor: true});
  await ready();
  run('toJson', {NAME: 'missing'});
  run('toJson', {NAME: 'missing'});
  expect(page.lines()).toEqual([expect.stringMatching(/^Cat: DATA_NOT_FOUND/u)]);
  expect(visualReport.mock.calls).toEqual([[util.target, 'block-1', expect.stringMatching(/^DATA_NOT_FOUND/u)]]);
  run('toJson', {NAME: ''});
  expect(page.lines()).toHaveLength(2);
  expect(page.closeButton()).toMatchObject({title: 'Close', 'aria-label': 'Close'});
  (page.closeButton().click as () => void)();
  run('toJson', {NAME: 'missing'});
  expect(page.lines()).toEqual([]);
  listeners.get('PROJECT_START')!();
  run('toJson', {NAME: 'missing'});
  expect(page.lines()).toHaveLength(1);
});

it('gives stored blocks without the setting its default once, and leaves others alone', () => {
  const block = (opcode: string, fields = {}) => ({opcode, fields: fields as Record<string, unknown>});
  const id = 'kubohiroyastructureddata_';
  const blocks = {old: block(id + 'toJson'), stop: block(id + 'toJson', {ON_ERROR: {name: 'ON_ERROR', value: 'stop'}}),
    none: block(id + 'lastError'), other: block('motion_movesteps')};
  const targets: object[] = [];
  const {listeners} = setup({targets});
  targets.push({isOriginal: true, blocks: {_blocks: blocks}});
  listeners.get('PROJECT_LOADED')!();
  expect(blocks.old.fields).toEqual({ON_ERROR: {name: 'ON_ERROR', value: 'continue'}});
  expect(blocks.stop.fields.ON_ERROR).toEqual({name: 'ON_ERROR', value: 'stop'});
  expect(blocks.none.fields).toEqual({});
  expect(blocks.other.fields).toEqual({});
});

it('hides the default on blocks whose form edits it, only when both the form and Blockly allow it', async () => {
  const register = vi.fn();
  const hidden = (info: Info) => info.blocks.filter(({extensions}) => extensions).map(({opcode}) => opcode);
  const {info, refreshBlocks} = setup({editor: true, blockly: {Extensions: {ALL_: {}, register}}});
  expect(hidden(info())).toEqual([]);
  await ready();
  expect(register).toHaveBeenCalledWith(HIDE_DEFAULT_EXTENSION, expect.any(Function));
  expect(refreshBlocks).toHaveBeenCalledWith('kubohiroyastructureddata');
  expect(hidden(info())).toContain('toJson');
  for (const opcode of ['parseJson', 'parseYaml', 'setJsonAtPath', 'lastError']) expect(hidden(info())).not.toContain(opcode);
  const withoutForms = setup({editor: true, forms: false, blockly: {Extensions: {ALL_: {}, register}}});
  await ready();
  expect(hidden(withoutForms.info())).toEqual([]);
});

it('shows the setting exactly while it is not the default, at every render', () => {
  let init!: (this: unknown) => void;
  expect(registerHideDefault({Extensions: {ALL_: {}, register: (_name, value) => {init = value as typeof init;}}})).toBe(true);
  expect(registerHideDefault({Extensions: {ALL_: {[HIDE_DEFAULT_EXTENSION]: 1}, register: () => {throw new Error('twice');}}})).toBe(true);
  expect(registerHideDefault({})).toBe(false);
  const field = {value: 'continue', visible: true, getValue: () => field.value, setVisible: (value: boolean) => {field.visible = value;}};
  const render = vi.fn();
  const block = {getField: () => field, render: render as (bubble?: boolean) => void};
  init.call(block);
  expect(field.visible).toBe(false);
  field.value = 'stop';
  block.render(false);
  expect(field.visible).toBe(true);
  expect(render).toHaveBeenCalledWith(false);
});
