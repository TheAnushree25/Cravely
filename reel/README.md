# The Cravely reel

`out/cravely-reel.mp4` is the finished reel: 64.7 s, 1080 x 1920, 30 frames a second. Every picture, sound and caption is made by the code in this folder; only the voice comes from ElevenLabs ("Raunak M – Viral & Relatable Reel Voice").

**To make a new reel, start with [REEL-ENGINE-PROMPT.md](REEL-ENGINE-PROMPT.md).** Attach it and a reference reel to an AI agent, or follow it by hand. It contains the method, the voice-over steps, the numbers and a clean copy of the whole engine.

## Change this reel

You need Node.js 22 or newer and Chrome or Edge.

```bash
cd reel
npm install
node tools/render.mjs stills all work/all.jpg 12   # the whole reel on one sheet
node tools/make.mjs audio/voice.mp3                # out/reel.mp4, about 6 to 9 minutes
```

| File | What to change there |
|---|---|
| `web/script.js` | The spoken lines |
| `web/reel.js` | The scenes |
| `web/style.css` | Colours, type and the look of the mock-ups |
| `audio/voice.mp3` | The voice. Replace it and run `make` again: captions and scenes follow the new recording |

The café, the names and the sales figures on screen are made up. Check that your ElevenLabs plan allows business use before posting.
