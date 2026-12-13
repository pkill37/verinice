'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import hljs from 'highlight.js/lib/core';
import verilog from 'highlight.js/lib/languages/verilog';
import Anser from 'anser';
import { examples } from './examples';
import DOMPurify from 'dompurify';

type Tab = 'Schematic' | 'Netlist' | 'Diagnostics';
type Draft = { source: string; top: string };
type Result = { netlist: string; circuit: string; top: string; diagnostics: string };
hljs.registerLanguage('verilog', verilog);

const tabs: Tab[] = ['Schematic', 'Netlist', 'Diagnostics'];
const initialDraft: Draft = { source: examples[0].source, top: examples[0].top };

function Diagnostics({ text }: { text: string }) {
 const container = useRef<HTMLPreElement>(null);
 const follow = useRef(true);
 useEffect(() => {
  const element = container.current;
  if (element && follow.current) element.scrollTop = element.scrollHeight;
 }, [text]);
 const parts = Anser.ansiToJson(text, { remove_empty: true });
 return <pre className="output-text diagnostics" aria-live="polite" ref={container} onScroll={event => { const element = event.currentTarget; follow.current = element.scrollHeight - element.scrollTop - element.clientHeight < 32; }}>{parts.map((part, index) => {
  const decorations = part.decorations || [];
  return <span key={index} style={{
   color: part.fg ? `rgb(${part.fg})` : undefined,
   backgroundColor: part.bg ? `rgb(${part.bg})` : undefined,
   fontWeight: decorations.includes('bold') ? 'bold' : undefined,
   fontStyle: decorations.includes('italic') ? 'italic' : undefined,
   opacity: decorations.includes('dim') ? 0.7 : undefined,
   textDecoration: [decorations.includes('underline') && 'underline', decorations.includes('strikethrough') && 'line-through'].filter(Boolean).join(' ') || undefined,
  }}>{part.content}</span>;
 })}</pre>;
}

function Schematic({ circuit, top }: { circuit: string; top: string }) {
 const container = useRef<HTMLDivElement>(null);
 const [error, setError] = useState('');
 const [loading, setLoading] = useState(true);
 const [zoom, setZoom] = useState(1);
 const [fitting, setFitting] = useState(true);
 const [size, setSize] = useState<{ width: number; height: number } | null>(null);
 useEffect(() => {
  let active: Worker;
  try { active = new Worker('./schematic-worker.js'); }
  catch { setError('Could not start the schematic renderer. The netlist is still available.'); setLoading(false); return; }
  const timeout = window.setTimeout(() => {
   active.terminate(); setLoading(false);
   setError('The schematic took too long to render. The netlist is still available.');
  }, 30000);
  active.onmessage = ({ data }) => {
   window.clearTimeout(timeout); active.terminate(); setLoading(false);
   if (typeof data.svg !== 'string' || !container.current) {
    setError('Could not render the schematic. The netlist and diagnostics are still available.'); return;
   }
   const safe = DOMPurify.sanitize(data.svg, { USE_PROFILES: { svg: true }, FORBID_TAGS: ['style', 'foreignObject'], FORBID_ATTR: ['style'] });
   container.current.innerHTML = safe;
   const svg = container.current.querySelector('svg');
   const width = Number(svg?.getAttribute('width'));
   const height = Number(svg?.getAttribute('height'));
   if (!svg || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    setError('Could not render the schematic. The netlist is still available.'); return;
   }
   svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
   for (const [name, original] of Object.entries(data.labels || {})) {
    if (typeof original !== 'string') continue;
    const cell = Array.from(svg.querySelectorAll('g[id]')).find(node => node.id === `cell_${name}`);
    if (cell) {
     const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
     title.textContent = original; cell.prepend(title);
    }
   }
   setSize({ width, height });
  };
  active.onerror = () => { window.clearTimeout(timeout); active.terminate(); setLoading(false); setError('Could not load the schematic renderer. The netlist is still available.'); };
  active.postMessage({ circuit, top });
  return () => { window.clearTimeout(timeout); active.terminate(); };
 }, [circuit, top]);
 function fit() {
  const containerElement = container.current;
  if (!containerElement || !size) return;
  const style = getComputedStyle(containerElement);
  const width = containerElement.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const height = containerElement.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  if (width > 0 && height > 0) setZoom(Math.min(width / size.width, height / size.height, 3));
 }
 useEffect(() => {
  const element = container.current;
  if (!element || !size || !fitting || loading || error) return;
  const observer = new ResizeObserver(() => {
   const style = getComputedStyle(element);
   const width = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
   const height = element.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
   if (width > 0 && height > 0) setZoom(Math.min(width / size.width, height / size.height, 3));
  });
  observer.observe(element);
  return () => observer.disconnect();
 }, [size, fitting, loading, error]);
 useEffect(() => {
  const svg = container.current?.querySelector('svg');
  if (svg && size) svg.style.width = `${size.width * zoom}px`;
 }, [size, zoom]);
 return <div className="schematic-view">{loading && <p className="schematic-message" role="status">Drawing schematic…</p>}{error && <p className="schematic-message" role="alert">{error}</p>}{!loading && !error && <div className="schematic-controls" aria-label="Schematic zoom"><button onClick={() => { setFitting(false); setZoom(value => Math.max(0.01, value / 1.25)); }} aria-label="Zoom out">−</button><span>{zoom * 100 < 1 ? `${(zoom * 100).toFixed(1)}%` : `${Math.round(zoom * 100)}%`}</span><button onClick={() => { setFitting(false); setZoom(value => Math.min(4, value * 1.25)); }} aria-label="Zoom in">+</button><button className="fit-button" onClick={() => { setFitting(true); fit(); }}>Fit</button></div>}<div className="schematic" ref={container} role="img" aria-label="Synthesized circuit schematic" hidden={loading || !!error} /></div>;
}

