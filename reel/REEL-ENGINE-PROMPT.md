# Reel engine: the complete prompt

This one file holds everything needed to make a vertical reel the way the Cravely reel was made: the method, the voice-over steps for ElevenLabs, the numbers, the mistakes to avoid, and the full working code.

**To use it with an AI agent** (Claude Code, Codex, Cursor or any agent that can run commands on a computer):

1. Attach two things: this file and your reference reel (an .mp4).
2. Fill in **The brief** below. Leave a line empty if you don't know; the agent will propose something.
3. Say: "Follow REEL-ENGINE-PROMPT.md with this reference reel."

**To use it yourself:** follow parts 1 to 11 in order. Every command is written out. You need Node.js 22 or newer and Chrome or Edge.

A normal chat window without access to a computer can only do parts 2 to 4 (study, script, voice text). Rendering needs a computer.

---

## The brief (fill this in)

```
Product or brand:
What it does, in one sentence:
Who should buy it or follow it:
The one thing the viewer must do at the end (for example: DM "CAFE"):
The 5 to 8 features or points to show:
Language and tone of the voice (for example: casual Hinglish, like a friend):
Voice: man or woman, young or older, calm or excited:
Length (default: the same as the reference):
Brand colours, fonts, logo files:
Real screenshots, product photos, or the address of the running app:
Who signs the end card:
ElevenLabs account to use:
Must not appear or must not be used:
```

---

# The prompt

You are a senior motion designer, film editor, sound designer and front-end developer in one. Make a finished vertical reel (1080 x 1920, 30 frames a second, H.264 and AAC) that uses the attached reference reel as the model for **format, pace and quality**, for the product in the brief.

## Part 1. Rules

1. **Copy the format, never the content.** Take over the rhythm, the caption style, the kind of scenes, the way things move and the voice's character. Write a new script. Do not reuse the reference's words, logo, pictures, footage or music, and do not clone the speaker's voice.
2. **Every frame is a pure function of time.** There is one function, `seek(t)`, which draws the picture for second `t`. No CSS animations, no transitions, no timers, no `Math.random()`, no state carried from the frame before. This is what makes the result repeatable, smooth and exactly in step with the voice.
3. **The voice is the clock.** Record the voice first, measure when each line is spoken, and hang every movement on a spoken word: `at(line, 'word')`. Never type a time in seconds for something that belongs to a word.
4. **Show the real product.** Real screenshots or rebuilt interface pieces with believable names and numbers. The sums on screen must add up. No lorem ipsum, no empty boxes.
5. **Look at your work.** You cannot judge motion by reading code. Render contact sheets, open them, and fix what you see before you render the film.
6. **Say what you could not check.** You cannot hear. Tell the person to listen for pronunciation, mood and music level.
7. **Ask before anything that costs money, signs up, downloads to their computer, or publishes.** Never type a password. Never post the reel.

Work in this order: study, script, voice, timing, scenes, sound, stills, film, check, deliver. Show the person a complete cut early rather than a perfect first scene.

## Part 2. Set up

Make an empty folder, put this file in it, and write out the code from part 15:

```bash
node -e "const fs=require('fs'),path=require('path');const s=fs.readFileSync('REEL-ENGINE-PROMPT.md','utf8').replace(/\r/g,'');for(const m of s.matchAll(/\n#### FILE: (\S+)\n+\x60{3}\w*\n([\s\S]*?)\n\x60{3}\n/g)){fs.mkdirSync(path.dirname(m[1]),{recursive:true});fs.writeFileSync(m[1],m[2]+'\n');console.log(m[1])}"
npm install
node tools/render.mjs stills all work/starter.jpg 8
```

The last command draws the small starter reel that comes with the engine. If you see a sheet with paper notes, a name, a phone, a chart and a maroon ending, everything works. If npm is blocked, install ffmpeg yourself and set the environment variable `FFMPEG` to its path; set `BROWSER` if Chrome or Edge is not found.

| File | What it does |
|---|---|
| `tools/study.mjs` | Takes the reference apart: length, hard cuts, loudness, voice numbers, contact sheets |
| `tools/voice.mjs` | Measures voices and ranks samples by closeness to the reference voice |
| `tools/align.mjs` | Finds when each script line is spoken in the recording, writes `web/timing.js` |
| `tools/render.mjs` | Draws contact sheets (`stills`), the sound cue list (`cues`) and the film (`film`) |
| `tools/make.mjs` | Runs everything after the scenes are ready and checks the finished file |
| `audio/mix.mjs` | Makes the music and the interface sounds, lays the voice on top |
| `web/script.js` | The spoken lines, chapters and caption colours |
| `web/kit.js` | The core: time, easing, captions, chapter chip, phone, window, cursor |
| `web/reel.js` | **Your scenes.** This is where nearly all the work happens |
| `web/style.css` | Brand colours, fonts and the look of cards, phone and window |

## Part 3. Study the reference, frame by frame

```bash
node tools/study.mjs reference.mp4
```

Open every `work/ref/sheet_NN.jpg`. Then look at the interesting moments with every single frame on one sheet:

```bash
node tools/study.mjs reference.mp4 12.0 13.2
```

Do that for the first two seconds, for at least three scene changes, for one caption filling in, for one click or tap, and for the ending. Then write down, with numbers:

- **Structure.** Length, number of scenes, seconds per scene, when the name first appears, when the call to action starts.
- **Hook.** What is on the very first frame? What is the question or tension in the first 3 seconds?
- **Captions.** Position, size as a share of the width, weight, lines, colour before and after a word is spoken, how the next line arrives, how many words at once.
- **Motion.** For each kind of move: how many frames it takes, where it starts fast or slow, whether it overshoots, what keeps drifting while nothing happens.
- **Transitions.** Hard cuts, overlaps, wipes. How many frames do two scenes share the screen?
- **Picture.** Background, light, depth, shadows, corner radius, how much is empty.
- **Colour.** Background, text, one accent. Count them; good reels use few.
- **Voice.** Language, mood, pace, where it pauses. Write down the script word for word so you understand its structure, not to reuse it.
- **Sound.** Beats per minute, when the music grows or stops, which interface sounds sit on which picture.

Finish with one paragraph: *what makes this reel work, and which five things must be kept.* Design from that paragraph.

## Part 4. Write the script

Use this shape. It holds attention because something new happens every two to three seconds.

| Part | Share | Job |
|---|---|---|
| Hook | 0 to 3 s | A question about the viewer's own daily problem. No greeting, no logo |
| Name | 3 to 5 s | "Look, this is X." The picture hits on the name |
| Promise | 5 to 8 s | The whole idea in one line |
| Chapters 01 to 07 | about 75% | One feature each, one or two lines, always as the customer's result |
| Turn | near the end | The old problems named one last time and thrown away |
| Call | last 4 s | One question, one action, one word to send |

Rules for the lines:

- One breath per line, 4 to 9 words, spoken in 1 to 3 seconds. 20 to 26 lines make about 60 seconds.
- Write how people talk. Read it aloud. Cut every word that can go.
- Result before feature: not "real-time KDS integration" but "the order goes straight to the kitchen screen".
- Mix questions and short answers: "Counter pe order? Do tap mein GST bill."
- The last word of a line is the one the picture lands on. Put the strong word there.
- Promise only what the product really does.

Put the lines in `web/script.js`. `|` breaks the caption into two lines, `*word*` marks a keyword in the accent colour, the number is the chapter (0 and 9 show no chapter chip). One entry is one line of speech with a pause after it:

```js
window.PHR = [
  [0, 'Aapka café… abhi bhi|*parchi* pe chal raha hai?'],
  [0, 'Dekho, ye hai *Cravely.*'],
  [3, 'Counter pe order?|*Do tap* mein *GST bill.*'],
];
```

## Part 5. The voice-over with ElevenLabs

### 5.1 Find a voice that fits

