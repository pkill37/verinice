import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
await mkdir('public/yosys', { recursive: true });
await cp('node_modules/@yowasp/yosys/gen', 'public/yosys', { recursive: true });
await mkdir('public/schematic', { recursive: true });
await cp('node_modules/elkjs/lib/elk.bundled.js', 'public/schematic/elk.js');
// onml 2 escapes serialized child markup. Keep children as nodes so onml
// serializes them once; this also ensures text and attributes are escaped.
const source = await readFile('node_modules/@silimate/netlistsvg/built/netlistsvg.bundle.js', 'utf8');
const oldCode = "var ret = ['svg', svgAttrs, elements.map(function (e) { return onml.s(e); }).join('')];";
if (!source.includes(oldCode)) throw new Error('The netlistsvg bundle changed; review its SVG serialization fix.');
await writeFile('public/schematic/netlistsvg.js', source.replace(oldCode, "var ret = ['svg', svgAttrs].concat(elements);"));
