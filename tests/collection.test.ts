import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {StructuredDataExtension} from '../src/extension.js';
import definitions from '../src/block-definitions.json';
import fixture from './fixtures/collection-parity.json';
import type {ObservationSink} from '../src/observation.js';

const root = {NAME: 'data', PATH: '$'};
const utility = () => ({target: {}, thread: {}, stackFrame: {}, startBranch: vi.fn()});
const listeners = new Map<string, () => void>();
let e: StructuredDataExtension;
let u: ReturnType<typeof utility>;
const load = (TEXT: string, NAME = 'data') => e.parseJson({TEXT, NAME}, u);
const read = () => e.toJson(root, u);
beforeEach(() => {
  listeners.clear();
  vi.stubGlobal('Scratch', {
    Cast: {toString: String, toNumber: Number}, translate: String, ArgumentType: {}, BlockType: {},
    vm: {runtime: {on: (event: string, listener: () => void) => listeners.set(event, listener)}}
  });
  e = new StructuredDataExtension(Scratch, true, false, true);
  u = utility();
});
afterEach(() => vi.unstubAllGlobals());

it('executes the compiler fixture against the corresponding manifest opcodes', () => {
  for (const [name, value] of Object.entries(fixture.initial)) load(JSON.stringify(value), name);
  for (const step of fixture.steps) {
    const block = definitions.blocks.find(b => b.server.irOperation === step.operation)!;
    const invoke = () => Reflect.apply(Reflect.get(e, block.opcode), e, [step.args, u]);
    if (step.error) {
      const previous = read();
      expect(() => invoke()).toThrow(step.error);
      expect(read()).toBe(previous);
    } else {
      expect(invoke()).toEqual(step.result);
      if (step.value) expect(JSON.parse(read())).toEqual(step.value);
    }
  }
});

it('distinguishes six types, snapshots overlapping paths and isolates targets', () => {
  load('["3",3,false,null,[],{},""]');
  expect(Array.from({length: 7}, (_, i) => e.typeAtPath({...root, PATH: '$[' + i + ']'}, u)))
    .toEqual(['string','number','boolean','null','array','object','string']);
  load('{"a":1}');
  const copy = {...root, FROM: 'data', SOURCE: '$', PATH: '$.b'};
  e.copyAtPath(copy, u);
  expect(read()).toBe('{"a":1,"b":{"a":1}}');
  e.copyAtPath({...copy, SOURCE: '$.b', PATH: '$'}, u);
  expect(read()).toBe('{"a":1}');
  expect(() => e.copyAtPath({...copy, PATH: '$.x.y'}, u)).toThrow('PATH_NOT_FOUND');
  expect(() => e.copyAtPath(copy, utility())).toThrow('DATA_NOT_FOUND');
  load('[]', 'template');
  for (const NAME of ['data','second']) {
    load('null', NAME);
    e.copyAtPath({...copy, FROM: 'template', NAME, PATH: '$'}, u);
  }
  e.appendJson({...root, VALUE: '1'}, u);
  for (const NAME of ['template','second']) expect(e.toJson({NAME}, u)).toBe('[]');
});

it('checks zero-based positions, type and the iteration snapshot', () => {
  load('[]');
  const insert = (INDEX: unknown) => e.insertJson({...root, INDEX, VALUE: '2'}, u);
  for (const index of [-1, 0.5, 1, 'bad', '']) expect(() => insert(index)).toThrow('INDEX_OUT_OF_RANGE');
  expect(() => e.swapItems({...root, A: 0, B: 0}, u)).toThrow('INDEX_OUT_OF_RANGE');
  insert(0);
  insert('1');
  e.forEachAtPath({...root, MAX: 5}, u);
  e.insertJson({...root, INDEX: 1, VALUE: '3'}, u);
  e.forEachAtPath({...root, MAX: 5}, u);
  expect(e.currentValueJson({}, u)).toBe('2');
  expect(read()).toBe('[2,3,2]');
  load('{}');
  expect(() => insert(0)).toThrow('TYPE_MISMATCH');
});

it('checks whole candidates before commit', () => {
  load('['.repeat(64) + '0' + ']'.repeat(64), 'deep');
  load('[0]');
  expect(() => e.copyAtPath({...root, PATH: '$[0]', FROM: 'deep', SOURCE: '$'}, u)).toThrow('PARSE_LIMIT_EXCEEDED');
  expect(read()).toBe('[0]');
  load(JSON.stringify(Array(49999).fill(1)));
  expect(() => e.appendJson({...root, VALUE: '1'}, u)).toThrow('PARSE_LIMIT_EXCEEDED');
  expect(e.lengthAtPath(root, u)).toBe(49999);
});

function recorder() {
  const events: Array<Parameters<ObservationSink['emit']>[0] &
    ReturnType<Parameters<ObservationSink['emit']>[1]>> = [];
  const sink: ObservationSink = {
    hasSubscribers: () => true, emit: (header, payload) => events.push({...header, ...payload()})
  };
  return {events, sink};
}

it('attributes nested reporters to their own blocks in interpreted and compiled scripts', () => {
  load('[3,1]');
  const {events, sink} = recorder();
  e.observe(u.target, {targetId: 'T'}, sink);
  let id = 'left';
  u.thread = {peekStack: () => 'if', peekStackFrame: () => ({op: {id}})};
  e.getTextAtPath({...root, PATH: '$[0]'}, u);
  id = 'right';
  e.getTextAtPath({...root, PATH: '$[1]'}, u);
  u.thread = {isCompiled: true, peekStack: () => 'compiled', peekStackFrame: () => ({op: {id}})};
  read();
  u.thread = {peekStack: () => 'fallback'};
  read();
  u.thread = {};
  read();
  expect(events.slice(1).map(event => event.blockId)).toEqual(['left', 'right', 'compiled', 'fallback', undefined]);
});

