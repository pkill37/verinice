# HDL Explorer

A static browser workspace for exploring Verilog. File tabs below the header let you create, rename, close and delete, switch between, and edit Verilog files. Closing the last file opens a new empty file. All files and the active tab are stored in browser storage. The top module and design output belong to the shared workspace. Synthesis and waveform simulation use all files, so modules can instantiate modules declared in other files. Switching files preserves the shared output. Choosing an example creates a new file and selects its top module. The example selector includes adders, a multiplexer, registers, a counter, an ALU, an edge detector, and an independent-clock dual-port RAM. The RAM has registered read outputs; simultaneous writes to the same address have no defined priority.

## Setup

Install Node.js and run `npm install`, then `npm run dev`. Run `npm run build` to generate the static site in `out/`; serve that directory with a web server. The compiler runs in a web worker, so open the site over HTTP rather than directly as a file.

Verilog synthesis uses the pinned YoWASP Yosys package. The install, development, and build scripts copy its assets into `public/yosys/` and split its largest WebAssembly module into 16 MiB chunks. The worker reassembles those chunks locally, so the static export can be hosted on Cloudflare Pages without a separate asset bucket. The first synthesis downloads approximately 75 MB of uncompressed compiler assets; browser and server compression or caching can reduce subsequent transfers. Source code is processed locally and is not sent to a synthesis service.

Choose a Verilog top module from the workspace and select **Synthesize design** to inspect a schematic, generated Verilog netlist, or compiler diagnostics. The schematic uses netlistsvg to draw the flattened, optimized design with logic symbols, ports, and routed wires. Larger arithmetic or sequential cells may be shown as labeled blocks. Generated cell names are shortened in the diagram; hover over a cell to see its original Yosys name. The diagram fits the panel automatically, and the zoom controls and Fit button let you adjust the view. Large designs may exceed the diagram size or layout time limit; their netlist and diagnostics remain available. Editing the design clears the previous output.


## Tests

Run `npx playwright install chromium` once, then `npm test`. The test builds the static site and exercises synthesis, error reporting, draft persistence and examples in Chromium. To use an existing Chromium installation, set `CHROMIUM_PATH` to its executable.


The **Waveforms** tab simulates the synthesized circuit locally with Yosys. Enter comma-separated input values per step (decimal, `0x` hex, or `0b` binary); the last value is held for remaining steps. It displays up to 24 abstract steps and ports up to 64 bits, with unknown initial state shown as X. Set data and reset at least one step before a clock edge: the clock conversion samples their previous-step values. This is a bounded, zero-delay synthesized-circuit model, not an event-driven Verilog testbench or physical timing simulation. Inout ports, unsupported Yosys cells, and some complex designs cannot be simulated. The run can be cancelled and times out after 30 seconds.
