// Who asks for an expensive function: milliseconds per nearest named callers, from a .cpuprofile. node speed-callers.mjs <file> <function> [depth]
import { readFileSync } from 'node:fs';
const [, , file, wanted, depth = 6] = process.argv, p = JSON.parse(readFileSync(file)), by = new Map(p.nodes.map(n => [n.id, n])), parent = new Map(), out = {}; let sum = 0, all = 0;
for (const n of p.nodes) for (const c of n.children || []) parent.set(c, n.id);
p.samples.forEach((id, i) => { const ms = p.timeDeltas[i] / 1000; if (by.get(id).callFrame.functionName !== '(idle)') all += ms; const chain = []; let hit = null; for (let x = id; x != null; x = parent.get(x)) { const f = by.get(x).callFrame; if (f.functionName === wanted) { hit = x; } } if (hit == null) return; sum += ms;
  for (let x = parent.get(hit); x != null && chain.length < depth; x = parent.get(x)) { const f = by.get(x).callFrame; if (f.functionName) chain.push(`${f.functionName}:${f.lineNumber + 1}`); } const k = chain.join(' < '); out[k] = (out[k] || 0) + ms; });
console.log(`${wanted}: ${Math.round(sum)} of ${Math.round(all)} ms`); for (const [k, v] of Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log(Math.round(v), k);