1. The person signs in to elevenlabs.io themselves. Never type their password.
2. Open **Voices → Explore** and search in words that describe the character, for example "hinglish conversational", "energetic reel voice", "warm explainer". Filter by language and gender.
3. Collect 8 to 14 candidates of the right language and gender. Read the descriptions: words like *reel*, *social media*, *conversational*, *energetic* fit; *agent*, *support*, *audiobook* usually do not.
4. Every voice has a short public sample. Save the samples of the candidates and rank them against the reference:

```bash
node tools/voice.mjs work/ref/audio.wav samples/voice1.mp3 samples/voice2.mp3 samples/voice3.mp3
```

| Number | Meaning | Good match |
|---|---|---|
| pitch | How high the voice is, in Hz | within 10% |
| lively | How much the pitch moves, in semitones | within 2 |
| bright | Crispness. Near -10 is crisp, near -23 is dull | within 3 |
| warm | Amount of low end | within 3 |
| pace | Syllables per second | within 1 |

5. **Let the person choose by ear.** Build one short clip: the reference voice first, then the two or three closest, each with its name on screen, all at the same loudness. Numbers find candidates; ears decide.

Use a ready-made library voice. Do not clone a real person's voice without their written permission.

### 5.2 Prepare the text

- Write each language in its own script: Hindi words in Devanagari, English words in Latin letters. "देखो, ये है Cravely." is pronounced far better than "Dekho, ye hai Cravely."
- Put the whole script in **one paragraph, one recording.** Line by line recordings change mood between lines. Text typed with line breaks can be cut off after the first paragraph.
- Punctuation is your direction: `…` makes a pause with tension, `,` a small one, `?` lifts the voice, `!` adds energy, `।` or `.` closes a thought. Every line in `script.js` must end in one of these, because the engine finds the lines by their pauses.
- With an expressive model you can set the mood with tags in square brackets before a sentence: `[curious]` for the hook and questions, `[confident]` for the features, `[excited]` for the call. Three to six tags in a minute are enough.
- Write numbers and abbreviations the way they should be spoken if they come out wrong.

The text used for the Cravely reel:

```
[curious] आपका café… अभी भी पर्ची पे चल रहा है? [confident] देखो, ये है Cravely. पूरा café, एक ही system में। Customer table पे QR scan करता है… menu खुलता है, order जाता है… और payment भी वहीं, phone से। App download करने की ज़रूरत ही नहीं! Order सीधा kitchen की screen पे। Ready हुआ? Customer को phone पे दिख जाता है। Counter पे order? दो tap में GST bill. और रात को cash का हिसाब? वो भी ready. कोई item ख़त्म हो गया? एक tap… और हर जगह sold out. हर order पे points. Points से free coffee… तो customer वापस आता है। बार-बार। कोई offer चलाना है? एक message लिखो… और वो सीधा customers के WhatsApp पे। [curious] आज कितना बिका? क्या सबसे ज़्यादा चला? कौन सा outlet आगे है? [confident] सब… एक screen पे। ना पर्ची, ना register, ना रात भर का हिसाब… बस एक system, जो पूरा café संभाल लेता है। [excited] अपने café में भी ये system चाहिए? DM करो… CAFE!
```

### 5.3 Record

1. Open **Text to Speech**, choose the voice, paste the text.
2. Model: the newest expressive one (Eleven v4 was used here). Stability 50%, similarity 75%, language Auto, output MP3 44.1 kHz 128 kbps.
   - Too flat: stability 30 to 40%. Too wild or uneven: 60 to 70%.
3. Press **Generate speech**. It costs about one credit per character (841 for the text above) and gives two versions. Listen to both.
4. Save the better one into the project as `audio/voice.mp3`. The browser may open a Save window, sometimes hidden behind another window; the person has to press Save.

Check before going on: does it last about as long as planned (roughly 13 characters a second, pauses included)? Is the product's name said correctly? Is any word missing or said twice? If one word is wrong, change its spelling and record the whole text again.

**With an API key instead of the website:** send the same text to `POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}` with the header `xi-api-key` and the fields `text`, `model_id` and `voice_settings` (`stability`, `similarity_boost`). Read the current model names from `GET https://api.elevenlabs.io/v1/models`. Keep the key in an environment variable, never in a file. Free accounts may not be allowed to use library voices this way; then use the website.

**Rights:** check that the ElevenLabs plan allows business use before the reel is posted. The free plan may not, or may ask for a credit.

### 5.4 Match the script to the recording

```bash
node -e "import('./tools/env.mjs').then(m=>m.ff(['-i','audio/voice.mp3','-ac','1','-ar','48000','-c:a','pcm_s16le','audio/voice.wav']))"
node tools/align.mjs audio/voice.wav
```

The table shows when each line starts and ends. Read the **chars/s** column: values should stay close together (the Cravely reel runs from 12 to 23, with short questions at the top). One value far outside means that a line was matched to the wrong stretch, usually because two lines were read without a pause. Join those two lines in `script.js`, or record again.

How it works: the recording is cut into stretches of speech wherever the level drops 26 dB below the loud parts for at least 0.1 s. Then every line gets one or more whole stretches, in order, so that each line has about the length its text needs and the line breaks fall on the longer pauses. Inside a line, the words are spread by their length, and a pause in the voice becomes a pause in the caption.

A new voice needs no new animation. Run `align` again and the whole reel re-times itself.

## Part 6. Design before you build

Write one row for every line of the script. Do not start coding until the table is full.

| Line | What we see | What moves, on which word | How it leaves | Sounds |
|---|---|---|---|---|
| 9 "Counter pe order? Do tap mein GST bill." | Till window with product photos | cursor taps on "Do" and "tap", total counts up, bill prints on "GST" | slides up, fades | click, click, print, cash |

Check the table for these:

- Every line has **one** idea and one thing to look at.
- The kind of picture changes: phone, window, card, big number, full-screen moment. Never the same layout three times in a row.
- Three moments are bigger than the rest: the name, one surprise in the middle, the ending.
- Something physical happens in every chapter: a stamp, a print-out, coins, a switch, a paper that falls.

## Part 7. Build the scenes

Work only in `web/reel.js`, `web/script.js` and `web/style.css`. A scene:

```js
scene(S(2), E(2), (root) => {                 // from the start of line 2 to the start of line 3
  const card = el(root, 'card o', '<b>Hello</b>', 'width:600px;height:400px');   // build once
  const hit = at(2, 'order') - .1;            // the moment the word is spoken
  return (t) => {                             // draw for second t
    const come = outQ(p(t, S(2), .7)), go = inC(p(t, E(2), .34));
    put(card, { x: 240, y: 800 + (1 - come) * 900 - go * 300, ry: lerp(-30, -8, come), o: p(t, S(2), .12) * (1 - go) });
  };
});
```

| Helper | Use |
|---|---|
| `S(i)`, `E(i)` | Start and end of line i |
| `at(i, 'word')` | The moment that word is spoken |
| `p(t, start, length)` | Progress from 0 to 1 |
| `outQ` `inC` `io` `back` | Arrive, leave, move or wipe, pop with a small overshoot |
| `put(node, {x,y,z,s,r,rx,ry,o,blur})` | Place, turn, scale, fade |
| `pop(node, t, start, pos, end)` | Pop in, and fall away at the end |
| `Phone` `Win` `Toast` `Cursor` | Ready-made props |
| `goDark(line)` | Circle wipe to the dark ending; call it just before the last scene |
| `start(() => cues)` | Last line of the file: builds captions and gives the sound cues |

Use real screenshots for wide shots and rebuild the important interface pieces as HTML, so that single parts can move: a button that presses in, a number that counts, a switch that flips. Take screenshots at 2 to 3 times the size you need. Put pictures in `web/img` and fonts in `web/fonts` as woff2. Use only pictures and fonts you have the right to use.

**WebGL, canvas or video inside a scene** works with the same rule: the scene's draw function sets the time and draws once. Run the renderer with `GPU=1` for heavy WebGL.

## Part 8. The numbers that make it look right

