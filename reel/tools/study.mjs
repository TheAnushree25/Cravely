// Takes a reference reel apart.
//   node tools/study.mjs reference.mp4            → work/ref/: info.txt, contact sheets, audio.wav
//   node tools/study.mjs reference.mp4 12.0 13.2  → one sheet with EVERY frame between those times
import fs from 'node:fs';
import { ff } from './env.mjs';
import { measure, show } from './voice.mjs';

const [file, from, to] = process.argv.slice(2), OUT = 'work/ref';
fs.mkdirSync(OUT, { recursive: true });

if (from) {
  const name = `${OUT}/frames_${from}-${to}.jpg`;
  ff(['-ss', from, '-t', String(to - from), '-i', file, '-vf', 'scale=230:-1,tile=8x8:padding=4', '-frames:v', '1', name]);
  console.log(name, '(left to right, top to bottom, every frame)');
} else {
  const probe = ff(['-i', file, '-f', 'null', '-'], { quiet: false }).text;
  const info = probe.split('\n').filter((l) => /Duration|Stream #/.test(l)).map((l) => l.trim()).slice(0, 3);
  const cuts = [...ff(['-i', file, '-an', '-vf', "select='gt(scene,0.10)',metadata=print", '-f', 'null', '-'], { quiet: false }).text.matchAll(/pts_time:([\d.]+)/g)].map((m) => (+m[1]).toFixed(2));
  ff(['-i', file, '-vf', 'fps=2,scale=230:-1,tile=8x4:padding=4', '-fps_mode', 'vfr', `${OUT}/sheet_%02d.jpg`]);
  ff(['-i', file, '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', `${OUT}/audio.wav`]);
  const loud = ff(['-i', file, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { quiet: false }).text.split('\n').filter((l) => /^\s+(I|LRA|Peak):/.test(l)).slice(-3).map((l) => l.trim());
  const text = [...info, `hard scene changes at: ${cuts.join(' ') || 'none (it moves without cuts)'}`, `loudness: ${loud.join(' | ')}`, `voice: ${show(measure(`${OUT}/audio.wav`))}`, 'sheet_NN.jpg: one frame every 0.5 s, 32 per sheet, so frame n of sheet k is at ((k-1)*32 + n-1) * 0.5 s'].join('\n');
  fs.writeFileSync(`${OUT}/info.txt`, text); console.log(text);
}
