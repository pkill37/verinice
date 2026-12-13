import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';

const sourceDir = 'node_modules/@yowasp/yosys/gen';
const targetDir = 'public/yosys';
const wasmName = 'yosys.core.wasm';
const chunkSize = 16 * 1024 * 1024;
// This directory is generated entirely from the pinned package.
await rm(targetDir, { recursive: true, force: true });
await mkdir(targetDir, { recursive: true });
for (const name of await readdir(sourceDir)) {
 if (name !== wasmName) await cp(`${sourceDir}/${name}`, `${targetDir}/${name}`);
}
const wasm = await readFile(`${sourceDir}/${wasmName}`);
const chunks = [];
for (let offset = 0; offset < wasm.length; offset += chunkSize) {
 const name = `${wasmName}.part${chunks.length}`;
 await writeFile(`${targetDir}/${name}`, wasm.subarray(offset, offset + chunkSize));
 chunks.push(name);
}
await writeFile(`${targetDir}/${wasmName}.manifest.json`, JSON.stringify({ size: wasm.length, chunks }));

await mkdir('public/schematic', { recursive: true });
await cp('node_modules/elkjs/lib/elk.bundled.js', 'public/schematic/elk.js');
// onml 2 escapes serialized child markup. Keep children as nodes so onml
// serializes them once; this also ensures text and attributes are escaped.
const source = await readFile('node_modules/@silimate/netlistsvg/built/netlistsvg.bundle.js', 'utf8');
const oldCode = "var ret = ['svg', svgAttrs, elements.map(function (e) { return onml.s(e); }).join('')];";
if (!source.includes(oldCode)) throw new Error('The netlistsvg bundle changed; review its SVG serialization fix.');
await writeFile('public/schematic/netlistsvg.js', source.replace(oldCode, "var ret = ['svg', svgAttrs].concat(elements);"));
