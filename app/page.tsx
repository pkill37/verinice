'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import hljs from 'highlight.js/lib/core';
import verilog from 'highlight.js/lib/languages/verilog';
import Anser from 'anser';
import { examples } from './examples';
import DOMPurify from 'dompurify';
import Waveforms from './waveforms';

type Tab = 'Schematic' | 'Netlist' | 'Waveforms' | 'Diagnostics';
type SourceFile = { id: string; name: string; source: string; top: string };
type Draft = { source: string; top: string; files: SourceFile[]; activeFile: string };
type Result = { netlist: string; circuit: string; top: string; diagnostics: string };
hljs.registerLanguage('verilog', verilog);

const tabs: Tab[] = ['Schematic', 'Netlist', 'Waveforms', 'Diagnostics'];
const initialDraft: Draft = { source: examples[0].source, top: examples[0].top, files: [{ id: 'half_adder.v', name: 'half_adder.v', source: examples[0].source, top: examples[0].top }], activeFile: 'half_adder.v' };
const validFilename = (name: string) => /^[a-zA-Z_][a-zA-Z0-9_-]*\.v$/.test(name);
function makeDraft(source: string, top: string): Draft {
 const name = /^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(top) ? `${top}.v` : 'design.v';
 return { source, top, files: [{ id: name, name, source, top }], activeFile: name };
}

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

function Workspace({ file, files, top, ready, storageError, fileBar, onUpdate }: { file: SourceFile; files: SourceFile[]; top: string; ready: boolean; storageError: string; fileBar: React.ReactNode; onUpdate: (patch: Partial<Pick<SourceFile, 'source' | 'top'>>) => void }) {
 const [tab, setTab] = useState<Tab>('Schematic');
 const [result, setResult] = useState<Result | null>(null);
 const [message, setMessage] = useState('');
 const [running, setRunning] = useState(false);
 const worker = useRef<Worker | null>(null);
 const gutter = useRef<HTMLDivElement>(null);
 const highlightLayer = useRef<HTMLPreElement>(null);
 const id = useId();
 const { source } = file;
 const moduleNames = useMemo(() => Array.from(new Set(files.flatMap(item => Array.from(item.source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '').matchAll(/\bmodule\s+([a-zA-Z_][\w$]*)/g), match => match[1])))), [files]);
 const fileNames = JSON.stringify(files.map(item => item.name));
 const highlightedSource = useMemo(() => hljs.highlight(source, { language: 'verilog', ignoreIllegals: true }).value, [source]);
 useEffect(() => () => { worker.current?.terminate(); }, []);
 function clearOutput() { worker.current?.terminate(); worker.current = null; setRunning(false); setResult(null); setMessage(''); }
 useEffect(() => { clearOutput(); }, [fileNames]);
 function updateDraft(patch: Partial<Pick<SourceFile, 'source' | 'top'>>) { clearOutput(); onUpdate(patch); }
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
   active.postMessage({ files, top });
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
  event.preventDefault(); setTab(tabs[next]); document.getElementById(`${id}-tab-${tabs[next]}`)?.focus();
 }
 return <><header><div className="brand"><span className="logo">⌁</span><div><strong>veri <span>nice</span></strong><small>Learn Verilog by building with it.</small></div></div><div className="toolbar"><label>TOP MODULE <select aria-label="Top module" value={top} onChange={e => updateDraft({ top: e.target.value })}><option value="">Choose a module…</option>{top && !moduleNames.includes(top) && <option value={top}>{top} (not found)</option>}{moduleNames.map(name => <option value={name} key={name}>{name}</option>)}</select></label><button className="compile" onClick={compile} disabled={running || !ready}>{running ? 'Synthesizing…' : '▶  Synthesize design'}</button></div></header>{fileBar}<div className="workspace"><section className="panel editor"><div className="panel-title"><div><span className="icon">&lt;/&gt;</span><strong>Source editor</strong></div><span className="file">● &nbsp;{file.name}</span></div><div className="code"><div className="lines" ref={gutter} aria-hidden="true">{source.split('\n').map((_, i) => <div key={i}>{i + 1}</div>)}</div><div className="code-editor"><pre className="highlight-layer" ref={highlightLayer} aria-hidden="true"><code dangerouslySetInnerHTML={{ __html: highlightedSource + (source.endsWith('\n') ? ' ' : '') }} /></pre><textarea spellCheck={false} wrap="off" aria-label="HDL source code" value={source} onChange={e => updateDraft({ source: e.target.value })} onScroll={e => { if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop; if (highlightLayer.current) { highlightLayer.current.scrollTop = e.currentTarget.scrollTop; highlightLayer.current.scrollLeft = e.currentTarget.scrollLeft; } }} /></div></div>{storageError && <p className="storage-warning" role="alert">{storageError}</p>}<div className="editor-footer"><span><i/> Verilog <em>•</em> {source.split('\n').length} lines</span><span>{storageError ? 'Not saved' : !ready ? 'Loading draft…' : ''}</span></div></section>
 <section className="panel output"><div className="panel-title"><div><span className="icon purple">◇</span><strong>Design output</strong></div><span className="status" role="status">{running ? 'Synthesizing' : result ? 'Complete' : 'Ready'}</span></div><div className="tabs" role="tablist" aria-label="Design output" onKeyDown={selectTab}>{tabs.map(t => <button id={`${id}-tab-${t}`} role="tab" aria-selected={tab === t} aria-controls={`${id}-panel-${t}`} tabIndex={tab === t ? 0 : -1} className={tab === t ? 'active' : ''} onClick={() => setTab(t)} key={t}>{t}</button>)}</div><div className={tab === 'Schematic' ? 'output-body schematic-panel' : 'output-body'} role="tabpanel" id={`${id}-panel-${tab}`} aria-labelledby={`${id}-tab-${tab}`} tabIndex={0}>{tab === 'Diagnostics' && (message || result) ? <Diagnostics text={message || result?.diagnostics || 'Synthesis completed.'} /> : result && tab === 'Waveforms' ? <Waveforms circuit={result.circuit} files={files} top={result.top} /> : result && tab === 'Netlist' ? <pre className="output-text netlist" tabIndex={0} aria-label="Synthesized Verilog netlist"><code dangerouslySetInnerHTML={{ __html: hljs.highlight(result.netlist, { language: 'verilog', ignoreIllegals: true }).value }} /></pre> : result && tab === 'Schematic' ? <Schematic circuit={result.circuit} top={result.top} /> : <div className="empty"><div className="circuit"><span>◇</span><b>⌁</b><span>○</span></div><h2>{tab === 'Schematic' ? 'Your circuit awaits' : tab === 'Netlist' ? 'No netlist yet' : tab === 'Waveforms' ? 'No waveforms yet' : 'No diagnostics yet'}</h2><p>Synthesize your Verilog design to see the output here.</p><div className="hint">✦ &nbsp; Choose an example to get started</div></div>}</div><div className="output-footer"><span>OUTPUT</span></div></section></div></>;
}

