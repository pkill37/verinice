// Reuse the Yosys asset loader and its same-origin WASM chunk handling.
import './yosys-worker.js';

self.onmessage = async ({ data: { files: sourceFiles, top, inputs, steps } }) => {
 let diagnostics = '';
 try {
  if (!/^[a-zA-Z_][\w$]*$/.test(top) || !Number.isInteger(steps) || steps < 1 || steps > 24) throw new Error('Invalid simulation configuration.');
  if (!Array.isArray(sourceFiles) || !sourceFiles.length || sourceFiles.some(file => !file || !/^[a-zA-Z_][a-zA-Z0-9_-]*\.v$/.test(file.name) || typeof file.source !== 'string') || new Set(sourceFiles.map(file => file.name)).size !== sourceFiles.length) throw new Error('Invalid source files.');
  const sources = Object.fromEntries(sourceFiles.map(file => [file.name, file.source]));
  const constraints = [];
  for (const input of inputs) {
   if (!/^[a-zA-Z_][\w$]*$/.test(input.name) || !Number.isInteger(input.width) || input.width < 1 || input.width > 64 || input.values.length !== steps) throw new Error('Unsupported input configuration.');
   for (let i = 0; i < steps; i++) {
    if (!/^[01]+$/.test(input.values[i]) || input.values[i].length !== input.width) throw new Error('Invalid stimulus value.');
    constraints.push(`-set-at ${i + 1} ${input.name} ${input.width}'b${input.values[i]}`);
   }
  }
  const script = `read_verilog ${sourceFiles.map(file => file.name).join(' ')}; hierarchy -check -top ${top}; proc; flatten; opt; clk2fflogic; memory_collect; memory_map -formal; opt; sat -seq ${steps} -set-init-undef -enable_undef ${constraints.join(' ')} -show-ports -dump_vcd trace.vcd`;
  const { runYosys } = await import('./yosys/bundle.js');
  const files = await runYosys(['-Q', '-T', '-p', script], sources, { stdout: bytes => { if (bytes) diagnostics += new TextDecoder().decode(bytes); }, stderr: bytes => { if (bytes) diagnostics += new TextDecoder().decode(bytes); }, fetchProgress: () => {} });
  if (typeof files['trace.vcd'] !== 'string') throw new Error(diagnostics || 'No simulation trace was produced.');
  self.postMessage({ vcd: files['trace.vcd'] });
 } catch (error) {
  const clean = diagnostics.replace(/\x1b\[[0-9;]*m/g, '');
  const details = clean.match(/ERROR: [^\n]+/g)?.at(-1);
  self.postMessage({ error: details || (error instanceof Error ? error.message : String(error)) });
 }
};
