// Small offline sound toolkit: noise source, reverb, limiter, WAV writer. No libraries, always the same result.
export const SR = 48000;
export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const db = d => 10 ** (d / 20);
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export function makeBus(n) { return { L: new Float32Array(n), R: new Float32Array(n) }; }

// In-place iterative radix-2 complex FFT
export function fft(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = TAU / len * (inverse ? 1 : -1), half = len >> 1, wlr = Math.cos(ang), wli = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wr = 1, wi = 0;
      for (let k = 0; k < half; k++) {
        const u = i + k, v = u + half, xr = re[v] * wr - im[v] * wi, xi = re[v] * wi + im[v] * wr;
        re[v] = re[u] - xr; im[v] = im[u] - xi; re[u] += xr; im[u] += xi;
        const t = wr * wlr - wi * wli; wi = wr * wli + wi * wlr; wr = t;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

// Synthetic hall impulse response: sparse early reflections, then a darkening, decorrelated tail.
export function makeIR(seconds, { decay = 3, damp = 0.35, predelayMs = 18, seed = 1, early = 14 } = {}) {
  const n = Math.floor(seconds * SR); const pd = Math.floor(predelayMs / 1000 * SR);
  const out = { L: new Float32Array(n), R: new Float32Array(n) }; const r = rng(seed);
  for (const ch of ['L', 'R']) {
    const d = out[ch]; let lp = 0;
    for (let i = pd; i < n; i++) {
      const t = (i - pd) / SR; const env = Math.exp(-t * 6.9 / decay);
      const k = lerp(0.85, damp * 0.15, clamp(t / (decay * 0.7)));
      lp += (r() * 2 - 1 - lp) * k;
      d[i] = lp * env * smooth(0, 0.035, t);
    }
    for (let e = 0; e < early; e++) { const p = pd + Math.floor((0.004 + r() * 0.085) * SR); if (p < n) d[p] += (r() * 2 - 1) * 0.65 * (1 - e / early); }
    let en = 0; for (let i = 0; i < n; i++) en += d[i] * d[i]; const g = 1 / Math.sqrt(en || 1); for (let i = 0; i < n; i++) d[i] *= g;
  }
  return out;
}

// Offline FFT convolution of a stereo bus with a stereo IR. Returns a new wet bus of the same length.
export function convolve(bus, ir) {
  const len = bus.L.length; let N = 1; while (N < len + ir.L.length) N <<= 1;
  const res = makeBus(len);
  for (const ch of ['L', 'R']) {
    const ar = new Float64Array(N), ai = new Float64Array(N), br = new Float64Array(N), bi = new Float64Array(N);
    ar.set(bus[ch]); br.set(ir[ch]); fft(ar, ai); fft(br, bi);
    for (let i = 0; i < N; i++) { const r = ar[i] * br[i] - ai[i] * bi[i]; ai[i] = ar[i] * bi[i] + ai[i] * br[i]; ar[i] = r; }
    fft(ar, ai, true);
    const o = res[ch]; for (let i = 0; i < len; i++) o[i] = ar[i];
  }
  return res;
}

// Look-ahead brickwall limiter with a soft-clip safety stage.
export function limit(bus, ceilingDb = -1, lookMs = 6, releaseMs = 120) {
  const n = bus.L.length, look = Math.floor(lookMs / 1000 * SR), c = db(ceilingDb); const need = new Float32Array(n);
  for (let i = 0; i < n; i++) { const p = Math.max(Math.abs(bus.L[i]), Math.abs(bus.R[i])); need[i] = p > c ? c / p : 1; }
  const gr = new Float32Array(n); const dq = []; // sliding window minimum
  for (let i = 0; i < n; i++) {
    const j = i + look; const v = j < n ? need[j] : 1; while (dq.length && dq[dq.length - 1][1] >= v) dq.pop(); dq.push([j, v]); while (dq[0][0] < j - look * 2) dq.shift(); gr[i] = dq[0][1];
  }
  const aR = Math.exp(-1 / (releaseMs / 1000 * SR)), aA = Math.exp(-1 / (look / 2 * 1 + 1)); let g = 1;
  for (let i = 0; i < n; i++) { const t = gr[i]; g = t < g ? aA * g + (1 - aA) * t : aR * g + (1 - aR) * t; const gg = Math.min(g, 1); bus.L[i] *= gg; bus.R[i] *= gg; }
  for (let i = 0; i < n; i++) { for (const ch of ['L', 'R']) { const x = bus[ch][i]; if (Math.abs(x) > c) bus[ch][i] = Math.sign(x) * c; } }
}

export function writeWav(path, bus, fs) {
  const n = bus.L.length, b = Buffer.alloc(44 + n * 4 * 2); // 32-bit float stereo
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 8, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(3, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 8, 28); b.writeUInt16LE(8, 32); b.writeUInt16LE(32, 34); b.write('data', 36); b.writeUInt32LE(n * 8, 40);
  let o = 44; for (let i = 0; i < n; i++) { b.writeFloatLE(bus.L[i], o); b.writeFloatLE(bus.R[i], o + 4); o += 8; }
  fs.writeFileSync(path, b);
}
