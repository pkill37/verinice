import { runYosys } from './yosys/bundle.js';

self.onmessage = async ({ data: { source, top } }) => {
  let diagnostics = '';
  const decoder = new TextDecoder();
  const collect = bytes => { if (bytes) diagnostics += decoder.decode(bytes, { stream: true }); };
  try {
    if (!/^[a-zA-Z_][a-zA-Z0-9_$]*$/.test(top)) throw new Error('Enter a valid simple Verilog top module name.');
    const script = `read_verilog input.v; hierarchy -check -top ${top}; proc; opt; write_verilog -noattr output.v; flatten; opt; write_json circuit.json`;
    const files = await runYosys(['-Q', '-T', '-p', script], { 'input.v': source }, { stdout: collect, stderr: collect, fetchProgress: () => {} });
    self.postMessage({ netlist: files['output.v'], circuit: files['circuit.json'], diagnostics });
  } catch (error) {
    self.postMessage({ error: diagnostics || (error instanceof Error ? error.message : String(error)) });
  }
};