**Layout (1080 x 1920)**
- Chapter chip at y 232, captions at y 318, the picture between y 620 and y 1600. Instagram covers roughly the lowest 350 px and the right edge with its own buttons; nothing important goes there.
- Caption 70 px, weight 800, line height 1.17, letter spacing -0.035em, at most two lines, 960 px wide. Longer lines shrink by themselves.
- A giant chapter number (640 px) sits behind everything at 7.5% strength.

**Captions**
- The whole line is there from the start in a pale tone. Each word fills with colour and rises 11 px exactly when it is spoken. Keywords use the accent colour.
- The next line arrives 0.14 s before its first word, from 22 px below. The old one leaves in 0.1 s.

**Movement**
- Arriving: 0.55 to 0.8 s, fast start and long soft landing (`outQ`). Leaving: 0.3 to 0.4 s, speeding up (`inC`). Pops and stamps: 0.45 to 0.5 s with a small overshoot (`back`).
- Scenes overlap by 0.4 s. The new one comes from below while the old one leaves upwards.
- Several things arriving follow each other by 0.05 to 0.17 s.
- Phones and windows come in turned 30 to 40 degrees and settle at 5 to 14 degrees. Perspective 1900 px.
- Nothing ever stands completely still: 5 to 8 px of slow floating, 1 to 2 degrees of turning.
- The cursor moves on a soft arc, dips to 80% on a click and sends out a ring. The result follows 0.1 to 0.15 s after the click.
- Put the picture slightly **before** the word: start a pop 0.1 to 0.12 s early so that it lands on the sound.

**First frame**
- It is the cover in the feed. The hook is already full at second 0 and already moving. Never fade in from black, never start with a logo.

**Colour and light**
- One background tone, one ink, one brand colour, one accent. A dark ending makes the call stand out.
- Two or three very soft coloured lights drift slowly behind everything.
- Shadows are large, soft and tinted with the ink colour, never grey: `0 60px 120px -30px rgba(74,14,31,.45)`.

## Part 9. Sound

`audio/mix.mjs` makes all music and effects by calculation, so there is nothing to license. Give it the cue list in the last lines of `reel.js`:

```js
start(() => ({ drop: at(1, 'Acme') - .12, brk: S(20), back: S(21), call: S(22), sfx: [[0, 'paper'], [at(9, 'Do'), 'click'], [at(9, 'GST'), 'print']] }));
```

- `drop`: the full groove starts, exactly on the product's name. Before it there are only a few plucks.
- `brk` to `back`: the music steps back for the turn near the end. `call`: the ending.
- Sounds: `click pop beep ding success notify paper whoosh swish send hit stamp print cash coins count type fall end`. `type` takes a third value, the length in seconds.
- Every visible contact gets a sound, on the same frame. Three to five quiet sounds in ten seconds feel rich; more feels noisy. Use `hit` only for the two or three big moments.

Levels, already set: voice at -17.5 dB average, music and effects each about 10 dB below it while someone speaks, music drops to half under the voice and comes back in 0.28 s, limiter at -1.2 dB. The result lands at about -15 LUFS, which is right for Instagram.

To change the mood, edit the top of `mix.mjs`: `BPM` (104), the chords `CH` and the bass notes `BS` (MIDI numbers). Keep the beat between 95 and 115 for a talking reel.

## Part 10. Render, look, fix

```bash
node tools/render.mjs stills all work/all.jpg 12       # the whole reel on one sheet (env STEP=0.6 for more pictures)
node tools/render.mjs stills 4.7,5.0,5.4 work/a.jpg    # chosen moments, large
node tools/make.mjs audio/voice.mp3                    # timing, sound, film, joining, checks
```

Go through the sheet with these questions, fix, and draw it again until every answer is yes:

- Is there only one caption at a time, inside the edges, with nothing lying over it?
- Does every picture show what the voice says at that moment?
- Is each picture readable at phone size in half a second?
- Are there empty, half-empty or doubled frames? Look at every scene change with `stills` at steps of 0.1 s.
- Do sums, dates, names and prices agree between the scenes?
- Is anything cropped, blurred, stretched or off centre by accident?
- Is the product's name big enough, and is the action at the end clear without sound?

Then render the film. A minute takes 6 to 9 minutes on a small laptop. `make.mjs` reports black frames, frozen pictures, loudness and peak: there should be no black or frozen stretch, about -15 LUFS and a peak below -1 dB. Take a sheet of the finished .mp4 as well, not only of the page.

## Part 11. Deliver

Hand over `out/reel.mp4` and `out/cover.jpg`, and say in a few plain sentences: how long it is, how it is built up, what was checked and how, what you could not check (you cannot hear it), and what has to be cleared before posting (voice plan, promises in the text, sample data on screen). Do not post it.

When the person asks for a change: a new voice means part 5 again and nothing else. A new text means `script.js`, a new recording, and the scenes whose words changed; the engine stops with "line 9 has no word …" if a scene still waits for a word that is gone.

## Part 12. When the reference looks different

Everything except the scenes stays the same: study, script, voice, timing, sound, checks.

| The reference is | Build the scenes with |
|---|---|
| Interface and product mock-ups | HTML and CSS, as in the starter |
| Big moving words | Text as DOM or SVG; each word is its own element, cut hard on the beat |
| Photos | Real photos with slow camera moves; split into foreground and background for depth |
| A 3D or glowing look | WebGL2 drawn from `t`; render with `GPU=1`, in parts if it is long |
| Filmed footage of people or places | Real clips that the person films or has rights to, with captions, graphics and sound from this engine. Code cannot invent convincing live footage; say so instead of faking it |
| No voice | Leave the voice out: `node tools/make.mjs`. The text times itself, and cuts go on the beat |

## Part 13. Mistakes that already happened once

| What went wrong | What to do |
|---|---|
| Rendering took 1.4 s a frame | `--disable-gpu`, already set: 0.18 s a frame at the same quality |
| Captions lay on top of each other | A broad `#stage *{position:absolute}` rule was stronger than the classes. `:where()` fixes it, already in the CSS |
| Logos grew away from their centre | Images inside a moving box must be `position:static` |
| First frames had the wrong font | Wait for `READY` before drawing; it loads fonts and pictures first |
| The voice read only the beginning | The text had line breaks. Paste one paragraph |
| A line was timed wrongly | Two lines had no pause between them. Join them or add `…` |
| Picture felt late | Start the movement 0.1 s before the word |
| Scenes looked empty | Make things about 1.5 times bigger than feels natural on a big screen |
| The reel felt like slides | Let scenes overlap, keep everything drifting, add one physical action per chapter |
| The voice sounded dull next to the reference | Compare `bright`, not only the pitch |
| The computer froze | One heavy job at a time, low priority (already set), close the browser after every run |

## Part 14. Worked example: the Cravely reel

- **Reference:** 63.6 s, 720 x 1280, 30 frames a second, no hard cuts, -14.2 LUFS. Male Hinglish voice, 152 Hz, lively. Pale green background, dark green brand colour, bold centred captions that fill in word by word, chapter chips 01, 02 and so on with a giant pale number, phone and window mock-ups with a cursor.
- **Kept:** the caption style, the chapters, mock-ups with a real cursor, the friendly Hinglish voice, about one minute.
- **Changed:** product, script, colours (cream, maroon and butter), all scenes, the paper slips at the start, the crossed-out old problems near the end, the dark final card, music and sounds.
- **Script:** 24 lines in 62 s, seven chapters: Order, Kitchen, Billing, Menu, Points, Offers, Reports.
- **Voice:** 14 male voices measured, 3 offered, "Raunak M – Viral & Relatable Reel Voice" chosen by ear. One recording, 841 credits.
- **Big moments:** food photos burst out around the logo on the word "Cravely"; three "Sold out" stamps in a row; 500 points turn into a free coffee.
- **Result:** 64.7 s, 1941 frames, rendered in 9 minutes, -15.4 LUFS.

## Part 15. The code

Do not shorten or "improve" these files before the starter reel has been drawn once. Afterwards, change what your reel needs.

#### FILE: package.json

```json
{ "name": "reel-engine", "private": true, "type": "module", "engines": { "node": ">=22" }, "dependencies": { "ffmpeg-static": "^5.2.0" } }
```

