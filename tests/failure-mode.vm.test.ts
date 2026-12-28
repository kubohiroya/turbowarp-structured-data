// Runs failing blocks on a real headless VM, with and without the compiler.
// Set SCRATCH_VM_PATH to a scratch-vm checkout with its dependencies installed. Skipped otherwise.
import {createRequire} from 'node:module';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {StructuredDataExtension} from '../src/extension.js';

const vmPath = process.env.SCRATCH_VM_PATH;
const ID = 'kubohiroyastructureddata';
type Inputs = Record<string, string | Node>;
interface Node {opcode: string; inputs: Inputs; fields: Record<string, unknown>; body?: Node[]}
interface VM {
  runtime: {greenFlag(): void; _step(): void; targets: {lookupVariableById(id: string): {value: unknown}}[]};
  extensionManager: {_registerInternalExtension(extension: unknown): string; _loadedExtensions: Map<string, string>};
  setCompilerOptions(options: {enabled: boolean}): void;
  loadProject(project: unknown): Promise<void>;
  toJSON(): string;
  quit(): void;
}

const sd = (opcode: string, inputs: Inputs = {}, mode?: string): Node =>
  ({opcode: `${ID}_${opcode}`, inputs, fields: mode ? {ON_ERROR: [mode, null]} : {}});
const set = (name: string, value: string | Node): Node =>
  ({opcode: 'data_setvariableto', inputs: {VALUE: value}, fields: {VARIABLE: [name, name]}});

function project(scripts: Node[][], names: string[]) {
  const blocks: Record<string, Record<string, unknown>> = {};
  let count = 0;
  const place = ({opcode, inputs, fields, body}: Node, parent: string | null): string => {
    const id = `b${count++}`;
    const placed: Record<string, unknown> = {};
    blocks[id] = {opcode, next: null, parent, inputs: placed, fields, shadow: false, topLevel: false};
    for (const [name, value] of Object.entries(inputs)) {
      placed[name] = typeof value === 'string' ? [1, [10, value]] : [3, place(value, id), [10, '']];
    }
    if (body) placed.SUBSTACK = [2, stack(body, id)];
    return id;
  };
  const stack = (nodes: Node[], parent: string): string => {
    const ids = nodes.map(node => place(node, parent));
    ids.forEach((id, index) => {blocks[id]!.next = ids[index + 1] ?? null;});
    return ids[0]!;
  };
  for (const script of scripts) {
    const hat = place({opcode: 'event_whenflagclicked', inputs: {}, fields: {}}, null);
    Object.assign(blocks[hat]!, {topLevel: true, x: 0, y: 0});
    blocks[hat]!.next = stack(script, hat);
  }
  return {targets: [{isStage: true, name: 'Stage', blocks, lists: {}, broadcasts: {}, comments: {}, currentCostume: 0,
    variables: Object.fromEntries(names.map(name => [name, [name, 'unset']])), sounds: [], volume: 100, layerOrder: 0, tempo: 60,
    videoTransparency: 50, videoState: 'off', textToSpeechLanguage: null,
    costumes: [{name: 'c', assetId: 'cd21514d0531fdffb22204e0ec5ed84a', md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
      dataFormat: 'svg', rotationCenterX: 0, rotationCenterY: 0}]}],
  monitors: [], extensions: [ID], meta: {semver: '3.0.0', vm: '0.2.0', agent: 'test'}};
}

