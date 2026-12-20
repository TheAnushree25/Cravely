// Finds when each line of web/script.js is spoken:  node tools/align.mjs audio/voice.wav  → web/timing.js
// 1. split the recording into runs of speech   2. give every line one or more whole runs, in order, so that
// each line gets about the length its text needs and the line breaks fall on the longer pauses.
import fs from 'node:fs';
import { samples } from './env.mjs';

const x = samples(process.argv[2], 48000), HOP = 480, level = [];
for (let i = 0; i + HOP < x.length; i += HOP) { let e = 0; for (let j = 0; j < HOP; j++) e += x[i + j] ** 2; level.push(10 * Math.log10(e / HOP + 1e-10)); }
const loud = [...level].sort((a, b) => b - a)[Math.floor(level.length * .1)], gate = loud - 26, all = []; // 26 dB below loud speech is silence
let start = -1, quiet = 0;
level.forEach((v, i) => {
  if (v > gate) { if (start < 0) start = i; quiet = 0; }
  else if (start >= 0 && ++quiet > 9) { all.push([start / 100, (i - quiet + 1) / 100]); start = -1; quiet = 0; } // a pause is 0.1 s or longer
});
if (start >= 0) all.push([start / 100, level.length / 100]);
const runs = all.filter(([a, b]) => b - a > .06);

globalThis.window = {}; (0, eval)(fs.readFileSync(new URL('../web/script.js', import.meta.url), 'utf8'));
const lines = window.PHR.map(([, t]) => t.replace(/[|*]/g, ' ').replace(/\s+/g, ' ').trim());
const size = (t) => t.length + 1 + (t.match(/[,…?!.]/g) || []).length * 1.5, W = lines.map(size), total = W.reduce((a, b) => a + b, 0), talk = runs.reduce((a, [s, e]) => a + e - s, 0);

const n = lines.length, m = runs.length, best = Array.from({ length: n + 1 }, () => Array(m + 1).fill(Infinity)), from = best.map((r) => r.map(() => 0)), sum = [0]; best[0][0] = 0;
runs.forEach(([a, b]) => sum.push(sum.at(-1) + b - a));
for (let i = 1; i <= n; i++) for (let j = i; j <= m; j++) for (let h = i - 1; h < j; h++) {
  if (best[i - 1][h] === Infinity) continue;
  const want = W[i - 1] / total * talk, got = sum[j] - sum[h], gap = j < m ? runs[j][0] - runs[j - 1][1] : 1;
  const cost = best[i - 1][h] + Math.log(got / want) ** 2 * 6 - Math.min(gap, .7) * 2.2;
  if (cost < best[i][j]) { best[i][j] = cost; from[i][j] = h; }
}
if (best[n][m] === Infinity) { console.log(`Only ${m} runs of speech for ${n} lines: lines are read without a pause between them. Join those lines in script.js or record again.`); process.exit(1); }
const cut = []; for (let i = n, j = m; i; i--) { cut.unshift([from[i][j], j]); j = from[i][j]; }
fs.writeFileSync(new URL('../web/timing.js', import.meta.url), 'window.TIMING=' + JSON.stringify(cut.map(([a, b]) => [runs[a][0], runs[b - 1][1], runs.slice(a, b)])));
console.log('  from     to  length  chars/s  line'); // chars/s should be roughly even. One line far off means a wrong match or a skipped word.
cut.forEach(([a, b], i) => { const s = runs[a][0], e = runs[b - 1][1]; console.log(s.toFixed(2).padStart(6), e.toFixed(2).padStart(6), (e - s).toFixed(2).padStart(6), (W[i] / (e - s)).toFixed(0).padStart(7), '  ' + lines[i]); });
