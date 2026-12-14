// YoWASP requests one large module. Serve it from same-origin chunks so each
// exported asset fits static hosts' per-file limits.
const nativeFetch = self.fetch.bind(self);
self.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input, self.location.href);
  const moduleUrl = new URL('./yosys/yosys.core.wasm', self.location.href);
  if (url.href !== moduleUrl.href) return nativeFetch(input, options);
  const manifestResponse = await nativeFetch(`${moduleUrl.href}.manifest.json`, options);
  if (!manifestResponse.ok) throw new Error('Could not load the compiler manifest.');
  const { size, chunks } = await manifestResponse.json();
  if (!Number.isSafeInteger(size) || size <= 0 || !Array.isArray(chunks) || !chunks.length ||
      !chunks.every((name, index) => name === `yosys.core.wasm.part${index}`)) {
    throw new Error('Invalid compiler manifest.');
  }
  const buffers = await Promise.all(chunks.map(async name => {
    const response = await nativeFetch(new URL(name, moduleUrl), options);
    if (!response.ok) throw new Error('Could not load a compiler asset.');
    return response.arrayBuffer();
  }));
  const blob = new Blob(buffers, { type: 'application/wasm' });
  if (blob.size !== size) throw new Error('Compiler assets are incomplete.');
  return new Response(blob, { headers: { 'Content-Type': 'application/wasm', 'Content-Length': String(size) } });
};

const yosys = import('./yosys/bundle.js');

self.onmessage = async ({ data: { files: sourceFiles, top } }) => {
  let diagnostics = '';
  const decoder = new TextDecoder();
  let pending = '';
  let lastProgress = 0;
  const flushProgress = () => {
    if (pending) { self.postMessage({ type: 'progress', text: pending }); pending = ''; lastProgress = performance.now(); }
  };
  const collect = bytes => {
    if (!bytes) { flushProgress(); return; }
    const text = decoder.decode(bytes, { stream: true });
    diagnostics += text;
    pending += text;
    // Yosys runs synchronously inside the worker, so timers cannot flush logs
    // during synthesis. Send complete lines (or long fragments) immediately.
    if ((pending.includes('\n') && performance.now() - lastProgress >= 100) || pending.length >= 4096) flushProgress();
  };
  try {
    if (!/^[a-zA-Z_][a-zA-Z0-9_$]*$/.test(top)) throw new Error('Enter a valid simple Verilog top module name.');
    if (!Array.isArray(sourceFiles) || !sourceFiles.length || sourceFiles.some(file => !file || !/^[a-zA-Z_][a-zA-Z0-9_-]*\.v$/.test(file.name) || typeof file.source !== 'string') || new Set(sourceFiles.map(file => file.name)).size !== sourceFiles.length) throw new Error('Invalid source files.');
    const sources = Object.fromEntries(sourceFiles.map(file => [file.name, file.source]));
    const script = `read_verilog ${sourceFiles.map(file => file.name).join(' ')}; hierarchy -check -top ${top}; proc; opt; write_verilog -noattr output.v; flatten; opt; write_json circuit.json`;
    const { runYosys } = await yosys;
    const files = await runYosys(['-Q', '-T', '-p', script], sources, { stdout: collect, stderr: collect, fetchProgress: () => {} });
    const tail = decoder.decode();
    diagnostics += tail; pending += tail; flushProgress();
    self.postMessage({ type: 'complete', netlist: files['output.v'], circuit: files['circuit.json'], diagnostics });
  } catch (error) {
    flushProgress();
    self.postMessage({ type: 'error', error: diagnostics || (error instanceof Error ? error.message : String(error)) });
  }
};
