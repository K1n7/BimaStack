// Builds the app's design-system files from ../design-system, the copy of the BimaStack brand book.
//  - tokens.json  -> src/ui/tokens.css   (CSS custom properties, light and dark)
//  - bundle.js    -> src/ui/bundle.esm.js (the brand components as an ES module)
//  - bundle.css   -> src/ui/bundle.css
//  - index.d.ts   -> src/ui/bundle.d.ts
// Run with `npm run design-system`; dev and build run it for you.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ds = join(here, '..', '..', 'design-system');
const out = join(here, '..', 'src', 'ui');
mkdirSync(out, { recursive: true });

// ---- tokens.css
const t = JSON.parse(readFileSync(join(ds, 'tokens.json'), 'utf8'));
const byName = new Map(t.color.tokens.map((x) => [x.name, x]));
const resolve = (value, theme) => {
  let v = typeof value === 'object' ? value[theme] : value;
  let guard = 0;
  while (typeof v === 'string' && /^\{.+\}$/.test(v) && guard++ < 10) {
    const ref = byName.get(v.slice(1, -1));
    if (!ref) throw new Error('Unknown token reference ' + v);
    v = typeof ref.value === 'object' ? ref.value[theme] : ref.value;
  }
  return v;
};
const colour = (theme) => t.color.tokens.map((x) => `  --${x.name}: ${resolve(x.value, theme)};`).join('\n');
const flat = ['spacing', 'radius', 'size'].flatMap((fam) => t[fam].tokens.map((x) => `  --${x.name}: ${x.value};`));
const shadow = (theme) => t.shadow.tokens.map((x) => `  --${x.name}: ${typeof x.value === 'object' ? x.value[theme] : x.value};`).join('\n');
const fams = Object.entries(t.type.families).map(([k, v]) => `  --font-${k}: ${v};`);
const styles = t.type.groups.flatMap((g) => g.styles.map((s) => {
  const fam = `var(--font-${g.family})`;
  return `.type-${s.name} { font-family: ${fam}; font-size: ${s.fontSize}; line-height: ${s.lineHeight}; font-weight: ${s.fontWeight};${s.letterSpacing ? ` letter-spacing: ${s.letterSpacing};` : ''} }`;
}));
const css = `/* Generated from design-system/tokens.json by scripts/sync-design-system.mjs. Do not edit. */
:root, [data-theme="light"] {
${colour('light')}
${shadow('light')}
  color-scheme: light;
}
[data-theme="dark"] {
${colour('dark')}
${shadow('dark')}
  color-scheme: dark;
}
:root {
${flat.join('\n')}
${fams.join('\n')}
}
${styles.join('\n')}
`;
writeFileSync(join(out, 'tokens.css'), css);

// ---- bundle.esm.js: run the classic bundle against a private "window" that carries React.
const body = readFileSync(join(ds, 'bundle.js'), 'utf8');
if (/<\/script|<!--/.test(body)) throw new Error('bundle.js must not contain </script or <!--');
const names = JSON.parse(body.match(/@ds-bundle:\s*(\{.*?\})\s*\*\//)[1]).components.map((c) => c.name);
const esm = `/* Generated from design-system/bundle.js by scripts/sync-design-system.mjs. Do not edit. */
import * as React from 'react';
import * as ReactDOM from 'react-dom';
const scope = { React, ReactDOM };
(function (window) {
${body}
}).call(scope, scope);
const lib = scope.BimaStack;
${names.map((n) => `export const ${n} = lib.${n};`).join('\n')}
export default lib;
`;
writeFileSync(join(out, 'bundle.esm.js'), esm);
writeFileSync(join(out, 'bundle.css'), readFileSync(join(ds, 'bundle.css'), 'utf8'));
const dts = readFileSync(join(ds, 'index.d.ts'), 'utf8').replace(/declare global \{[\s\S]*?\n\}\n/, '');
writeFileSync(join(out, 'bundle.esm.d.ts'), dts + '\ndeclare const lib: Record<string, unknown>;\nexport default lib;\n');
console.log(`design system: ${byName.size} colour tokens, ${names.length} components`);