#### FILE: server.mjs

```js
// Serves web/ on localhost so the page can load fonts and pictures.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), 'web');
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2', ttf: 'font/ttf', mp4: 'video/mp4' };

export const serve = (port) => new Promise((ok) => {
  const s = http.createServer((q, r) => {
    const f = path.join(WEB, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
    if (!f.startsWith(WEB) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(r);
  });
  s.listen(port, '127.0.0.1', () => ok(s));
});
```

#### FILE: tools/env.mjs

```js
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
```

#### FILE: tools/study.mjs

```js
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
```

#### FILE: tools/voice.mjs

```js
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
```

#### FILE: tools/align.mjs

```js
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
```

#### FILE: tools/render.mjs

```js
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
```

#### FILE: tools/make.mjs

```js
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
```

#### FILE: audio/dsp.mjs

```js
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
```

#### FILE: audio/mix.mjs

```js
// Music bed, interface sounds and the voice → out/mix.wav. node audio/mix.mjs cues.json [voice.wav]
import fs from 'node:fs'; import { SR, TAU, clamp, db, rng, makeBus, makeIR, convolve, limit, writeWav, smooth } from './dsp.mjs';
const C = JSON.parse(fs.readFileSync(process.argv[2])), N = Math.ceil((C.dur + .3) * SR), R = rng(7), dry = makeBus(N), wet = makeBus(N), fx = makeBus(N), BPM = 104, B = 60 / BPM;
const hz = (m) => 440 * 2 ** ((m - 69) / 12), add = (b, t, d, f, g = 1, pan = 0, send = 0) => { const i0 = Math.round(t * SR), n = Math.floor(d * SR), l = g * Math.cos((pan + 1) * Math.PI / 4) * 1.414, r = g * Math.sin((pan + 1) * Math.PI / 4) * 1.414; for (let i = 0; i < n; i++) { const j = i0 + i; if (j < 0 || j >= N) continue; const v = f(i / SR, i); b.L[j] += v * l; b.R[j] += v * r; if (send) { wet.L[j] += v * l * send; wet.R[j] += v * r * send; } } };
const ep = (f) => (t) => { const e = Math.exp(-t * 2.6) * smooth(0, .004, t); return e * (Math.sin(TAU * f * t + 1.5 * Math.exp(-t * 5) * Math.sin(TAU * f * t)) + .22 * Math.exp(-t * 14) * Math.sin(TAU * f * 14 * t)); };
const pluck = (f) => (t) => Math.exp(-t * 9) * smooth(0, .002, t) * (Math.sin(TAU * f * t) + .4 * Math.sin(TAU * 2 * f * t) * Math.exp(-t * 12) + .18 * Math.sin(TAU * 3 * f * t) * Math.exp(-t * 20));
const bass = (f, d) => (t) => Math.min(1, t / .006) * smooth(d, d - .05, t) * Math.exp(-t * 1.6) * (Math.sin(TAU * f * t) + .3 * Math.sin(TAU * 2 * f * t) + .1 * Math.sin(TAU * 3 * f * t));
const kick = (t) => Math.exp(-t * 11) * Math.sin(TAU * (46 * t + 9 * (1 - Math.exp(-t * 34)))), hat = () => { let p = 0; return (t) => { const w = R() * 2 - 1, h = w - p; p = w; return h * Math.exp(-t * 70) * .5; }; }, shaker = () => { let p = 0; return (t) => { const w = R() * 2 - 1, h = w - p; p = w; return h * Math.sin(Math.min(1, t / .05) * Math.PI) * .22; }; };
const snap = () => { let a = 0, b = 0; return (t) => { const w = R() * 2 - 1; a += (w - a) * .45; b += (a - b) * .16; const e = Math.exp(-t * 34) + .6 * Math.exp(-Math.abs(t - .014) * 220); return (a - b) * e * 1.5; }; };
const CH = [[60, 64, 67, 71, 74], [57, 64, 67, 72, 76], [62, 65, 69, 72, 76], [55, 65, 69, 71, 76]], BS = [36, 33, 38, 31];
// before the name: sparse plucks, a little suspicious; from the name on: the groove
[[0, 69], [.5, 72], [1, 71], [1.5, 68], [2, 69], [2.5, 76], [3, 75], [3.5, 72], [4, 69], [4.5, 68], [5, 69], [5.5, 72], [6, 71], [6.5, 68]].forEach(([b, n]) => { const t = .05 + b * B; if (t < C.drop - .3) { add(dry, t, .8, pluck(hz(n)), .13, (b % 2) * .5 - .25, .5); if (b % 2 === 0) add(dry, t, .5, bass(hz(45), .4), .16); } });
const full = (t) => (t >= C.drop - .01 && t < C.brk - .05) || (t >= C.back - .01 && t < C.call - .1) || t >= C.call - .01, t0 = C.drop;
for (let bar = 0; t0 + bar * 4 * B < C.dur - 1.6; bar++) { const t = t0 + bar * 4 * B, c = CH[bar % 4], soft = t >= C.call - 1;
  for (const [b, g] of [[0, 1], [1.5, .62], [3, .5]]) c.forEach((n, i) => { const tt = t + b * B + i * .011; if (tt < C.dur - 1.2 && (full(tt) || b === 0)) add(dry, tt, 2.4, ep(hz(n)), .052 * g, (i - 2) * .22, .35); });
  for (const [b, o, d] of [[0, 0, 1.2], [1.5, 0, .45], [2, 7, .5], [2.5, 12, .4], [3.5, 5, .4]]) { const tt = t + b * B; if (full(tt) && tt < C.dur - 1.4) add(dry, tt, d * B, bass(hz(BS[bar % 4] + (o === 12 ? 12 : o === 7 ? 7 : o === 5 ? -2 : 0)), d * B), .24); }
  for (let s = 0; s < 8; s++) { const tt = t + s * B / 2; if (!full(tt) || tt > C.dur - 1.5) continue; if (s % 4 === 0 || s === 5) add(dry, tt, .4, kick, s === 5 ? .26 : .46); if (s % 4 === 2) add(dry, tt, .25, snap(), .3, .12, .25); add(dry, tt + (s % 2 ? .018 : 0), .07, shaker(), s % 2 ? .5 : .3, -.35); if (s % 2) add(dry, tt, .09, hat(), .16, .4); }
  if (bar % 2 === 1 && full(t)) [[2, 4, 79], [2.5, 3, 76], [3, 2, 74], [3.5, 4, 81]].forEach(([b, i, n]) => add(dry, t + b * B, .9, pluck(hz(n)), .055, .4, .7)); }
// ---- interface sounds ----
const nz = (lo, hi, env) => { let a = 0, b = 0; return (t) => { const w = R() * 2 - 1, kh = typeof hi === 'function' ? hi(t) : hi, kl = typeof lo === 'function' ? lo(t) : lo; a += (w - a) * clamp(kh / SR * 6.28, 0, 1); b += (a - b) * clamp(kl / SR * 6.28, 0, 1); return (a - b) * env(t); }; }, bell = (f, k = 7) => (t) => Math.exp(-t * k) * smooth(0, .002, t) * (Math.sin(TAU * f * t) + .35 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-t * 9));
const K = {
  click: (t) => { add(fx, t, .05, nz(1500, 7000, (x) => Math.exp(-x * 160)), .8); add(fx, t, .05, (x) => Math.sin(TAU * 1300 * x) * Math.exp(-x * 120), .12); add(fx, t + .07, .04, nz(2500, 9000, (x) => Math.exp(-x * 220)), .4); },
  pop: (t) => add(fx, t, .12, (x) => Math.sin(TAU * (420 * x + 1500 * x * x)) * Math.exp(-x * 34), .22, R() * .6 - .3, .15), beep: (t) => add(fx, t, .13, (x) => Math.sin(TAU * 1760 * x) * smooth(0, .005, x) * smooth(.13, .1, x), .09, .2, .2),
  ding: (t) => { add(fx, t, 1.2, bell(1568, 5), .13, 0, .5); add(fx, t + .11, 1.2, bell(2093, 5), .1, .2, .5); }, success: (t) => [[0, 1047], [.08, 1319], [.16, 1568]].forEach(([d, f]) => add(fx, t + d, .9, bell(f, 7), .095, d * 2, .45)), notify: (t) => { add(fx, t, .8, bell(1175, 8), .16, -.1, .4); add(fx, t + .12, .9, bell(1760, 7), .16, .1, .4); },
  paper: (t) => add(fx, t, .22, nz(900, (x) => 3500 + 5000 * Math.abs(Math.sin(x * 60)), (x) => Math.sin(clamp(x / .22) * Math.PI) ** 2 * (.5 + .5 * Math.abs(Math.sin(x * 95)))), .55, R() - .5, .1), whoosh: (t) => add(fx, t - .12, .7, nz((x) => 150 + 500 * x, (x) => 500 + 3800 * Math.sin(clamp(x / .7) * Math.PI), (x) => Math.sin(clamp(x / .7) * Math.PI) ** 2), .5, 0, .25), swish: (t) => add(fx, t, .34, nz(500, (x) => 900 + 5200 * Math.sin(clamp(x / .34) * Math.PI), (x) => Math.sin(clamp(x / .34) * Math.PI) ** 2), .3, .2, .15), send: (t) => add(fx, t, .6, nz((x) => 500 + 1500 * x, (x) => 1500 + 9000 * x, (x) => Math.sin(clamp(x / .6) * Math.PI) ** 1.5), .4, .3, .3),
  hit: (t) => { add(fx, t, .9, (x) => Math.exp(-x * 5) * Math.sin(TAU * (42 * x + 5 * (1 - Math.exp(-x * 22)))), .5); [72, 76, 79, 84].forEach((n, i) => add(fx, t + i * .018, 1.6, bell(hz(n + 12), 4), .05, i * .25 - .4, .8)); }, stamp: (t) => { add(fx, t, .16, (x) => Math.exp(-x * 26) * Math.sin(TAU * (90 * x + 3 * (1 - Math.exp(-x * 60)))), .5, 0, .1); add(fx, t, .05, nz(700, 4500, (x) => Math.exp(-x * 90)), .6); },
  print: (t) => { for (let i = 0; i < 14; i++) add(fx, t + i * .052, .045, nz(1200, 5200, (x) => Math.sin(clamp(x / .045) * Math.PI)), .34, 0); }, cash: (t) => { add(fx, t, .1, nz(2000, 9000, (x) => Math.exp(-x * 40)), .5); [2637, 3136].forEach((f, i) => add(fx, t + .05 + i * .07, 1.1, bell(f, 5), .09, .2, .4)); }, coins: (t) => { for (let i = 0; i < 11; i++) add(fx, t + .25 + i * .047, .4, bell(2300 + R() * 1900, 15), .06, R() * 1.4 - .7, .35); }, count: (t) => { for (let i = 0; i < 12; i++) add(fx, t + i * .055, .03, nz(2500, 8000, (x) => Math.exp(-x * 170)), .22, .2); },
  type: (t, d) => { for (let x = .02; x < d - .3; x += .052 + R() * .04) add(fx, t + x, .03, nz(1800, 6500, (y) => Math.exp(-y * 170)), .26 + R() * .14, R() * .4 - .2); }, fall: (t) => [0, .07, .14].forEach((d) => add(fx, t + d, .5, nz(200, (x) => 3600 - 5200 * x, (x) => Math.sin(clamp(x / .5) * Math.PI) ** 2), .4, d * 4 - .3, .15)), end: (t) => { K.hit(t); [60, 64, 67, 71, 74, 79].forEach((n, i) => add(fx, t + .1 + i * .03, 2.4, ep(hz(n)), .06, i * .2 - .5, .6)); },
};
for (const [t, k, d] of C.sfx) K[k](t, d);
const rv = convolve(wet, makeIR(1.5, { decay: 1.3, damp: .45, predelayMs: 14, seed: 3 })), vf = process.argv[3], V = new Float32Array(N);
if (vf) { const b = fs.readFileSync(vf), o = b.indexOf('data') + 8, off = Math.round((C.lead || 0) * SR); for (let i = 0; i * 2 + o + 1 < b.length; i++) if (i + off >= 0 && i + off < N) V[i + off] = b.readInt16LE(o + i * 2) / 32768; }
let rms = 0, cnt = 0; for (let i = 0; i < N; i += 1) if (Math.abs(V[i]) > .01) { rms += V[i] ** 2; cnt++; } const vg = cnt ? db(-17.5) / Math.sqrt(rms / cnt) : 0; let env = 0, MU = 0, FX = 0, MC = 0; const out = makeBus(N), vwet = makeBus(N);
for (let i = 0; i < N; i++) { vwet.L[i] = vwet.R[i] = V[i] * vg * .05; } const vr = convolve(vwet, makeIR(.5, { decay: .4, damp: .5, predelayMs: 8, seed: 9 }));
const mus = vf ? .62 : 1; for (let i = 0; i < N; i++) { const a = Math.min(1, Math.abs(V[i] * vg) * 7); env += (a - env) * (a > env ? 1 / (.02 * SR) : 1 / (.28 * SR)); const duck = 1 - .5 * Math.min(1, env * 1.6), fd = smooth(C.dur, C.dur - .5, i / SR); if (a > .25) { MU += ((dry.L[i] + rv.L[i] * .55) * mus * duck) ** 2; FX += (fx.L[i] * (.62 + .2 * duck)) ** 2; MC++; } for (const ch of ['L', 'R']) out[ch][i] = fd * ((dry[ch][i] + rv[ch][i] * .55) * mus * duck + fx[ch][i] * (.62 + .2 * duck) + V[i] * vg + vr[ch][i]); }
limit(out, -1.2); fs.mkdirSync('out', { recursive: true }); writeWav('out/mix.wav', out, fs); console.log('mix', C.dur, 's, voice -17.5 dB, under it: music', (10 * Math.log10(MU / MC)).toFixed(1), 'effects', (10 * Math.log10(FX / MC)).toFixed(1));
```

