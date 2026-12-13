# HDL Explorer

A static browser workspace for exploring Verilog and editing VHDL. Drafts are stored separately for each language in browser storage. The example selector includes a half adder, full adder, multiplexer, counter, and register in both languages. Choosing an example immediately replaces the current language’s draft.

## Setup

Install Node.js and run `npm install`, then `npm run dev`. Run `npm run build` to generate the static site in `out/`; serve that directory with a web server. The compiler runs in a web worker, so open the site over HTTP rather than directly as a file.

Verilog synthesis uses the pinned YoWASP Yosys package. The install, development, and build scripts copy its assets into `public/yosys/` and split its largest WebAssembly module into 16 MiB chunks. The worker reassembles those chunks locally, so the static export can be hosted on Cloudflare Pages without a separate asset bucket. The first synthesis downloads approximately 75 MB of uncompressed compiler assets; browser and server compression or caching can reduce subsequent transfers. Source code is processed locally and is not sent to a synthesis service.

Enter a simple Verilog top module name and select **Synthesize design** to inspect a schematic, generated Verilog netlist, or compiler diagnostics. The schematic uses netlistsvg to draw the flattened, optimized design with logic symbols, ports, and routed wires. Larger arithmetic or sequential cells may be shown as labeled blocks. Generated cell names are shortened in the diagram; hover over a cell to see its original Yosys name. The diagram fits the panel automatically, and the zoom controls and Fit button let you adjust the view. Large designs may exceed the diagram size or layout time limit; their netlist and diagnostics remain available. Editing the design clears the previous output.

VHDL synthesis is not implemented. VHDL drafts can be edited and saved, but compiling them requires a compatible browser build of GHDL and integration with Yosys.

## Tests

Run `npx playwright install chromium` once, then `npm test`. The test builds the static site and exercises synthesis, error reporting, draft persistence, language switching, and reset in Chromium. To use an existing Chromium installation, set `CHROMIUM_PATH` to its executable.
