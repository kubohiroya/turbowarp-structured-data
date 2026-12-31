import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {DATA_PORT, EVENTS_PORT, type DataPort} from '../src/data-port.js';
import {StructuredDataExtension} from '../src/extension.js';

let runtime: Record<symbol, unknown> & {on: ReturnType<typeof vi.fn>};
const port = () => runtime[DATA_PORT] as DataPort | undefined;
const utility = (target: object, thread = {}) => ({target, thread, stackFrame: {}, startBranch: vi.fn()});

beforeEach(() => {
  runtime = {on: vi.fn()};
  vi.stubGlobal('Scratch', {
    BlockType: {}, ArgumentType: {}, Cast: {toString: String, toNumber: Number}, translate: (text: string) => text, vm: {runtime}
  });
});
afterEach(() => vi.unstubAllGlobals());

it('lets another extension read and keep values as they are', async () => {
  const extension = new StructuredDataExtension(Scratch, true);
  const [cat, dog] = [utility({}), utility({})];
  extension.parseJson({TEXT: '{"score":80}', NAME: 'info'}, cat);
  const value = port()!.read(cat.target, 'info')!;
  expect(value).toEqual({score: 80});
  expect(port()!.read(dog.target, 'info')).toBeUndefined();
  port()!.write(dog.target, ' kept ', {detail: value});
  expect((port()!.read(dog.target, 'kept') as {detail: unknown}).detail).toBe(value);
  // An update leaves what the other one has.
  extension.setJsonAtPath({NAME: 'info', PATH: '$.score', VALUE: '1'}, cat);
  expect(extension.getTextAtPath({NAME: 'kept', PATH: '$.detail.score'}, dog)).toBe('80');
  expect(() => port()!.write(dog.target, ' ', 1)).toThrow('cannot be empty');
  await extension.dispose();
  expect(port()).toBeUndefined();
  new StructuredDataExtension(Scratch, false);
  expect(port()).toBeUndefined();
});

it('reads the event that a script handles under a name that nothing can change', () => {
  const extension = new StructuredDataExtension(Scratch, true);
  const handler = utility({});
  const other = utility(handler.target);
  const event = {type: 'scored', detail: {items: [1, 2]}};
  const NAME = '@event';
  expect(extension.hasStructuredData({NAME}, handler)).toBe(false);
  runtime[EVENTS_PORT] = {eventOf: (thread: object) => (thread === handler.thread ? event : undefined)};

  expect(extension.hasStructuredData({NAME}, handler)).toBe(true);
  expect(extension.getTextAtPath({NAME, PATH: '$.type'}, handler)).toBe('scored');
  extension.forEachAtPath({NAME, PATH: '$.detail.items', MAX: 5}, handler);
  expect(extension.currentTextAtPath({PATH: '$'}, handler)).toBe('1');
  extension.parseJson({TEXT: '{}', NAME: 'copy'}, handler);
  extension.copyAtPath({FROM: NAME, SOURCE: '$.detail', NAME: 'copy', PATH: '$'}, handler);
  expect(extension.toJson({NAME: 'copy'}, handler)).toBe('{"items":[1,2]}');

  expect(extension.hasStructuredData({NAME}, other)).toBe(false);
  expect(() => extension.toJson({NAME}, other)).toThrow('only there while a script handles an event');
  for (const change of [
    () => extension.parseJson({TEXT: '1', NAME}, handler),
    () => extension.setJsonAtPath({NAME, PATH: '$.type', VALUE: '1'}, handler),
    () => extension.deleteAtPath({NAME, PATH: '$.type'}, handler),
    () => extension.appendJson({NAME, PATH: '$.detail.items', VALUE: '3'}, handler),
    () => extension.deleteStructuredData({NAME}, handler)
  ]) expect(change).toThrow('cannot be changed');
  expect(event).toEqual({type: 'scored', detail: {items: [1, 2]}});
});
