// Measures voices and ranks candidates by closeness to a reference.
//   node tools/voice.mjs work/ref/audio.wav candidate1.mp3 candidate2.mp3 …
import { pathToFileURL } from 'node:url';
import { samples } from './env.mjs';
import { fft } from '../audio/dsp.mjs';

const SR = 16000, WIN = 768, HOP = 160, N = 2048;
const sorted = (a) => Float64Array.from(a).sort(), pct = (a, q) => sorted(a)[Math.min(a.length - 1, Math.floor(a.length * q))];

export const measure = (file) => {
  const x = samples(file, SR), win = Float64Array.from({ length: WIN }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (WIN - 1)));
  const auto = (src) => { const re = new Float64Array(N), im = new Float64Array(N); re.set(src); fft(re, im); const P = re.map((v, i) => v * v + im[i] * im[i]), zero = new Float64Array(N), ac = P.slice(); fft(ac, zero, true); return [ac, P]; };
  const [wa] = auto(win), lo = Math.floor(SR / 320), hi = Math.floor(SR / 70), E = [], F = [], C = [], S = [];
  for (let i = 0; i + WIN <= x.length; i += HOP) {
    const f = win.map((w, j) => w * x[i + j]); let e = 0; for (const v of f) e += v * v; E.push(10 * Math.log10(e / WIN + 1e-9));
    const [ac, P] = auto(f), r = (k) => ac[k] / (ac[0] + 1e-12) / (wa[k] / wa[0] + 1e-6); let k = lo; for (let q = lo; q < hi; q++) if (r(q) > r(k)) k = q; const c = r(k);
    for (const m of [2, 3]) { const j = Math.floor(k / m); if (j >= lo && r(j) > .88 * c) k = j; } // not an octave too low
    F.push(SR / k); C.push(c); S.push(P);
  }
  const floor = pct(E, .95) - 22, on = E.map((e, i) => C[i] > .72 && e > floor), f0 = F.filter((_, i) => on[i]), pitch = pct(f0, .5), semi = f0.map((f) => 12 * Math.log2(f / pitch));
  const band = (a, b) => { let s = 0; S.forEach((P, i) => { if (on[i]) for (let k = Math.ceil(a * N / SR); k < b * N / SR; k++) s += P[k]; }); return 10 * Math.log10(s + 1e-12); };
  const amp = E.map((e) => 10 ** (e / 20)), env = amp.map((_, i) => { let s = 0, w = 0; for (let j = -4; j <= 4; j++) { const g = .5 + .5 * Math.cos(Math.PI * j / 5); if (amp[i + j] !== undefined) { s += amp[i + j] * g; w += g; } } return s / w; }), th = Math.max(...env) * .12;
  let peaks = 0, talk = 0; env.forEach((v, i) => { if (v > th) { talk++; if (v > env[i - 1] && v >= env[i + 1]) peaks++; } });
  return { seconds: x.length / SR, pitch, lively: pct(semi, .9) - pct(semi, .1), bright: band(2000, 5000) - band(200, 1000), warm: band(80, 300) - band(300, 1000), pace: peaks / Math.max(.1, talk / 100) };
};
// pitch = Hz. lively = how far the pitch moves (semitones). bright = crispness (dB, higher is crisper). warm = low end (dB). pace = syllables per second.
export const show = (m) => Object.entries(m).map(([k, v]) => `${k} ${v.toFixed(1)}`).join('  ');
export const distance = (a, b) => Math.hypot(12 * Math.log2(b.pitch / a.pitch) / 2, (b.lively - a.lively) / 3, (b.bright - a.bright) / 4, (b.warm - a.warm) / 3, (b.pace - a.pace) / .7);

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [ref, ...list] = process.argv.slice(2), R = measure(ref); console.log('REFERENCE'.padEnd(26), show(R));
  list.map((f) => [f, measure(f)]).map(([f, m]) => [distance(R, m), f, m]).sort((a, b) => a[0] - b[0]).forEach(([d, f, m]) => console.log(f.split(/[\\/]/).pop().slice(0, 24).padEnd(26), show(m), ` distance ${d.toFixed(2)}`));
}
