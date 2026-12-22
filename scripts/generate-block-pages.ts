import {readFile, writeFile} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
import definitions from '../src/block-definitions.json' with {type: 'json'};

const url = new URL('../docs/index.html', import.meta.url);
// A separate generator owns the fixed-input paragraph and checks its exact placement.
const page = (await readFile(url, 'utf8')).replace(
  /<!-- BEGIN FIXED INPUT HELP -->[\s\S]*?<!-- END FIXED INPUT HELP -->/g, ''
);
const {blocks} = definitions;
const menus: Record<string, {items: string[]}> = definitions.menus;
const escape = (value: unknown) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const code = (text: unknown) => '<code>' + escape(text) + '</code>';
const toc: string[] = [];
const articles: string[] = [];
const ids = new Set<string>();

for (const block of blocks) {
  assert.match(block.opcode, /^[A-Za-z][A-Za-z0-9_]*$/);
  const id = 'block-' + block.opcode;
  assert(!ids.has(id), 'Duplicate opcode ' + id);
  ids.add(id);
  assert(block.description.trim() && block.text.trim(), 'Missing description or text for ' + id);
  toc.push(`<li><a href="#${id}">${code(block.text)}</a></li>`);
  const rows = Object.entries(block.arguments).map(([key, arg]) => {
    const choices = 'menu' in arg && arg.menu ? menus[String(arg.menu)]?.items : [];
    assert(choices, 'Unknown menu in ' + id);
    return `<tr><th scope="row">${code(key)}</th><td>${escape(arg.type)}</td>` +
      `<td>${code(arg.defaultValue)}</td><td>${choices.map(code).join(', ')}</td></tr>`;
  });
  const table = rows.length === 0 ? '<p>No arguments.</p>' :
    '<div class="block-reference-table"><table><thead><tr><th>Argument</th><th>Type</th>' +
    '<th>Default value</th><th>Menu choices</th></tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
  articles.push(`<article id="${id}" class="block-reference-entry"><h3>${code(block.text)}</h3>` +
    `<p>${escape(block.description)}</p><p>Block type: ${escape(block.blockType)}. Opcode: ${code(block.opcode)}. ` +
    `<a href="#${id}">Permanent link</a></p>${table}</article>`);
}

const begin = '<nav aria-label="Block reference">';
const end = '<p><a href="https://github.com/kubohiroya/turbowarp-structured-data/blob/main/README.md">';
const start = page.indexOf(begin);
const stop = page.indexOf(end, start);
assert(start >= 0 && stop > start && page.lastIndexOf(begin) === start, 'Invalid reference section');
const next = page.slice(0, start).replace(/\b\d+ blocks\b/g, blocks.length + ' blocks') +
  begin + '<ul>\n' + toc.join('\n') + '\n</ul></nav>\n' + articles.join('\n') + '\n' + page.slice(stop);
for (const id of ids) {
  assert.equal(next.split(`id="${id}"`).length, 2, 'Missing or duplicate anchor ' + id);
}
for (const html of [next, await readFile(new URL('ja/index.html', url), 'utf8')]) {
  for (const link of html.matchAll(/href="(?:\.\.\/)?#(block-[^"]+)"/g)) {
    assert(ids.has(link[1]!), 'Broken block link ' + link[1]);
  }
}
if (process.argv.includes('--check')) {
  assert(page === next, 'Outdated or missing block reference. Run pnpm run docs.');
} else if (next !== page) {
  await writeFile(url, next);
}