#### FILE: web/index.html

```html
<!doctype html><html><head><meta charset="utf-8"><title>reel</title><link rel="stylesheet" href="style.css"></head><body><div id="stage"></div>
<script src="script.js"></script><script src="timing.js"></script><script src="kit.js"></script><script src="reel.js"></script></body></html>
```

#### FILE: web/style.css

```css
/* Put the brand fonts in web/fonts (woff2) and name them Head and Body. Until then system fonts are used. */
@font-face{font-family:Head;src:url(fonts/head.woff2);font-weight:100 900}
@font-face{font-family:Body;src:url(fonts/body.woff2);font-weight:100 900}
:root{--brand:#761631;--ink:#4A0E1F;--tint:#F5E0E6;--accent:#F0D872;--paper:#FAF6F0;--mute:#81575F;--line:#E9E0D5;--good:#16794A;--bg:#FBF5E9}
*{box-sizing:border-box;margin:0}body{background:#000;overflow:hidden;font-family:Body,'Segoe UI',system-ui,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
#stage{position:relative;width:1080px;height:1920px;overflow:hidden;background:var(--bg)}
/* :where keeps this rule weak, so any class below can still set its own position */
:where(#stage *){position:absolute}
.fill{inset:0}.sc{inset:0;perspective:1900px;transform-style:preserve-3d}.o{left:0;top:0;will-change:transform,opacity}
h1,h2,h3,.head{font-family:Head,Georgia,serif;font-weight:500;letter-spacing:-.015em}
.num{font:800 640px/1 Body,'Segoe UI',sans-serif;letter-spacing:-.06em;left:-18px;top:1290px;color:var(--brand)}
.chip{left:0;width:1080px;top:232px;display:flex;justify-content:center}.chip *{position:static}
.chip>div{display:flex;align-items:center;gap:16px;background:#fff;border-radius:99px;padding:10px 28px 10px 10px;box-shadow:0 10px 30px rgba(74,14,31,.1)}
.chip b{background:var(--brand);color:#fff;border-radius:99px;padding:8px 18px;font:800 24px/1 Body,'Segoe UI',sans-serif}.chip span{font:800 24px/1 Body,'Segoe UI',sans-serif;letter-spacing:.18em}
.cap{left:40px;width:1000px;top:318px;text-align:center;font:800 70px/1.17 Body,'Segoe UI',sans-serif;letter-spacing:-.035em}
.cap div{position:static;display:table;margin:0 auto;white-space:nowrap}.cap span{display:inline-block;position:relative;white-space:pre}
.card{background:#fff;border-radius:34px;box-shadow:0 2px 4px rgba(74,14,31,.05),0 40px 90px -20px rgba(74,14,31,.3)}
.phone{width:520px;height:1080px;border-radius:84px;background:#2B0711;box-shadow:0 0 0 2px #5c2233,0 60px 120px -24px rgba(74,14,31,.55),0 16px 40px -10px rgba(74,14,31,.3)}
.screen{left:14px;top:14px;width:492px;height:1052px;border-radius:70px;overflow:hidden;background:var(--paper)}
.island{left:196px;top:16px;width:100px;height:30px;border-radius:20px;background:#1b040a;z-index:50}.clock{left:38px;top:18px;font:700 22px/1 Body,'Segoe UI',sans-serif;z-index:50}
.win{border-radius:30px;overflow:hidden;background:var(--paper);box-shadow:0 0 0 1px rgba(74,14,31,.07),0 60px 120px -30px rgba(74,14,31,.45)}
.bar{left:0;top:0;width:100%;height:52px;background:#fff;border-bottom:1px solid var(--line)}.bar i{top:20px;width:13px;height:13px;border-radius:9px;background:#E5D6C6}.bar u{left:0;width:100%;top:16px;text-align:center;font:600 19px/1.1 Body,'Segoe UI',sans-serif;color:var(--mute);text-decoration:none}
.pill{background:#fff;border-radius:99px;display:flex;align-items:center;gap:18px;padding:20px 30px;font:700 34px/1 Body,'Segoe UI',sans-serif;box-shadow:0 24px 50px -16px rgba(74,14,31,.35);white-space:nowrap}.pill *{position:static}
.pic{background-size:cover;background-position:center;border-radius:22px}
svg{overflow:visible}
```

