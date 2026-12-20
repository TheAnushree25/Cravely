// Draws the page frame by frame in a headless browser.
//   node tools/render.mjs stills 0,1.5,3 work/a.jpg [columns]   chosen moments on one sheet
//   node tools/render.mjs stills all work/all.jpg 12            the whole reel, one picture every STEP seconds (env STEP=0.9, W=210 sets the picture width)
//   node tools/render.mjs cues work/cues.json                   the sound cues for the mixer
//   node tools/render.mjs film work/film.mp4 [from] [to]        the film (silent)
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { serve } from '../server.mjs';
import { BROWSER, FFMPEG, ff } from './env.mjs';

const [mode, a, b, c] = process.argv.slice(2), WIDTH = 1080, HEIGHT = 1920, FPS = 30, port = 8871, dbg = 9471;
if (!BROWSER) { console.log('No Chrome or Edge found. Set the environment variable BROWSER to its path.'); process.exit(1); }
try { os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { } // the computer stays usable
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), srv = await serve(port), profile = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-'));
// --disable-gpu looks slower but is about 6 times faster here: a screenshot then needs no copy back from the graphics card. For WebGL scenes run with GPU=1.
const web = spawn(BROWSER, [...(process.env.GPU ? [] : ['--disable-gpu']), '--headless=new', `--remote-debugging-port=${dbg}`, '--remote-allow-origins=*', `--user-data-dir=${profile}`, '--mute-audio', '--no-first-run', '--force-device-scale-factor=1', '--hide-scrollbars', `--window-size=${WIDTH},${HEIGHT}`, '--disable-sync', '--disable-background-networking', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: 'ignore' });
let ws, id = 0; const wait = new Map();
const send = (method, params = {}) => new Promise((ok, no) => { wait.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const shot = async (t) => { await run(`seek(${t})`); return Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: 96, optimizeForSpeed: true })).data, 'base64'); };

try {
  let page; for (let i = 0; i < 80 && !page; i++) { try { page = (await (await fetch(`http://127.0.0.1:${dbg}/json/list`)).json()).find((x) => x.type === 'page'); } catch { } if (!page) await sleep(200); }
  ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((ok) => (ws.onopen = ok));
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (wait.has(d.id)) { const [ok, no] = wait.get(d.id); wait.delete(d.id); d.error ? no(new Error(d.error.message)) : ok(d.result); } else if (d.method === 'Runtime.exceptionThrown') console.log('[page error]', d.params.exceptionDetails.exception?.description?.slice(0, 500)); else if (d.method === 'Runtime.consoleAPICalled') console.log('[page]', d.params.args.map((x) => x.value).join(' ')); };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
  for (let i = 0; i < 100 && !(await run('!!window.READY').catch(() => 0)); i++) await sleep(150);
  await run('READY'); const DUR = await run('DUR');
  if (mode === 'cues') { fs.writeFileSync(a, await run('JSON.stringify(SFX())')); console.log('cues', a, 'duration', DUR); }
  else if (mode === 'stills') {
    const step = Number(process.env.STEP || 1.5), times = a === 'all' ? Array.from({ length: Math.ceil(DUR / step) }, (_, i) => i * step) : a.split(',').map(Number), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stills-')), cols = Number(c || Math.min(6, times.length));
    for (const [i, t] of times.entries()) fs.writeFileSync(path.join(dir, String(i).padStart(3, '0') + '.jpg'), await shot(t));
    ff(['-framerate', '1', '-i', path.join(dir, '%03d.jpg'), '-frames:v', '1', '-vf', `scale=${process.env.W || 360}:-1,tile=${cols}x${Math.ceil(times.length / cols)}:padding=6`, b]); fs.rmSync(dir, { recursive: true });
    console.log('duration', DUR.toFixed(2), 'stills', times.length, b);
  } else if (mode === 'film') {
    const f0 = Math.round((b || 0) * FPS), f1 = Math.round((c || DUR) * FPS), t0 = Date.now();
    const out = spawn(FFMPEG, ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', a], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let f = f0; f < f1; f++) { if (!out.stdin.write(await shot(f / FPS))) await new Promise((r) => out.stdin.once('drain', r)); if ((f - f0) % 300 === 0) console.log('frame', f, 'of', f1, ((Date.now() - t0) / 1000).toFixed(0) + ' s'); }
    out.stdin.end(); await new Promise((r) => out.on('close', r)); console.log('done', f1 - f0, 'frames in', ((Date.now() - t0) / 1000).toFixed(0), 's');
  } else console.log('mode: stills | cues | film');
} catch (e) { console.log('FAILED', e.message); process.exitCode = 1; }
finally {
  try { await Promise.race([send('Browser.close'), sleep(1500)]); } catch { }
  try { process.platform === 'win32' ? execFileSync('taskkill', ['/PID', String(web.pid), '/T', '/F'], { stdio: 'ignore' }) : web.kill('SIGKILL'); } catch { }
  srv.close(); srv.closeAllConnections?.(); await sleep(400); try { fs.rmSync(profile, { recursive: true, force: true }); } catch { }
  process.exit();
}