export default function Home() {
 const [draft, setDraft] = useState(initialDraft);
 const [ready, setReady] = useState(false);
 const [exampleId, setExampleId] = useState('');
 const [storageError, setStorageError] = useState('');
 const [tab, setTab] = useState<Tab>('Schematic');
 const [result, setResult] = useState<Result | null>(null);
 const [message, setMessage] = useState('');
 const [running, setRunning] = useState(false);
 const worker = useRef<Worker | null>(null);
 const storageBlocked = useRef(false);
 const savedData = useRef<Record<string, unknown>>({});
 const gutter = useRef<HTMLDivElement>(null);
 const highlightLayer = useRef<HTMLPreElement>(null);
 const { source, top } = draft;
 const highlightedSource = useMemo(() => hljs.highlight(source, { language: 'verilog', ignoreIllegals: true }).value, [source]);

 useEffect(() => {
  try {
   const saved = localStorage.getItem('hdl-explorer');
   if (saved) {
    const data = JSON.parse(saved);
    if (!data || typeof data !== 'object') throw new Error('Invalid saved draft');
    savedData.current = data;
    const savedDraft = data.drafts?.Verilog;
    if (savedDraft && typeof savedDraft.source === 'string' && typeof savedDraft.top === 'string') {
     setDraft({ source: savedDraft.source, top: savedDraft.top });
    } else if (!data.drafts && data.language !== 'VHDL' && typeof data.source === 'string') {
     setDraft({ source: data.source, top: typeof data.top === 'string' ? data.top : 'half_adder' });
    }
   }
  } catch { storageBlocked.current = true; setStorageError('Saved drafts could not be loaded. Changes will not be saved; copy your work before leaving.'); }
  setReady(true);
  return () => { worker.current?.terminate(); };
 }, []);
 useEffect(() => {
  if (!ready || storageBlocked.current) return;
  try {
   const oldDrafts = savedData.current.drafts;
   const drafts = oldDrafts && typeof oldDrafts === 'object' && !Array.isArray(oldDrafts) ? oldDrafts : {};
   const data = { ...savedData.current, language: 'Verilog', drafts: { ...drafts, Verilog: draft } };
   localStorage.setItem('hdl-explorer', JSON.stringify(data)); savedData.current = data; setStorageError('');
  }
  catch { setStorageError('Changes could not be saved in this browser. Copy your work before leaving.'); }
 }, [draft, ready]);

 function clearOutput() { worker.current?.terminate(); worker.current = null; setRunning(false); setResult(null); setMessage(''); }
 function updateDraft(patch: Partial<Draft>) { clearOutput(); setExampleId(''); setDraft(current => ({ ...current, ...patch })); }
 function compile() {
  clearOutput();
  setRunning(true); setTab('Diagnostics'); setMessage('Loading the compiler and synthesizing your design. The first run downloads compiler assets.\n\n');
  try {
   const active = new Worker('./yosys-worker.js', { type: 'module' });
   worker.current = active;
   active.onmessage = ({ data }) => {
    if (worker.current !== active) return;
    if (data.type === 'progress' && typeof data.text === 'string') { setMessage(current => current + data.text); return; }
    active.terminate(); worker.current = null; setRunning(false);
    if (data.error) { setMessage(data.error); return; }
    if (typeof data.netlist !== 'string' || typeof data.circuit !== 'string') { setMessage('The compiler did not produce the expected output.'); return; }
    setResult({ ...data, top }); setMessage(''); setTab('Schematic');
   };
   active.onerror = () => { if (worker.current !== active) return; active.terminate(); worker.current = null; setRunning(false); setMessage('The compiler could not be loaded. Check your connection and try again.'); };
   active.postMessage({ source, top });
  } catch { setRunning(false); setMessage('This browser could not start the compiler worker.'); }
 }
 function selectTab(event: React.KeyboardEvent<HTMLDivElement>) {
  const index = tabs.indexOf(tab);
  let next = index;
  if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
  else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = tabs.length - 1;
  else return;
  event.preventDefault(); setTab(tabs[next]); document.getElementById(`tab-${tabs[next]}`)?.focus();
 }
 return <main><header><div className="brand"><span className="logo">⌁</span><div><strong>HDL<span>EXPLORER</span></strong><small>Learn hardware by building it.</small></div></div><div className="header-right"><span className="local"><i/> Runs locally in your browser</span><span className="badge">BETA</span></div></header>
 <section className="intro"><div><div className="eyebrow">DIGITAL DESIGN WORKSPACE <span>/</span> HDL EXPLORER</div><h1>From code to circuit<span>.</span></h1></div><p className="availability">Verilog synthesis in your browser</p></section>
 <div className="workspace"><aside className="panel settings" aria-label="Design setup"><div className="settings-heading"><span className="settings-kicker">WORKSPACE / 01</span><strong>Design setup</strong><small>Choose an example and start building.</small></div><div className="toolbar"><label>TOP MODULE <input value={top} onChange={e => updateDraft({ top: e.target.value })} aria-label="Top module" /></label><label>EXAMPLE <select value={exampleId} onChange={e => { const example = examples.find(item => item.id === e.target.value); if (example) { updateDraft({ source: example.source, top: example.top }); setExampleId(example.id); } }}><option value="" disabled>Choose an example</option>{examples.map(example => <option value={example.id} key={example.id}>{example.label}</option>)}</select></label><button className="compile" onClick={compile} disabled={running || !ready}>{running ? 'Synthesizing…' : '▶  Synthesize design'} <span>↗</span></button></div><div className="settings-note"><span className="settings-note-dot"/> <span>Local workspace<small>Source stays in your browser</small></span></div></aside><section className="panel editor"><div className="panel-title"><div><span className="icon">&lt;/&gt;</span><strong>Source editor</strong><small>Your design starts here</small></div><span className="file">● &nbsp;{top || 'untitled'}.v</span></div><div className="code"><div className="lines" ref={gutter} aria-hidden="true">{source.split('\n').map((_, i) => <div key={i}>{i + 1}</div>)}</div><div className="code-editor"><pre className="highlight-layer" ref={highlightLayer} aria-hidden="true"><code dangerouslySetInnerHTML={{ __html: highlightedSource + (source.endsWith('\n') ? ' ' : '') }} /></pre><textarea spellCheck={false} wrap="off" aria-label="HDL source code" value={source} onChange={e => updateDraft({ source: e.target.value })} onScroll={e => { if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop; if (highlightLayer.current) { highlightLayer.current.scrollTop = e.currentTarget.scrollTop; highlightLayer.current.scrollLeft = e.currentTarget.scrollLeft; } }} /></div></div>{storageError && <p className="storage-warning" role="alert">{storageError}</p>}<div className="editor-footer"><span><i/> Verilog <em>•</em> {source.split('\n').length} lines</span><span>{storageError ? 'Not saved' : ready ? 'Saved in browser' : 'Loading draft…'}</span></div></section>
 <section className="panel output"><div className="panel-title"><div><span className="icon purple">◇</span><strong>Design output</strong><small>See what you built</small></div><span className="status" role="status">{running ? 'Synthesizing' : result ? 'Complete' : 'Ready'}</span></div><div className="tabs" role="tablist" aria-label="Design output" onKeyDown={selectTab}>{tabs.map(t => <button id={`tab-${t}`} role="tab" aria-selected={tab === t} aria-controls={`panel-${t}`} tabIndex={tab === t ? 0 : -1} className={tab === t ? 'active' : ''} onClick={() => setTab(t)} key={t}>{t}</button>)}</div><div className={tab === 'Schematic' ? 'output-body schematic-panel' : 'output-body'} role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} tabIndex={0}>{tab === 'Diagnostics' && (message || result) ? <Diagnostics text={message || result?.diagnostics || 'Synthesis completed.'} /> : result && tab === 'Netlist' ? <pre className="output-text netlist" tabIndex={0} aria-label="Synthesized Verilog netlist"><code dangerouslySetInnerHTML={{ __html: hljs.highlight(result.netlist, { language: 'verilog', ignoreIllegals: true }).value }} /></pre> : result && tab === 'Schematic' ? <Schematic circuit={result.circuit} top={result.top} /> : <div className="empty"><div className="circuit"><span>◇</span><b>⌁</b><span>○</span></div><h2>{tab === 'Schematic' ? 'Your circuit awaits' : tab === 'Netlist' ? 'No netlist yet' : 'No diagnostics yet'}</h2><p>Synthesize your Verilog design to see the output here.</p><div className="hint">✦ &nbsp; Choose an example to get started</div></div>}</div><div className="output-footer"><span>OUTPUT</span><span>Browser workspace</span></div></section></div><footer><span>⌁ &nbsp; HDL EXPLORER <em> / </em> Made for the curious.</span><span>LEARN <b>·</b> BUILD <b>·</b> UNDERSTAND</span></footer></main>;
}