#### FILE: web/script.js

```js
// The spoken lines, one per breath. | breaks the caption line, *word* is a keyword (shown in the accent colour).
// The number is the chapter; 0 and 9 show no chapter chip.
window.CH = { 1: 'ORDER', 2: 'REPORTS' };
window.PHR = [
  [0, 'Still running your shop|on *paper notes?*'],
  [0, 'This is *Acme.*'],
  [1, 'Customers scan|and *order* by phone.'],
  [2, 'You see every sale|*live.*'],
  [9, 'Want it in your shop?|DM us… *ACME!*'],
];
// Caption colours: not spoken yet, spoken, keyword; then the same three for the dark ending.
window.THEME = { orbs: ['#FBE9B5', '#F8D6DF', '#FCE7C6'], pale: [226, 208, 200], ink: [74, 14, 31], key: [176, 40, 79], paleDark: [128, 52, 76], inkDark: [255, 250, 240], keyDark: [240, 216, 114], dark: 'radial-gradient(120% 80% at 50% 42%,#8A1C3B 0%,#5E1228 45%,#2E0711 100%)' };
```

#### FILE: web/timing.js

```js
window.TIMING=null
```

#### FILE: web/kit.js

```js
// The engine's core. Every frame is a pure function of time: seek(t) draws the picture at t seconds and nothing else moves it.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
// Easing. outQ: things arriving. inC: things leaving. io: moves and wipes. back: small overshoot for pops and stamps.
const outC = (x) => 1 - (1 - clamp(x)) ** 3, outQ = (x) => 1 - (1 - clamp(x)) ** 5, inC = (x) => clamp(x) ** 3;
const io = (x) => { x = clamp(x); return x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2; };
const back = (x) => { x = clamp(x); const c = 1.35; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
const p = (t, start, length) => clamp((t - start) / length); // progress 0..1
const rand = (i) => { const v = Math.sin(i * 127.1) * 43758.5453; return v - Math.floor(v); }; // never Math.random(): frames must repeat exactly

const stage = document.getElementById('stage');
const el = (parent, cls, html = '', css = '') => { const n = document.createElement('div'); n.className = cls; n.innerHTML = html; n.style.cssText = css; parent.append(n); return n; };
const put = (n, { x = 0, y = 0, z = 0, s = 1, r = 0, rx = 0, ry = 0, o = 1, blur = 0 } = {}) => { // the only way anything is moved
  n.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,${z.toFixed(1)}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${r}deg) scale(${s})`;
  n.style.opacity = clamp(o); n.style.filter = blur > .2 ? `blur(${blur.toFixed(1)}px)` : ''; n.style.visibility = o <= .002 ? 'hidden' : '';
};
const pop = (n, t, start, pos, end = 1e9) => { const k = back(p(t, start, .5)), g = inC(p(t, end, .3)); put(n, { ...pos, y: (pos.y || 0) + (1 - k) * 50 - g * 40, s: (pos.s || 1) * lerp(.82, 1, k), o: p(t, start, .16) * (1 - g) }); };

// ---------- timing: the measured voice, or a guess by length until there is one ----------
const T = [];
if (window.TIMING && window.TIMING.length === PHR.length) window.TIMING.forEach(([a, b, runs]) => T.push({ a, b, runs }));
else { let t = .35; PHR.forEach(([, s]) => { const d = s.replace(/[|*]/g, ' ').length * .062 + .25; T.push({ a: t, b: t + d, runs: [[t, t + d]] }); t += d + .28; }); }
PHR.forEach(([ch, text], i) => {
  const ws = []; let key = false;
  text.split('|').forEach((line, l) => line.trim().split(/\s+/).forEach((w) => { if (w.startsWith('*')) key = true; ws.push({ w: w.replace(/\*/g, ''), k: key, l }); if (/\*\W*$/.test(w)) key = false; }));
  // Words go inside the stretches that are really spoken, so a pause in the voice is a pause in the caption.
  const len = ws.map(({ w }) => w.length + 1.6 + (/[,…?]$/.test(w) ? 3 : 0)), sum = (a, b) => len.slice(a, b).reduce((q, v) => q + v, 0);
  let runs = T[i].runs; if (runs.length > ws.length) runs = [[T[i].a, T[i].b]];
  const talk = runs.reduce((q, [a, b]) => q + b - a, 0); let best = [Infinity];
  const split = (k, w, cost, cut) => {
    if (k === runs.length) { if (w === ws.length && cost < best[0]) best = [cost, cut]; return; }
    for (let e = w + 1; e <= ws.length - (runs.length - k - 1); e++) split(k + 1, e, cost + Math.log((runs[k][1] - runs[k][0]) / (sum(w, e) / sum(0) * talk)) ** 2 * 3 - (e < ws.length && /[,…?]$/.test(ws[e - 1].w) ? 1.2 : 0), [...cut, [w, e]]);
  };
  split(0, 0, 0, []);
  best[1].forEach(([w, e], k) => { const [a, b] = runs[k]; for (let j = w; j < e; j++) { ws[j].t = a + sum(w, j) / sum(w, e) * (b - a) * .97; ws[j].d = Math.min(.3, len[j] / sum(w, e) * (b - a) + .05); } });
  Object.assign(T[i], { ch, ws });
});
// at(line, 'word') = the moment that word is spoken. EVERY animation hangs on this, so a new voice re-times the whole reel.
const at = (i, w) => { const k = T[i].ws.find((o) => o.w.toLowerCase().startsWith(w.toLowerCase())); if (!k) throw new Error(`line ${i} has no word "${w}"`); return k.t; };
const DUR = window.DUR = Math.ceil((T.at(-1).b + 2.6) * 30) / 30;                    // the ending holds 2.6 s
const S = (i) => T[i].a - .16, E = (i) => (T[i + 1] ? T[i + 1].a - .16 : DUR);         // a line's scene starts 0.16 s before its first word

