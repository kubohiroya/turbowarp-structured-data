// Optional host-level smoke test. Pass the built catalog and trace repository roots.
import process from "node:process";
import console from "node:console";
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createExtension} from '../lib-module/src/bundle-module.js';

const [catalogRoot, traceRoot] = process.argv.slice(2);
if (!catalogRoot || !traceRoot) throw Error('Expected paths to the built catalog and algorithm-trace');
const moduleAt = root => import(pathToFileURL(resolve(root, 'dist/index.js')).href);
const {Catalog} = await moduleAt(catalogRoot);
const {getTraceHub} = await moduleAt(traceRoot);
const example = name => readFileSync(resolve(catalogRoot, 'examples', name), 'utf8');
const catalog = new Catalog();
catalog.register(example('array.yaml'), JSON.parse(example('references.json')));
const initial = catalog.initial('array', '1.0.0');
const runtime = {on() {}, off() {}};
const util = {thread: {}, target: {}, stackFrame: {}, startBranch() {}};
globalThis.STRUCTURED_DATA_MVP = true;
const extension = createExtension({
  vm: {runtime}, BlockType: {}, ArgumentType: {}, translate: String,
  Cast: {toString: String, toNumber: Number, toBoolean: Boolean}
});
const root = {NAME: 'data', PATH: '$'};
const reset = () => extension.parseJson({...root, TEXT: JSON.stringify(initial)}, util);
const read = i => Number(extension.getTextAtPath({...root, PATH: '$[' + i + ']'}, util));
const sort = () => {
  for (let end = initial.length - 1; end > 0; --end) {
    for (let i = 0; i < end; i++) {
      if (read(i) > read(i+1)) extension.swapItems({...root, A: i, B: i+1}, util);
    }
  }
  return JSON.parse(extension.toJson(root, util));
};
reset();
const baseline = sort();
assert.deepEqual(baseline, [1,2,3,3]);
reset();
const hub = getTraceHub(runtime);
const session = hub.start('sort');
const events = [];
session.subscribe({targetId: 'test'}, event => events.push(event));
const off = extension.observe(util.target, {targetId: 'test'}, session);
assert.deepEqual(sort(), baseline);
assert.equal(events[0].op, 'snapshot');
assert.equal(events.filter(event => event.op === 'swap').length, 3);
assert.equal(events.filter(event => event.op === 'read').length, 13);
assert.deepEqual(events[0].diff.value, initial);
assert.deepEqual(events.map(event => event.sequence), events.map((_,i) => i+1));
off();
hub.dispose();
await extension.dispose();
console.log('Catalog → structured data → trace: same result, 1 snapshot, 13 reads, 3 swaps.');
