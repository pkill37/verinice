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
  const boxes = ['.editor', '.output'].map(selector => document.querySelector(selector).getBoundingClientRect());
  return { lefts: boxes.map(box => box.left), tops: boxes.map(box => box.top), overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
 });
 assert.ok(desktopLayout.lefts[0] < desktopLayout.lefts[1], 'Desktop workspace should have two columns');
 assert.ok(desktopLayout.tops.every(top => top === desktopLayout.tops[0]) && !desktopLayout.overflow);
 const editor = page.getByRole('textbox', { name: 'HDL source code' });
 async function loadExample(id, verifyExisting = false) {
  const previous = await page.locator('.file-tab.active').innerText();
  const oldSource = await editor.inputValue();
  await page.getByRole('combobox', { name: 'EXAMPLE' }).selectOption(id);
  const created = (await page.locator('.file-tab.active').innerText()).replace(/^◇\s*/, '').trim();
  if (verifyExisting) {
   assert.notEqual((await page.locator('.file-tab.active').innerText()), previous);
   await page.locator('.file-tab').filter({ hasText: previous.replace(/^◇\s*/, '').trim() }).first().click();
   assert.equal(await editor.inputValue(), oldSource, 'Adding an example should preserve existing source');
   await page.getByRole('button', { name: created, exact: true }).click();
  }
  while (await page.locator('.file-tab').count() > 1) {
   await page.locator('.file-tab').filter({ hasNotText: created }).first().click();
   page.once('dialog', dialog => dialog.accept());
   await page.locator('.file-tab-entry.active .file-close').click();
  }
  await page.getByRole('button', { name: created, exact: true }).click();
 }

 const overlay = page.locator('.highlight-layer');
 assert.ok(await overlay.locator('.hljs-keyword').count() > 0, 'Verilog keywords should be highlighted');
 const longCode = 'module test;\n' + Array.from({ length: 60 }, (_, i) => `wire signal_${i}_${'x'.repeat(100)};`).join('\n') + '\nendmodule\n';
 await editor.fill(longCode);
 await editor.evaluate(el => { el.scrollTop = 500; el.scrollLeft = 100; el.dispatchEvent(new Event('scroll')); });
 const scroll = await editor.evaluate(el => ({ top: el.scrollTop, left: el.scrollLeft }));
 assert.ok(scroll.top > 0 && scroll.left > 0, 'Editor should scroll in both directions');
 assert.deepEqual(await overlay.evaluate(el => ({ top: el.scrollTop, left: el.scrollLeft })), scroll);
 assert.equal((await overlay.textContent()).trimEnd(), longCode.trimEnd());
 await loadExample('half_adder', true);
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
  const boxes = ['.editor', '.output'].map(selector => document.querySelector(selector).getBoundingClientRect());
  return { tops: boxes.map(box => box.top), bottoms: boxes.map(box => box.bottom), overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
 });
 assert.ok(mobileLayout.bottoms[0] <= mobileLayout.tops[1], 'Mobile workspace should stack without overlap');
 assert.equal(mobileLayout.overflow, false, 'Mobile workspace should not overflow horizontally');
 await page.waitForFunction(() => { const svg = document.querySelector('.schematic svg'); const view = document.querySelector('.schematic'); const r = svg.getBoundingClientRect(); return r.width <= view.clientWidth && r.height <= view.clientHeight; });
 await page.setViewportSize({ width: 1280, height: 720 });
 await page.getByRole('tab', { name: 'Waveforms' }).click();
 await page.getByLabel('Stimulus for a').fill('0, 0, 1, 1');
 await page.getByLabel('Stimulus for b').fill('0, 1, 0, 1');
 await page.getByRole('button', { name: 'Run simulation' }).click();
 await page.getByText('Signal trace').waitFor({ timeout: 60000 });
 const row = name => page.locator('.trace-table tbody tr').filter({ has: page.locator('th code', { hasText: name }) });
 assert.deepEqual(await row('sum').locator('td').allTextContents(), ['0', '1', '1', '0', '0', '0', '0', '0']);
 assert.deepEqual(await row('carry').locator('td').allTextContents(), ['0', '0', '0', '1', '1', '1', '1', '1']);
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
 await loadExample('half_adder');
 await editor.fill('module half_adder(input a, output y); missing instance(.a(a), .y(y)); endmodule');
 await page.getByRole('button', { name: /Synthesize design/ }).click();
 await page.getByRole('tabpanel').getByText(/not part of the design/i).waitFor({ timeout: 120000 });
 assert.doesNotMatch(await page.getByRole('tabpanel').textContent(), /\x1b\[/);
 await page.reload();
 assert.equal(await page.getByRole('combobox', { name: 'Top module' }).inputValue(), 'half_adder');
 await loadExample('half_adder');
 assert.equal(await page.getByRole('combobox', { name: 'Top module' }).inputValue(), 'half_adder');
 // Selecting an example opens a new file and clears prior output.
 await loadExample('full_adder');
 assert.equal(await page.getByRole('combobox', { name: 'Top module' }).inputValue(), 'full_adder');
 assert.match(await editor.inputValue(), /module full_adder/);
 await editor.fill('// edited draft');
 assert.equal(await page.getByRole('combobox', { name: 'EXAMPLE' }).inputValue(), '');
 await loadExample('full_adder');
 assert.match(await editor.inputValue(), /module full_adder/);
 for (const [id, top] of [['full_adder', 'full_adder'], ['mux2', 'mux2'], ['counter', 'counter'], ['register', 'register4'], ['shift_register', 'shift_register'], ['alu', 'alu4'], ['edge_detector', 'edge_detector'], ['dual_port_ram', 'dual_port_ram_asynchronous_behavioral']]) {
  await loadExample(id);
  assert.equal(await page.getByRole('combobox', { name: 'Top module' }).inputValue(), top);
  await page.getByRole('button', { name: /Synthesize design/ }).click();
  await page.locator('.schematic svg').waitFor({ timeout: 120000 });
  if (id === 'dual_port_ram') {
   await page.getByRole('tab', { name: 'Waveforms' }).click();
   await page.getByLabel('Stimulus for clk_A').fill('0, 1, 0, 0, 0, 0, 0, 0');
   await page.getByLabel('Stimulus for clk_B').fill('0, 0, 0, 0, 0, 1, 0, 0');
   await page.getByLabel('Stimulus for we_A').fill('1, 1, 0');
   await page.getByLabel('Stimulus for data_in_A').fill('42');
   await page.getByRole('button', { name: 'Run simulation' }).click();
   await page.getByText('Signal trace').waitFor({ timeout: 60000 });
   const outputA = page.locator('.trace-table tbody tr').filter({ has: page.locator('th code', { hasText: 'data_out_A' }) });
   const outputB = page.locator('.trace-table tbody tr').filter({ has: page.locator('th code', { hasText: 'data_out_B' }) });
   assert.equal((await outputA.locator('td').allTextContents())[1], '00101010', 'Write-first output should reflect the written value');
   assert.equal((await outputB.locator('td').allTextContents())[5], '00101010', 'Port B should read the value written by port A');
   await page.getByRole('tab', { name: 'Schematic' }).click();
   await page.locator('.schematic svg').waitFor({ timeout: 120000 });
  }
  if (id === 'counter') {
   await page.getByRole('tab', { name: 'Waveforms' }).click();
   await page.getByLabel('Stimulus for enable').fill('1');
   await page.getByRole('button', { name: 'Run simulation' }).click();
   await page.getByText('Signal trace').waitFor({ timeout: 60000 });
   const count = page.locator('.trace-table tbody tr').filter({ has: page.locator('th code', { hasText: 'count' }) });
   assert.deepEqual(await count.locator('td').allTextContents(), ['XXXX', '0000', '0000', '0001', '0001', '0010', '0010', '0011']);
   await page.getByRole('tab', { name: 'Schematic' }).click();
   await page.locator('.schematic svg').waitFor({ timeout: 120000 });
  }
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
 assert.equal(await page.getByRole('combobox', { name: 'Top module' }).inputValue(), 'dual_port_ram_asynchronous_behavioral');
 assert.match(await editor.inputValue(), /reg \[DATA_WIDTH-1:0\] mem/);
 await page.getByRole('tab', { name: 'Schematic' }).click();
 await page.getByRole('tab', { name: 'Schematic' }).focus();
 await page.keyboard.press('ArrowRight');
 assert.equal(await page.getByRole('tab', { name: 'Netlist' }).getAttribute('aria-selected'), 'true');
 const multifile = await browser.newPage();
 await multifile.goto(`http://127.0.0.1:${server.address().port}/`);
 const sourceEditor = multifile.getByRole('textbox', { name: 'HDL source code' });
 await sourceEditor.fill('module top(input a, output y); child instance(.a(a), .y(y)); endmodule');
 await multifile.getByRole('combobox', { name: 'Top module' }).selectOption('top');
 await multifile.getByRole('button', { name: 'New file' }).click();
 assert.equal(await sourceEditor.inputValue(), '');
 assert.equal(await multifile.getByRole('combobox', { name: 'Top module' }).inputValue(), 'top');
 await sourceEditor.fill('module child(input a, output y); assign y = ~a; endmodule');
 multifile.once('dialog', dialog => dialog.accept('child.v'));
 await multifile.getByRole('button', { name: 'Rename file' }).click();
 const choices = await multifile.getByRole('combobox', { name: 'Top module' }).locator('option').evaluateAll(options => options.map(option => option.value));
 assert.ok(choices.includes('top') && choices.includes('child'), 'Top module suggestions should include modules from every file');
 await multifile.getByRole('combobox', { name: 'Top module' }).selectOption('child');
 assert.equal(await multifile.getByRole('combobox', { name: 'Top module' }).inputValue(), 'child');
 await multifile.getByRole('combobox', { name: 'Top module' }).selectOption('top');
 await multifile.getByRole('button', { name: /Synthesize design/ }).click();
 await multifile.locator('.schematic svg').waitFor({ timeout: 120000 });
 await multifile.getByRole('tab', { name: 'Waveforms' }).click();
 await multifile.getByLabel('Stimulus for a').fill('0, 1');
 await multifile.getByRole('button', { name: 'Run simulation' }).click();
 await multifile.getByText('Signal trace').waitFor({ timeout: 60000 });
 const outputY = multifile.locator('.trace-table tbody tr').filter({ has: multifile.locator('th code', { hasText: 'y' }) });
 assert.deepEqual((await outputY.locator('td').allTextContents()).slice(0, 2), ['1', '0']);
 await multifile.getByRole('navigation', { name: 'Source files' }).getByRole('button', { name: 'half_adder.v', exact: true }).click();
 assert.match(await sourceEditor.inputValue(), /child instance/);
 assert.equal(await multifile.getByRole('combobox', { name: 'Top module' }).inputValue(), 'top');
 await multifile.getByText('Signal trace').waitFor();
 assert.equal(await multifile.getByLabel('Stimulus for a').inputValue(), '0, 1');
 await multifile.reload();
 assert.match(await sourceEditor.inputValue(), /child instance/);
 assert.equal(await multifile.getByRole('combobox', { name: 'Top module' }).inputValue(), 'top');
 multifile.once('dialog', dialog => dialog.dismiss());
 await multifile.getByRole('button', { name: 'Close child.v' }).click();
 assert.equal(await multifile.getByRole('button', { name: 'child.v', exact: true }).count(), 1);
 multifile.once('dialog', dialog => dialog.accept());
 await multifile.getByRole('button', { name: 'Close child.v' }).click();
 assert.equal(await multifile.getByRole('button', { name: 'child.v', exact: true }).count(), 0);
 assert.match(await sourceEditor.inputValue(), /child instance/, 'Closing an inactive file should keep the active editor');
 await multifile.reload();
 assert.equal(await multifile.getByRole('button', { name: 'child.v', exact: true }).count(), 0, 'Closed files should stay deleted');
 multifile.once('dialog', dialog => dialog.accept());
 await multifile.getByRole('button', { name: 'Close half_adder.v' }).click();
 assert.equal(await multifile.getByRole('button', { name: 'half_adder.v', exact: true }).count(), 0);
 assert.equal(await sourceEditor.inputValue(), '', 'Closing the last file should open a blank replacement');
 await multifile.close();
 const migration = await browser.newPage();
 await migration.addInitScript(() => {
  if (!localStorage.getItem('hdl-explorer')) localStorage.setItem('hdl-explorer', JSON.stringify({ language: 'VHDL', drafts: { Verilog: { source: 'module saved; endmodule', top: 'saved' }, VHDL: { source: '-- previous draft', top: 'legacy' } } }));
 });
 await migration.goto(`http://127.0.0.1:${server.address().port}/`);
 await migration.waitForFunction(() => document.querySelector('textarea').value.includes('module saved'));
 assert.equal(await migration.getByRole('combobox', { name: 'Top module' }).inputValue(), 'saved');
 await migration.getByRole('textbox', { name: 'HDL source code' }).fill('module saved; endmodule\nmodule saved_again; endmodule');
 await migration.getByRole('combobox', { name: 'Top module' }).selectOption('saved_again');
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
 await progressPage.getByRole('tab', { name: 'Schematic', selected: true }).waitFor();
 await progressPage.getByRole('textbox', { name: 'HDL source code' }).fill('module fail; endmodule');
 await progressPage.getByRole('combobox', { name: 'Top module' }).selectOption('fail');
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