// ---------- background ----------
const bg = el(stage, 'fill'), orbs = [[.16, .2, 760], [.9, .34, 820], [.35, .92, 900]].map(([x, y, d], i) => [x, y, el(bg, 'o', '', `width:${d}px;height:${d}px;border-radius:50%;background:radial-gradient(closest-side,${THEME.orbs[i]},transparent);margin:${-d / 2}px 0 0 ${-d / 2}px`)]), num = el(stage, 'num o');

// ---------- scenes ----------
// scene(from, to, build): build(root) makes the elements once and returns draw(t). Scenes overlap by 0.4 s so one leaves while the next arrives.
const scenes = [], scene = (from, to, build, { over = .4 } = {}) => { const root = el(stage, 'sc'); scenes.push({ a: from, b: to + over, root, draw: build(root) }); };
let dark = null; const goDark = (line, x = 190, y = 1560) => { dark = { line, x, y, n: el(stage, 'fill', '', `background:${THEME.dark}`) }; }; // a circle wipe to the dark ending; call it just before the last scene

// ---------- props ----------
const Phone = (root, html = '') => { const n = el(root, 'phone o', `<div class="screen"><div class="clock">9:41</div><div class="island"></div><div class="fill in">${html}</div></div>`); n.in = n.querySelector('.in'); return n; };
const Win = (root, title, w = 980, h = 780, html = '') => { const n = el(root, 'win o', `<div class="bar"><i style="left:22px"></i><i style="left:44px"></i><i style="left:66px"></i><u>${title}</u></div><div class="in" style="left:0;top:52px;width:100%;height:${h - 52}px;overflow:hidden">${html}</div>`, `width:${w}px;height:${h}px`); n.in = n.querySelector('.in'); return n; };
const CHECK = '<svg width="44" height="44" viewBox="0 0 44 44"><circle cx="22" cy="22" r="22" fill="#16794A"/><path d="M13 23l6.4 6.2L31.5 16" stroke="#fff" stroke-width="4.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const Toast = (root, text) => el(root, 'pill o', CHECK + `<span>${text}</span>`);
const Cursor = (root) => { // cur(t, [[time,x,y],…], [click times], opacity): moves on soft arcs, dips on a click, sends out a ring
  const ring = el(root, 'o', '', 'width:120px;height:120px;border-radius:50%;border:5px solid var(--accent);margin:-60px 0 0 -60px'), c = el(root, 'o', '<svg width="54" height="54" viewBox="0 0 24 24" style="position:static;filter:drop-shadow(0 6px 8px rgba(0,0,0,.35))"><path d="M5 2.5v17.2l4.6-4.2 3 6.6 3-1.4-3-6.4h6.4z" fill="#2B0711" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>', 'margin:-4px 0 0 -10px');
  return (t, pts, clicks = [], o = 1) => {
    let i = 0; while (i < pts.length - 2 && t > pts[i + 1][0]) i++;
    const [a, ax, ay] = pts[i], [b, bx, by] = pts[Math.min(i + 1, pts.length - 1)], k = io(p(t, a, Math.max(.01, b - a))), x = lerp(ax, bx, k), y = lerp(ay, by, k) - Math.sin(k * Math.PI) * 26;
    const hit = clicks.find((q) => t >= q - .12 && t < q + .55), dip = hit !== undefined ? 1 - .2 * Math.sin(p(t, hit - .12, .26) * Math.PI) : 1, q = hit !== undefined && t > hit ? (t - hit) / .5 : 1;
    put(c, { x, y, s: dip, o }); put(ring, { x, y, s: .25 + outC(q), o: (1 - clamp(q)) * o });
  };
};

// ---------- captions, chapter chip, and seek() ----------
const start = (sfx) => {
  const chip = el(stage, 'chip o'), caps = T.map((x) => { const n = el(stage, 'cap o'), rows = []; x.ws.forEach((o) => { (rows[o.l] ||= el(n, '')).append(o.n = Object.assign(document.createElement('span'), { textContent: o.w + ' ' })); }); return n; });
  const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t)))})`, chapters = []; T.forEach((x, i) => { if (x.ch !== chapters.at(-1)?.ch) chapters.push({ ch: x.ch, a: S(i) }); });
  window.seek = (t) => {
    t = clamp(t, 0, DUR - 1e-4);
    orbs.forEach(([x, y, n], i) => put(n, { x: 1080 * (x + .09 * Math.sin(t * .35 + i * 2)), y: 1920 * (y + .05 * Math.cos(t * .3 + i * 1.7)) })); // slow drifting light
    if (dark) { const k = io(p(t, S(dark.line) - .3, .75)); dark.n.style.clipPath = `circle(${(k * 2100).toFixed(1)}px at ${dark.x}px ${dark.y}px)`; dark.n.style.visibility = k > 0 ? '' : 'hidden'; }
    const ci = Math.max(0, chapters.findLastIndex((c) => t >= c.a)), c = chapters[ci], next = chapters[ci + 1]?.a ?? 1e9, on = !!CH[c.ch], k = back(p(t, c.a + .04, .45));
    num.textContent = on ? '0' + c.ch : ''; put(num, { x: (1 - outQ(p(t, c.a, .8))) * -300 + (t - c.a) * 6, o: on ? .075 * p(t, c.a, .3) * (1 - p(t, next - .2, .2)) : 0 });
    chip.innerHTML = on ? `<div><b>0${c.ch}</b><span>${CH[c.ch]}</span></div>` : ''; put(chip, { y: (1 - k) * -40, s: lerp(.7, 1, k), o: on ? p(t, c.a + .04, .15) * (1 - p(t, next - .12, .12)) : 0 });
    T.forEach((x, i) => { // the whole line is there in a pale tone; each word fills with colour and settles 11 px as it is spoken
      const a = i ? x.a - .14 : -1, b = E(i) - (i < T.length - 1 ? .02 : -9), n = caps[i]; if (t < a - .02 || t >= b) { n.style.visibility = 'hidden'; return; }
      const first = i === 0, night = dark && i >= dark.line, g = p(t, b - .1, .1); put(n, { y: (first ? 0 : (1 - outC(p(t, a, .22))) * 22) - g * 16 + (night ? 60 : 0), o: (first ? 1 : p(t, a, .12)) * (1 - g) });
      x.ws.forEach((o) => { const q = outC(p(t, o.t - .03, o.d)); o.n.style.transform = `translateY(${((1 - q) * 11).toFixed(2)}px)`; o.n.style.color = night ? mix(THEME.paleDark, o.k ? THEME.keyDark : THEME.inkDark, q) : mix(THEME.pale, o.k ? THEME.key : THEME.ink, q); });
    });
    scenes.forEach((s) => { const show = t >= s.a - .02 && t < s.b; s.root.style.display = show ? '' : 'none'; if (show) s.draw(t); });
    return t;
  };
  window.SFX = () => { const c = sfx(); return { dur: DUR, ...c, sfx: c.sfx.sort((a, b) => a[0] - b[0]) }; };
  window.READY = (async () => { // nothing is drawn before fonts and pictures are really there
    await Promise.all(['500 40px Head', '800 40px Body', '600 40px Body'].map((f) => document.fonts.load(f).catch(() => 0))); await document.fonts.ready;
    caps.forEach((n) => { n.style.visibility = ''; n.style.transform = ''; const w = Math.max(...[...n.children].map((d) => d.getBoundingClientRect().width)); if (w > 960) n.style.fontSize = 70 * 960 / w + 'px'; }); // long lines shrink to fit
    const urls = [...document.images].map((m) => m.src).concat([...document.querySelectorAll('.pic')].map((n) => n.style.backgroundImage.slice(5, -2)).filter(Boolean));
    await Promise.all([...new Set(urls)].map((u) => { const m = new Image(); m.src = u; return m.decode().catch(() => console.log('missing picture', u)); }));
    seek(0); return true;
  })();
};
```

#### FILE: web/reel.js