it('observes committed revisions, links copies and rejects invalid candidates atomically', () => {
  const schema = {SCHEMA_ID: 'pair', VERSION: '1.0.0'};
  e.defineSchema({...schema, TEXT: '{"type":"array","maxItems":2}'}, u);
  e.parseJsonWithSchema({...schema, NAME: 'data', TEXT: '[1,2]'}, u);
  const {events, sink} = recorder();
  const off = e.observe(u.target, {targetId: 'T', cloneId: 'C'}, sink);
  e.swapItems({...root,A: 0,B: 1}, u);
  e.swapItems({...root,A: 0,B: 0}, u);
  expect(() => e.appendJson({...root,VALUE: '3'}, u)).toThrow('SCHEMA_VALIDATION_FAILED');
  expect(() => e.copyAtPath({...root, FROM: 'data', SOURCE: '$[0]'}, u)).toThrow('SCHEMA_VALIDATION_FAILED');
  expect(read()).toBe('[2,1]');
  e.parseJson({NAME: 'data',TEXT: '[]'}, utility());
  off();
  read();
  expect(events.map(x => x.op)).toEqual(['snapshot','swap','swap','insert','write','read']);
  expect(events.map(x => x.afterRevision)).toEqual(['1','2','2','2','2','2']);
  expect(events[0]).toMatchObject({cloneId:'C',diff:{value:[1,2]}});
  expect(events[3]?.error?.code).toBe('SCHEMA_VALIDATION_FAILED');
  expect(events[4]?.diff).toMatchObject({from:{name:'data',path:'$[0]',revision:'2'}});
});

it('keeps read-only search observable and isolates re-entry, errors and stop', () => {
  const {events,sink} = recorder();
  e.observe(u.target, {targetId:'T'}, {hasSubscribers: () => true, emit() { read(); throw Error('observer'); }});
  e.observe(u.target, {targetId:'T'}, sink);
  load('[1,2,3]');
  const search = () => e.getTextAtPath({...root, PATH:'$[1]'}, u);
  expect(search()).toBe('2');
  expect(() => e.getTextAtPath({...root, PATH:'$[3]'}, u)).toThrow('INDEX_OUT_OF_RANGE');
  e.deleteStructuredData(root,u);
  listeners.get('PROJECT_STOP_ALL')!();
  load('[1,2,3]');
  expect(search()).toBe('2');
  expect(events.map(x => x.op)).toEqual(['write','read','read','delete']);
  expect(events[2]?.error?.code).toBe('INDEX_OUT_OF_RANGE');
  expect(events[3]?.diff).toMatchObject({deleted:true});
});

it('counts the loop snapshot once and ignores reads of its local entries', () => {
  const {events, sink} = recorder();
  load('[1,2]');
  e.observe(u.target, {targetId:'T'}, sink);
  const loop = () => e.forEachAtPath({...root, MAX: 2}, u);
  loop();
  e.currentValueJson({},u);
  loop();
  loop();
  expect(events.map(x => x.op)).toEqual(['snapshot','read']);
  listeners.get('PROJECT_LOADED')!();
  load('[]');
  expect(events).toHaveLength(2);
});

it('does not build unrequested payloads or expose mutable storage', () => {
  load('[1]');
  const emit = vi.fn();
  e.observe(u.target, {targetId:'T'}, {hasSubscribers: () => false, emit});
  const {events, sink} = recorder();
  e.observe(u.target, {targetId:'T'}, sink);
  (events[0]!.diff as {value: number[]}).value.push(4);
  expect(read()).toBe('[1]');
  expect(emit).not.toHaveBeenCalled();
});

it('lists only target metadata and invalidates tokens across recreation and stop', () => {
  e = new StructuredDataExtension(Scratch, true, true);
  const other = utility();
  const NAME = ['runtime', 9].join('-');
  load('[123456]', NAME);
  e.parseJson({NAME, TEXT: 'false'}, other);
  const list = () => e.listObservationCandidates(u.target);
  const first = list()[0]!;
  expect(first).toEqual({reference: {namespace: 'structured', kind: 'structured', scope: 'target', name: NAME},
    revision: expect.any(String), observable: true});
  const provider = e.getNamedDataProvider()!;
  expect(provider.listObservationCandidates('target', {target: u.target})).toEqual(list());
  expect(provider.listObservationCandidates('project', {project: {}})).toEqual([]);
  expect(e.listObservationCandidates(other.target)[0]?.revision).not.toBe(first.revision);
  e.deleteStructuredData({NAME}, u);
  expect(list()).toEqual([]);
  load('[]', NAME);
  expect(list()[0]?.revision).not.toBe(first.revision);
  listeners.get('PROJECT_STOP_ALL')!();
  expect(list()).toEqual([]);
  load('[]', NAME);
  expect(list()[0]?.revision).not.toBe(first.revision);
  listeners.get('PROJECT_LOADED')!();
  expect(list()).toEqual([]);
});

it('keeps the same logical trace and result without the named-data registry', () => {
  const run = (enumerate: boolean) => {
    u = utility();
    const {events, sink} = recorder();
    const off = e.observe(u.target, {targetId: 'T'}, sink);
    load('[3,1]');
    if (enumerate) expect(e.listObservationCandidates(u.target)).toHaveLength(1);
    const result = read();
    off();
    return {result, ops: events.map(event => event.op)};
  };
  const baseline = run(false);
  expect(baseline.ops.length).toBeGreaterThan(0);
  expect(run(true)).toEqual(baseline);
});