export default function Home() {
 const [draft, setDraft] = useState(initialDraft);
 const [ready, setReady] = useState(false);
 const [storageError, setStorageError] = useState('');
 const [fileError, setFileError] = useState('');
 const storageBlocked = useRef(false);
 const savedData = useRef<Record<string, unknown>>({});

 useEffect(() => {
  try {
   const saved = localStorage.getItem('hdl-explorer');
   if (saved) {
    const data = JSON.parse(saved);
    if (!data || typeof data !== 'object') throw new Error('Invalid saved draft');
    savedData.current = data;
    const savedDraft = data.drafts?.Verilog;
    if (savedDraft && typeof savedDraft.source === 'string' && typeof savedDraft.top === 'string') {
     const files = Array.isArray(savedDraft.files) ? savedDraft.files : [];
     const validFiles = files.length > 0 && files.every((file: SourceFile) => file && typeof file.name === 'string' && validFilename(file.name) && typeof file.source === 'string') && new Set(files.map((file: SourceFile) => file.name)).size === files.length;
     if (validFiles) {
      const activeFile = files.some((file: SourceFile) => file.name === savedDraft.activeFile) ? savedDraft.activeFile : files[0].name;
      const migrated = files.map((file: SourceFile) => ({ ...file, id: file.id || file.name, top: typeof file.top === 'string' ? file.top : file.name === activeFile ? savedDraft.top : (file.source.match(/\bmodule\s+([a-zA-Z_][\w$]*)/)?.[1] || '') }));
      const selected = migrated.find((file: SourceFile) => file.name === activeFile);
      setDraft({ files: migrated, activeFile, source: selected.source, top: savedDraft.top });
     } else setDraft(makeDraft(savedDraft.source, savedDraft.top));
    } else if (!data.drafts && data.language !== 'VHDL' && typeof data.source === 'string') {
     setDraft(makeDraft(data.source, typeof data.top === 'string' ? data.top : 'half_adder'));
    }
   }
  } catch { storageBlocked.current = true; setStorageError('Saved drafts could not be loaded. Changes will not be saved; copy your work before leaving.'); }
  setReady(true);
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

 function updateFile(id: string, patch: Partial<Pick<SourceFile, 'source' | 'top'>>) {
  setDraft(current => {
   const files = current.files.map(file => file.id === id && patch.source !== undefined ? { ...file, source: patch.source } : file);
   const selected = files.find(file => file.name === current.activeFile)!;
   return { ...current, files, source: selected.source, top: patch.top ?? current.top };
  });
 }
 function selectFile(name: string) {
  setFileError('');
  setDraft(current => { const file = current.files.find(item => item.name === name); return file ? { ...current, activeFile: name, source: file.source } : current; });
 }
 function addFile() {
  setFileError('');
  setDraft(current => { let index = 1; while (current.files.some(file => file.name === `untitled${index}.v`)) index++; const name = `untitled${index}.v`; return { ...current, files: [...current.files, { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, name, source: '', top: '' }], activeFile: name, source: '' }; });
 }
 function addExample(id: string) {
  const example = examples.find(item => item.id === id);
  if (!example) return;
  setFileError('');
  setDraft(current => {
   let name = `${example.top}.v`;
   let index = 2;
   while (current.files.some(file => file.name === name)) name = `${example.top}_${index++}.v`;
   const file = { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, name, source: example.source, top: example.top };
   return { ...current, files: [...current.files, file], activeFile: name, source: example.source, top: example.top };
  });
 }
 function renameFile() {
  const name = window.prompt('File name (letters, numbers, underscores, or hyphens; ending in .v):', draft.activeFile);
  if (name === null || name === draft.activeFile) return;
  if (!validFilename(name)) { setFileError('Use a name starting with a letter or underscore, containing letters, numbers, underscores or hyphens, and ending in .v.'); return; }
  if (draft.files.some(file => file.name === name)) { setFileError('A file with that name already exists.'); return; }
  setFileError(''); setDraft(current => ({ ...current, activeFile: name, files: current.files.map(file => file.name === current.activeFile ? { ...file, name } : file) }));
 }
 function deleteFile(name: string) {
  if (!window.confirm(`Close and delete ${name}? This removes its saved source.`)) return;
  setFileError('');
  setDraft(current => {
   const index = current.files.findIndex(file => file.name === name);
   if (index < 0) return current;
   const files = current.files.filter(file => file.name !== name);
   if (!files.length) {
    const newName = name === 'untitled1.v' ? 'untitled2.v' : 'untitled1.v';
    const blank = { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, name: newName, source: '', top: '' };
    return { ...current, files: [blank], activeFile: newName, source: '', top: '' };
   }
   if (current.activeFile !== name) return { ...current, files };
   const next = files[Math.min(index, files.length - 1)];
   return { ...current, files, activeFile: next.name, source: next.source };
  });
 }

 const fileBar = <><nav className="file-bar" aria-label="Source files"><div className="file-tabs">{draft.files.map(file => <div key={file.id} className={file.name === draft.activeFile ? 'file-tab-entry active' : 'file-tab-entry'}><button className={file.name === draft.activeFile ? 'file-tab active' : 'file-tab'} aria-pressed={file.name === draft.activeFile} onClick={() => selectFile(file.name)}><span aria-hidden="true">◇</span> {file.name}</button><button className="file-close" aria-label={`Close ${file.name}`} title={`Close ${file.name}`} onClick={() => deleteFile(file.name)}>×</button></div>)}</div><div className="file-actions"><select aria-label="EXAMPLE" value="" onChange={event => addExample(event.target.value)}><option value="" disabled>＋ Example</option>{examples.map(example => <option value={example.id} key={example.id}>{example.label}</option>)}</select><button onClick={addFile} aria-label="New file" title="New file">＋ <span>New file</span></button><button onClick={renameFile} aria-label="Rename file" title="Rename active file">✎</button></div></nav>{fileError && <p className="file-error" role="alert">{fileError}</p>}</>;
 return <main>
 <Workspace file={draft.files.find(file => file.name === draft.activeFile)!} files={draft.files} top={draft.top} ready={ready} storageError={storageError} fileBar={fileBar} onUpdate={patch => updateFile(draft.files.find(file => file.name === draft.activeFile)!.id, patch)} /></main>;
}
