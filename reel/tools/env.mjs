// Finds a Chromium browser and ffmpeg. Override with the environment variables BROWSER and FFMPEG.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const HOME = process.env.LOCALAPPDATA || '';
export const BROWSER = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  HOME && HOME + '/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
].find((f) => f && fs.existsSync(f));

export const FFMPEG = process.env.FFMPEG || (() => {
  try { return createRequire(import.meta.url)('ffmpeg-static'); } catch { return 'ffmpeg'; }
})();

// Runs ffmpeg. Returns what it printed (ffmpeg reports on stderr).
export const ff = (args, { quiet = true } = {}) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-nostdin', ...(quiet ? ['-v', 'error'] : []), '-y', ...args], { maxBuffer: 1 << 30 });
  if (r.error) throw r.error;
  if (r.status) throw new Error('ffmpeg: ' + r.stderr.toString().slice(-800));
  return { text: r.stderr.toString(), data: r.stdout };
};

// Any audio or video file as mono samples, -1..1.
export const samples = (file, rate) => {
  const b = ff(['-i', file, '-vn', '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-']).data;
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3)));
};
