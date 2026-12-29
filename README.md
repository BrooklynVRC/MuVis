# MuVis

A music visualizer for the browser and OBS. It's built on fractals, Milkdrop-style feedback trails and a lot of controlled randomness, in the spirit of the old Windows Media Player visualizations. Feed it your own photos, videos, whole folders, a webcam or a screen capture, and it folds them into the visuals.

It's plain HTML and JavaScript with WebGL2: no build step, no install, no server.

---

## Desktop app (recommended)

MuVis also comes as a **standalone program** for Windows, macOS and Linux. It's the same visualizer, plus:

- **Audio inputs just work.** There are no browser permission prompts, and it reconnects to the input you used last time. If the input drops out mid-show, it comes back by itself.
- **Picks up where you left off.** It finds the VRChat window or camera you used last, even if you start VRChat later, and remembers where you put its windows.
- **System audio on Windows.** Click **System audio** to visualize everything your PC plays, with no virtual cable needed.
- **Never pauses.** It keeps rendering at full speed when covered or in the background, so OBS Window Capture never freezes.
- **Built-in screen/window picker**, and everything works offline (fonts included).

**Download:** grab the latest from the [Releases page](https://github.com/BrooklynVRC/MuVis/releases):

| System | File |
| --- | --- |
| Windows | `MuVis-Setup-x.y.z.exe` (installer), `MuVis-Portable-x.y.z.exe` (no install) or `MuVis-x.y.z-windows.zip` (unzip and run `MuVis.exe`) |
| macOS | `MuVis-x.y.z-mac.dmg` |
| Linux | `MuVis-x.y.z-linux.AppImage` |

The apps aren't code-signed yet, so Windows SmartScreen may say "Windows protected your PC". Click **More info → Run anyway**. On a Mac, right-click the app → **Open** the first time.

**How the downloads get built:** publishing a release on GitHub runs `.github/workflows/desktop.yml`, which builds all three apps and attaches them to that release. You can also run it by hand from the **Actions** tab.

**Run from source:** install [Node.js](https://nodejs.org), then in this folder run `npm install` and `npm start`. `npm run dist:win` (or `dist:mac`, `dist:linux`) builds an app into `dist/`.

## Quick start (browser)

1. **Open it.** Either:
   - turn on GitHub Pages (Settings → Pages → Deploy from branch → `main`, root) and open `https://brooklynvrc.github.io/MuVis/`, or
   - download the release zip and double-click `index.html`.

   Chrome or Edge is recommended. Firefox and Safari work, but they can't capture tab audio.
2. **Pick what it listens to** (Sound tab): any input device, a song file, or a tab with audio.
3. **Add visuals** (Media tab): photos, videos, a folder, the camera or a screen share. Or just let the fractals run.
4. Press **H** to hide the panel. Press **O** for a completely clean output.

Everything you change is saved automatically in the browser and comes back next time.

---

## Using it in OBS

### Option A: Window Capture (recommended, everything works)

1. Open MuVis in Chrome. For a window with no tabs or address bar, use Chrome's app mode:
   `chrome.exe --app=https://brooklynvrc.github.io/MuVis/` (or the `file:///…/index.html` path).
2. Pick your music input on the Sound tab.
3. Output tab → **Pop out controls**. The controls move to their own window, and the main window becomes a clean full-screen output. Close the controls window to dock them back.
4. In OBS add a **Window Capture** of the MuVis output window. On Windows, set Capture Method to *Windows 10 (1903 and up)*.
5. Optional: Output tab → **Resolution: 1920 × 1080** to lock the render size to your canvas.

> Chrome pauses rendering for windows that are completely covered or minimized. Keep the output window visible (a second monitor is ideal), or start Chrome with `--disable-backgrounding-occluded-windows`.

### Option B: Browser Source (no extra window)

1. Set things up the way you like in a normal browser, including picking your audio input.
2. Output tab → **Copy Browser Source link**. The link carries the current look, scene, palette, audio input, channel, band settings, resolution, frame rate and transparency.
3. In OBS add a **Browser Source**, untick *Local file*, and paste the link into **URL**. A `file:///` link works there too. Set the width and height to your canvas, e.g. 1920 × 1080.
4. OBS doesn't let browser sources use audio inputs by default. Start OBS with this flag. On Windows, right-click the OBS shortcut → Properties → add it to the end of *Target*:
   ```
   "C:\Program Files\obs-studio\bin\64bit\obs64.exe" --use-fake-ui-for-media-stream
   ```
   Some setups need `--enable-media-stream` as well.
5. For an overlay on top of other sources, tick **Transparent background** before copying the link.

To change scenes live, right-click the source → **Interact**. The keyboard shortcuts work in that window. Local photos and videos can't travel inside a link, so for media-heavy shows use Option A.

---

## Getting your music onto its own input

Browsers only see **input** devices. If your music plays on an output, or on a different interface than your mic, route it to an input MuVis can pick:

| System | How |
| --- | --- |
| **Windows (simple)** | Install [VB-Audio Virtual Cable](https://vb-audio.com/Cable/). In *Settings → System → Sound → Volume mixer*, set your music app's output to **CABLE Input**. In MuVis pick **CABLE Output**. To still hear it: *Sound Control Panel → Recording → CABLE Output → Properties → Listen → Listen to this device*. |
| **Windows (mixer)** | [VoiceMeeter](https://vb-audio.com/Voicemeeter/): send music to a bus (B1/B2) and pick **Voicemeeter Out B1/B2** in MuVis. |
| **Windows (whole PC)** | Enable **Stereo Mix** in the Recording devices (if your sound card has it) and pick it in MuVis. |
| **macOS** | Install [BlackHole](https://existential.audio/blackhole/), make a *Multi-Output Device* (speakers + BlackHole) in Audio MIDI Setup, and pick **BlackHole** in MuVis. |
| **Linux** | PipeWire/PulseAudio "Monitor of …" sources appear as inputs. Pick the one for your output. |
| **Stereo interface** | If the music comes in on one side of a stereo input, set **Channel** to *Left only* or *Right only*. |

Click the refresh button next to the device list if a device is missing or has no name. Browsers only reveal device names after you allow access once.

---

## Beat and tempo

MuVis finds the beat the way DJ software does, not by watching for loud bass:

- It measures how much new sound arrives in the lows (kick, bass) and highs (snare, hats) 100 times a second, inside the audio engine, so it keeps perfect time even when the visuals are busy.
- It works out the tempo from the last 6 seconds of hits and holds it steady. Small drifts are followed smoothly; half-time, double-time and other readings of the same groove are ignored; a real tempo change has to hold for a couple of seconds before it's accepted.
- Beats come from a steady grid at that tempo, anchored to the kick and bass, so loud off-beat hats and stabs don't pull it over.
- It works out which beat is the **first of the bar** from where the chords, bass notes and crashes change. Scene changes, breaks and vibe changes land on that beat. When it isn't sure, they land on any beat.
- The grid keeps going softly through breakdowns, so scene changes, auto edit, strobes and transitions stay in time, and the hits themselves still punch.
- With no clear beat (ambient, spoken word) the BPM tag disappears and the visuals follow the hits as they come. **Tap tempo** overrides it any time.
- It also follows the shape of the song: groove, breakdown, build and drop. Motion and glow ease off in a breakdown, climb through the build and land on the drop. A short silence or a real tempo change counts as a new song.

Everything automatic waits for the music: scene changes, drops and chaos land on a beat, and on **Auto** they never cut into another transition and stay at least 8 beats apart (longer while you stream). If you set your own number of beats or seconds, that number is followed exactly (multiples of 4 shift once, by a beat or two, to sit on the first beat of a bar). Match the music switches vibe on the start of a bar, only for a clearly better fit, and at most every 75 seconds or so. Vibe changes glide into their new settings instead of snapping.

## Frequency bands

The audio is split into six bands, and each one drives something different:

| Band | Range | Drives |
| --- | --- | --- |
| Sub-bass | 15–50 Hz | The bounce, trails pushing outward |
| Bass | 50–200 Hz | Beat detection (scene changes, flashes, ripples, video jumps), fractal shapes |
| Mid-bass | 200–400 Hz | Warping of space and of the trails |
| Lower mids | 400–900 Hz | Spin, fractal drift, Julia set movement |
| Upper mids | 900 Hz–4 kHz | Color speed and glow |
| Treble | 4–20 kHz | RGB split, sparkles, edge glow |

**Levels: Auto adjust** evens out each band on its own, so a quiet hi-hat or a deep sub still gets to do its thing, whatever the input level. The per-band sliders then set how strongly each band acts. **Manual** uses the raw levels, and each slider becomes that band's gain. Each band has a live meter so you can see what it's doing.

---

## Media

- **Library:** add photos and videos one by one, or a **whole folder** (subfolders included). Drag and drop works for files and folders. Items are sorted by name. Shuffle is optional.
- **Auto edit (default):** MuVis edits your photos and clips to the music. Calm parts morph and melt from one photo into the next. Busier parts bitshift, pixel-sort and chroma-warp. Intense parts get glitch slices and hard cuts, and a drop triggers an instant glitch cut. Cuts land on the beat.
- **Other slideshow modes:** every few seconds, every few beats, when a clip ends, or only when you click.
- **17 photo transitions:** bitshift, morph, glitch slice, pixel sort and chroma warp, plus crossfade, dissolve, wipe, zoom through, glitch blocks, luma burn, push, iris, pixel morph, flash, liquid and hard cut. Pick one, or "Mix it up".
- **Videos:** start at a random point, play at 0.25–2× speed, **jump around** or **stutter** on beats, and let their soundtrack drive the visuals.
- **Live sources:** any camera (selectable), or a screen, window or tab capture. Tab capture can bring its audio along; sharing a screen just for its picture keeps the music input you picked.
- **Placement:** cover, contain, stretch or tile, plus zoom, spin and Ken Burns drift.
- **Photo look:** natural, palette colors, two-tone, black & white, poster, heat map, negative, rainbow cycle, plus brightness, contrast, saturation, edge glow, pixelate and flash-on-beat. **Tint photos** sets how much the palette colors your media (0 keeps it natural).
- **Mixing:** media appears *inside the fractals* (orbit traps, tunnel walls, mirrors), as an *on-top layer* (screen, multiply, difference, add, replace, or visuals over media, with an optional luma key), and can *melt into the trails*.

## Streaming (VRChat and other live footage)

The **Stream** vibe is made for this: it goes through every scene where your dancing stays easy to see (32 of them, ASCII and Motion Tracking included), each one once before any comes back. Pick your music input in the Sound tab, then on the Show tab press **Share VRChat** (or **OBS camera**, after starting the Virtual Camera in OBS). That turns Stream mode on.

The same scenes are the **Stream** group in the Scenes tab. Press *Turn scenes off* there to drop the ones you don't like.

Every other vibe works while you stream too, and so does Match the music: they change the colors, effects and pace, and the scenes stay the stream ones. If you'd rather have only a vibe's own scenes, set *Scenes while you're on* to **Only the vibe's** (Show → Stream).

Three buttons under the Now / Next deck say what the show is doing, and you can press any of them at any time:

- **Dancing:** you in view, with effects around your movement.
- **Chatting (C):** a clean, calm picture that stays on you until you pick something else. No scene changes, flashes or strobe.
- **Break (X):** heavier, abstract effects while you rest.

**Breaks** can be *Only when I press* (what the Stream vibe starts with), *Now and then* or *Often*. Automatic breaks show up in the deck before they happen, and quiet parts of a song never trigger one. They also work with the drop: a break never starts while the song builds up or right after it drops, and if you're resting when the drop comes, the show can come back to you right on it. Under **More options** you can fine-tune the lengths, or turn on **Leave more GPU for the game** (30 fps, with effects drawn at a lower resolution).

**Sharp footage:** footage comes in at up to 1440p (Media → Live footage → More options → *Live picture size*), and scenes that show you directly are drawn close to full size even when the computer is busy. Auto quality lowers the abstract scenes first.

- **How clear you are** trades effects on you for cleaner footage; the world around you keeps its effects. More Intensity brings more effect onto you too.
- **Every slider works while you stream.** Kaleidoscope, Warp, Trails, Pixelate, Mirror and Spin do what you set them to. The kaleidoscope (and the Kaleido rave vibe) goes around you, with a clear window in the middle that gets smaller as you turn down *How clear you are*.
- **Hide my footage during breaks** keeps you off screen while you rest.
- **From inside any app** (desktop app): Ctrl+Alt+X break, Ctrl+Alt+C chat, Ctrl+Alt+N next scene.
- **If the footage drops out,** or the graphics driver resets, effects keep running or come right back. The desktop app picks the same window up again when it's back, and cameras reconnect too. In a browser, a shared window has to be shared again by hand.
- Pop out the controls and pin that window in a VR desktop overlay to see what's on and what's next while you dance.
- **Following you:** MuVis learns what the world behind you looks like, so effects can go behind and around you while you stay clear. With a fast-moving camera it can't tell, and keeps a clean window around the middle instead.
  - *Motion Echo* (a long exposure: moves leave trails of light), *RGB Delay* (red is now, green and blue run late: stand still and you look normal, move and you split), *Club Lights* (moving heads that light up the footage), *Split Screen* (a multi-camera edit with close-ups and delays, recut on the bar)
  - *Laser Show* (sheets of thin beams behind you, one color at a time), *Motion Tracking* (thin boxes and numbers that lock on to whatever moves), *Color Cut* (bold flat shapes sliding in behind you, like an anime opening), *Time Slices* (the picture in strips, each running at its own delay)
  - *Big Screen* (your close-ups on LED walls either side of you), *Freeze Frames* (lights out, and a strobe leaves frozen poses of you hanging in the dark), *Mirror Lake* (a rippling reflection at your feet), *Kaleido Frame* (mirrored edges, clean middle)
  - *Clean View* (used for Chatting)

## Scenes

**Fractals:** Julia Bloom · Mandelbrot Dive · Oscilloscope (the music drives a beam across a phosphor screen) · Kaliset Nebula · Silk Waves (a sheet of fine lines rolling through the dark) · Apollonian Lace · Ink Bloom (ink swirling in water) · Liquid Chrome (drops of metal that merge and swell) · Pulse Ridges (mountain lines drawn by the spectrum)

**Glitch and film** (what a video editor would do to your picture; they have their own filter in the Scenes tab): Media Glitch · Datamosh (a broken video file: old pixels dragged along by the movement) · Slit Scan (read line by line, so moving bends you through time) · Video Feedback (a camera pointed at its own screen) · Pixel Stretch (one line of the picture pulled out to the edge) · Scan Lines (one bright line per row, lifted by its own light) · Photocopy (hard toner, dirt, one spot color) · Film Burn (red halos, light leaks, dust) · Anamorphic (sideways lens flares and letterbox bars) · ASCII · VHS Tape · Pixel Rain · Screen Print (two inks through a fine dot screen) · Neon Edges · Mosaic Grid

**Media scenes:** Media Mandala · Droste Zoom · Complex Mirror · Ripple Pool (ripples spawn on beats) · Fractal Mirror · Picture Tunnel (endless picture-in-picture) · LED Wall (your media as a DJ-booth LED screen) · Prism Glass (turning slabs of glass that bend the picture and split its light)

**Anime:** Anime Cel (cel shading with ink outlines and manga screentone) · Speed Lines · Cherry Blossom · Manga Panels (rotates between three panel layouts, including a screentone panel). Try the **Anime**, **Anime OP** and **Shonen hype** vibes, or the **Sakura** and **Shonen** palettes.

**Picture showcases:** Vinyl (your photo as a record sleeve with a record spinning out) · Cover Float (your photo floating with a tilt, glow, reflection and spectrum bars).

**Lights & lenses:** Triangle Mirror (kaleidoscope) · Fisheye Lens (color fringing at the edges) · Mirror Corridor (a hall of screens rushing toward the light) · Starfield Warp (hyperspace stars and nebula) · Aurora Curtains (northern lights over a still lake)

Media scenes still run without media, using a generated pattern in its place.

## Colors

**Colors come from:**
- **Your photos (default):** the palette is pulled from what's on screen and follows every new photo. Videos and live sources update every few seconds. Press **P** to remix it.
- **A palette:** 22 hand-picked palettes (Synthwave, Neon, Midnight, Violet hour, Infrared, Signal, Cobalt, Gold, Chrome, Sunset, Ocean, Aurora, Tropical, Haze, Fire, Ice, Forest, Berry, Acid, Moonlight, Sakura, Shonen). Click one, or press **P** to step through them.
- **Random:** new palettes built from color-harmony rules (analogous, complementary, triadic, split, tetradic).

**Color range** (Look → Color) decides how much of the palette is on screen at once. Low keeps to a few neighbors that belong together and drifts through the rest over time; all the way up shows every color at once.

**Brightness limiter** (Look → Glow and flash) measures how bright the whole frame is and pulls it back before busy scenes wash out to white. **Trail crispness** (Look → Trails) makes trails fade from their dim edges first, so colors don't smear together.

Palettes blend in a perceptual color space, so gradients never pass through grey or brown, and palette changes glide instead of jumping. The Look tab adds **Vibrance**, **Punch** (deeper blacks), color speed, trails, glow, RGB split, vignette, film grain, posterize, mirror and invert.

## Black & white and strobe

**Look → Black & white / strobe** (or press **W**) turns everything greyscale. *Hard contrast* pushes it toward stark black and white. The **strobe** can fire on every beat, every 2nd beat, every bar, at double time, or free-run, in three styles: *white flash*, *invert*, or *blackout gate* (dark except on the flash). Hold **S** to strobe by hand.

> Strobes can trigger seizures in people with photosensitive epilepsy. The **flash safety limit** is on by default and caps flashing at 3 per second. Turn it off only if you know your audience is safe, and warn them either way.

## Event / DJ overlay

The **Overlay** tab adds your **event or DJ name**, a **tagline** (date, venue, @handle) and a **logo or DJ symbol** (PNG with transparency works best). You can choose:

- position: center, top, bottom or any corner
- font: Syne, Bebas Neue, Orbitron, Monoton, Marker or Inter
- style: white, palette colors or outline
- size, opacity, glow, beat pulse and ALL CAPS
- when it shows: always, every so often, only when the drop hits, or hidden (**L** toggles it)

The overlay is drawn into the picture itself, so OBS, recordings and transparent mode all include it, and it can stay on screen during a blackout. The Browser Source link carries the name and tagline. Logos are too big for a link, so for a logo use Window Capture or an OBS image source.

## Live tools

- **Tap tempo** (Sound tab or **T**): tap 4+ times and the beat locks to your taps. Strobes, scene changes, auto edit and beat effects all follow it. Switch "Beat comes from" back to *The music* to undo.
- **Blackout** (**B**): fades to black, optionally keeping the overlay.

## The panel

At the top is the **Now / Next deck**: what's on, what comes next, and roughly when. The next scene really is the next one; only the moment can come early, on a big drop.

- **Hold (A)** keeps the current scene until you press it again. **Skip (Space)** switches to the next one right away; Shift+Space goes back.
- **Swap** picks a different next scene. Click the countdown to jump to where the timing is set.
- When you scroll a tab down, the deck shrinks to one row, so there's more room for settings.
- **Clicking a scene** (top of the Scenes tab) either *shows it now* or *plays it next*. A scene that's still loading says so and appears as soon as it's ready; nothing automatic takes its place while it loads. While you stream, a break never cuts in right after you pick a scene.

- **Turn scenes off** (Scenes tab) marks scenes MuVis should never pick by itself. You can still open them by hand, and *Turn all on* brings them back.

The tabs: **Show** (intensity, scene changes, your looks, vibes, stream) · **Scenes** (every scene with a picture, filters and favorites) · **Look** (colors, glow, motion, trails, strobe) · **Sound** · **Media** (live footage, photos, videos) · **Text** (your name or logo) · **Output** (OBS, quality, recording, shortcuts).

Each card shows its main settings. **More options** opens the rest, **Reset** puts that card back, and the magnifier (**/**) finds any setting, scene or vibe by name. To see everything all the time, turn on *Always show every option* in Output.

**Intensity** is one knob for flashes, warping, glow, color split and chaos together. **Bounce** next to it is how hard the picture pumps on the kick: 0 holds still. Calm vibes sway more slowly.

## Vibes

The Show tab has **one-click vibes**. Each one is a full identity, not just a starting point: its own set of scenes, its own palettes (the colored stripe on each button), its own scene and photo transitions, and its own pace and look. Scene changes, Randomize and Chaos stay inside the vibe, so Chill stays slow and oceanic and Glitchy stays glitchy.

| Vibe | Feels like | Fits |
|---|---|---|
| Stream | every scene where your dancing stays easy to see, with varied colors | live footage of you |
| Chill | slow ocean drift, long soft trails, morphs and melts | ambient, lo-fi, slow songs |
| Dreamy | soft haze, film light, petals, dissolves | dream pop, soft vocals |
| Deep space | hyperspace, nebulas, fractal dives, zooms | deep house, ambient electronic |
| Retro VHS | tape wobble, film burns, old video synths, grain | synthwave, lo-fi, 80s |
| Neon city | night streets, neon outlines, code rain, lens flares | hip-hop, R&B, future bass |
| Disco | gold light, film glow, mirrors | disco, funk, nu-disco |
| Party | hard cuts, time effects, film burns, photocopies | house, pop, dance |
| Kaleido rave | mirrored mandalas that fold on every beat | techno, trance |
| Glitchy | datamosh, slit scan, RGB split, stutters | dubstep, glitch, hyperpop |
| Anime OP | flat color shapes, lenses, manga panels | J-pop, anime openings |
| Anime | cel shading, cherry blossom, lens flares | lighter pop |
| Shonen hype | speed lines, bold colors, shattering cuts | fast rock, metal, drum & bass |

Plus Photo slideshow, B&W strobe rave and Scene tour. They're grouped as Calm, Groovy, Wild and Special.

**What you set stays set.** A slider you move or a palette you pick is left alone by Randomize, Chaos and automatic vibe changes, until you pick a vibe yourself. Lock a slider (click its name) and it survives that too.

**Match the music** (the switch next to Vibe) listens to what's playing (how hard and steady the beat is, the tempo, how busy and how bright the sound is), picks the vibe that fits, and changes vibe when the music changes. It shows what it's hearing under the buttons, waits a bit before switching so it doesn't flip-flop, and re-checks when a new song starts. Within any vibe, beat flashes, color split and glow also follow the song's energy: quieter parts calm down and drops hit harder.

## Flash guard

MuVis always runs a **flash guard**. It isn't a dimmer:

- MuVis keeps a running average of how bright the picture is and caps any frame that suddenly jumps far above it, so there are no whole-screen white flashes
- white-flash cuts are left out of Auto and random transitions

Beats, motion, glitches and bitshifts keep their punch. The strobe is a separate, explicit setting with its own 3-flashes-a-second safety limit.

## Transitions and smoothness

- **Scene transition** (Show → Scene changes): how one scene turns into the next.
  - **Morph:** the old frame flows along the new effect's own motion while the new scene's brightest shapes surface first.
  - **Bitshift:** rows slide in quantized steps and the colors crunch down.
  - **Glitch slice:** slices jolt and split color on the beat.
  - **Pixel sort:** bright pixels streak down as the new scene rains in.
  - **Chroma warp:** the color channels zoom apart.
  - **Shatter:** the frame breaks into flying shards.
  - **Shockwave:** a ring blasts out from the center and the new scene rides in behind it.
  - **Kaleido fold:** the old frame folds into a spinning kaleidoscope and dissolves.
  - **Burn:** the old frame burns away along glowing edges.
  - Also melt, zoom through, spin out, glitch blocks, flash, iris, wipe, dissolve, crossfade, *Mix it up* and *Cut*.
  - **Auto** matches the music: morphs and melts when it's calm, bitshift, pixel sort and shatter as it builds, glitch slices on the hits. Lengths lock to the tempo (4 beats when calm, 2 when building, 1 on the hits), and each vibe uses its own favorite transitions.
  - Every transition **lurches forward on each beat**, and a big **drop** moves the show to a new scene (when scenes are set to change).
- **Transition length:** 0.2–4 seconds (Auto picks its own).
- **Smoothness:** how gently settings glide when randomness or chaos changes them, from snappy (0.15 s) to slow and dreamy (5 s). Palette changes follow it too.
- **Chaos style** (Show → Random changes): *Gentle drift* (small nudges every bar), *On the beat* (every beat) or *Wild* (bigger nudges and the occasional scene jump). Sudden changes like the kaleidoscope count get a short crossfade instead of snapping.

Each vibe sets its own transition personality: Chill morphs and melts, Dreamy dissolves and chroma-warps, Glitchy glitch-cuts and pixel-sorts, Kaleido rave folds, Party sends shockwaves, Deep space zooms and irises.

## Pace and randomness

On the Show tab, under **Scene changes** and **Random changes**:

- **How often:** *Never*, *Auto* (each vibe has its own pace, and a big drop can switch early), *Beats* or *Seconds*. Beats has quick buttons for 4, 8, 16, 32 and 64 and a slider from 2 to 128. Seconds goes from 3 to 180. Your own number is counted exactly.
- **Order:** random, no repeats, or in order. The **Scene tour** vibe plays every scene for 20 seconds each.
- **Chaos** makes small random changes on every beat. Click a slider's name to lock it, so nothing changes it.
- **Randomize (R)** at the bottom of the panel moves on with new settings, and **New colors (P)** changes the palette.

## Saved looks

On the Show tab, under **Your looks**: save what's on now and get it back with one click or **Shift+1 to 9**. **Edit** lets you rename, delete or **copy one as text**, and you can paste one in. Looks hold the look only (not your audio device or output settings), so they're easy to share.

## Output and capture

Pop-out controls · clean output · transparent background · fixed resolution (720p to 4K) · 30/60/uncapped fps · render quality · fullscreen · **Record** (WebM with audio) · **Snapshot** (PNG).

## Keys

| Key | Action |
| --- | --- |
| Space / Shift+Space | switch to what's next / go back |
| 1–9, 0 | jump to scene 1–10 |
| Shift+1–9 | load your saved looks |
| R / P | randomize / new palette |
| A | hold this scene / let it run |
| , / . | previous / next media |
| K / M / I | kaleidoscope / mirror / invert |
| W | black & white |
| S (hold) | strobe |
| T | tap tempo |
| X | stream: break / back (Ctrl+Alt+X from any app on desktop) |
| C | stream: chat / back (Ctrl+Alt+C) |
| B | blackout |
| L | overlay on/off |
| H | hide the panel |
| O (or Esc, or double-click) | clean output on/off |
| F | fullscreen |
| / | find a setting |

## URL parameters

| Parameter | Example | Meaning |
| --- | --- | --- |
| `obs` | `obs=1` | no panel, no intro, no messages |
| `audio` | `audio=CABLE Output` or `audio=default` | open this input on load (matches part of the name) |
| `ch` | `ch=left` | channel: `left` or `right` |
| `bands` / `bg` | `bands=manual&bg=1,1.5,1,1,0.8,1.2` | band mode and per-band gains |
| `gain` | `gain=1.5` | input gain |
| `transparent` | `transparent=1` | transparent background |
| `res` | `res=1920x1080` | fixed render size |
| `fps` | `fps=60` | frame cap (`0` = uncapped) |
| `scene` | `scene=4` | start on scene 4 |
| `p` | (made by the link button) | a whole preset |
| `ov` | (made by the link button) | overlay name, tagline and style |

## Troubleshooting

- **No device names, or a device is missing:** click **Show my audio inputs** on the Sound tab and allow access. The desktop app doesn't need this.
- **Picked a device but nothing moves:** check the status line and level meter under the device list. If it says audio is paused, click once anywhere in the visualizer window.
- **"Device is busy":** another app has it in exclusive mode. Untick *Allow applications to take exclusive control* in that device's Windows sound properties.
- **Choppy:** keep **Auto quality** on (Output tab). It lowers the drawing resolution when the graphics card falls behind. You can also lower *Fractal detail*, or set the frame rate to 30. The fps line in Output shows the current drawing resolution.
- **Window Capture freezes:** the output window is covered or minimized. See the note in Option A.
- **Something went wrong:** Output → **Copy error report** copies the details to paste into a bug report.
- **Browser Source is silent:** OBS wasn't started with `--use-fake-ui-for-media-stream`, or the `audio=` name doesn't match. Check the link.

## Code layout

```
index.html        UI markup and styles
img/scenes.webp   one small picture of every scene, 8 across, in scene order
fonts/            bundled fonts (SIL Open Font License), so it works offline
desktop/          the desktop app (Electron): main.js and preload.js
build/icon.png    app icon
package.json      desktop app build settings (electron-builder)
js/palette.js     palettes: named, harmony-based random, pulled from images (k-means in OKLab)
js/shaders.js     GLSL: every scene (one program each), photo and scene transitions (one small program per style), feedback, post effects
js/audio.js       inputs and devices, channel routing, six-band analysis (auto/manual), onset detection (AudioWorklet), tempo + beat grid
js/media.js       library, folders, slideshow, transitions, thumbnails, camera, screen capture
js/renderer.js    WebGL2 setup, ping-pong feedback buffers, uniforms
js/app.js         parameters, randomness, UI, presets, OBS link, pop-out, render loop
```

To add a scene, write a `vec3 sYourScene(vec2 p)` in `js/shaders.js` (`mediaP(p)` samples the media, `spec(x)` the spectrum), add a branch for it in `main()`, add an entry to `MV.SCENES`, and add its picture to `img/scenes.webp`.

Keep scenes small: Windows' shader compiler pastes every function call in full, so a big helper called ten times is compiled ten times. Anything large that scenes share belongs in a pass of its own, like the transitions.
