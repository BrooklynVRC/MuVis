# MuVis

A browser music visualizer built on fractals, feedback trails and randomness, in the spirit of the old Windows Media Player visualizations and Milkdrop. You can also feed your own visuals into it: images, video files, your webcam or a live screen share.

It's plain HTML, CSS and JavaScript with WebGL2. There's no build step and nothing to install.

## Run it

- **Locally:** double-click `index.html`. Chrome, Edge, Firefox and Safari all work. On some browsers, camera and screen capture only work over `https` or `localhost`. In that case, run `npx serve .` (or `python3 -m http.server`) in this folder and open the address it prints.
- **Online:** turn on GitHub Pages (Settings → Pages → Deploy from branch → `main` / root). The site will be at `https://brooklynvrc.github.io/MuVis/`.

## What it can listen to

| Source | How |
| --- | --- |
| Microphone | **Mic** button |
| A song file | **Song file** button, or drag an audio file onto the page |
| A video's soundtrack | Load a video, then click **Use this video's sound** |
| Tab or system audio | **Tab / system audio**. Pick a tab and tick "Share audio" (Chrome/Edge) |
| Nothing | A built-in 124 BPM demo signal keeps it moving |

## What it can show

Images, video files, the webcam and screen or tab capture. Media gets used in three ways:

- **Media inside fractal:** the media is mapped into the fractal itself (orbit traps, tunnel walls, glitch displacement).
- **Media layer:** the raw media is drawn on top with a blend mode (Screen, Multiply, Difference, Visuals over media, Replace), going through the kaleidoscope and bass pulse.
- **Media melt:** the media's brightness warps the feedback trails, so the image appears to melt.

## Scenes

1. Julia Bloom: Julia set whose constant orbits with the mids
2. Mandelbrot Dive: endless zooms into random deep spots
3. Warp Tunnel: polar tunnel with spectrum rings and media walls
4. Spectrum Halo: radial spectrum bars and waveform, WMP-style
5. Kaliset Nebula: Kali's abs-inversion fractal
6. Liquid Wave: Milkdrop-style waveform painted into trails
7. Media Glitch: fbm displacement, block glitches, RGB split
8. Apollonian Lace: circle-inversion fractal

## Randomness

- **Randomize (R)** picks a new scene, palette and settings. Values glide to their new settings instead of jumping.
- **Autopilot** randomizes every N seconds or every N beats.
- **Chaos** nudges random settings on each detected beat, sometimes swapping the palette or kaleidoscope too.
- Click a slider's name to **lock** it so randomizing leaves it alone.

## Output

Fullscreen, **Record** (WebM video with the audio), and PNG **Snapshot**.

## Keys

`Space` next scene · `1`–`8` pick scene · `R` randomize · `P` palette · `A` autopilot mode · `K` kaleidoscope · `M` mirror · `I` invert · `F` fullscreen · `H` hide UI

## Code layout

```
index.html        UI markup
style.css         UI styling
js/shaders.js     GLSL: scene shader (all fractals + feedback) and post shader
js/audio.js       Web Audio sources, FFT analysis, beat detection, demo signal
js/media.js       images, video, webcam, screen capture -> texture
js/renderer.js    WebGL2 setup, ping-pong feedback buffers
js/app.js         parameters, randomness/autopilot, UI, render loop
```

To add a scene, write a `vec3 sYourScene(vec2 p)` function in `js/shaders.js`, add a branch for it in `main()`, and add its name to `MV.SCENES`.
