import {PARSE_LIMITS} from './codecs.js';
import {getAtPath, setAtPath, StructuredDataError, type JsonValue, type PathSegment} from './core.js';

export function checkSize(root: JsonValue): void {
  let count = 0;
  function visit(value: JsonValue, depth: number): void {
    if (depth > PARSE_LIMITS.maxDepth || ++count > PARSE_LIMITS.maxNodes) {
      throw new StructuredDataError('PARSE_LIMIT_EXCEEDED', 'Updated value exceeds depth or node limit.');
    }
    if (value !== null && typeof value === 'object') {
      for (const child of Object.values(value)) visit(child, depth + 1);
    }
  }
  visit(root, 0);
}

type Edit = {kind: 'append'; value: JsonValue} |
  {kind: 'insert'; index: unknown; value: JsonValue} |
  {kind: 'swap'; a: unknown; b: unknown};

function position(raw: unknown, max: number): number {
  const n = typeof raw === 'string' && raw.trim() ? Number(raw) : raw;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > max) {
    throw new StructuredDataError('INDEX_OUT_OF_RANGE', 'Expected a zero-based array index.');
  }
  return n;
}

/** Return the original root for a valid identity swap, without issuing a revision. */
export function editArray(root: JsonValue, path: readonly PathSegment[], edit: Edit): JsonValue {
  const array = getAtPath(root, path);
  if (!Array.isArray(array)) throw new StructuredDataError('TYPE_MISMATCH', 'Expected an array.');
  const next = array.slice();
  if (edit.kind === 'swap') {
    const a = position(edit.a, array.length - 1);
    const b = position(edit.b, array.length - 1);
    if (a === b) return root;
    next[a] = array[b]!;
    next[b] = array[a]!;
  } else {
    const index = edit.kind === 'append' ? array.length : position(edit.index, array.length);
    next.splice(index, 0, edit.value);
  }
  return setAtPath(root, path, next);
}