```js
// The scenes. Replace these with your own; keep the pattern.
// 0 — the hook is already full on the first frame (it is the cover in the feed) and already moving
scene(0, E(0), (root) => {
  const notes = [['T4<br>2 coffee<br>= 610 ???', -230, 640, -9, 0, '#FFFDF4'], ['no sugar!!<br>bill ??', 250, 610, 8, 0, '#FFF3B8'], ['Ravi 340<br>pays later', -60, 1000, -4, 0, '#FFFDF4'], ['cash 14,250<br>total ???', 250, 1060, 9, .75, '#FBE3DC'], ['which order?', -250, 1390, -10, 1.15, '#FFFDF4'], ['milk is out!!', 190, 1420, 6, 1.5, '#FFF3B8']]
    .map(([h, x, y, r, d, c]) => ({ n: el(root, 'o', h, `margin-left:300px;width:480px;padding:54px 40px;background:${c};border-radius:6px;font:400 46px/1.36 'Segoe Print','Comic Sans MS',cursive;color:#2c2f55;box-shadow:0 26px 40px -10px rgba(74,14,31,.3)`), x, y, r, d }));
  return (t) => notes.forEach(({ n, x, y, r, d }, i) => {
    const k = d ? back(p(t, d, .5)) : 1, g = inC(p(t, E(0) - .1 + i * .02, .42)), side = x < 0 ? -1 : 1;
    put(n, { x: x + g * side * 900, y: y + (1 - k) * -260 + Math.sin(t * 1.3 + i) * 6 - g * 500, z: i * 34 + (1 - k) * 500, r: r + (1 - k) * 22 + Math.sin(t * .9 + i * 2) * 1.4 + g * 60, s: lerp(1.16, .98, outC(t / 1.1)), o: d ? p(t, d, .12) : 1 });
  });
});
// 1 — the name: it waits small, then snaps to full size on the spoken word
scene(E(0) - .1, E(1), (root) => {
  const ring = [0, 1].map(() => el(root, 'o', '', 'left:540px;top:1010px;width:900px;height:900px;margin:-450px;border-radius:50%;border:5px solid #E6B93C')), logo = el(root, 'o head', 'Acme', 'width:1080px;text-align:center;font-size:260px;line-height:1;color:var(--brand)'), hit = at(1, 'Acme') - .12;
  return (t) => { const g = inC(p(t, E(1) - .17, .34)), s = t < hit ? lerp(.7, .78, p(t, E(0), 1)) : lerp(.78, 1, back(p(t, hit, .5)));
    put(logo, { y: 880 - g * 200, s, o: p(t, E(0) + .02, .25) * (1 - g), blur: (1 - p(t, E(0) + .02, .35)) * 12 });
    ring.forEach((n, i) => { const q = p(t, hit + i * .1, .9); put(n, { s: .2 + outC(q) * (1 + i * .25), o: q > 0 ? (1 - q) * .7 : 0 }); }); };
});
// 2 — a phone, a real interface, a cursor that really taps
const tap = at(2, 'order') - .1;
scene(S(2), E(2), (root) => {
  const items = ['Cappuccino', 'Croissant', 'Cold brew', 'Sandwich'], ph = Phone(root, '<h2 style="left:34px;top:84px;font-size:46px">Menu</h2>' + items.map((n, i) => `<div class="card" style="left:24px;top:${170 + i * 168}px;width:444px;height:148px;border-radius:28px"><b style="left:30px;top:34px;font-size:32px">${n}</b><span style="left:30px;top:84px;font-size:28px;color:var(--mute)">₹${180 + i * 40}</span><i style="right:26px;top:42px;width:64px;height:64px;border-radius:20px;background:var(--brand)"></i></div>`).join('')), toast = Toast(root, 'Order placed'), cur = Cursor(root);
  return (t) => { const k = outQ(p(t, S(2), .7)), g = inC(p(t, E(2), .34)); put(ph, { x: 280, y: 640 + (1 - k) * 1100 + Math.sin(t * 1.3) * 7 - g * 300, ry: lerp(-38, -10, k), rx: 4, o: p(t, S(2), .12) * (1 - g) });
    pop(toast, t, tap + .15, { x: 590, y: 760, z: 160 }, E(2)); cur(t, [[S(2) + .3, 960, 1700], [tap, 690, 1000], [E(2), 720, 1060]], [tap], p(t, S(2) + .3, .2) * (1 - g)); };
});
// 3 — a window; numbers count up and bars grow while the line is spoken
scene(S(3), E(3), (root) => {
  const w = Win(root, 'Acme · Today', 940, 760, '<span style="left:50px;top:46px;font-size:32px;color:var(--mute)">Sales today</span><div class="head n" style="left:48px;top:92px;font-size:120px;line-height:1.1"></div>' + Array.from({ length: 10 }, (_, i) => `<i class="b" style="left:${54 + i * 84}px;bottom:50px;width:54px;height:${120 + rand(i + 4) * 240}px;background:var(--brand);border-radius:12px 12px 0 0;transform-origin:bottom"></i>`).join('')), n = w.querySelector('.n'), bars = [...w.querySelectorAll('.b')];
  return (t) => { const k = outQ(p(t, S(3), .75)), g = inC(p(t, E(3) - .1, .34)); put(w, { x: 70, y: 720 + (1 - k) * 1100 - g * 200, rx: lerp(34, 6, k), ry: 8 + Math.sin(t) * 2, o: p(t, S(3), .12) * (1 - g) });
    n.textContent = '₹' + Math.round(69721 * outC(p(t, S(3) + .2, 1.1))).toLocaleString('en-IN'); bars.forEach((b, i) => (b.style.transform = `scaleY(${back(p(t, S(3) + .25 + i * .05, .5))})`)); };
});
// 4 — the call to action on the dark ground
goDark(4);
scene(S(4), DUR, (root) => {
  const logo = el(root, 'o head', 'Acme', 'width:1080px;text-align:center;font-size:230px;line-height:1;color:var(--accent)'), pill = el(root, 'o', 'DM “ACME”', 'left:190px;width:700px;height:184px;border-radius:99px;background:var(--accent);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:78px;letter-spacing:-.02em;box-shadow:0 40px 80px -20px rgba(0,0,0,.6)'), cur = Cursor(root), dm = at(4, 'DM'), hit = at(4, 'ACME') - .1;
  return (t) => { const k = outQ(p(t, S(4) + .1, .7)), z = back(p(t, dm, .5)), push = t > hit ? Math.sin(p(t, hit, .3) * Math.PI) : 0, breathe = t > hit + .5 ? Math.sin((t - hit - .5) * 4.5) * .015 : 0;
    put(logo, { y: 800 + (1 - k) * 140 + Math.sin(t) * 5, s: lerp(.8, 1, k), o: p(t, S(4) + .1, .4), blur: (1 - p(t, S(4) + .1, .4)) * 14 }); put(pill, { y: 1230 + (1 - z) * 260, s: lerp(.7, 1, z) - push * .06 + breathe, o: p(t, dm, .12) });
    cur(t, [[dm + .1, 1000, 1800], [hit, 720, 1340], [hit + 1.2, 760, 1390]], [hit], p(t, dm + .2, .2) * (1 - p(t, hit + 1.2, .4))); };
}, { over: 0 });
// The sound cues: [time, name]. drop = the music's full groove starts (on the name). brk/back = the music steps back and returns. call = the ending.
start(() => ({ drop: at(1, 'Acme') - .12, brk: S(4) - .5, back: S(4), call: S(4), sfx: [[0, 'paper'], [.75, 'paper'], [1.15, 'paper'], [1.5, 'paper'], [E(0) - .1, 'whoosh'], [at(1, 'Acme') - .12, 'hit'], [S(2), 'swish'], [tap, 'click'], [tap + .15, 'success'], [S(3) - .1, 'swish'], [S(3) + .2, 'count'], [S(4) - .3, 'whoosh'], [at(4, 'DM'), 'pop'], [at(4, 'ACME') - .1, 'click'], [at(4, 'ACME'), 'end']] }));
```
