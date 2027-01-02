// What only this extension needs. `turbowarp-extension-tools repo check` runs first and checks
// what the whole family shares.
import {readFile} from 'node:fs/promises';

const errors: string[] = [];
const policy = JSON.parse(await readFile('repo-policy.json', 'utf8')) as {sharedSiteHeader: string};
const config = JSON.parse(await readFile('src/extension-config.json', 'utf8')) as {docsURI?: string};

for (const page of ['docs/index.html', 'docs/ja/index.html']) {
  const html = await readFile(page, 'utf8');
  if (!html.includes(policy.sharedSiteHeader)) errors.push(page + ' must load the family header');
}
if (config.docsURI !== 'https://kubohiroya.github.io/turbowarp-structured-data/') {
  errors.push('docsURI must target the English block reference');
}

if (errors.length > 0) {
  throw new Error(`Repository policy check failed:\n- ${errors.join('\n- ')}`);
}
