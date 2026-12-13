// The browser bundle expects a window global; a worker has the same global scope
// without a DOM, and keeps layout work away from the editor.
self.window = self;
importScripts('./schematic/elk.js', './schematic/netlistsvg.js');
self.onmessage = async ({ data }) => {
 try {
  const netlist = JSON.parse(data.circuit);
  const module = netlist.modules[data.top];
  if (!module) throw new Error('The selected top module is missing.');
  if (Object.keys(module.cells).length + Object.keys(module.ports).length > 500) throw new Error('This design is too large to display as a schematic.');
  // Rename only Yosys-generated cells in the renderer's private copy. Signal
  // numbers and user-defined names stay unchanged; keep originals for tooltips.
  const labels = {};
  const used = new Set([...Object.keys(module.ports), ...Object.keys(module.cells)]);
  const counts = {};
  const names = { '$and': 'AND gate', '$or': 'OR gate', '$xor': 'XOR gate', '$not': 'NOT gate', '$logic_and': 'AND gate', '$logic_or': 'OR gate', '$dff': 'Register', '$dffe': 'Register', '$sdff': 'Register', '$sdffe': 'Register', '$sdffce': 'Register', '$adff': 'Register', '$adffe': 'Register', '$dlatch': 'Latch', '$add': 'Adder', '$sub': 'Subtractor', '$mul': 'Multiplier', '$mux': 'Multiplexer', '$pmux': 'Multiplexer' };
  for (const [original, cell] of Object.entries(module.cells)) {
   if (cell.hide_name !== 1 || !original.startsWith('$')) continue;
   const kind = names[cell.type] || 'Logic';
   let display;
   do { counts[kind] = (counts[kind] || 0) + 1; display = `${kind} ${counts[kind]}`; } while (used.has(display));
   used.add(display); labels[display] = original;
   delete module.cells[original]; module.cells[display] = cell;
  }
  const svg = await self.netlistsvg.render(self.netlistsvg.digitalSkin, netlist);
  if (typeof svg !== 'string') throw new Error('The schematic could not be laid out.');
  self.postMessage({ svg, labels });
 } catch (error) {
  self.postMessage({ error: error instanceof Error ? error.message : 'The schematic could not be rendered.' });
 }
};