describe.skipIf(!vmPath).each([true, false])('on a real VM, compiler=%s', enabled => {
  let vm: VM | undefined;
  afterEach(() => {vm?.quit(); vm = undefined; vi.unstubAllGlobals();});

  async function load(data: unknown) {
    vm?.quit();
    vm = new (createRequire(import.meta.url)(vmPath!) as new () => VM)();
    vm.setCompilerOptions({enabled});
    vi.stubGlobal('Scratch', {
      BlockType: {COMMAND: 'command', REPORTER: 'reporter', BOOLEAN: 'Boolean', LOOP: 'loop'},
      ArgumentType: {STRING: 'string', NUMBER: 'number'}, Cast: {toString: String, toNumber: Number},
      translate: (text: string) => text, vm
    });
    const service = vm.extensionManager._registerInternalExtension(new StructuredDataExtension(Scratch, true));
    vm.extensionManager._loadedExtensions.set(ID, service);
    await vm.loadProject(data);
    return vm;
  }
  function run(names: string[]) {
    vm!.runtime.greenFlag();
    for (let step = 0; step < 20; step++) vm!.runtime._step();
    return names.map(name => vm!.runtime.targets[0]!.lookupVariableById(name).value);
  }

  const schemaText = '{"type":"object","required":["n"]}';
  const failures: [string, string, Node[], (mode?: string) => Node][] = [
    ['invalid JSON', 'INVALID_JSON', [], mode => sd('parseJson', {TEXT: '{', NAME: 'x'}, mode)],
    ['missing name', 'DATA_NOT_FOUND', [], mode => set('value', sd('toJson', {NAME: 'none'}, mode))],
    ['missing path', 'PATH_NOT_FOUND', [], mode => set('value', sd('getJsonAtPath', {NAME: 'data', PATH: '$.b'}, mode))],
    ['type mismatch', 'TYPE_MISMATCH', [], mode => sd('appendJson', {VALUE: '1', NAME: 'data', PATH: '$'}, mode)],
    ['schema violation', 'SCHEMA_VALIDATION_FAILED', [sd('defineSchema', {SCHEMA_ID: 's', VERSION: '1.0.0', TEXT: schemaText})],
      mode => sd('parseJsonWithSchema', {TEXT: '{}', NAME: 'x', SCHEMA_ID: 's', VERSION: '1.0.0'}, mode)]
  ];
  const names = ['value', 'after', 'error', 'other'];
  const scripts = (before: Node[], failing: Node) => [
    [sd('parseJson', {TEXT: '{"a":1}', NAME: 'data'}), ...before, failing, set('error', sd('lastError')), set('after', 'reached')],
    [set('other', 'reached')]
  ];

  it.each(failures)('%s: continues by default, stops only its script when asked', async (_name, code, before, failing) => {
    for (const mode of [undefined, 'continue']) {
      await load(project(scripts(before, failing(mode)), names));
      const [, after, error, other] = run(names);
      expect([after, other]).toEqual(['reached', 'reached']);
      expect(error).toMatch(new RegExp(`^${code}: `, 'u'));
    }
    await load(project(scripts(before, failing('stop')), names));
    const [value, after, , other] = run(names);
    expect([value, after, other]).toEqual(['unset', 'unset', 'reached']);
  });

  it('skips the body of a loop that failed, and runs what follows', async () => {
    const loop = {...sd('forEachAtPath', {NAME: 'none', PATH: '$', MAX: '5'}), body: [set('value', 'ran')]};
    await load(project([[loop, set('after', 'reached')]], names));
    expect(run(names).slice(0, 2)).toEqual(['unset', 'reached']);
  });

  it('runs the body for every item of a list of more than 1000', async () => {
    const list = JSON.stringify(Array.from({length: 1500}, (_, index) => index));
    const loop = {...sd('forEachAtPath', {NAME: 'data', PATH: '$', MAX: '1500'}),
      body: [set('value', sd('currentValueJson')), {opcode: 'data_changevariableby', inputs: {VALUE: '1'}, fields: {VARIABLE: ['other', 'other']}}]};
    await load(project([[set('other', '0'), sd('parseJson', {TEXT: list, NAME: 'data'}), loop, set('after', 'reached')]], names));
    let result = run(names);
    for (let round = 0; round < 50 && result[1] !== 'reached'; round++) {
      vm!.runtime._step();
      result = names.map(name => vm!.runtime.targets[0]!.lookupVariableById(name).value);
    }
    expect([String(result[0]), result[1], result[3]]).toEqual(['1499', 'reached', 1500]);
  });

  it('keeps the setting through saving and loading', async () => {
    const saved = JSON.parse((await load(project(scripts([], failures[1]![3]('stop')), names))).toJSON());
    await load(saved);
    expect(run(names)[1]).toBe('unset');
  });
});
