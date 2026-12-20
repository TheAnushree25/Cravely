// Everything after the scenes are built:  node tools/make.mjs [voice.mp3]  → out/reel.mp4, out/cover.jpg
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { ff } from './env.mjs';

const voice = process.argv[2], step = (...args) => { console.log('>', args.join(' ')); const r = spawnSync(process.execPath, args, { stdio: 'inherit' }); if (r.status) process.exit(r.status); };
['work', 'out', 'audio'].forEach((d) => fs.mkdirSync(d, { recursive: true }));
if (voice) { ff(['-i', voice, '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', 'audio/voice.wav']); step('tools/align.mjs', 'audio/voice.wav'); }
step('tools/render.mjs', 'cues', 'work/cues.json');
step('audio/mix.mjs', 'work/cues.json', ...(voice ? ['audio/voice.wav'] : []));
step('tools/render.mjs', 'film', 'work/film.mp4');
ff(['-i', 'work/film.mp4', '-i', 'out/mix.wav', '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', 'out/reel.mp4']);
const cue = JSON.parse(fs.readFileSync('work/cues.json')); ff(['-ss', String(cue.drop + .9), '-i', 'out/reel.mp4', '-frames:v', '1', '-q:v', '2', 'out/cover.jpg']);
const log = ff(['-i', 'out/reel.mp4', '-vf', 'blackdetect=d=0.05,freezedetect=n=0.0003:d=0.6', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { quiet: false }).text;
console.log(log.split('\n').filter((l) => /Duration|Stream #0.*(Video|Audio)|black_start|freeze_start/.test(l)).slice(0, 10).join('\n'));
console.log('loudness', (log.match(/\sI:\s+[-\d.]+ LUFS/g) || []).at(-1)?.trim(), ' peak', (log.match(/Peak:\s+[-\d.]+ dBFS/g) || []).at(-1)?.trim());
console.log('out/reel.mp4 and out/cover.jpg are ready. Now look at it: node tools/render.mjs stills all work/all.jpg 12');
