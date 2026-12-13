import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const root = resolve('out');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.tar': 'application/octet-stream', '.txt': 'text/plain' };
const server = createServer(async (req, res) => {
 try {
  const path = resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname === '/' ? '/index.html' : new URL(req.url, 'http://localhost').pathname));
  if (!path.startsWith(root + sep)) throw new Error('Invalid path');
  const data = await readFile(path); res.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream' }); res.end(data);
 } catch { res.writeHead(404); res.end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
 browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
 const page = await browser.newPage();
 await page.goto(`http://127.0.0.1:${server.address().port}/`);
 const desktopLayout = await page.evaluate(() => {
  const boxes = ['.settings', '.editor', '.output'].map(selector => document.querySelector(selector).getBoundingClientRect());
  return { lefts: boxes.map(box => box.left), tops: boxes.map(box => box.top), overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
 });
 assert.ok(desktopLayout.lefts[0] < desktopLayout.lefts[1] && desktopLayout.lefts[1] < desktopLayout.lefts[2], 'Desktop workspace should have three columns');
 assert.ok(desktopLayout.tops.every(top => top === desktopLayout.tops[0]) && !desktopLayout.overflow);
 const editor = page.getByRole('textbox', { name: 'HDL source code' });
 const overlay = page.locator('.highlight-layer');
 assert.ok(await overlay.locator('.hljs-keyword').count() > 0, 'Verilog keywords should be highlighted');
 const longCode = 'module test;\n' + Array.from({ length: 60 }, (_, i) => `wire signal_${i}_${'x'.repeat(100)};`).join('\n') + '\nendmodule\n';
 await editor.fill(longCode);
 await editor.evaluate(el => { el.scrollTop = 500; el.scrollLeft = 100; el.dispatchEvent(new Event('scroll')); });
 const scroll = await editor.evaluate(el => ({ top: el.scrollTop, left: el.scrollLeft }));
 assert.ok(scroll.top > 0 && scroll.left > 0, 'Editor should scroll in both directions');
 assert.deepEqual(await overlay.evaluate(el => ({ top: el.scrollTop, left: el.scrollLeft })), scroll);
 assert.equal((await overlay.textContent()).trimEnd(), longCode.trimEnd());
 await page.getByRole('combobox', { name: 'EXAMPLE' }).selectOption('half_adder');
 await page.getByRole('button', { name: /Synthesize design/ }).click();
 await page.locator('.schematic svg').waitFor({ timeout: 120000 });
 const diagram = page.locator('.schematic svg');
 const diagramText = await diagram.textContent();
 for (const label of ['a', 'b', 'sum', 'carry']) assert.ok(diagramText.includes(label), `Diagram should include ${label}`);
 assert.ok(await diagram.locator('g[id="cell_AND gate 1"] path').count() > 0, 'Diagram should include an AND gate symbol');
 assert.ok(await diagram.locator('g[id="cell_XOR gate 1"] path').count() > 0, 'Diagram should include an XOR gate symbol');
 assert.ok(await diagram.locator('line').count() > 0, 'Diagram should include routed wires');
 assert.equal(await diagram.locator('[onclick]').count(), 0, 'Generated SVG must not contain event handlers');
 const widthBeforeZoom = await diagram.evaluate(el => el.getBoundingClientRect().width);
 await page.getByRole('button', { name: 'Zoom in' }).click();
 assert.ok(await diagram.evaluate(el => el.getBoundingClientRect().width) > widthBeforeZoom, 'Zoom should enlarge the circuit');
 await page.getByRole('button', { name: 'Fit', exact: true }).click();
 await page.waitForFunction(() => { const svg = document.querySelector('.schematic svg'); const view = document.querySelector('.schematic'); const r = svg.getBoundingClientRect(); return r.width <= view.clientWidth && r.height <= view.clientHeight; });
 await page.setViewportSize({ width: 390, height: 844 });
 const mobileLayout = await page.evaluate(() => {
  const boxes = ['.settings', '.editor', '.output'].map(selector => document.querySelector(selector).getBoundingClientRect());
  return { tops: boxes.map(box => box.top), bottoms: boxes.map(box => box.bottom), overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
 });
 assert.ok(mobileLayout.bottoms[0] <= mobileLayout.tops[1] && mobileLayout.bottoms[1] <= mobileLayout.tops[2], 'Mobile workspace should stack without overlap');
 assert.equal(mobileLayout.overflow, false, 'Mobile workspace should not overflow horizontally');
 await page.waitForFunction(() => { const svg = document.querySelector('.schematic svg'); const view = document.querySelector('.schematic'); const r = svg.getBoundingClientRect(); return r.width <= view.clientWidth && r.height <= view.clientHeight; });
 await page.setViewportSize({ width: 1280, height: 720 });
 await page.getByRole('tab', { name: 'Diagnostics' }).click();
 const diagnostics = page.locator('.diagnostics');
 const diagnosticsText = await diagnostics.textContent();
 assert.match(diagnosticsText, /Executing Verilog-2005 frontend/);
 assert.doesNotMatch(diagnosticsText, /\x1b\[/);
 assert.ok(await diagnostics.locator('span[style*="color"]').count() > 0, 'ANSI colors should render as styles');
 assert.ok(await diagnostics.locator('span[style*="bold"]').count() > 0, 'ANSI bold formatting should render');
 await page.getByRole('tab', { name: 'Netlist' }).click();
 const netlist = page.getByLabel('Synthesized Verilog netlist');
 const netlistText = await netlist.textContent();
 assert.match(netlistText, /module half_adder/);
 assert.ok(await netlist.locator('.hljs-keyword').count() > 0, 'Generated Verilog should be highlighted');
 assert.match(netlistText, /\n  assign sum = a \^ b;\n/);
 assert.equal(await netlist.evaluate(el => getComputedStyle(el).whiteSpace), 'pre');
 assert.equal(await netlist.getAttribute('tabindex'), '0');
 // A long generated identifier must remain on one line and be reachable by scrolling.
 const longName = 'signal_' + 'x'.repeat(180);
 await page.getByRole('textbox', { name: 'HDL source code' }).fill(`module half_adder(input ${longName}, output y); assign y = ${longName}; endmodule`);
 await page.getByRole('button', { name: /Synthesize design/ }).click();
 await page.locator('.schematic svg').waitFor({ timeout: 120000 });
 await page.getByRole('tab', { name: 'Netlist' }).click();
 const scrollable = await netlist.evaluate(el => ({ width: el.clientWidth, contentWidth: el.scrollWidth }));
 assert.ok(scrollable.contentWidth > scrollable.width, 'Long netlist lines should scroll horizontally');
 assert.ok((await netlist.textContent()).includes(longName));
 await page.getByRole('combobox', { name: 'EXAMPLE' }).selectOption('half_adder');
 await page.getByRole('textbox', { name: 'Top module' }).fill('missing');
 await page.getByRole('button', { name: /Synthesize design/ }).click();
 await page.getByRole('tabpanel').getByText(/not found/i).waitFor({ timeout: 120000 });
 assert.doesNotMatch(await page.getByRole('tabpanel').textContent(), /\x1b\[/);
 await page.reload();
 assert.equal(await page.getByRole('textbox', { name: 'Top module' }).inputValue(), 'missing');
 await page.getByRole('combobox', { name: 'EXAMPLE' }).selectOption('half_adder');
 assert.equal(await page.getByRole('textbox', { name: 'Top module' }).inputValue(), 'half_adder');
 // Selecting an example immediately updates the draft and clears prior output.
 await page.getByRole('combobox', { name: 'EXAMPLE' }).selectOption('full_adder');
 assert.equal(await page.getByRole('textbox', { name: 'Top module' }).inputValue(), 'full_adder');
 assert.match(await editor.inputValue(), /module full_adder/);
 await editor.fill('// edited draft');
 assert.equal(await page.getByRole('combobox', { name: 'EXAMPLE' }).inputValue(), '');
 await page.getByRole('combobox', { name: 'EXAMPLE' }).selectOption('full_adder');
 assert.match(await editor.inputValue(), /module full_adder/);
 for (const [id, top] of [['full_adder', 'full_adder'], ['mux2', 'mux2'], ['counter', 'counter'], ['register', 'register4'], ['shift_register', 'shift_register'], ['alu', 'alu4'], ['edge_detector', 'edge_detector'], ['dual_port_ram', 'dual_port_ram_asynchronous_behavioral']]) {
  await page.getByRole('combobox', { name: 'EXAMPLE' }).selectOption(id);
  assert.equal(await page.getByRole('textbox', { name: 'Top module' }).inputValue(), top);
  await page.getByRole('button', { name: /Synthesize design/ }).click();
  await page.locator('.schematic svg').waitFor({ timeout: 120000 });
  if (id === 'register') {
   const names = await page.locator('.schematic svg text').allTextContents();
   assert.ok(names.includes('Register 1'), 'Generated register should have a readable label');
   assert.ok(!names.some(name => name.includes('$auto$')), 'Generated compiler identifiers should not be displayed');
   assert.match(await page.locator('.schematic svg g[id="cell_Register 1"] title').textContent(), /\$auto\$/);
   await page.waitForFunction(() => { const svg = document.querySelector('.schematic svg'); const view = document.querySelector('.schematic'); const r = svg.getBoundingClientRect(); return r.width <= view.clientWidth && r.height <= view.clientHeight; });
  }
  await page.getByRole('tab', { name: 'Netlist' }).click();
  assert.match(await page.getByRole('tabpanel').innerText(), new RegExp(`module ${top}\\b`));
 }
 await page.reload();
 assert.equal(await page.getByRole('textbox', { name: 'Top module' }).inputValue(), 'dual_port_ram_asynchronous_behavioral');
 assert.match(await editor.inputValue(), /reg \[DATA_WIDTH-1:0\] mem/);
 await page.getByRole('tab', { name: 'Schematic' }).click();
 await page.getByRole('tab', { name: 'Schematic' }).focus();
 await page.keyboard.press('ArrowRight');
 assert.equal(await page.getByRole('tab', { name: 'Netlist' }).getAttribute('aria-selected'), 'true');
 const migration = await browser.newPage();
 await migration.addInitScript(() => {
  if (!localStorage.getItem('hdl-explorer')) localStorage.setItem('hdl-explorer', JSON.stringify({ language: 'VHDL', drafts: { Verilog: { source: 'module saved; endmodule', top: 'saved' }, VHDL: { source: '-- previous draft', top: 'legacy' } } }));
 });
 await migration.goto(`http://127.0.0.1:${server.address().port}/`);
 await migration.waitForFunction(() => document.querySelector('textarea').value.includes('module saved'));
 assert.equal(await migration.getByRole('textbox', { name: 'Top module' }).inputValue(), 'saved');
 await migration.getByRole('textbox', { name: 'Top module' }).fill('saved_again');
 await migration.waitForFunction(() => JSON.parse(localStorage.getItem('hdl-explorer')).drafts.Verilog.top === 'saved_again');
 assert.equal(await migration.evaluate(() => JSON.parse(localStorage.getItem('hdl-explorer')).drafts.VHDL.source), '-- previous draft');
 await migration.close();
 const progressPage = await browser.newPage();
 await progressPage.addInitScript(() => {
  const RealWorker = window.Worker;
  window.Worker = class {
   constructor(url, options) {
    if (!String(url).endsWith('yosys-worker.js')) return new RealWorker(url, options);
    this.timers = [];
   }
   postMessage({ top }) {
    const send = (delay, data) => this.timers.push(setTimeout(() => this.onmessage?.({ data }), delay));
    send(100, { type: 'progress', text: 'Reading Verilog...\n' });
    send(350, { type: 'progress', text: 'Optimizing design...\n' });
    if (top === 'fail') send(800, { type: 'error', error: 'Compiler failed.' });
    else send(800, { type: 'complete', netlist: 'module half_adder; endmodule', circuit: JSON.stringify({ modules: { half_adder: { attributes: { top: '1' }, ports: {}, cells: {}, netnames: {} } } }), diagnostics: 'Reading Verilog...\nOptimizing design...\n' });
   }
   terminate() { this.timers.forEach(clearTimeout); }
  };
 });
 await progressPage.goto(`http://127.0.0.1:${server.address().port}/`);
 await progressPage.getByRole('button', { name: /Synthesize design/ }).click();
 await progressPage.getByText('Reading Verilog...', { exact: false }).waitFor();
 assert.equal(await progressPage.getByRole('tab', { name: 'Diagnostics' }).getAttribute('aria-selected'), 'true');
 await progressPage.getByText('Optimizing design...', { exact: false }).waitFor();
 assert.match(await progressPage.locator('.diagnostics').textContent(), /Reading Verilog[\s\S]*Optimizing design/);
 assert.equal(await progressPage.getByRole('tab', { name: 'Diagnostics' }).getAttribute('aria-selected'), 'true');
 await progressPage.waitForFunction(() => document.getElementById('tab-Schematic').getAttribute('aria-selected') === 'true');
 await progressPage.getByRole('textbox', { name: 'Top module' }).fill('fail');
 await progressPage.getByRole('button', { name: /Synthesize design/ }).click();
 await progressPage.getByText('Compiler failed.').waitFor();
 assert.equal(await progressPage.getByRole('tab', { name: 'Diagnostics' }).getAttribute('aria-selected'), 'true');
 await progressPage.close();
 const blocked = await browser.newPage();
 await blocked.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('Storage blocked'); }; });
 await blocked.goto(`http://127.0.0.1:${server.address().port}/`);
 await blocked.getByRole('alert').getByText(/could not be saved/i).waitFor();
 await blocked.close();
 console.log('Browser synthesis, diagnostics, persistence, storage errors, keyboard tabs, draft migration, and examples passed.');
} finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }
