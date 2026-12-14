'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

type Port = { direction: string; bits: unknown[] };
type Trace = { name: string; direction: string; width: number; values: string[] };

function parseTrace(vcd: string, ports: [string, Port][], steps: number): Trace[] {
 const ids = new Map<string, string>();
 for (const match of vcd.matchAll(/\$var\s+\w+\s+\d+\s+(\S+)\s+(\S+)\s+\$end/g)) ids.set(match[2].replace(/^\\/, ''), match[1]);
 const current = new Map<string, string>();
 const values = new Map(ports.map(([name]) => [name, [] as string[]]));
 let tick = 1;
 const dumped = vcd.split('$dumpvars')[1] || '';
 const body = /^\s*#0(?:\s|$)/.test(dumped) ? dumped.slice(dumped.indexOf('$end') + 4) : dumped;
 function capture() { for (const [name, port] of ports) { const value = current.get(ids.get(name) || '') || 'x'; values.get(name)!.push(value.padStart(port.bits.length, /[xz]/.test(value[0]) ? value[0] : '0')); } }
 for (const raw of body.split('\n')) {
  const text = raw.trim();
  if (/^#\d+$/.test(text)) {
   const next = Number(text.slice(1));
   while (tick < next && tick <= steps) { capture(); tick++; }
  } else {
   const vector = /^b([01xz]+)\s+(\S+)$/i.exec(text);
   const scalar = /^([01xz])(\S+)$/i.exec(text);
   if (vector) current.set(vector[2], vector[1].toLowerCase());
   else if (scalar) current.set(scalar[2], scalar[1].toLowerCase());
  }
 }
 while (tick <= steps) { capture(); tick++; }
 return ports.map(([name, port]) => ({ name, direction: port.direction, width: port.bits.length, values: values.get(name)! }));
}

export default function Waveforms({ circuit, files, top }: { circuit: string; files: { name: string; source: string }[]; top: string }) {
 const ports = useMemo<[string, Port][]>(() => { try { return Object.entries(JSON.parse(circuit).modules?.[top]?.ports || {}); } catch { return []; } }, [circuit, top]);
 const inputs = ports.filter(([, port]) => port.direction === 'input');
 const [steps, setSteps] = useState(8);
 const [patterns, setPatterns] = useState<Record<string, string>>(() => Object.fromEntries(inputs.map(([name]) => [name, /(?:^|_)clk|clock/i.test(name) ? '0, 1, 0, 1, 0, 1, 0, 1' : /reset|rst/i.test(name) ? '1, 1, 0' : '0'])));
 const [trace, setTrace] = useState<Trace[] | null>(null);
 const [error, setError] = useState('');
 const [running, setRunning] = useState(false);
 const worker = useRef<Worker | null>(null);
 const timer = useRef<number | null>(null);
 useEffect(() => () => { worker.current?.terminate(); if (timer.current) clearTimeout(timer.current); }, []);
 function stop() { worker.current?.terminate(); worker.current = null; if (timer.current) clearTimeout(timer.current); timer.current = null; setRunning(false); }
 function simulate() {
  setError(''); setTrace(null);
  try {
   if (!Number.isInteger(steps) || steps < 1 || steps > 24) throw new Error('Choose between 1 and 24 steps.');
   if (ports.some(([, p]) => p.direction === 'inout')) throw new Error('Inout ports are not supported by this simulator.');
   if (ports.some(([name, p]) => !/^[a-zA-Z_][\w$]*$/.test(name) || p.bits.length > 64)) throw new Error('Simulation requires simple port names and widths of at most 64 bits.');
   const stimulus = inputs.map(([name, port]) => {
    const entries = (patterns[name] || '').split(',').map(value => value.trim());
    if (!entries.length || entries.some(value => !/^(?:\d+|0x[\da-f]+|0b[01]+)$/i.test(value))) throw new Error(`Enter comma-separated decimal, 0x hex, or 0b binary values for ${name}.`);
    const bits = entries.map(value => {
     const n = BigInt(value);
     if (n >= (BigInt(1) << BigInt(port.bits.length))) throw new Error(`A value for ${name} exceeds its ${port.bits.length}-bit width.`);
     return n.toString(2).padStart(port.bits.length, '0');
    });
    return { name, width: port.bits.length, values: Array.from({ length: steps }, (_, index) => bits[Math.min(index, bits.length - 1)]) };
   });
   const active = new Worker('./simulation-worker.js', { type: 'module' }); worker.current = active; setRunning(true);
   timer.current = window.setTimeout(() => { stop(); setError('Simulation took too long. Try fewer steps or a smaller design.'); }, 30000);
   active.onmessage = ({ data }) => { if (worker.current !== active) return; stop(); if (data.error) setError(`Simulation failed: ${String(data.error).replace(/\x1b\[[0-9;]*m/g, '').slice(-1500)}`); else setTrace(parseTrace(data.vcd, ports, steps)); };
   active.onerror = () => { stop(); setError('The simulation worker could not be loaded.'); };
   active.postMessage({ files, top, inputs: stimulus, steps });
  } catch (problem) { setError(problem instanceof Error ? problem.message : String(problem)); }
 }
 return <div className="waveforms"><div className="temporal-intro"><span className="temporal-kicker">BOUNDED SIMULATION</span><h2>Waveforms</h2><p>Set input values for each step, then run the synthesized circuit.</p></div>
 <div className="simulation-note">Steps are abstract, not physical time. Values hold after the last entry. Set data and reset one step before a clock edge; changes on the edge use previously sampled values. Gate delays and Verilog testbenches are not simulated.</div>
 <div className="stimulus-header"><h3>Input stimulus</h3><label>Steps <input type="number" min="1" max="24" value={steps} onChange={event => { setSteps(Number(event.target.value)); setTrace(null); }} /></label></div>
 <p className="stimulus-help">Comma-separated decimal, 0x hex, or 0b binary values, one per step.</p>
 <div className="stimulus-list">{inputs.map(([name, port]) => <label key={name}><span><code>{name}</code><small>{port.bits.length} bit{port.bits.length === 1 ? '' : 's'}</small></span><input aria-label={`Stimulus for ${name}`} value={patterns[name] || ''} onChange={event => { setPatterns({ ...patterns, [name]: event.target.value }); setTrace(null); }} /></label>)}{!inputs.length && <p className="temporal-empty">This module has no inputs.</p>}</div>
 <div className="simulation-actions"><button onClick={simulate} disabled={running}>{running ? 'Simulating…' : '▶  Run simulation'}</button>{running && <button className="cancel-simulation" onClick={stop}>Cancel</button>}</div>
 {error && <pre className="simulation-error" role="alert">{error}</pre>}
 {trace && <section className="trace-section"><div className="temporal-heading"><span>→</span><h3>Signal trace</h3><small>X = unknown</small></div><div className="trace-scroll"><table className="trace-table"><thead><tr><th>Signal / step</th>{Array.from({ length: steps }, (_, index) => <th key={index}>{index + 1}</th>)}</tr></thead><tbody>{trace.map(signal => <tr key={signal.name}><th><code>{signal.name}</code><small>{signal.direction}</small></th>{signal.values.map((value, index) => <td key={index} className={`${value.includes('x') || value.includes('z') ? 'unknown' : ''} ${signal.width === 1 && index > 0 && /^[01]$/.test(value) && /^[01]$/.test(signal.values[index - 1]) && value !== signal.values[index - 1] ? 'transition' : ''}`} title={`${signal.name}, step ${index + 1}: ${value}`}><span className={signal.width === 1 ? `logic-${value}` : 'bus-value'}>{signal.width === 1 ? value.toUpperCase() : value.toUpperCase()}</span></td>)}</tr>)}</tbody></table></div></section>}
 </div>;
}
