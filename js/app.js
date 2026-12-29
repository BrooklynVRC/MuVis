// MuVis — app: parameters, randomness/autopilot, UI, OBS helpers, presets, render loop.
(() => {
  const $ = s => document.querySelector(s);
  const panel = $('#panel');
  const q = s => panel.querySelector(s);
  const qa = s => panel.querySelectorAll(s);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- event bus ----------
  const subs = {};
  MV.on = (n, f) => (subs[n] = subs[n] || []).push(f);
  MV.emit = (n, v) => (subs[n] || []).forEach(f => f(v));

  // ---------- URL options (OBS Browser Source) ----------
  const url = new URLSearchParams(location.search);
  const OBS = url.has('obs');
  if (OBS) document.body.classList.add('obs', 'hideui');

  let popped = false, ctlWin = null;

  // ---------- toast ----------
  let toastT;
  function toast(msg, ms = 2400) {
    if (!popped && (OBS || document.body.classList.contains('clean'))) return;
    const inPanel = popped || !document.body.classList.contains('hideui'), t = inPanel ? q('#toast') : $('#toastMain');
    (inPanel ? $('#toastMain') : q('#toast'))?.classList.remove('show');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
  }

  // ---------- renderer ----------
  const canvas = $('#c');
  const R = MV.Renderer(canvas, e => toast(e, 10000));
  if (!R) {
    document.body.innerHTML = '<p style="padding:40px;font:18px system-ui;color:#eee">MuVis needs WebGL2. Try a current version of Chrome, Edge, Firefox or Safari.</p>';
    return;
  }

  // ---------- parameters (sliders) ----------
  // g: which panel group. rand: range used by Randomize. look: only randomized when "media look" is on.
  const P = {
    b0:         { g: 'bands',  label: 'Sub-bass',   sub: '15–50 Hz · bounce, trail push',     min: 0, max: 3, v: 1, band: 0 },
    b1:         { g: 'bands',  label: 'Bass',       sub: '50–200 Hz · beats, flashes, fractal shape', min: 0, max: 3, v: 1, band: 1 },
    b2:         { g: 'bands',  label: 'Mid-bass',   sub: '200–400 Hz · warps space',              min: 0, max: 3, v: 1, band: 2 },
    b3:         { g: 'bands',  label: 'Lower mids', sub: '400–900 Hz · spin, fractal drift',      min: 0, max: 3, v: 1, band: 3 },
    b4:         { g: 'bands',  label: 'Upper mids', sub: '900 Hz–4 kHz · color speed, glow',      min: 0, max: 3, v: 1, band: 4 },
    b5:         { g: 'bands',  label: 'Treble',     sub: '4–20 kHz · RGB split, sparkle, edges',  min: 0, max: 3, v: 1, band: 5 },
    gain:       { g: 'audio',  label: 'Input gain',     h: 'Boost or cut the incoming signal.', min: 0, max: 4, v: 1, adv: 1 },
    sens:       { g: 'audio',  label: 'Sensitivity',    h: 'How strongly the visuals react to the music.', min: .2, max: 3, v: 1.2 },
    sxTime:     { g: 'trans',  label: 'Transition length', h: 'When the transition isn\'t on Auto.', min: .2, max: 4, v: 1.2, adv: 1 },
    smooth:     { g: 'trans',  label: 'Smoothness',        h: 'How gently things change. Right = slow and dreamy.', min: 0, max: 1, v: .5, adv: 1 },
    autoN:      { g: 'none',   label: 'Vibe pace', min: 2, max: 64, v: 14, step: 1 },
    beatN:      { g: 'paceB',  label: 'Every',          min: 2, max: 128, v: 16, step: 1 },
    secN:       { g: 'paceS',  label: 'Every',          min: 3, max: 180, v: 20, step: 1 },
    chaos:      { g: 'random', label: 'Chaos',          h: 'Small random changes on the beat. 0 = steady.', min: 0, max: 1, v: .35 },
    power:      { g: 'power',  label: 'Intensity',         h: 'One knob for everything: flashes, warping, glow, color split and chaos.', min: 0, max: 1, v: .5 },
    bounce:     { g: 'bounce', label: 'Bounce',            h: 'How hard the picture pumps on the kick. 0 = it holds still.', min: 0, max: 1, v: .3 },
    danceSecs:  { g: 'stage2', label: 'Time on you',       h: 'Roughly how long you stay in view.', min: 20, max: 400, v: 120, step: 5, adv: 1 },
    breakSecs:  { g: 'stage2', label: 'Break length',      h: 'Roughly how long a break lasts.', min: 10, max: 180, v: 35, step: 5, adv: 1 },
    clear:      { g: 'stage',  label: 'How clear you are', h: 'Left = more effects on you. Right = cleaner footage.', min: 0, max: 1, v: .65 },
    speed:      { g: 'motion', label: 'Motion speed',   h: 'Overall animation speed.', min: 0, max: 3, v: 1 },
    warp:       { g: 'motion', label: 'Warp',           h: 'Bends and ripples the whole picture.', min: 0, max: 2, v: .3, rand: [0, .7] },
    kal:        { g: 'motion', label: 'Kaleidoscope',   h: 'Number of mirrored slices, in any scene. 1 = off. While you stream they go around you.', min: 1, max: 16, v: 1, step: 1, randFn: () => Math.random() < .75 ? 1 : pick([3, 4, 5, 6, 8, 12]) },
    detail:     { g: 'motion', label: 'Fractal detail', h: 'Finer fractal edges. Costs performance.', min: 0, max: 1, v: .5, adv: 1 },
    slideSecs:  { g: 'show',   label: 'Seconds per photo', h: 'For Every few seconds.', min: 1, max: 60, v: 8, step: .5 },
    slideBeats: { g: 'show',   label: 'Beats per photo',   h: 'For Every few beats.', min: 1, max: 64, v: 16, step: 1 },
    xTime:      { g: 'show',   label: 'Transition length', h: 'Auto edit sets this itself to match the music.', min: 0, max: 4, v: 1.2 },
    vRate:      { g: 'show',   label: 'Video speed',       h: 'Playback speed for video clips.', min: .25, max: 2, v: 1, adv: 1 },
    mZoom:      { g: 'place',  label: 'Zoom',              h: 'Zoom into photos and videos.', min: .5, max: 3, v: 1 },
    kb:         { g: 'place',  label: 'Pan & zoom drift',  h: 'Slow documentary-style movement across photos.', min: 0, max: 1, v: .6 },
    mSpin:      { g: 'place',  label: 'Spin',              h: 'Slowly rotates the media.', min: -1, max: 1, v: 0, rand: [-.1, .1], look: 1, adv: 1 },
    tiles:      { g: 'place',  label: 'Tiles',             h: 'How many tiles when Fit is set to Tile.', min: 1, max: 8, v: 2, step: 1, adv: 1 },
    mediaMix:   { g: 'mblend', label: 'Inside the fractals', h: 'How much of your media shows in the fractals.', min: 0, max: 1, v: .3, rand: [.1, .6] },
    mediaLayer: { g: 'mblend', label: 'Photo on top',      h: 'Draws your media over everything. 0 = off.', min: 0, max: 1, v: 0 },
    mKey:       { g: 'mblend', label: 'Hide dark parts',   h: 'Visuals show through the photo\'s dark areas.', min: 0, max: 1, v: 0, adv: 1 },
    mediaDisp:  { g: 'mblend', label: 'Melt into trails',  h: 'Your media bends the trails like heat haze.', min: 0, max: 1, v: 0, rand: [0, .4], adv: 1 },
    colorRange: { g: 'color',  label: 'Color range',       h: 'Low keeps to a few colors that belong together. High shows the whole palette at once.', min: .15, max: 1, v: .42 },
    colorSpeed: { g: 'color',  label: 'Color speed',       h: 'How fast colors travel through the palette.', min: 0, max: 1, v: .12, rand: [.03, .3] },
    vib:        { g: 'color',  label: 'Vibrance',          h: 'Livens up dull colors without overdoing vivid ones.', min: 0, max: 1, v: .35 },
    punch:      { g: 'color',  label: 'Punch',             h: 'Deeper blacks and brighter brights.', min: 0, max: 1, v: .35 },
    tint:       { g: 'color',  label: 'Tint photos',       h: 'Colors your photos with the palette. 0 = natural.', min: 0, max: 1, v: .25, adv: 1 },
    hue:        { g: 'color',  label: 'Hue shift',         h: 'Rotates every color. 0 = the palette as it is.', min: 0, max: 6.283, v: 0, adv: 1 },
    mBright:    { g: 'mcolor', label: 'Brightness',        h: 'Photo and video brightness.', min: -.5, max: .5, v: 0 },
    mContrast:  { g: 'mcolor', label: 'Contrast',          min: 0, max: 2, v: 1 },
    mSat:       { g: 'mcolor', label: 'Saturation',        h: '0 = black and white, 1 = as shot.', min: 0, max: 2, v: 1, rand: [.85, 1.3], look: 1 },
    mEdge:      { g: 'mcolor', label: 'Edge glow',         h: 'Glowing outlines around shapes in your media.', min: 0, max: 1, v: 0, rand: [0, .35], look: 1, adv: 1 },
    mPix:       { g: 'mcolor', label: 'Pixelate',          h: 'Chunky pixel look.', min: 0, max: 1, v: 0, adv: 1 },
    mFlash:     { g: 'mcolor', label: 'Flash on beat',     h: 'Media brightens on each beat.', min: 0, max: 1, v: .15, adv: 1 },
    fb:         { g: 'trails', label: 'Trail length',      h: 'How long the glowing trails linger.', min: 0, max: .985, v: .85, rand: [.6, .95] },
    fbZoom:     { g: 'trails', label: 'Trail drift',       h: 'Trails flow outward (right) or inward (left).', min: .94, max: 1.06, v: 1.012, rand: [.988, 1.03], adv: 1 },
    fbRot:      { g: 'trails', label: 'Trail swirl',       h: 'Trails spin around the center.', min: -.05, max: .05, v: .004, rand: [-.02, .02], adv: 1 },
    crisp:      { g: 'trails', label: 'Trail crispness',   h: 'Higher = cleaner trails, less smearing.', min: 0, max: 1, v: .4 },
    fbHue:      { g: 'trails', label: 'Trail color drift', h: 'Trails slowly shift color. 0 keeps them on-palette.', min: 0, max: .2, v: 0, rand: [0, .012], adv: 1 },
    limit:      { g: 'post',   label: 'Brightness limiter', h: 'Stops busy scenes from washing out to white.', min: 0, max: 1, v: .7 },
    glow:       { g: 'post',   label: 'Glow',              h: 'Soft bloom around bright areas.', min: 0, max: 1, v: .35, rand: [.1, .65] },
    chroma:     { g: 'post',   label: 'RGB split',         h: 'Separates red, green and blue for a lens look.', min: 0, max: 3, v: .2, rand: [0, .5] },
    flash:      { g: 'post',   label: 'Beat flash',        h: 'Whole-screen flash on each beat.', min: 0, max: 1, v: .25 },
    vign:       { g: 'post',   label: 'Vignette',          h: 'Darkens the corners.', min: 0, max: 1, v: .35, adv: 1 },
    grain:      { g: 'post',   label: 'Film grain',        min: 0, max: 1, v: .1, adv: 1 },
    poster:     { g: 'post',   label: 'Posterize',         h: 'Fewer colors for a print look. 0 = off.', min: 0, max: 16, v: 0, step: 1, adv: 1 },
    oBright:    { g: 'post',   label: 'Output brightness', min: .4, max: 1.6, v: 1, adv: 1 },
    monoHard:   { g: 'mono',   label: 'Hard contrast',     h: 'Pushes greys toward pure black and white.', min: 0, max: 1, v: .6 },
    strobeAmt:  { g: 'mono',   label: 'Strobe strength',   min: 0, max: 1, v: .9 },
    strobeHz:   { g: 'mono',   label: 'Free-run speed',    h: 'For Free-run. The safety limit still caps it at 3.', min: 1, max: 15, v: 6, step: .5, adv: 1 },
    ovSize:     { g: 'ov',     label: 'Size',              min: .3, max: 2.5, v: 1 },
    ovAlpha:    { g: 'ov',     label: 'Opacity',           min: 0, max: 1, v: 1 },
    ovGlow:     { g: 'ov',     label: 'Glow',              min: 0, max: 1.5, v: .5 },
    ovPulse:    { g: 'ov',     label: 'Beat pulse',        h: 'The overlay bumps on each beat.', min: 0, max: 1, v: .35 },
    ovEvery:    { g: 'ov',     label: 'Show every',        h: 'For Every so often. It stays up for 6 s.', min: 10, max: 180, v: 45, step: 5, adv: 1 },
    scale:      { g: 'perf',   label: 'Render quality',    h: 'The most detail it draws. Auto can go lower.', min: .35, max: 1, v: .75 },
  };
  for (const k in P) { const p = P[k]; p.t = p.v; p.d = p.v; if (!p.step) { const w = (p.max - p.min) / 200 * 1.05; p.step = [.05, .02, .01, .005, .002].find(s => s <= w) || .001; } }   // round steps, so every slider reaches its own end

  // ---------- choices (segmented / select / toggle) ----------
  const SEL = {
    channel:     { type: 'seg', label: 'Channel', opts: [['mix', 'Both'], ['left', 'Left only'], ['right', 'Right only']], v: 'mix', dev: 1, on: v => MV.Audio.setChannel(v) },
    bandMode:    { type: 'seg', label: 'Levels', opts: [['auto', 'Auto adjust'], ['manual', 'Manual']], v: 'auto', dev: 1, on: v => { MV.Audio.setMode(v); bandHint(); } },
    auto:        { type: 'seg', label: 'Count in', adv: 1, opts: [['timer', 'Seconds'], ['beats', 'Beats']], v: 'timer', on: () => { S.autoTimer = 0; S.beatCount = 0; autoUI(); } },
    order:       { type: 'seg', adv: 1, label: 'Order', h: 'No repeats: every scene once before any comes back.', opts: [['random', 'Random'], ['shuffle', 'No repeats'], ['tour', 'In order']], v: 'random', on: v => { if (v !== S.orderWas) { S.orderWas = v; S.decks = {}; } } },
    stage:       { type: 'tog', label: 'Stream', v: false, dev: 1, on: v => stageOn(v) },
    streamSet:   { type: 'seg', label: "Scenes while you're on", h: 'All of them: every scene where you stay easy to see, whatever the vibe.', opts: [['all', 'All stream scenes'], ['vibe', "Only the vibe's"]], v: 'all', dev: 1, on: () => { NX.c = {}; } },
    breaks:      { type: 'seg', label: 'Breaks', opts: [['off', 'Only when I press'], ['some', 'Now and then'], ['often', 'Often']], v: 'some', dev: 1, on: v => { const t = { some: [120, 35], often: [60, 30] }[v]; if (t && !PAL.loading) { P.danceSecs.v = P.danceSecs.t = t[0]; P.breakSecs.v = P.breakSecs.t = t[1]; DS.len = 0; syncSliders(true); } } },
    pace:        { type: 'seg', label: 'How often', opts: [['off', 'Never'], ['auto', 'Auto'], ['beats', 'Beats'], ['secs', 'Seconds']], v: 'auto', on: () => { S.pending = null; S.beatCount = 0; S.autoTimer = 0; paceUI(); } },
    stageHide:   { type: 'tog', label: 'Hide my footage during breaks', h: 'Off: some of the effects still use it.', v: false, dev: 1 },
    eco:         { type: 'tog', adv: 1, label: 'Leave more GPU for the game', h: 'Footage at 30 fps and softer effects.', v: false, dev: 1, on: () => tuneLive() },
    relink:      { type: 'tog', adv: 1, label: 'Pick my footage back up when MuVis opens', h: 'Finds the window or camera you used last. Desktop app only.', v: true, dev: 1 },
    liveRes:     { type: 'seg', adv: 1, label: 'Live picture size', opts: [[720, '720p'], [1080, '1080p'], [1440, '1440p'], [0, 'Full']], v: 1440, dev: 1, on: () => tuneLive() },
    mirrorCam:   { type: 'seg', adv: 1, label: 'Mirror the camera', h: 'Auto mirrors webcams, but not the OBS camera.', opts: [['auto', 'Auto'], ['on', 'Yes'], ['off', 'No']], v: 'auto', dev: 1, on: v => { MV.Media.opts.mirrorCam = v; MV.Media.retuneLive(); } },
    match:       { type: 'tog', label: 'Match the music', h: 'Picks the vibe that fits, and changes it when the music changes.', v: false, on: v => { MT.cand = null; MT.candT = 0; MT.since = 1e9; MT.listen = 0; if (!v) q('#matchInfo').textContent = ''; } },
    pickMode:    { type: 'seg', label: 'Click to', opts: [['now', 'Show now'], ['next', 'Play next']], v: 'now', dev: 1 },
    pool:        { type: 'select', label: 'Play scenes from', opts: [['auto', 'Auto'], ['all', 'All scenes'], ['stream', 'Stream scenes'], ['fractal', 'Fractals only'], ['media', 'Media scenes only'], ['fx', 'Glitch and film effects'], ['anime', 'Anime scenes'], ['op', 'Anime opening style'], ['lights', 'Lights & lenses'], ['space', 'Space'], ['vibe', "The vibe's own scenes"], ['fav', 'Favorites']], v: 'auto', adv: 1 },
    sceneX:      { type: 'select', label: 'Scene transition', opts: [['auto', 'Auto (follows the music)'], ['mix', 'Mix it up'], [10, 'Morph'], [9, 'Bitshift'], [11, 'Glitch slice'], [12, 'Pixel sort'], [13, 'Chroma warp'], [14, 'Shatter'], [15, 'Shockwave'], [16, 'Kaleido fold'], [17, 'Burn'], [6, 'Melt'], [2, 'Zoom through'], [3, 'Spin out'], [7, 'Glitch blocks'], [5, 'Flash'], [8, 'Iris'], [4, 'Wipe'], [1, 'Dissolve'], [0, 'Crossfade'], ['cut', 'Cut (instant)']], v: 'auto' },
    chaosMode:   { type: 'seg', adv: 1, label: 'Chaos style', opts: [['gentle', 'Gentle drift'], ['beat', 'On the beat'], ['wild', 'Wild']], v: 'beat' },
    randPal:     { type: 'tog', adv: 1, label: 'Also change the palette', v: true },
    randLook:    { type: 'tog', label: 'Also change the photo look', v: true, adv: 1 },
    randMedia:   { type: 'tog', adv: 1, label: 'Also jump to a random photo', v: false },
    shuffle:     { type: 'tog', label: 'Shuffle', v: false, on: v => MV.Media.setShuffle(v) },
    advance:     { type: 'select', label: 'Next photo', opts: [['auto', 'Auto edit (follows the music)'], ['timer', 'Every few seconds'], ['beats', 'Every few beats'], ['videoEnd', 'When a clip ends'], ['manual', 'Only when I click']], v: 'auto', on: v => { MV.Media.setAdvance(v); S.slideT = 0; S.slideBeat = 0; showHint(); } },
    xType:       { type: 'select', adv: 1, label: 'Transition style', opts: [[-1, 'Mix it up']].concat(MV.Media.TRANSITIONS.map((n, i) => [i, n])), v: -1, on: v => (MV.Media.opts.xType = v) },
    beatAct:     { type: 'select', adv: 1, label: 'Videos on each beat', opts: [['none', 'Play normally'], ['jump', 'Jump to a new spot'], ['stutter', 'Stutter']], v: 'none' },
    randomStart: { type: 'tog', label: 'Start videos at a random point', v: true, adv: 1, on: v => (MV.Media.opts.randomStart = v) },
    followAudio: { type: 'tog', adv: 1, label: 'Video sound drives the visuals', v: false, dev: 1, on: v => MV.Media.setFollowAudio(v) },
    fit:         { type: 'seg', label: 'Fit', opts: [[0, 'Fill'], [1, 'Whole'], [2, 'Stretch'], [3, 'Tile']], v: 0 },
    blend:       { type: 'select', label: 'Top photo blend', opts: [[0, 'Light (screen)'], [3, 'Visuals over photo'], [4, 'Add'], [1, 'Multiply'], [2, 'Difference'], [5, 'Photo only']], v: 0 },
    cmode:       { type: 'select', label: 'Photo color style', opts: [[0, 'Natural'], [1, 'Palette colors'], [2, 'Two-tone'], [4, 'Black & white'], [6, 'Poster'], [3, 'Heat map'], [5, 'Negative'], [7, 'Rainbow cycle']], v: 0 },
    palMode:     { type: 'seg', label: 'Colors come from', opts: [['image', 'Your photos'], ['preset', 'A palette'], ['random', 'Random']], v: 'image', on: v => paletteMode(v) },
    mono:        { type: 'tog', label: 'Black & white', v: false },
    strobe:      { type: 'select', label: 'Strobe', opts: [['off', 'Off'], ['beat', 'Every beat'], ['2', 'Every 2nd beat'], ['bar', 'Every bar (4 beats)'], ['8th', 'Double time'], ['free', 'Free-run']], v: 'off', on: v => strobeWarn(v) },
    strobeKind:  { type: 'seg', label: 'Strobe style', opts: [[0, 'White flash'], [1, 'Invert'], [2, 'Blackout gate']], v: 0 },
    strobeSafe:  { type: 'tog', label: 'Safety limit (3 flashes a second)', v: true, dev: 1 },
    beatSrc:     { type: 'seg', label: 'Beat comes from', opts: [['detect', 'The music'], ['tap', 'My taps']], v: 'detect', dev: 1, on: v => { MV.Audio.setDetect(v === 'detect'); tapUI(); } },
    ovShow:      { type: 'select', label: 'Show', opts: [['always', 'Always'], ['every', 'Every so often'], ['drops', 'When the drop hits'], ['off', 'Hidden']], v: 'always', dev: 1 },
    ovPos:       { type: 'select', label: 'Position', opts: [['center', 'Center'], ['bottom', 'Bottom'], ['top', 'Top'], ['bl', 'Bottom left'], ['br', 'Bottom right'], ['tl', 'Top left'], ['tr', 'Top right']], v: 'center', dev: 1, on: () => ovDirty() },
    ovFont:      { type: 'select', label: 'Font', opts: [['Syne', 'Syne (bold, modern)'], ['Bebas Neue', 'Bebas Neue (tall)'], ['Orbitron', 'Orbitron (techno)'], ['Monoton', 'Monoton (neon lines)'], ['Permanent Marker', 'Marker (hand-drawn)'], ['Inter', 'Inter (clean)']], v: 'Syne', dev: 1, on: () => ovDirty() },
    ovStyle:     { type: 'seg', adv: 1, label: 'Style', opts: [[0, 'White'], [1, 'Palette colors'], [2, 'Outline']], v: 0, dev: 1, on: () => ovDirty() },
    ovCaps:      { type: 'tog', label: 'ALL CAPS', v: true, dev: 1, on: () => ovDirty() },
    ovKeep:      { type: 'tog', label: 'Keep it on screen during blackout', v: true, dev: 1 },
    mirror:      { type: 'seg', label: 'Mirror', opts: [[0, 'None'], [1, 'Left ↔ right'], [2, 'Top ↕ bottom'], [3, 'Quad']], v: 0 },
    invert:      { type: 'tog', label: 'Invert colors', v: false, adv: 1 },
    transparent: { type: 'tog', label: 'Transparent background (overlay)', v: false, dev: 1, on: v => document.body.classList.toggle('transparent', v) },
    res:         { type: 'select', adv: 1, label: 'Resolution', opts: [['auto', 'Match window'], ['1280x720', '1280 × 720'], ['1920x1080', '1920 × 1080'], ['2560x1440', '2560 × 1440'], ['3840x2160', '3840 × 2160']], v: 'auto', dev: 1 },
    autoQ:       { type: 'tog', label: 'Auto quality (keeps it smooth)', v: true, dev: 1 },
    fps:         { type: 'seg', label: 'Frame rate', opts: [[30, '30'], [60, '60'], [0, 'Uncapped']], v: 60, dev: 1 },
  };
  const V = {};
  for (const k in SEL) V[k] = SEL[k].v0 = SEL[k].v;
  V.comfort = true; // flash guard is always on
  MV.Media.opts.gentle = true;

  // ---------- palettes ----------
  // mode: 'image' (follows the current photo/video), 'preset' (named) or 'random' (harmony rules)
  const PAL = { mode: 'image', name: 'Synthwave', cur: MV.Palette.named('Synthwave'), tgt: MV.Palette.named('Synthwave'), imgId: null, imgAt: 0, imgOk: false, loading: false };
  const setPalTarget = stops => { PAL.tgt = stops.map(x => x.slice()); };
  function paletteMode(v) {
    PAL.mode = v;
    if (v === 'preset') setPalTarget(MV.Palette.named(PAL.name));
    else if (v === 'random' && !PAL.loading) setPalTarget(MV.Palette.random());
    else if (v === 'image') { PAL.imgId = null; if (!MV.Media.hasAny) setPalTarget(MV.Palette.named(PAL.name)); }
    palUI();
  }
  function usePreset(name, quiet) {
    PAL.name = name;
    setSel('palMode', 'preset');
    if (!quiet) toast('Palette: ' + name);
  }
  function newPalette(quiet) {
    if (PAL.mode === 'preset') {
      const names = Object.keys(MV.Palette.NAMED);
      usePreset(names[(names.indexOf(PAL.name) + 1) % names.length], quiet);
    } else if (PAL.mode === 'image' && PAL.imgOk) {
      // remix the photo's colors: rotate the order and vary the lightness
      const t = PAL.tgt.map(x => x.slice());
      t.push(t.shift());
      t.forEach(c => (c[0] = clamp(c[0] + (Math.random() - .5) * .12, .6, .9)));
      setPalTarget(t);
      if (!quiet) toast('Photo palette remixed');
    } else {
      if (PAL.mode !== 'random') setSel('palMode', 'random'); else setPalTarget(MV.Palette.random());
      if (!quiet) toast('New random palette');
    }
    palUI();
  }
  function trackImagePalette(now) {
    if (PAL.mode !== 'image') return;
    const sl = MV.Media.current;
    if (!sl.el || !sl.up) {
      if (PAL.imgOk && !MV.Media.hasAny) { PAL.imgOk = false; setPalTarget(MV.Palette.named(PAL.name)); palUI(); }
      return;
    }
    const id = sl.i + ':' + sl.shownAt;
    const due = PAL.imgId !== id || (sl.isVideo && now - PAL.imgAt > (sl.stream ? 15000 : 2500));   // reading live video back is slow, so rarely
    if (!due) return;
    PAL.imgId = id; PAL.imgAt = now;
    const stops = MV.Palette.fromImage(sl.el);
    if (stops) { setPalTarget(stops); PAL.imgOk = true; palUI(); }
  }

  // ---------- scene state ----------
  const MANDEL_SPOTS = [
    [-0.743643887037151, 0.13182590420533], [-0.10109636384562, 0.95628651080914], [-1.2505704, 0.0201216],
    [-0.7746806106269, -0.1374168856037], [0.001643721971153, -0.822467633298876], [-1.768778833, -0.001738996],
  ];
  const S = { want: -1, black: 0, blackT: false, beatPh: 0, beatN: 0, scene: 0, T: 0, colorT: 0, juliaPh: rand(0, 6.28), zoomLn: 0, spot: 0, fn: 0, mRot: 0, autoTimer: 0, beatCount: 0, slideT: 0, slideBeat: 0 };
  const fav = new Set(), off = new Set();       // your favorites, and the scenes you turned off (never picked automatically)
  const rip = new Float32Array(18); for (let i = 0; i < 6; i++) rip[i * 3 + 2] = -100;
  let ripI = 0;

  // ================= UI BUILDERS =================
  const sliderUI = {};
  function fmt(k) {
    const p = P[k];
    if (k === 'beatN') return Math.round(p.v) + ' beats';
    if (k === 'secN') return Math.round(p.v) + ' s';
    if (k === 'autoN') return Math.round(p.v) + (V.auto === 'beats' ? ' beats' : ' s');
    if (k === 'danceSecs' || k === 'breakSecs') { const s = Math.round(p.v); return s < 60 ? s + ' s' : Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
    if (k === 'slideSecs') return (+p.v).toFixed(1) + ' s';
    if (k === 'vRate') return (+p.v).toFixed(2) + '×';
    if (p.band !== undefined) return (+p.v).toFixed(2) + '×';
    if (k === 'hue') return Math.round(p.v * 57.2958) + '°';
    if (k === 'fbZoom') { const z = (p.v - 1) * 100; return (z > .05 ? 'out ' : z < -.05 ? 'in ' : '') + Math.abs(z).toFixed(1) + '%'; }
    if (k === 'fbRot' || k === 'mSpin') { const r = p.v * 57.2958 * (k === 'mSpin' ? 1 : 60); return (r > .05 ? '↻ ' : r < -.05 ? '↺ ' : '') + Math.abs(r).toFixed(0) + '°/s'; }
    if (k === 'ovEvery' || k === 'strobeHz') return Math.round(p.v) + (k === 'ovEvery' ? ' s' : ' /s');
    if (k === 'mBright') return (p.v > 0 ? '+' : '') + Math.round(p.v * 100) + '%';
    if (p.min === 0 && p.max <= 1) return Math.round(p.v / (p.max === 1 ? 1 : p.max) * 100) + '%';
    if (p.step >= 1) return String(Math.round(p.v));
    return (+p.v).toFixed(Math.abs(p.max - p.min) < .2 ? 3 : 2);
  }
  function fill(inp, p) { inp.style.setProperty('--f', ((inp.value - p.min) / (p.max - p.min) * 100) + '%'); }

  for (const k in P) {
    const p = P[k], host = q(`.sliders[data-g="${p.g}"]`);
    if (!host) continue;
    const d = document.createElement('div');
    d.className = 'sl';
    d.innerHTML = `<div class="top2"><span class="name" title="${p.h ? esc(p.h) + ' ' : ''}Click the name to lock it.">${p.label}</span><span class="val"></span></div>
      ${p.sub || p.h ? `<div class="subl">${p.sub || p.h}</div>` : ''}
      ${p.band !== undefined ? '<i class="bm"><b></b></i>' : ''}
      <input type="range" id="p-${k}" min="${p.min}" max="${p.max}" step="${p.step}" value="${p.v}" aria-label="${p.label}">`;
    if (p.band !== undefined) d.classList.add('band');
    if (p.adv) d.classList.add('adv');
    const inp = d.querySelector('input'), val = d.querySelector('.val');
    inp.addEventListener('input', () => { p.mine = true; p.v = p.t = +inp.value; val.textContent = fmt(k); fill(inp, p); });
    inp.addEventListener('pointerdown', () => (p.drag = true));
    inp.addEventListener('pointerup', () => (p.drag = false));
    inp.addEventListener('dblclick', () => { p.mine = false; p.v = p.t = p.d; syncSliders(true); });
    d.querySelector('.name').addEventListener('click', () => { p.locked = !p.locked; d.classList.toggle('locked', !!p.locked); });
    host.appendChild(d);
    sliderUI[k] = { inp, val, row: d, meter: d.querySelector('.bm b'), pane: host.closest('.pane').dataset.pane };
  }
  function syncSliders(force) {
    const ae = panel.ownerDocument.activeElement;
    for (const k in sliderUI) {
      const p = P[k], e = sliderUI[k];
      if (!force && (p.drag || ae === e.inp || (e.pane !== TAB.name && !TAB.all) || (Math.abs(p.v - e.last) < (p.max - p.min) / 1000 && e.lock === !!p.locked))) continue;
      e.last = p.v; e.lock = !!p.locked;
      e.inp.value = p.v; e.val.textContent = fmt(k); fill(e.inp, p);
      e.row.classList.toggle('locked', !!p.locked);
    }
  }

  const selUI = {};
  for (const k in SEL) {
    const d = SEL[k], host = q(`[data-sel="${k}"]`);
    if (!host) continue;
    if (d.type === 'tog') {
      host.innerHTML = `<label class="tog"${d.h ? ` title="${esc(d.h)}"` : ''}><span>${d.label}</span><input type="checkbox" id="s-${k}"><span class="sw"></span></label>`;
      const inp = host.querySelector('input');
      inp.addEventListener('change', () => handSel(k, inp.checked));
      selUI[k] = () => (inp.checked = !!V[k]);
    } else if (d.type === 'seg') {
      host.innerHTML = `<div class="field stack"><span>${d.label}</span><div class="seg" role="group" aria-label="${d.label}">${d.opts.map((o, i) => `<button data-i="${i}">${o[1]}</button>`).join('')}</div></div>`;
      const bs = host.querySelectorAll('button');
      bs.forEach(b => b.addEventListener('click', () => handSel(k, d.opts[+b.dataset.i][0])));
      selUI[k] = () => bs.forEach((b, i) => { const on = d.opts[i][0] === V[k]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    } else {
      host.innerHTML = `<label class="field"><span>${d.label}</span><select id="s-${k}">${d.opts.map((o, i) => `<option value="${i}">${o[1]}</option>`).join('')}</select></label>`;
      const sel = host.querySelector('select');
      sel.addEventListener('change', () => handSel(k, d.opts[+sel.value][0]));
      selUI[k] = () => { const i = d.opts.findIndex(o => o[0] === V[k]); if (i >= 0) sel.value = i; };
    }
    selUI[k]();
    if (d.adv) host.classList.add('adv');
    if (d.h) host.insertAdjacentHTML('beforeend', `<p class="hint">${d.h}</p>`);
  }
  // choices you make by hand (random changes and automatic vibe changes leave them alone)
  const HAND = new Set();
  function handSel(k, v) { HAND.add(k); if (k === 'randPal' && v) HAND.delete('palMode'); setSel(k, v); }
  function setSel(k, v) {
    if (!(k in SEL)) return;
    V[k] = v;
    SEL[k].on && SEL[k].on(v);
    selUI[k] && selUI[k]();
  }

  function bandHint() {
    const h = q('#bandHint');
    if (h) h.textContent = V.bandMode === 'auto'
      ? 'Each band is evened out by itself. The sliders set how strongly it acts.'
      : 'Turn up a band that barely moves, turn down one that maxes out.';
  }
  bandHint();

  // tabs
  const TAB = { name: 'show', all: false };   // all: every tab is showing (while searching)
  const scroller = q('.body');
  // how far the header scrolls before only its lower part is left
  const headAway = () => -parseFloat(getComputedStyle(q('.top')).top) || 0;
  scroller.addEventListener('scroll', () => panel.classList.toggle('slim', scroller.scrollTop > headAway() - 12), { passive: true });
  qa('.tabs button').forEach(b => b.addEventListener('click', () => { if (b.dataset.tab === TAB.name && !TAB.all) scroller.scrollTo({ top: 0, behavior: 'smooth' }); else openTab(b.dataset.tab); }));
  function openTab(name) {
    name = { audio: 'sound', overlay: 'text' }[name] || name;   // names from before 2.1
    if (!q(`.pane[data-pane="${name}"]`)) name = 'show';
    TAB.name = name;
    qa('.tabs button').forEach(x => { const on = x.dataset.tab === name; x.classList.toggle('on', on); x.setAttribute('aria-selected', on); });
    qa('.pane').forEach(x => x.classList.toggle('on', x.dataset.pane === name));
    scroller.scrollTop = Math.min(scroller.scrollTop, headAway());     // starts at the top, and the header stays as small as it was
    syncSliders(true);
    if (name === 'scenes') showScene(S.scene);
    if (name === 'media' && !camsListed) listCams();
  }

  // ---------- scenes ----------
  // little pictures of every scene live in one image, 8 across
  const SHOTS = new URL('img/scenes.webp', location.href).href, SHOT_ROWS = Math.ceil(MV.SCENES.length / 8);
  const shotPos = i => `${(i % 8) / 7 * 100}% ${SHOT_ROWS > 1 ? Math.floor(i / 8) / (SHOT_ROWS - 1) * 100 : 0}%`;
  const shotHtml = i => `<i class="shot" style="background-position:${shotPos(i)}"></i>`;
  panel.style.setProperty('--shots', `url("${SHOTS}")`); document.documentElement.style.setProperty('--shots', `url("${SHOTS}")`);
  panel.style.setProperty('--shotrows', SHOT_ROWS); document.documentElement.style.setProperty('--shotrows', SHOT_ROWS);
  const catOf = sc => (sc.dance || sc.chat ? 'dance' : sc.grp === 'lights' ? 'lights' : sc.anime ? 'anime' : sc.fx ? 'fx' : sc.m ? 'media' : 'fractal');
  const SC_GROUPS = [['dance', 'Stream'], ['fx', 'Glitch and film'], ['media', 'Media'], ['fractal', 'Fractals'], ['lights', 'Lights'], ['anime', 'Anime']];
  let scFilter = 'all', scEdit = false;
  function buildScenes() {
    const tile = i => { const sc = MV.SCENES[i], key = i < 10 ? ` (${(i + 1) % 10})` : ''; return `<div class="scene${fav.has(i) ? ' fav' : ''}" data-i="${i}" data-cat="${catOf(sc)}${sc.anime ? ' anime' : ''}${sc.m ? ' media' : ''}${sc.fx ? ' fx' : ''}">
      <button class="go" title="${sc.name}${key}">${shotHtml(i)}<span${sc.name.length > 12 ? ' class="long"' : ''}>${sc.name}</span><i class="ck"></i></button>
      <button class="star" aria-label="Favorite ${sc.name}" title="Favorite">★</button></div>`; };
    const all = MV.SCENES.map((_, i) => i);
    q('#scGrid').innerHTML = SC_GROUPS.map(([g, name]) => `<h4 data-g="${g}"><span>${name}</span><button class="link onlyedit" data-all="${g}"></button></h4>` + all.filter(i => catOf(MV.SCENES[i]) === g).sort((a, b) => (MV.SCENES[b].dance || 0) - (MV.SCENES[a].dance || 0)).map(tile).join('')).join('');
    filterScenes();
    markOff();
    markScenes();
  }
  function filterScenes() {
    qa('#scFilter button').forEach(b => b.classList.toggle('on', b.dataset.f === scFilter));
    let n = 0;
    qa('.scene').forEach(b => { const ok = scFilter === 'all' || (scFilter === 'fav' ? fav.has(+b.dataset.i) : b.dataset.cat.split(' ').includes(scFilter)); b.hidden = !ok; n += ok; });
    qa('#scGrid h4').forEach(h => (h.hidden = scFilter !== 'all'));
    q('#scEmpty').hidden = n > 0;
  }
  // Scenes you turned off never come up by themselves. You can still click them.
  function markOff() {
    qa('.scene').forEach(b => { const o = off.has(+b.dataset.i); b.classList.toggle('isoff', o); b.querySelector('.ck').textContent = o ? '' : '✓'; if (scEdit) b.querySelector('.go').setAttribute('aria-pressed', !o); });
    qa('#scGrid h4 [data-all]').forEach(b => (b.textContent = groupOf(b.dataset.all).some(i => !off.has(i)) ? 'Turn all off' : 'Turn all on'));
    q('#scInfo').textContent = scEdit ? 'Click a scene to turn it off or on' : off.size ? `${off.size} turned off` : '';
    q('#bScAll').hidden = !off.size; q('#scLine').hidden = !scEdit && !off.size;
  }
  const groupOf = g => MV.SCENES.map((_, i) => i).filter(i => !MV.SCENES[i].chat && catOf(MV.SCENES[i]) === g);
  function setOff(list, o) {
    list.forEach(i => (o ? off.add(i) : off.delete(i)));
    S.decks = {}; NX.c = {};                                       // whatever was lined up gets picked again
    markOff(); deckUI(true); saveSoon();
  }
  function editScenes(on) {
    scEdit = on;
    q('#scCard').classList.toggle('scedit', on);
    qa('.scene .go').forEach(b => b.removeAttribute('aria-pressed'));
    markOff();
  }
  // brings a scene into view in the Scenes tab, only when it isn't already
  function showScene(i) {
    let c = q(`.scene[data-i="${i}"]`); if (!c) return;
    if (c.hidden) { scFilter = 'all'; filterScenes(); }
    const box = scroller.getBoundingClientRect(), r = c.getBoundingClientRect(), bar = q('#scBar');
    if (r.top >= bar.getBoundingClientRect().bottom && r.bottom <= box.bottom - 6) return;
    const head = q('.top').offsetHeight - headAway() + bar.offsetHeight;
    scroller.scrollTop += r.top - box.top - head - (box.height - head - r.height) / 2;
  }
  q('#scGrid').addEventListener('click', e => {
    const g = e.target.closest('[data-all]');
    if (g) { const l = groupOf(g.dataset.all); setOff(l, l.some(i => !off.has(i))); return; }
    const c = e.target.closest('.scene'); if (!c) return;
    const i = +c.dataset.i;
    if (scEdit) { if (i === CHAT) toast(MV.SCENES[i].name + " only shows while you're chatting"); else setOff([i], !off.has(i)); }
    else if (e.target.closest('.star')) { fav.has(i) ? fav.delete(i) : fav.add(i); c.classList.toggle('fav', fav.has(i)); if (scFilter === 'fav') filterScenes(); saveSoon(); }
    else if (V.pickMode === 'next') queueScene(i);
    else { setScene(i, true, true); deckUI(true); }
  });
  q('#scFilter').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { scFilter = b.dataset.f; filterScenes(); scroller.scrollTop = Math.min(scroller.scrollTop, headAway() + 60); } });
  q('#bScEdit').addEventListener('click', () => editScenes(true));
  q('#bScDone').addEventListener('click', () => editScenes(false));
  q('#bScAll').addEventListener('click', () => { setOff([...off], false); toast('Every scene is on again'); });
  buildScenes();
  // Shows a scene. If its shader isn't ready yet (the first minute after starting), what's on stays on,
  // the panel says it's loading, and the switch happens the moment it can. byHand: you picked it yourself.
  function setScene(i, quiet, byHand) {
    const n = MV.SCENES.length;
    const next = ((i % n) + n) % n;
    if (R.failed(next)) { if (byHand || !quiet) toast(MV.SCENES[next].name + " doesn't run on this graphics card"); return; }
    if (byHand) {
      S.pickedAt = performance.now(); S.pending = null; MT.pending = null;
      if (NX.pin === next) NX.pin = -1;
      if (DS.on) {
        if (next === CHAT) { if (!DS.chat) return setMode('chat'); }
        else if (DS.chat) { DS.chat = false; DS.phase = MV.SCENES[next].dance ? 'dance' : 'break'; DS.t = 0; DS.len = 0; }
        DS.due = false; DS.dueAt = 0; DS.len = Math.max(stageLen(), DS.t + 25);                       // a break doesn't sweep your pick away
        stageUI();
      }
    }
    if (next !== S.scene && R.isReady(S.scene) && !R.isReady(next)) {
      S.want = next; S.wantHand = !!byHand; S.beatCount = 0; S.autoTimer = 0;
      R.prepare(next); markScenes(); deckUI(true);
      return;
    }
    S.want = -1;
    if (next !== S.scene) { sceneTransition(0, byHand); S.lastSceneAt = performance.now(); S.prevScene = S.scene; S.seen = [S.scene, ...(S.seen || []).filter(i => i !== S.scene)].slice(0, 3); S.beatCount = 0; S.autoTimer = 0; }
    S.scene = next;
    if (byHand && S.decks) Object.values(S.decks).forEach(d => { const k = d.indexOf(next); if (k >= 0) d.splice(k, 1); });   // you've had this one now
    markScenes();
    if (S.scene === 1) { S.zoomLn = 0; S.spot = Math.floor(Math.random() * MANDEL_SPOTS.length); }
    if (S.scene === 11) S.fn = Math.floor(Math.random() * 5);
    if (!quiet) toast(MV.SCENES[S.scene].name);
  }
  function markScenes() { qa('.scene').forEach(b => { b.classList.toggle('on', +b.dataset.i === S.scene); b.classList.toggle('loading', +b.dataset.i === S.want); }); }
  function wantTick() {
    if (!(S.want >= 0)) return;
    const w = S.want;
    if (R.failed(w)) { S.want = -1; markScenes(); deckUI(true); toast(MV.SCENES[w].name + " doesn't run on this graphics card"); return; }
    R.prepare(w);
    if (R.isReady(w)) { const hand = S.wantHand; S.want = -1; S.wantHand = false; setScene(w, true, hand); deckUI(true); }
  }
  // a scene you clicked is still loading: nothing automatic may take its place
  const waitingForYou = () => S.want >= 0 && S.wantHand;
  // get the scenes this vibe will use ready before all the others
  function primeScenes() { const vb = vibeDef() || {}; R.first([...(DS.on ? [CHAT, ...(streamAll() ? DANCE_ONLY : vb.dance || DANCE_ONLY)] : []), ...(vb.scenes || []), ...(vb.dance || [])]); }

  // ---------- randomness ----------
  // Takes out the scenes you turned off. If that leaves nothing, the first of the wider lists that still has some
  // is used instead; only when everything is off does the full list come back.
  function onOnly(list, ...wider) {
    if (!off.size) return list;
    for (const l of [list, ...wider, MV.SCENES.map((_, i) => i).filter(i => i !== CHAT)]) { const a = l.filter(i => !off.has(i)); if (a.length) return a; }
    return list;
  }
  const needsPic = i => MV.SCENES[i].m && !MV.SCENES[i].solo;
  function scenePool(phase) {
    if (DS.on) return stagePool(phase);
    return onOnly(poolList(), MV.SCENES.map((_, i) => i).filter(i => i !== CHAT && (MV.Media.hasAny || !needsPic(i))));
  }
  function poolList() {
    const all = MV.SCENES.map((_, i) => i).filter(i => i !== CHAT);
    const fr = all.filter(i => !MV.SCENES[i].m);
    const me = all.filter(i => MV.SCENES[i].m);
    switch (V.pool) {
      case 'all': return all;
      case 'stream': return DANCE;
      case 'fractal': return fr;
      case 'media': return me;
      case 'anime': return all.filter(i => MV.SCENES[i].anime);
      case 'fx': return all.filter(i => MV.SCENES[i].fx);
      case 'op': case 'lights': case 'space': return all.filter(i => (MV.SCENES[i].tags || []).includes(V.pool));
      case 'vibe': {
        const vb = vibeDef();
        if (!vb || !vb.scenes) return MV.Media.hasAny ? all : fr;
        const l = MV.Media.hasAny ? vb.scenes : vb.scenes.filter(i => !needsPic(i));
        return l.length >= 4 ? l : vb.scenes;
      }
      case 'fav': return fav.size ? [...fav] : all;
      default: return MV.Media.hasAny ? all : all.filter(i => !needsPic(i));
    }
  }
  // ---------- what's next ----------
  // The next scene is always picked ahead of time, so the panel can show it, it can be swapped for
  // something else, and its shader is ready before it's needed.
  const autoOn = () => V.pace !== 'off' && !S.hold && !(DS.on && DS.chat);
  // your own number of beats or seconds, or (Auto) the vibe's
  function pace() {
    if (V.pace === 'beats') return { beats: Math.round(P.beatN.v), mine: true };
    if (V.pace === 'secs') return { secs: Math.round(P.secN.v), mine: true };
    return V.auto === 'beats' ? { beats: Math.round(P.autoN.v) } : { secs: Math.round(P.autoN.v) };
  }
  const beatSecs = () => 60 / (MV.Audio.out.bpm || 120);
  // Changes land on the "one", the first beat of a bar, whenever the music makes clear which beat that is.
  const beatLive = () => MV.Audio.out.steady && performance.now() - (S.lastBeatAt || 0) < 1500;
  const knowsBar = () => beatLive() && MV.Audio.out.barConf > .35;
  const onOne = () => !knowsBar() || MV.Audio.out.bar === 0;
  const toOne = n => (knowsBar() ? n + (4 - (MV.Audio.out.bar + n) % 4) % 4 : n);                    // beats until the first "one" that's at least n beats away
  const sinceBeat = () => (beatLive() ? Math.min(beatSecs(), (performance.now() - S.lastBeatAt) / 1000) : 0);
  // your own count (a multiple of 4) moves by at most two beats, once, to sit on the "one"; from then on it's exact
  const ownCount = pc => pc.mine && pc.beats % 4 === 0 && knowsBar() && MV.Audio.out.barConf > .5;
  function beatsLeft(pc) {
    const n = Math.max(1, pc.beats - S.beatCount);
    if (!ownCount(pc)) return n;
    const d = (MV.Audio.out.bar + n) % 4;                                                                // where in the bar it would land
    return d === 0 ? n : d === 1 && n > 1 ? n - 1 : n + 4 - d;
  }
  function countDone(pc) {
    const c = S.beatCount, one = MV.Audio.out.bar === 0;
    if (!pc.mine) return c >= pc.beats && onOne();
    if (!ownCount(pc)) return c >= pc.beats;
    return (one && c >= pc.beats - 1) || c >= pc.beats + 3;
  }
  function landing(sec) {                                                                             // seconds until a change that's due in `sec` really happens
    if (!beatLive()) return Math.max(0, sec);
    const b = beatSecs(), since = sinceBeat();
    return Math.max(0, toOne(Math.max(1, Math.ceil((sec + since) / b - .05))) * b - since);
  }
  const paceSecs = pc => (pc.beats ? pc.beats * beatSecs() : pc.secs);
  // Auto leaves room for each look to land. Your own number is followed exactly.
  const sceneGap = () => { if (pace().mine) return 0; const bpm = MV.Audio.out.bpm; return Math.max(S.pickedAt >= (S.lastSceneAt || 0) - 500 ? 25000 : 0, DS.on ? 15000 : 4500, bpm ? (DS.on ? 16 : 8) * 60000 / bpm : 6000); };
  // (a scene you picked yourself gets at least 25 s)
  // how close to a break (or the end of one) scenes stop changing
  const guardSecs = () => { const pc = pace(); return pc.mine ? Math.min(6, paceSecs(pc) * .5) : 6; };
  const PACE_NUMS = { beats: [4, 8, 16, 32, 64], secs: [5, 10, 20, 30, 60] };
  function paceUI() {
    const b = V.pace === 'beats', sBox = V.pace === 'secs', k = b ? 'beatN' : 'secN';
    q('#paceNums').hidden = !b && !sBox; q('#paceB').hidden = !b; q('#paceS').hidden = !sBox;
    if (b || sBox) q('#paceNums').innerHTML = PACE_NUMS[V.pace].map(n => `<button data-n="${n}" class="${Math.round(P[k].v) === n ? 'on' : ''}">${n}</button>`).join('');
    q('#paceHint').textContent = V.pace === 'off' ? 'Scenes only change when you do it.' : V.pace === 'auto' ? 'Each vibe has its own pace. Big drops can switch early.' : V.pace === 'beats' ? '4, 8, 16 and so on land on the first beat of a bar.' : '';
    deckUI(true);
  }
  const NX = { pin: -1, c: {} };   // pin: a scene you queued yourself; c: the pick for each part of the show
  const justSeen = i => (S.seen || []).includes(i);
  function pickNext(ph) {
    const list0 = scenePool(ph).filter(i => !R.failed(i));
    let list = list0.filter(i => i !== S.scene && i !== CHAT);
    if (!list.length) return -1;
    if (V.order !== 'tour' && list.length > 5) list = list.filter(i => !justSeen(i));       // not one you've only just had
    if (V.order === 'random') { const ready = list.filter(R.isReady); if (ready.length >= 3) list = ready; }   // right after starting, prefer what's already loaded
    if (V.order === 'tour') { const o = list0.filter(i => i !== CHAT); return o.find(i => i > S.scene) ?? o[0]; }
    if (V.order !== 'shuffle') return pick(list);
    const key = deckKey(ph), D = S.decks || (S.decks = {});
    if (!D[key] || !D[key].length || D[key].n !== list0.length) {
      const d = D[key] = list0.filter(i => i !== S.scene && i !== CHAT);
      for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
      d.n = list0.length;
    }
    const k = D[key].findIndex(i => list.includes(i));
    return k < 0 ? pick(list) : D[key].splice(k, 1)[0];
  }
  // each list of scenes has its own round, so a break or another vibe doesn't start the stream scenes over
  const deckKey = ph => (ph === 'dance' && streamAll() ? 'stream' : V.pool + ':' + ph + ':' + VB.name);
  // a scene that was lined up but never played goes to the back of the round instead of being skipped
  function giveBack(ph) {
    const c = NX.c[ph], d = (S.decks || {})[deckKey(ph)]; delete NX.c[ph];
    if (c && c.i >= 0 && c.i !== S.scene && d && d.length && !d.includes(c.i) && !off.has(c.i)) d.push(c.i);
  }
  function upNext(phase) {
    const ph = DS.on ? phase || DS.phase : '';
    if (NX.pin >= 0 && NX.pin !== S.scene) return NX.pin;            // queued by you: next, whatever kind of change it is
    const key = [V.pool, V.streamSet, V.order, ph === 'dance' && streamAll() ? '' : VB.name, MV.Media.hasAny, V.stageHide, fav.size, V.order === 'tour' ? S.scene : ''].join();
    const c = NX.c[ph];
    if (c && c.key === key && c.i !== S.scene) return c.i;
    giveBack(ph);
    const i = pickNext(ph);
    NX.c[ph] = { key, i };
    return i;
  }
  q('#paceNums').addEventListener('click', e => { const n = e.target.closest('[data-n]'); if (!n) return; const k = V.pace === 'beats' ? 'beatN' : 'secN'; P[k].v = P[k].t = +n.dataset.n; S.beatCount = 0; S.autoTimer = 0; syncSliders(true); paceUI(); saveSoon(); });
  ['beatN', 'secN'].forEach(k => sliderUI[k].inp.addEventListener('input', paceUI));
  function nextScene() {
    const i = upNext(DS.phase);
    if (i === NX.pin) NX.pin = -1; else delete NX.c[DS.on ? DS.phase : ''];
    return i;
  }
  function queueScene(i) { NX.pin = i; deckUI(true); toast('Up next: ' + MV.SCENES[i].name); }
  // "Something else": swap the upcoming scene without changing what's on
  function swapNext() {
    const pl = plan(performance.now()), ph = pl.kind === 'break' ? 'break' : pl.kind === 'back' ? 'dance' : DS.phase;
    const key = DS.on ? ph : '', old = pl.scene ?? upNext(ph);
    NX.pin = -1; giveBack(key);
    for (let n = 0; n < 8 && upNext(ph) === old; n++) giveBack(key);
    deckUI(true);
  }
  // roughly when the next change happens and what it is
  function plan(now) {
    if (S.hold) return { kind: 'hold', s: Infinity };
    if (DS.on && DS.chat) return { kind: 'chat', s: Infinity };
    let a = Infinity, b = Infinity;
    let beats = null;
    if (autoOn()) {
      const pc = pace();
      if (pc.mine && pc.beats) { beats = beatsLeft(pc); a = beats * beatSecs() - sinceBeat(); }
      else if (pc.mine) a = Math.max(0, pc.secs - S.autoTimer);
      else a = landing(Math.max(S.pending ? 0 : pc.beats ? (pc.beats - S.beatCount) * beatSecs() - sinceBeat() : pc.secs - S.autoTimer, (sceneGap() - (now - (S.lastSceneAt || 0))) / 1000));
    }
    if (DS.on && V.breaks !== 'off' && hasFootage()) b = landing(stageLen() - DS.t);
    if (b < a + guardSecs()) return { kind: DS.phase === 'dance' ? 'break' : 'back', s: b, when: stageLen() - DS.t < 12 && waitsForDrop() ? (DS.phase === 'dance' ? 'after the drop' : 'on the drop') : '', scene: upNext(DS.phase === 'dance' ? 'break' : 'dance') };
    return { kind: a < Infinity ? 'scene' : 'none', s: a, beats, scene: upNext(DS.phase) };
  }
  function setHold(on) { S.hold = !!on; S.pending = null; deckUI(true); }
  // Every automatic scene change (autopilot, drops, wild chaos) comes through here: it lands on a beat,
  // never in the middle of another transition, and not more often than every 8 beats.
  function autoScene(reason) {
    const now = performance.now();
    if (!autoOn()) { S.pending = null; return false; }
    const pc = pace();
    if (S.want >= 0) { S.pending = null; return false; }                                          // one is already on its way
    if (reason === 'drop' || reason === 'chaos') { if (pc.mine || now - (S.pickedAt || -1e9) < 20000) return false; }   // your count and your pick come first
    if (DS.on && V.breaks !== 'off' && hasFootage() && (DS.due || stageLen() - DS.t < guardSecs())) { S.pending = null; S.pendingAt = 0; return false; }   // about to switch anyway
    if ((SX.t < 1 && !pc.mine) || now - (S.lastSceneAt || 0) < sceneGap() - 40) { if (reason !== 'drop' && reason !== 'chaos') S.pending = reason; return false; }
    S.pending = null; S.pendingAt = 0;
    randomize(true);
    return true;
  }
  function randomize(quiet) {
    const nx = nextScene();
    if (nx >= 0) setScene(nx, true);
    const vb = vibeDef();
    for (const k in P) {
      const p = P[k];
      if (p.locked || p.mine || (p.look && !V.randLook)) continue;
      if (vb && vb.s.P && k in vb.s.P) {
        // stay close to the vibe's own look
        if (p.rand || p.randFn) { const span = (p.rand ? p.rand[1] - p.rand[0] : p.max - p.min) * .22; p.t = clamp(vb.s.P[k] + (Math.random() - .5) * span, p.min, p.max); if (p.step >= 1) p.t = Math.round(p.t); }
      }
      else if (vb && vb.scenes && p.rand) { const span = (p.rand[1] - p.rand[0]) * .3; p.t = clamp(p.d + (Math.random() - .5) * span, p.rand[0], p.rand[1]); }
      else if (vb && vb.scenes && p.randFn) continue;              // e.g. the kaleidoscope: the vibe decides
      else if (p.randFn) p.t = p.v = p.randFn();
      else if (p.rand) p.t = rand(p.rand[0], p.rand[1]);
    }
    if (V.randLook && MV.Media.hasAny && !HAND.has('cmode')) setSel('cmode', Math.random() < .7 ? 0 : pick([1, 2, 4]));
    if (V.randPal && !HAND.has('palMode')) {
      if (PAL.mode === 'preset') { const vb2 = vibeDef(), src = vb2 && vb2.pals ? vb2.pals : Object.keys(MV.Palette.NAMED); const names = src.filter(n => n !== PAL.name); if (names.length) usePreset(pick(names), true); }
      else if (PAL.mode === 'random') newPalette(true);
    }
    S.juliaPh = rand(0, 6.28);
    S.fn = Math.floor(Math.random() * 5);
    if (V.randMedia) MV.Media.randomItem();
    if (!quiet) toast('Randomized: ' + MV.SCENES[S.scene].name);
  }
  // Gentle drift: small nudges every 4th beat. On the beat: every beat. Wild: bigger nudges and the odd scene jump.
  function chaosNudge() {
    const c = P.chaos.v * powerK();
    if (c <= 0 || S.hold || (DS.on && DS.chat)) return;
    const mode = V.chaosMode;
    if (mode === 'gentle' && S.beatN % 4 !== 0) return;
    const amt = mode === 'gentle' ? .35 : mode === 'wild' ? 1.5 : 1;
    const keys = Object.keys(P).filter(k => P[k].rand && !P[k].locked && !P[k].mine && !(P[k].look && !V.randLook));
    for (let n = 0; n < (mode === 'wild' ? 3 : 2); n++) {
      const k = pick(keys), p = P[k];
      const span = p.rand[1] - p.rand[0];
      const vb = vibeDef(), home = vb && vb.s.P && k in vb.s.P ? vb.s.P[k] : null;
      let t = p.t + (Math.random() - .5) * span * c * .6 * amt;
      if (home !== null) t = home + clamp(t - home, -span * .2, span * .2);   // wander, but stay in the vibe
      p.t = clamp(t, p.min, p.max);
    }
    if (V.randPal && !HAND.has('palMode') && PAL.mode === 'random' && Math.random() < c * .06 * amt) newPalette(true);
    // the number of slices only changes by itself where a kaleidoscope belongs: in Kaleido rave, or in your own mix
    if (mode !== 'gentle' && vibeKal() !== 1 && !P.kal.locked && !P.kal.mine && Math.random() < c * .05 * amt) { sceneTransition(.6); P.kal.t = P.kal.v = vibeKal() > 1 ? pick([4, 6, 8, 10, 12]) : P.kal.randFn(); }
    if (S.scene === 11 && Math.random() < c * .1) { sceneTransition(.5); S.fn = Math.floor(Math.random() * 5); }
    if (mode === 'wild' && Math.random() < c * .035) autoScene('chaos');
  }

  // ---------- scene transitions ----------
  const SX = { t: 1, dur: 1.2, type: 0 };
  function sceneTransition(len, restart) {
    if (!R || V.sceneX === 'cut') return;
    let type, dur;
    const vb = vibeDef();
    const bpm = MV.Audio.out.bpm, beat = bpm ? 60 / bpm : 0;
    if (V.sceneX === 'auto') {
      const e = typeof energy === 'function' ? energy() : .5;
      // calm: things flow into each other; building: shift, sort and shatter; intense: glitch hits.
      // The vibe brings its own favorites, and lengths lock to the beat when there is one.
      const own = vb && vb.sx ? vb.sx.filter(t => !(V.comfort && t === 5)) : null;
      if (e > .85) { type = pick(own || (V.comfort ? [11, 9, 14, 7, 15] : [11, 9, 5, 14, 7, 15])); dur = beat ? beat : rand(.35, .6); }
      else if (e > .6) { type = pick(own || [9, 12, 14, 10, 13, 2, 16, 15]); dur = beat ? beat * 2 : rand(.8, 1.2); }
      else { type = pick(own || [10, 13, 6, 10, 3, 17]); dur = beat ? beat * 4 : rand(1.6, 2.6); }
      if (vb && vb.s.P && vb.s.P.sxTime) dur *= clamp(vb.s.P.sxTime / 1.2, .6, 1.6);
      dur = clamp(dur, .3, 3.5);
    } else if (V.sceneX === 'mix') { type = pick(V.comfort ? [9, 10, 11, 12, 13, 14, 15, 16, 17, 6, 2, 3] : [9, 10, 11, 12, 13, 14, 15, 16, 17, 6, 2, 3, 5]); dur = P.sxTime.v; }
    else { type = V.sceneX; dur = P.sxTime.v; }
    if (len) { type = V.sceneX === 'auto' || V.sceneX === 'mix' ? 0 : type; dur = Math.min(dur, len); }
    const pc = pace(); if (pc.mine && autoOn()) dur = Math.min(dur, paceSecs(pc) * .6);   // fits inside a short count
    if (SX.t < 1 && SX.t > .05 && !restart && !pc.mine) return;   // already mid-transition: keep it going rather than freezing a half-blend
    R.freeze();
    SX.t = 0; SX.dur = dur; SX.type = type;
  }

  MV.Audio.onBeat(() => {
    S.lastBeatAt = performance.now();
    const step = MV.Audio.out.step || 1;                             // more than 1 after a stall: count the beats it swallowed
    S.beatN += step; if (knowsBar()) S.beatN += (MV.Audio.out.bar - S.beatN % 4 + 4) % 4;   // S.beatN % 4 === 0 is the "one"
    chaosNudge();
    const one = onOne(), pc = pace();
    if (DS.due && one) stageSwitch();
    if (autoOn() && pc.beats && (S.beatCount += step, countDone(pc))) { S.beatCount = 0; autoScene('auto'); }
    else if (S.pending && one) autoScene(S.pending);
    if (MT.pending && !S.hold && !(DS.on && DS.chat) && S.beatN % 4 === 0 && SX.t >= 1) { const n = MT.pending; MT.pending = null; applyVibe(n, true, true); toast(`Vibe: ${n} (fits the music)`); }
    const lib = MV.Media.lib;
    if (V.advance === 'beats' && !MV.Media.live && lib.items.length > 1 && ++S.slideBeat >= P.slideBeats.v) { S.slideBeat = 0; MV.Media.next(); }
    if (V.advance === 'auto') autoEditBeat();
    strobeOnBeat();
    if (V.pace === 'beats') deckUI();                                // keep the beat countdown tight
    if (V.beatAct === 'jump') MV.Media.jumpRandom();
    else if (V.beatAct === 'stutter') MV.Media.stutter();
    const ar = canvas.width / canvas.height;
    rip.set([rand(-ar * .8, ar * .8), rand(-.8, .8), (performance.now() / 1000) % 3600], ripI * 3);
    ripI = (ripI + 1) % 6;
  });

  function autoUI() { syncSliders(true); }

  q('#qRand').addEventListener('click', () => randomize());
  q('#bPal2').addEventListener('click', () => { HAND.add('palMode'); newPalette(); });
  q('#bPalRand').addEventListener('click', () => { HAND.add('palMode'); if (PAL.mode !== 'random') setSel('palMode', 'random'); else newPalette(); });
  q('#qPal').addEventListener('click', () => { HAND.add('palMode'); newPalette(); });
  q('#qBlack').addEventListener('click', toggleBlackout);
  q('#bWipe').addEventListener('click', () => { R.clearTrails(); toast('Trails wiped'); });
  const toggleHold = () => { setHold(!S.hold); toast(S.hold ? 'Holding this scene' : 'Scenes are changing again'); };

  // ================= AUTO EDIT =================
  // Cuts between photos/videos following the music: slow dreamy fades when it's calm,
  // snappy cuts when it gets intense, and a hard flash cut when a drop hits.
  const AE = { since: 0, beats: 0 };
  const XT = Object.fromEntries(MV.Media.TRANSITIONS.map((n, i) => [n, i]));
  // 0..1: how hard the song is going right now (breakdowns low, builds rising, drops at the top)
  const energy = () => MV.Audio.sense.lift;
  MV.Audio.onSense(what => {
    if (what === 'drop') { S.hit = 1; if (DS.on && DS.phase === 'break' && !S.hold && !waitingForYou() && V.breaks !== 'off' && hasFootage() && DS.t > 6 && stageLen() - DS.t < 12) setMode('dance', true); else onDrop(); if (autoEditOn() && AE.since > 1.5) autoCut('drop'); }
    else if (what === 'song') { MT.listen = 0; MT.fresh = 8; MT.cand = null; MT.candT = 0; if (V.match && MT.since > 20) MT.since = 1e9; }
  });
  function autoCut(kind) {
    const e = energy();
    let types, time;
    if (kind === 'drop') { types = V.comfort ? ['Glitch slice', 'Bitshift'] : ['Glitch slice', 'Flash', 'Hard cut', 'Bitshift']; time = V.comfort ? .35 : .2; }
    else if (e > .85) { types = V.comfort ? ['Glitch slice', 'Bitshift', 'Pixel sort', 'Glitch blocks'] : ['Glitch slice', 'Bitshift', 'Hard cut', 'Flash', 'Glitch blocks']; time = rand(.2, .4); }
    else if (e > .6) { types = ['Bitshift', 'Morph', 'Pixel sort', 'Chroma warp', 'Zoom through', 'Pixel morph']; time = rand(.5, .9); }
    else { types = ['Morph', 'Chroma warp', 'Liquid', 'Luma burn']; time = rand(1.4, 2.4); }
    const vbm = vibeDef();
    if (vbm && vbm.mx && kind !== 'drop' && Math.random() < .7) types = vbm.mx.filter(t => !(V.comfort && t === 'Flash')).concat(types.slice(0, 1));
    if (V.xType >= 0 && kind !== 'drop') types = [MV.Media.TRANSITIONS[V.xType]];
    MV.Media.opts.xType = XT[pick(types)];
    MV.Media.opts.xTime = time;
    AE.since = 0; AE.beats = 0;
    MV.Media.next();
    MV.Media.opts.xType = V.xType;
  }
  function autoEditOn() { return V.advance === 'auto' && !MV.Media.live && MV.Media.lib.items.length > 1; }
  function autoEditTick(dt, A) {
    AE.since += dt;
    const e = energy();
    if (!autoEditOn()) return;
    const maxS = e > .8 ? 5 : e > .6 ? 8 : 12;
    if (AE.since > maxS) autoCut();
  }
  function autoEditBeat() {
    if (!autoEditOn()) return;
    AE.beats++;
    const e = energy();
    const need = e > .88 ? 4 : e > .68 ? 8 : e > .45 ? 16 : 32;
    if (AE.beats >= need && AE.since > .45) autoCut();
  }
  function showHint() {
    const h = q('#showHint');
    if (!h) return;
    h.textContent = {
      auto: 'Long fades when it\'s calm, quick cuts when it\'s intense.',
      timer: 'Moves on after the number of seconds below.',
      beats: 'Moves on after the number of beats below.',
      videoEnd: 'Clips play to the end. Photos use the seconds below.',
      manual: 'Use the arrows or the , and . keys.',
    }[V.advance] || '';
  }

  // ================= PALETTE UI =================
  function palUI() {
    const grid = q('#palGrid');
    if (!grid) return;
    if (!grid.children.length) {
      grid.innerHTML = Object.keys(MV.Palette.NAMED).map(n =>
        `<button class="swatch" data-pal="${esc(n)}" title="${esc(n)}"><i style="background:${MV.Palette.css(MV.Palette.named(n))}"></i><span>${esc(n)}</span></button>`).join('');
      grid.addEventListener('click', e => { const b = e.target.closest('[data-pal]'); if (b) { HAND.add('palMode'); usePreset(b.dataset.pal); } });
    }
    grid.querySelectorAll('.swatch').forEach(b => b.classList.toggle('on', PAL.mode === 'preset' && b.dataset.pal === PAL.name));
    const st = q('#palStatus');
    if (st) st.textContent =
      PAL.mode === 'image' ? (PAL.imgOk ? 'Colors follow your picture.' : `Nothing on screen yet, so it's using ${PAL.name}.`)
      : PAL.mode === 'random' ? 'Made-up colors that go together.' : '';
    q('#bPal2').firstChild.textContent = PAL.mode === 'image' && PAL.imgOk ? 'Remix colors ' : PAL.mode === 'preset' ? 'Next palette ' : 'New colors ';
  }

  // ================= QUICK VIBES =================
  // Each vibe is a full identity: its own scenes, palettes, transitions, look and pace.
  // Randomness and chaos stay inside that look. `fit` says what music it suits
  // (energy 0..1, tempo, brightness 0 = bassy/dark .. 1 = bright/airy), used by "Match the music".
  // `grp` sorts them from calm to wild in the panel; `dance`: the vibe's own scenes while you're streaming (Scenes while you're on).
  const VIBES = {
    'Stream': { grp: 'Stream', d: 'Every scene where your dancing stays easy to see', scenes: null, pals: ['Neon', 'Signal', 'Cobalt', 'Violet hour', 'Sunset', 'Berry', 'Infrared', 'Midnight', 'Sakura', 'Synthwave'], sx: [10, 11, 9, 13, 12, 6, 16], mx: ['Morph', 'Glitch slice', 'Chroma warp', 'Bitshift'], beats: 16, match: false,
      s: { P: { smooth: .6, sxTime: 1.2, speed: 1, chaos: .35, fb: .75, crisp: .55, glow: .48, chroma: .34, flash: .2, mFlash: .15, warp: .3, colorSpeed: .14, tint: .3, punch: .58, vib: .5, grain: .08, kal: 1, autoN: 24, limit: .78 }, V: { chaosMode: 'beat', auto: 'timer', mirror: 0, order: 'shuffle', pool: 'stream' } } },
    'Chill': { grp: 'Calm', dance: [54, 45, 13, 21, 43], d: 'Slow ocean drift, long soft trails', scenes: [5, 37, 35, 39, 0, 13, 4], pals: ['Ocean', 'Aurora', 'Midnight'], sx: [10, 6, 1, 0], mx: ['Morph', 'Liquid', 'Crossfade'], beats: 8, fit: { e: 0.25, bpm: 78, b: 0.4 },
      s: { P: { smooth: .85, sxTime: 3, speed: .55, chaos: .12, fb: .88, crisp: .55, glow: .3, chroma: .05, flash: .05, mFlash: .05, warp: .55, colorSpeed: .06, punch: .3, vib: .45, grain: .05, kal: 1, autoN: 24, limit: .7 }, V: { chaosMode: 'gentle', auto: 'timer', mirror: 0 } } },
    'Dreamy': { grp: 'Calm', dance: [54, 22, 21, 43], d: 'Soft haze, film light and petals', scenes: [28, 21, 0, 37, 39, 26, 8], pals: ['Haze', 'Sakura', 'Violet hour'], sx: [1, 13, 10, 2], mx: ['Dissolve', 'Chroma warp', 'Morph'], beats: 8, fit: { e: 0.4, bpm: 100, b: 0.7 },
      s: { P: { smooth: .85, sxTime: 2.6, speed: .6, chaos: .15, fb: .9, fbZoom: 1.006, crisp: .35, glow: .5, chroma: .12, flash: .06, grain: .12, warp: .8, colorSpeed: .07, tint: .35, punch: .4, vib: .5, kal: 1, autoN: 20 }, V: { chaosMode: 'gentle', auto: 'timer', mirror: 0 } } },
    'Deep space': { grp: 'Calm', dance: [43, 54, 48, 53], d: 'Hyperspace, nebulas and fractal dives', scenes: [34, 4, 1, 35, 3, 7, 40], pals: ['Midnight', 'Ice', 'Aurora'], sx: [2, 8, 10, 13], mx: ['Zoom through', 'Iris', 'Morph'], beats: 16, fit: { e: 0.62, bpm: 118, b: 0.2 },
      s: { P: { smooth: .7, sxTime: 2.2, speed: .9, chaos: .3, fb: .75, crisp: .55, glow: .35, chroma: .14, flash: .1, warp: .4, colorSpeed: .08, punch: .5, vib: .35, kal: 1, autoN: 16, limit: .72 }, V: { chaosMode: 'gentle', auto: 'beats', mirror: 0 } } },
    'Retro VHS': { grp: 'Groovy', dance: [15, 14, 52, 43, 44], d: 'Tape wobble, film burns, old video synths', scenes: [15, 28, 27, 14, 25, 3, 2, 36], pals: ['Sunset', 'Synthwave', 'Violet hour'], sx: [9, 11, 4, 17], mx: ['Bitshift', 'Glitch slice', 'Wipe', 'Push'], beats: 16, fit: { e: 0.75, bpm: 92, b: 0.35 },
      s: { P: { smooth: .5, sxTime: 1, speed: .8, chaos: .3, fb: .55, crisp: .6, glow: .3, chroma: .7, flash: .12, grain: .45, vign: .65, warp: .3, punch: .5, vib: .3, kal: 1, autoN: 16, mSat: .82, mContrast: 1.12, tint: .45 }, V: { chaosMode: 'beat', auto: 'beats', mirror: 0 } } },
    'Neon city': { grp: 'Groovy', dance: [49, 48, 44, 52, 45], d: 'Night streets: neon outlines, code rain, lens flares', scenes: [12, 18, 29, 27, 25, 33, 22], pals: ['Neon', 'Midnight', 'Berry'], sx: [11, 13, 2, 10], mx: ['Glitch slice', 'Chroma warp', 'Zoom through'], beats: 16, fit: { e: .74, bpm: 107, b: .45 },
      s: { P: { smooth: .55, sxTime: 1.1, speed: .95, chaos: .3, fb: .7, crisp: .65, glow: .5, chroma: .18, flash: .15, warp: .25, colorSpeed: .1, punch: .65, vib: .5, tint: .3, mContrast: 1.12, vign: .5, kal: 1, autoN: 16, limit: .74 }, V: { chaosMode: 'beat', auto: 'beats', mirror: 0 } } },
    'Disco': { grp: 'Groovy', dance: [45, 22, 55, 52, 43], d: 'Gold light, film glow and mirrors', scenes: [28, 22, 30, 5, 14, 8, 39], pals: ['Gold', 'Violet hour', 'Berry'], sx: [8, 16, 1, 15], mx: ['Iris', 'Zoom through', 'Dissolve'], beats: 16, fit: { e: .8, bpm: 116, b: .55 },
      s: { P: { smooth: .5, sxTime: 1.2, speed: 1.05, chaos: .35, fb: .62, crisp: .55, glow: .55, chroma: .08, flash: .2, mFlash: .2, warp: .3, colorSpeed: .16, punch: .5, vib: .5, tint: .2, mSat: 1.12, kal: 1, autoN: 16, limit: .76 }, V: { chaosMode: 'beat', auto: 'beats', mirror: 0 } } },
    'Party': { grp: 'Groovy', dance: [44, 46, 51, 53, 48, 52, 49], d: 'Hard cuts, time effects, film burns', scenes: [38, 2, 28, 27, 36, 32, 14, 29], pals: ['Infrared', 'Signal', 'Acid'], sx: [9, 15, 14, 11, 2], mx: ['Bitshift', 'Zoom through', 'Glitch slice', 'Flash'], beats: 8, fit: { e: 0.88, bpm: 126, b: 0.35 },
      s: { P: { smooth: .35, sxTime: .8, speed: 1.25, chaos: .55, fb: .78, crisp: .6, glow: .4, chroma: .24, flash: .3, mFlash: .25, warp: .4, colorSpeed: .2, punch: .6, vib: .4, kal: 1, autoN: 8, limit: .82 }, V: { chaosMode: 'wild', auto: 'beats', mirror: 0 } } },
    'Kaleido rave': { grp: 'Wild', dance: [55, 48, 51, 53, 50], d: 'Mirrored mandalas folding on every beat', scenes: [8, 11, 30, 16, 4, 0, 26, 2], pals: ['Infrared', 'Neon', 'Acid'], sx: [16, 3, 14, 15], mx: ['Zoom through', 'Chroma warp', 'Glitch blocks'], beats: 8, fit: { e: 0.92, bpm: 138, b: 0.45 },
      s: { P: { smooth: .35, sxTime: .8, speed: 1.2, chaos: .7, kal: 8, fb: .9, fbRot: .02, crisp: .5, glow: .55, chroma: .2, flash: .4, mFlash: .4, warp: .5, colorSpeed: .25, punch: .55, autoN: 8 }, V: { chaosMode: 'beat', auto: 'beats', mirror: 3 } } },
    'Glitchy': { grp: 'Wild', dance: [44, 51, 49, 15, 46], d: 'Datamosh, slit scan, RGB split', scenes: [6, 17, 15, 18, 12, 10, 36, 29], pals: ['Acid', 'Cobalt', 'Neon'], sx: [11, 9, 12, 7], mx: ['Glitch slice', 'Bitshift', 'Pixel sort', 'Glitch blocks', 'Hard cut'], beats: 4, fit: { e: 0.88, bpm: 147, b: 0.75 },
      s: { P: { smooth: .15, sxTime: .4, speed: 1.1, chaos: .7, chroma: 1.1, fb: .7, crisp: .7, glow: .3, flash: .35, mediaDisp: .4, warp: .3, punch: .6, kal: 1, autoN: 6 }, V: { chaosMode: 'wild', auto: 'beats', beatAct: 'stutter', mirror: 0 } } },
    'Anime OP': { grp: 'Groovy', dance: [50, 19, 46, 22, 53], d: 'Flat color shapes, lenses and manga panels', scenes: [23, 19, 31, 30, 32, 22, 20, 28], pals: ['Sakura', 'Shonen', 'Neon'], sx: [13, 9, 2, 15], mx: ['Chroma warp', 'Bitshift', 'Zoom through', 'Flash'], beats: 8, fit: { e: 0.82, bpm: 160, b: 0.7 },
      s: { P: { smooth: .45, sxTime: .9, speed: 1.1, fb: .65, crisp: .5, glow: .35, chroma: .36, flash: .2, tint: .15, kb: .6, chaos: .4, mediaLayer: 0, limit: .7, punch: .45, kal: 1, autoN: 8 }, V: { chaosMode: 'beat', auto: 'beats', mirror: 0 } } },
    'Anime': { grp: 'Groovy', dance: [19,21,22,50,54], d: 'Cel shading, cherry blossom, lens flares', scenes: [19, 21, 22, 23, 28, 26], pals: ['Sakura', 'Haze', 'Tropical'], sx: [1, 6, 13, 10], mx: ['Dissolve', 'Liquid', 'Chroma warp'], beats: 16, fit: { e: 0.68, bpm: 120, b: 0.75 },
      s: { P: { smooth: .6, sxTime: 1.6, tint: .3, glow: .5, fb: .55, crisp: .5, chroma: .1, flash: .15, kb: .7, mediaLayer: 0, speed: .9, chaos: .3, punch: .4, kal: 1, autoN: 12 }, V: { chaosMode: 'gentle', auto: 'beats', cmode: 0, mirror: 0 } } },
    'Shonen hype': { grp: 'Wild', dance: [50, 53, 19, 43, 48], d: 'Speed, bold color, shattering cuts', scenes: [20, 23, 19, 32, 17, 27], pals: ['Shonen', 'Signal', 'Neon'], sx: [14, 11, 15, 2], mx: ['Flash', 'Glitch slice', 'Hard cut', 'Zoom through'], beats: 8, fit: { e: 0.94, bpm: 174, b: 0.45 },
      s: { P: { smooth: .25, sxTime: .5, tint: .2, glow: .4, fb: .5, crisp: .65, chroma: .32, flash: .5, mFlash: .4, chaos: .7, speed: 1.3, punch: .65, mediaLayer: 0, kal: 1, autoN: 8 }, V: { chaosMode: 'wild', auto: 'beats', mirror: 0 } } },
    'Photo slideshow': { grp: 'Special', d: 'Your photos up front, colors match them', scenes: [42, 13, 21, 41, 22, 14], pals: null, match: false,
      s: { scene: 42, P: { autoN: 45, mediaLayer: 0, fb: .4, kb: .9, chaos: .1, glow: .4, chroma: .12, tint: .1, flash: .05, vib: .45, punch: .3, vign: .2, warp: .2 }, V: { auto: 'timer', advance: 'auto', palMode: 'image', blend: 3, cmode: 0, fit: 0, mirror: 0 } } },
    'B&W strobe rave': { grp: 'Special', dance: [53, 46, 50, 51, 49], d: 'Photocopies, frozen poses, strobes on the beat', scenes: [38, 3, 27, 2, 40, 12, 30], pals: ['Moonlight'], sx: [9, 11, 7], mx: ['Hard cut', 'Glitch slice'], beats: 8, match: false,
      s: { P: { smooth: .3, sxTime: .35, monoHard: .75, strobeAmt: .85, fb: .8, glow: .5, chroma: 0, chaos: .6, punch: .6, flash: .2, speed: 1.2, autoN: 8 }, V: { mono: true, strobe: 'beat', strobeKind: 0, auto: 'beats', mirror: 0 } } },
    'Scene tour': { grp: 'Special', d: 'Plays every scene in turn', scenes: null, pals: null, match: false,
      s: { scene: 0, P: { autoN: 20, smooth: .6, sxTime: 1.6, chaos: .3 }, V: { auto: 'timer', order: 'tour', pool: 'all', sceneX: 'mix', chaosMode: 'gentle' } } },
  };
  const VB = { name: null };   // the vibe that's on (its look anchors randomness)
  const vibeDef = () => VB.name && VIBES[VB.name];
  const vibeKal = () => (VB.name && VIBES[VB.name] ? VIBES[VB.name].s.P.kal || 1 : 0);   // 0 = no vibe is on
  function applyVibe(name, quiet, keepMatch) {
    const vb = VIBES[name], v = vb.s, start = name === 'Stream' && !DS.on;
    VB.name = name;
    if (name === 'Stream' && !quiet) toast(`Stream: ${DANCE.filter(i => !off.has(i)).length} scenes, you in view the whole time. Press X when you want a break.`, 5000);
    if (name === 'Stream') setSel('breaks', 'off');                       // it stays on you; breaks are when you press
    if (start) setSel('stage', true);
    else if (name === 'Stream' && !DS.chat) Object.assign(DS, { phase: 'dance', t: 0, len: 0, due: false });
    if (!keepMatch && V.match) setSel('match', false);
    const st = Object.assign({ app: 'muvis', instant: false }, v, {
      V: Object.assign({ mono: false, strobe: 'off', sceneX: 'auto', chaosMode: 'beat', order: DS.on ? 'shuffle' : 'random', beatAct: 'none', advance: 'auto' }, { pool: vb.scenes ? 'vibe' : 'auto' }, vb.pals ? { palMode: 'preset' } : {}, v.V),
      P: Object.assign({ kal: 1, crisp: .4, limit: .7, smooth: .5, fbZoom: 1.012, fbRot: .004, mediaDisp: 0, vign: .35, grain: .1, tint: .25, warp: .5, mSat: 1, mContrast: 1, mBright: 0, hue: 0, poster: 0 }, v.P),
    });
    if (!keepMatch) {   // you picked a vibe: start clean (but the order you chose is yours)
      const ord = HAND.has('order') && !(v.V && v.V.order);
      HAND.clear(); if (ord) { HAND.add('order'); delete st.V.order; }
      for (const k in P) P[k].mine = false;
    }
    for (const k in st.P) if (P[k] && (P[k].locked || P[k].mine)) delete st.P[k];
    HAND.forEach(k => { if (!(v.V && k === 'order' && v.V.order)) delete st.V[k]; });
    if (vb.pals && !HAND.has('palMode')) st.palName = pick(vb.pals);
    if (start || keepMatch || S.hold || (DS.on && (DS.chat || (streamAll() && DS.phase === 'dance' && DANCE.includes(S.scene))))) delete st.scene;       // the look changes now, the scene at its usual moment
    else if (DS.on) st.scene = nextScene();
    else if (vb.scenes && typeof v.scene !== 'number') st.scene = pick(onOnly(vb.scenes.filter(i => i !== S.scene)));
    if (off.has(st.scene)) st.scene = pick(scenePool());
    applyState(st);
    qa('#vibes .vibe').forEach(b => b.classList.toggle('on', b.dataset.vibe === name));
    primeScenes();
    markLook(null);
    stageUI();
    if (!quiet && name !== 'Stream') toast('Vibe: ' + name);
    saveSoon();
  }
  const VIBE_SHOT = { 'Stream': 49, 'Neon city': 12, 'Disco': 22, 'Chill': 35, 'Dreamy': 28, 'Deep space': 34, 'Retro VHS': 15, 'Party': 38, 'Kaleido rave': 8, 'Glitchy': 17, 'Anime OP': 50, 'Anime': 21, 'Shonen hype': 20, 'Photo slideshow': 42, 'B&W strobe rave': 53, 'Scene tour': 10 };
const vibeHtml = n => `<button class="vibe" data-vibe="${esc(n)}" title="${esc(VIBES[n].d)}"><span class="crop">${shotHtml(VIBE_SHOT[n] || 0)}</span><em${VIBES[n].pals ? ` style="background:${MV.Palette.css(MV.Palette.named(VIBES[n].pals[0]))}"` : ''}></em><b${n.length > 14 ? ' class="long"' : ''}>${esc(n)}${n === 'Stream' ? `<small>${VIBES[n].d}</small>` : ''}</b></button>`;
  q('#vibes').innerHTML = ['Stream', 'Calm', 'Groovy', 'Wild', 'Special'].map(g => `<div class="vg" data-g="${g}"><h4>${g}</h4><div class="vibes">${Object.keys(VIBES).filter(n => VIBES[n].grp === g).map(vibeHtml).join('')}</div></div>`).join('');
  q('#vibes').addEventListener('click', e => { const b = e.target.closest('[data-vibe]'); if (b) applyVibe(b.dataset.vibe); });

  // ================= SIMPLE / ALL SETTINGS =================
  // Each card shows its main settings; "More options" opens the rest of that card.
  function setSimple(on) {
    panel.classList.toggle('simple', on);
    q('#s-all').checked = !on;
  }
  q('#s-all').addEventListener('change', e => { setSimple(!e.target.checked); saveSoon(); });
  setSimple(true);

  // ================= STROBE (with flash safety limit) =================
  const ST = { last: -1e9, value: 0, hold: false, warned: false };
  function strobeWarn(v) {
    if (v !== 'off' && !ST.warned) {
      ST.warned = true;
      toast('Strobe on. Flashing light can trigger seizures in people with photosensitive epilepsy. Let your audience know, and keep the safety limit on.', 7000);
    }
  }
  function strobeFire(now) {
    if (V.strobeSafe && now - ST.last < 334) return;   // never more than 3 flashes a second
    ST.last = now;
  }
  function strobeOnBeat() {
    const now = performance.now();
    const m = V.strobe;
    if (m === 'beat') strobeFire(now);
    else if (m === '2' && S.beatN % 2 === 0) strobeFire(now);
    else if (m === 'bar' && S.beatN % 4 === 0) strobeFire(now);
    else if (m === '8th') { strobeFire(now); const bpm = (V.beatSrc === 'tap' && TAP.bpm) || MV.Audio.out.bpm || 120; setTimeout(() => strobeFire(performance.now()), 30000 / bpm); }
  }
  function strobeTick(now) {
    const active = V.strobe !== 'off' || ST.hold;
    if (ST.hold || V.strobe === 'free') { const hz = ST.hold ? 12 : P.strobeHz.v; if (now - ST.last >= 1000 / hz) strobeFire(now); }
    const t = (now - ST.last) / 1000;
    const env = t < .04 ? 1 : Math.exp(-(t - .04) / .035);
    const amt = P.strobeAmt.v;
    if (V.strobeKind === 2) ST.value = active ? 1 - (1 - env) * amt : 1;   // gate: dark between flashes
    else ST.value = active ? env * amt : 0;
  }
  function toggleBlackout() {
    S.blackT = !S.blackT;
    q('#qBlack').classList.toggle('on', S.blackT);
    q('#qBlackT').textContent = S.blackT ? 'Bring it back' : 'Blackout';
  }
  q('#bStrobeHold').addEventListener('pointerdown', () => (ST.hold = true));
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => q('#bStrobeHold').addEventListener(ev, () => (ST.hold = false)));

  // ================= TAP TEMPO =================
  const TAP = { times: [], bpm: 0 };
  function tap() {
    const now = performance.now();
    if (TAP.times.length && now - TAP.times[TAP.times.length - 1] > 2000) TAP.times = [];
    TAP.times.push(now);
    if (TAP.times.length > 8) TAP.times.shift();
    if (TAP.times.length >= 2) TAP.bpm = 60000 / ((TAP.times[TAP.times.length - 1] - TAP.times[0]) / (TAP.times.length - 1));
    S.beatPh = 0;
    if (V.beatSrc !== 'tap' && TAP.times.length >= 4) { setSel('beatSrc', 'tap'); toast('Beat locked to your taps. Switch "Beat comes from" back to The music to undo.', 4000); }
    if (V.beatSrc === 'tap' && TAP.bpm) MV.Audio.forceBeat(TAP.bpm);
    tapUI();
    const b = q('#bTap'); b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 120);
  }
  function tapUI() {
    const el = q('#tapBpm');
    if (el) el.textContent = TAP.bpm ? `${Math.round(TAP.bpm)} BPM${V.beatSrc === 'tap' ? ' · locked' : ''}` : 'Tap along to the beat';
  }
  q('#bTap').addEventListener('pointerdown', e => { e.preventDefault(); tap(); });

  // ================= OVERLAY (event name / tagline / logo) =================
  const OV = { title: '', tag: '', logo: null, logoImg: null, anchor: [.5, .5], dirty: true, empty: true, alpha: 0, vis: 0, burstUntil: 0, key: '', tok: 0 };
  const ovCanvas = document.createElement('canvas');
  function ovDirty() { OV.dirty = true; }
  function onDrop() {
    const now = performance.now();
    OV.burstUntil = now + 5000;
    // a big drop moves the show on: new scene, transitioned to the music
    if (autoOn() && now - (S.lastDropScene || 0) > 20000 && autoScene('drop')) S.lastDropScene = now;
  }
  function setOverlayContent(o) {
    if (typeof o.title === 'string') { OV.title = o.title; q('#ovTitle').value = o.title; }
    if (typeof o.tag === 'string') { OV.tag = o.tag; q('#ovTag').value = o.tag; }
    if (o.logo !== undefined) setLogo(o.logo);
    ovDirty();
  }
  function setLogo(dataUrl) {
    OV.logo = dataUrl || null;
    OV.logoImg = null;
    q('#logoPrev').hidden = !OV.logo;
    q('#bLogoClear').hidden = !OV.logo;
    if (!OV.logo) { ovDirty(); return; }
    q('#logoPrev').src = OV.logo;
    const img = new Image();
    img.onload = () => { OV.logoImg = img; ovDirty(); };
    img.src = OV.logo;
  }
  q('#ovTitle').addEventListener('input', e => { OV.title = e.target.value; ovDirty(); saveSoon(); });
  q('#ovTag').addEventListener('input', e => { OV.tag = e.target.value; ovDirty(); saveSoon(); });
  q('#bLogo').addEventListener('click', () => q('#fLogo').click());
  q('#bLogoClear').addEventListener('click', () => { setLogo(null); saveSoon(); });
  q('#fLogo').addEventListener('change', e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    const img = new Image();
    img.onload = () => {
      // keep it small enough to save with your settings
      const k = Math.min(1, 640 / Math.max(img.naturalWidth || 640, img.naturalHeight || 640));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round((img.naturalWidth || 640) * k)); c.height = Math.max(1, Math.round((img.naturalHeight || 640) * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      setLogo(c.toDataURL('image/png'));
      URL.revokeObjectURL(img.src);
      saveSoon();
      toast('Logo added');
    };
    img.onerror = () => toast('That logo couldn\'t be read. Try a PNG, JPG or SVG.');
    img.src = URL.createObjectURL(f);
  });

  async function drawOverlay() {
    const tok = ++OV.tok;
    const W = Math.min(1920, canvas.width), H = Math.max(2, Math.round(W * canvas.height / canvas.width));
    const title = V.ovCaps ? OV.title.toUpperCase() : OV.title;
    const tag = V.ovCaps ? OV.tag.toUpperCase() : OV.tag;
    const logo = OV.logoImg;
    if (!title.trim() && !tag.trim() && !logo) { OV.empty = true; return; }
    const fam = `"${V.ovFont}", Inter, system-ui, sans-serif`;
    try { await Promise.race([document.fonts.load(`700 48px "${V.ovFont}"`), new Promise(r => setTimeout(r, 1500))]); } catch (e) {}
    if (tok !== OV.tok) return;
    ovCanvas.width = W; ovCanvas.height = H;
    const x = ovCanvas.getContext('2d');
    x.clearRect(0, 0, W, H);
    const corner = /^(bl|br|tl|tr)$/.test(V.ovPos);
    const sz = P.ovSize.v * (corner ? .55 : 1);
    const tS = H * .1 * sz, gS = tS * .34, gap = tS * .28;
    const spacing = (el, em) => { if ('letterSpacing' in x) x.letterSpacing = em; };
    x.font = `700 ${tS}px ${fam}`; spacing(x, '0.03em');
    const tw = title ? x.measureText(title).width : 0;
    x.font = `600 ${gS}px ${fam}`; spacing(x, '0.22em');
    const gw = tag ? x.measureText(tag).width : 0;
    const lh = logo ? (title || tag ? tS * 1.6 : tS * 2.6) : 0;
    const lw = logo ? lh * (logo.naturalWidth || 1) / (logo.naturalHeight || 1) : 0;
    const bw = Math.max(tw, gw, lw);
    const bh = (logo ? lh : 0) + (logo && (title || tag) ? gap : 0) + (title ? tS : 0) + (tag ? (title ? gap * .6 : 0) + gS : 0);
    const m = H * .06;
    const pos = V.ovPos;
    const cx = pos === 'bl' || pos === 'tl' ? m + bw / 2 : pos === 'br' || pos === 'tr' ? W - m - bw / 2 : W / 2;
    const cy = pos === 'top' || pos === 'tl' || pos === 'tr' ? m + bh / 2 : pos === 'bottom' || pos === 'bl' || pos === 'br' ? H - m - bh / 2 : H / 2;
    const align = pos === 'bl' || pos === 'tl' ? 'left' : pos === 'br' || pos === 'tr' ? 'right' : 'center';
    const ax = align === 'left' ? cx - bw / 2 : align === 'right' ? cx + bw / 2 : cx;
    let y = cy - bh / 2;
    x.textAlign = align; x.textBaseline = 'top';
    x.fillStyle = '#fff'; x.strokeStyle = '#fff';
    if (logo) {
      const lx = align === 'left' ? ax : align === 'right' ? ax - lw : ax - lw / 2;
      x.drawImage(logo, lx, y, lw, lh);
      y += lh + (title || tag ? gap : 0);
    }
    const put = (txt, size, weight, em) => {
      x.font = `${weight} ${size}px ${fam}`; spacing(x, em);
      if (V.ovStyle === 2) { x.lineWidth = Math.max(2, size * .035); x.strokeText(txt, ax, y); }
      else x.fillText(txt, ax, y);
    };
    if (title) { put(title, tS, 700, '0.03em'); y += tS + (tag ? gap * .6 : 0); }
    if (tag) { x.globalAlpha = .88; put(tag, gS, 600, '0.22em'); x.globalAlpha = 1; }
    OV.anchor = [cx / W, 1 - cy / H];
    OV.empty = false;
    R.setOverlay(ovCanvas);
  }
  function overlayTick(now, dt) {
    const key = canvas.width + 'x' + canvas.height + ':' + P.ovSize.v.toFixed(3);
    if (OV.dirty || key !== OV.key) { OV.dirty = false; OV.key = key; drawOverlay(); }
    let target = 1;
    if (V.ovShow === 'off' || OV.empty) target = 0;
    else if (V.ovShow === 'every') target = ((now / 1000) % P.ovEvery.v) < 6 ? 1 : 0;
    else if (V.ovShow === 'drops') target = now < OV.burstUntil ? 1 : 0;
    OV.vis += (target - OV.vis) * Math.min(1, dt * 3);
    OV.alpha = OV.vis * P.ovAlpha.v;
  }

  // ================= DESKTOP APP =================
  const DESK = window.muvisDesktop || null;
  function desk(what, v) { if (window.muvisDesktop && window.muvisDesktop[what]) window.muvisDesktop[what](v); }
  function showSourcePicker(req, reply) {
    if (RL.auto) {   // reconnecting: quietly take the same window again, if it's open
      const again = req.list.find(s => s.name === RL.name) || req.list.find(s => /^VRChat/i.test(RL.name) && /^VRChat/i.test(s.name));
      return reply(again ? { id: again.id, audio: false } : null);
    }
    const doc = panel.ownerDocument;
    const wrap = doc.createElement('div');
    wrap.className = 'picker';
    const audioOpt = req.audio && req.platform === 'win32'
      ? '<label class="tog"><span>Include system audio (everything you hear)</span><input type="checkbox" id="pkAudio" checked><span class="sw"></span></label>' : '';
    wrap.innerHTML = `<div class="card pick"><h3>Pick a screen or window</h3>${audioOpt}
      <div class="pkgrid">${req.list.map(s => `<button class="pk" data-id="${esc(s.id)}">${s.thumb ? `<img src="${s.thumb}" alt="">` : '<i></i>'}<span>${esc(s.name)}</span></button>`).join('')}</div>
      <div class="row"><button class="btn ghost grow" data-cancel>Cancel</button></div></div>`;
    doc.body.appendChild(wrap);
    const done = choice => { wrap.remove(); reply(choice); };
    wrap.addEventListener('click', e => {
      const b = e.target.closest('.pk');
      if (b && !RL.forAudio) RL.name = (req.list.find(s => s.id === b.dataset.id) || {}).name || '';
      if (b) done({ id: b.dataset.id, audio: !!(wrap.querySelector('#pkAudio') || {}).checked });
      else if (e.target.closest('[data-cancel]') || e.target === wrap) done(null);
    });
  }
  if (DESK) {
    document.body.classList.add('desktop');
    DESK.onPickSource(showSourcePicker);
    if (DESK.platform === 'win32') {
      q('#bTabAudio').textContent = 'System audio';
      q('#bTabAudio').title = 'Everything your computer plays (no virtual cable needed)';
      const it = $('#intro [data-go="tab"]'); if (it) it.textContent = 'Use system audio';
    }
  }

  // ================= FIND A SETTING / RESET BUTTONS =================
  const sInp = q('#setSearch');
  function runSearch() {
    const t = sInp.value.trim().toLowerCase();
    panel.classList.toggle('searching', !!t);
    if (TAB.all !== !!t) { TAB.all = !!t; if (t) syncSliders(true); }
    let shown = 0;
    qa('.pane .card').forEach(card => {
      if (card.tagName === 'DETAILS') { if (t && card.dataset.was === undefined) card.dataset.was = card.open ? 1 : 0; if (t) card.open = true; else if (card.dataset.was !== undefined) { card.open = card.dataset.was === '1'; delete card.dataset.was; } }
      if (!t) { card.classList.remove('nomatch'); card.querySelectorAll('.nomatch').forEach(e => e.classList.remove('nomatch')); return; }
      const title = (card.querySelector('h3') || { textContent: '' }).textContent.toLowerCase();
      const titleHit = title.includes(t);
      let any = titleHit;
      card.querySelectorAll('.sl, [data-sel], .vibe, .scene').forEach(it => {
        const hit = titleHit || it.textContent.toLowerCase().includes(t);
        it.classList.toggle('nomatch', !hit);
        any = any || hit;
      });
      if (!any) any = card.textContent.toLowerCase().includes(t);
      card.classList.toggle('nomatch', !any);
      if (any) shown++;
    });
    q('#noResults').hidden = !t || shown > 0;
  }
  sInp.addEventListener('input', () => { runSearch(); scroller.scrollTop = 0; });
  sInp.addEventListener('keydown', e => { if (e.key === 'Escape') findOpen(false); });
  q('#setSearchX').addEventListener('click', () => findOpen(false));
  qa('.tabs button').forEach(b => b.addEventListener('click', () => { if (!q('#searchBox').hidden) { findBack = 0; findOpen(false); } }));

  // foot of each card: "More options" when it has some, and "Reset" when there's something to reset
  qa('.pane .card').forEach(card => {
    const adv = card.querySelectorAll('.adv').length, sets = card.querySelector('.sl, [data-sel]');
    if (!sets || card.dataset.nofoot !== undefined) return;
    const f = document.createElement('div'); f.className = 'cfoot';
    if (adv) {
      const m = document.createElement('button'); m.className = 'link more';
      const put = () => { const o = card.classList.contains('open'); m.textContent = o ? 'Fewer options' : 'More options'; m.setAttribute('aria-expanded', o); };
      m.addEventListener('click', () => { card.classList.toggle('open'); put(); });
      put(); f.appendChild(m);
    }
    const b = document.createElement('button');
    b.className = 'link reset'; b.textContent = 'Reset'; b.title = 'Put these settings back to their defaults';
    b.addEventListener('click', () => {
      card.querySelectorAll('input[type=range][id^="p-"]').forEach(inp => { const p = P[inp.id.slice(2)]; if (p) { p.v = p.t = p.d; p.mine = false; } });
      card.querySelectorAll('[data-sel]').forEach(el => { const k = el.dataset.sel; if (SEL[k] && k !== 'stage') { HAND.delete(k); setSel(k, SEL[k].v0); } });
      if (card.querySelector('#paceNums')) paceUI();
      syncSliders(true);
      toast('Reset: ' + card.querySelector('h3').textContent.trim());
      saveSoon();
    });
    f.appendChild(b);
    card.appendChild(f);
  });
  q('#bListen').addEventListener('click', () => openTab('sound'));
  let findBack = 0;   // where you were before searching
  function findOpen(on) {
    if (on === q('#searchBox').hidden) { if (on) findBack = scroller.scrollTop; q('#searchBox').hidden = !on; panel.classList.toggle('finding', on); if (on) scroller.scrollTop = 0; }
    else if (!on) return;
    if (on) sInp.focus();
    else { if (sInp.value) { sInp.value = ''; runSearch(); } scroller.scrollTop = findBack; }
  }
  q('#bFind').addEventListener('click', () => findOpen(q('#searchBox').hidden));
  q('#pitchShots').innerHTML = shotHtml(45);
  $('#introShots').innerHTML = [36, 45, 8, 35].map(shotHtml).join('');

  // ================= ERRORS AND GPU RESETS =================
  // Anything unexpected shows a short message instead of silently freezing, and is kept for "Copy error report".
  const ERRS = [];
  function reportError(where, err) {
    const msg = `${new Date().toLocaleTimeString()} ${where}: ${(err && (err.stack || err.message)) || err}`;
    ERRS.push(msg); if (ERRS.length > 20) ERRS.shift();
    console.error(msg);
    if (ERRS.length < 4 || ERRS.length % 10 === 0) toast('Something went wrong (' + where + '). MuVis kept running. Output → Copy error report has details.', 5000);
  }
  addEventListener('error', e => reportError('page', e.error || e.message));
  addEventListener('unhandledrejection', e => reportError('task', e.reason));
  // if the graphics driver resets, reload with the same settings instead of freezing
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); reportError('graphics', 'the GPU reset'); });
  canvas.addEventListener('webglcontextrestored', () => {
    save();
    let last = 0; try { last = +sessionStorage.getItem('muvis.reloadAt') || 0; } catch (e) {}
    const again = () => { try { sessionStorage.setItem('muvis.reloadAt', Date.now()); sessionStorage.setItem('muvis.live', JSON.stringify(MV.Media.live ? { kind: DESK && RL.name && MV.Media.live === 'Screen share' ? 'screen' : RL.camId ? 'camera' : '', name: RL.name, cam: RL.camId } : {})); } catch (e) {} location.reload(); };
    setTimeout(again, Math.max(0, 30000 - (Date.now() - last)));   // never in a loop
  });

  // ================= AUDIO SOURCES =================
  const aud = q('#aud');
  let devPref = null;   // { id, label } of the chosen input device
  const md = () => (popped && ctlWin && !ctlWin.closed ? ctlWin.navigator.mediaDevices : navigator.mediaDevices);

  MV.on('audio', l => { q('#chipAudio').textContent = l; q('#chipAudio').title = l; });

  function explain(err, what) {
    const n = (err && (err.name + ' ' + err.message)) || String(err);
    if (/NotAllowed/i.test(n) && what === 'Screen sharing') return toast('Screen share cancelled');
    if (/NotAllowed|Permission|denied|policy/i.test(n)) return toast(`${what} was blocked. Allow it from the icon in the address bar. In OBS, see the README for the launch flag.`, 6500);
    if (/NotFound|Overconstrained/i.test(n)) return toast(`${what}: that device wasn't found. Click refresh and pick it again.`, 5000);
    if (/NotReadable/i.test(n)) return toast(`${what}: the device is busy or exclusive to another app.`, 5000);
    toast(`${what} failed: ${err && err.message || err}`, 5000);
  }

  // the music input went away (cable restarted, device unplugged): keep trying to get it back
  const RA = { on: false, at: 0, busy: false };
  MV.on('audioLost', () => { if (devPref) { RA.on = true; RA.at = performance.now() + 1500; devStatus('Music input lost. Trying to get it back…', 'err'); toast('Music input lost. Trying to get it back…', 5000); } });
  async function audioTick(now) {
    if (!RA.on || RA.busy || devBusy || now < RA.at) return;
    if (MV.Audio.active) { RA.on = false; return; }
    RA.busy = true;
    try { const r = await MV.Audio.useDevice(devPref.id === 'default' ? null : devPref.id, devPref.label === 'default' ? null : devPref.label); RA.on = false; toast('Listening to ' + r.label + ' again'); refreshDevices(false); }
    catch (e) { /* not back yet */ }
    RA.at = performance.now() + 4000; RA.busy = false;
  }
  let labelsKnown = false, devBusy = false;
  function devStatus(text, kind) {
    const el = q('#devStatus');
    if (el.textContent !== text) el.textContent = text;
    if (el.className !== (kind || '')) el.className = kind || '';
  }
  async function refreshDevices(ask) {
    try {
      const list = await MV.Audio.listDevices(ask);
      const sel = q('#devSel');
      const rows = list.filter(d => d.id !== 'default' && d.id !== 'communications' && d.id !== '');
      labelsKnown = list.some(d => d.named);
      // before permission, browsers hide device names (and often the devices themselves)
      q('#bDevAllow').hidden = labelsKnown;
      sel.innerHTML = `<option value="default">System default input</option>` +
        (labelsKnown ? rows.map(d => `<option value="${esc(d.id)}">${esc(d.label)}</option>`).join('') : '<option value="" disabled>Click "Show my audio inputs" to see the rest</option>');
      const want = MV.Audio.deviceId || (devPref && devPref.id);
      if (want && [...sel.options].some(o => o.value === want)) sel.value = want;
      else if (devPref && devPref.label) { const o = [...sel.options].find(o => o.textContent === devPref.label); if (o) sel.value = o.value; }
      if (!MV.Audio.isDevice && !devBusy) devStatus(labelsKnown ? 'Pick your music input above' : 'Click "Show my audio inputs" and allow access', '');
      if (ask && labelsKnown && !rows.length) toast('No other inputs found. Virtual cables (VB-Cable, VoiceMeeter, BlackHole) show up here once installed.', 6000);
    } catch (e) { explain(e, 'Listing audio inputs'); devStatus('Access to audio inputs was blocked. Allow the microphone from the icon in the address bar.', 'err'); }
  }
  async function useSelectedDevice() {
    const sel = q('#devSel');
    const id = sel.value || 'default';
    const label = id === 'default' ? null : sel.selectedOptions[0] && sel.selectedOptions[0].textContent;
    devBusy = true;
    devStatus('Connecting…', '');
    try {
      const r = await MV.Audio.useDevice(id === 'default' ? null : id, label);
      devPref = { id: id === 'default' ? 'default' : r.id, label: id === 'default' ? 'default' : r.label };
      aud.pause();
      toast('Listening to ' + r.label);
      await refreshDevices(false);
      saveSoon();
    } catch (e) {
      explain(e, 'That input');
      const n = (e && e.name) || '';
      devStatus(/NotReadable/.test(n) ? 'That input is busy or in exclusive mode in another app.' : /NotAllowed/.test(n) ? 'Access was blocked. Allow the microphone from the icon in the address bar.' : /NotFound|Overconstrained/.test(n) ? 'That input disappeared. Pick it again.' : 'Couldn\'t open that input: ' + (e && e.message || e), 'err');
    }
    devBusy = false;
  }
  // ---------- "What MuVis hears" ----------
  // Six bars and one line of words, about 12 times a second, only while the Sound tab is open.
  q('#hear').innerHTML = ['Sub', 'Bass', 'Low mid', 'Mid', 'High mid', 'Treble'].map(n => `<div><i><b></b></i>${n}</div>`).join('');
  const HEAR = { bars: [...qa('#hear b')], at: 0, txt: '', clear: false, since: 0 };
  function hearTick(A, now) {
    if ((TAB.name !== 'sound' && !TAB.all) || now - HEAR.at < 80) return;
    HEAR.at = now;
    for (let i = 0; i < 6; i++) {
      const v = Math.min(1, A.bands[i] * .75);
      HEAR.bars[i].style.transform = `scaleY(${Math.max(.03, v).toFixed(3)})`;
      const m = sliderUI['b' + i].meter; if (m) m.style.transform = `scaleX(${v.toFixed(3)})`;
    }
    const sn = MV.Audio.sense, clear = !!A.bpm && A.steady !== false;
    if (clear === HEAR.clear) HEAR.since = now; else if (now - HEAR.since > 1500) HEAR.clear = clear;   // doesn't flip back and forth
    const beat = HEAR.clear && A.bpm ? A.bpm + ' BPM' : 'no clear beat';
    const t = !MV.Audio.active ? 'A demo beat. Pick your music input below.'
      : sn.sil > 1 ? 'Nothing coming in. Is the music playing?'
      : ({ breakdown: 'Breakdown', build: 'Building up', drop: 'Drop!' }[sn.phase || sn.section] || 'In the groove') + ', ' + beat;
    if (t !== HEAR.txt) q('#hearNow').textContent = HEAR.txt = t;
  }
  function devTick(A) {
    if (devBusy) return;
    const lvl = q('#devLevel'), on = MV.Audio.isDevice, use = q('#bDevUse');
    if (use.classList.contains('hot') === on) { use.classList.toggle('hot', !on); use.textContent = on ? 'Connect again' : 'Listen to this input'; }
    const w = on ? `scaleX(${Math.min(1, (A.raw[0] + A.raw[1] + A.raw[2] + A.raw[3] + A.raw[4]) / 5 * 1.6).toFixed(2)})` : 'scaleX(0)';
    if (lvl.dataset.w !== w) lvl.style.transform = lvl.dataset.w = w;
    if (!on) return;
    if (MV.Audio.ctxState === 'suspended') devStatus(popped ? 'Audio is paused by the browser. Click once in the output window to start it.' : 'Audio is paused by the browser. Click anywhere to start it.', 'err');
    else devStatus('Listening to ' + MV.Audio.label, 'ok');
  }
  q('#bDevRefresh').addEventListener('click', () => refreshDevices(true));
  q('#bDevAllow').addEventListener('click', () => refreshDevices(true));
  q('#bDevUse').addEventListener('click', useSelectedDevice);
  q('#devSel').addEventListener('change', useSelectedDevice);   // picking a device switches to it right away
  q('#devSel').addEventListener('pointerdown', () => { if (!labelsKnown) refreshDevices(true); });
  // browsers keep audio paused until there's a click or key press in this window
  ['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, () => MV.Audio.resume(), true));
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => { refreshDevices(false); listCams(); });

  function goSong() { MV.Audio.ensure(); q('#fAudio').click(); }
  function playSong(file) {
    MV.Audio.ensure();
    aud.src = URL.createObjectURL(file); aud.hidden = false;
    aud.play().catch(() => {});
    MV.Audio.useElement(aud, '♪ ' + file.name);
  }
  async function goScreen(forAudio) {
    MV.Audio.ensure();
    if (DESK && forAudio) {
      // desktop app: grab what the computer is playing, without putting the screen on the visuals
      toast('Finding your screens and windows…', 2500);
      try {
        RL.forAudio = true;
        const st = await md().getDisplayMedia({ video: true, audio: true }).finally(() => (RL.forAudio = false));
        st._audioOnly = true;
        if (MV.Audio.useStreamAudio(st, 'System audio')) { aud.pause(); devStatus('Listening to System audio', 'ok'); toast('Listening to everything your computer plays'); }
        else { st.getTracks().forEach(t => t.stop()); toast(DESK.platform === 'win32' ? 'No audio came through. Turn on "Include system audio" in the picker.' : 'Capturing system audio needs Windows. On a Mac, route audio with BlackHole and pick it as an input.', 6500); }
      } catch (e) { explain(e, 'System audio'); }
      return;
    }
    if (DESK) toast('Finding your screens and windows…', 2500);
    try {
      const stream = await MV.Media.screen(md());
      RL.kind = null;
      // sharing a screen for its picture keeps the music input you already picked (yours may be a separate device)
      const keep = !forAudio && MV.Audio.active && MV.Audio.label !== 'Shared audio';
      if (keep) { stream.getAudioTracks().forEach(t => t.stop()); toast(`Screen added. Still listening to ${MV.Audio.label}`, 4000); }
      else if (MV.Audio.useStreamAudio(stream, 'Shared audio')) { aud.pause(); toast('Using the shared audio and picture'); }
      else toast(forAudio ? 'No audio came through. Pick a tab and turn on "Share audio" in the picker.' : 'Screen added (no audio shared)', 5500);
    } catch (e) { explain(e, 'Screen sharing'); }
  }
  q('#bSong').addEventListener('click', goSong);
  q('#bTabAudio').addEventListener('click', () => goScreen(true));
  q('#bAudioStop').addEventListener('click', () => { MV.Audio.stop(); aud.pause(); toast('Stopped listening. The demo beat is running.'); });
  q('#fAudio').addEventListener('change', e => { if (e.target.files[0]) playSong(e.target.files[0]); e.target.value = ''; });

  // ================= MEDIA =================
  let camsListed = false;
  async function listCams() {
    try {
      const cams = await MV.Media.listCameras();
      camsListed = true;
      const sel = q('#camSel'), keep = sel.value;
      sel.innerHTML = `<option value="">Default camera</option>` + cams.map(c => `<option value="${esc(c.id)}">${esc(c.label)}</option>`).join('');
      sel.value = [...sel.options].some(o => o.value === keep) ? keep : '';
    } catch (e) { /* ignore */ }
  }
  q('#bCam').addEventListener('click', async () => {
    try { await startCamera(q('#camSel').value); } catch (e) { explain(e, 'Camera'); }
  });
  q('#bScreen').addEventListener('click', () => goScreen(false));
  q('#bBackLib').addEventListener('click', () => { if (MV.Media.lib.items.length) MV.Media.backToLibrary(); else toast('The library is empty'); });
  q('#bMediaOff').addEventListener('click', () => { RL.kind = null; RL.opening = false; MV.Media.clear(); stageUI(); toast('Picture turned off'); });
  q('#bAddFiles').addEventListener('click', () => q('#fMedia').click());
  q('#bAddFolder').addEventListener('click', () => q('#fFolder').click());
  q('#bPrev').addEventListener('click', () => MV.Media.prev());
  q('#bNext').addEventListener('click', () => MV.Media.next());
  q('#bLibClear').addEventListener('click', () => MV.Media.clearLibrary());
  const addFiles = files => {
    const n = MV.Media.add(files);
    if (n) { toast(`Added ${n} item${n > 1 ? 's' : ''}`); if (!V.auto || V.pool === 'auto') {} }
    else toast('No photos or videos found there');
  };
  q('#fMedia').addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });
  q('#fFolder').addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });

  // library list
  let libQueued = false;
  function renderLibSoon() { if (!libQueued) { libQueued = true; setTimeout(renderLib, 0); } }
  function renderLib() {
    libQueued = false;
    const L = MV.Media.lib, host = q('#libList');
    q('#libCount').textContent = L.items.length ? `${L.items.length} item${L.items.length > 1 ? 's' : ''}` : '';
    if (!L.items.length) { host.innerHTML = '<p class="empty">Drop photos, videos or whole folders anywhere on the page.</p>'; return; }
    const curIdx = MV.Media.live ? -1 : L.order[L.pos];
    host.innerHTML = L.items.map((it, i) =>
      `<div class="item${i === curIdx ? ' on' : ''}" data-i="${i}"><div class="th${it.kind === 'video' ? ' vid' : ''}"${it.thumb ? ` style="background-image:url(${it.thumb})"` : ''}></div><span class="nm" title="${esc(it.name)}">${esc(it.name.split('/').pop())}</span><button class="x" data-x="${i}" aria-label="Remove ${esc(it.name)}">×</button></div>`).join('');
    const on = host.querySelector('.item.on');
    if (on) on.scrollIntoView({ block: 'nearest' });
  }
  q('#libList').addEventListener('click', e => {
    const x = e.target.closest('[data-x]');
    if (x) { MV.Media.remove(+x.dataset.x); return; }
    const it = e.target.closest('.item');
    if (it) MV.Media.gotoItem(+it.dataset.i);
  });
  MV.on('library', renderLibSoon);
  MV.on('thumb', it => {
    const i = MV.Media.lib.items.indexOf(it);
    const el = q(`.item[data-i="${i}"] .th`);
    if (el && it.thumb) el.style.backgroundImage = `url(${it.thumb})`;
  });
  MV.on('media', name => {
    S.slideT = 0; S.slideBeat = 0;
    const L = MV.Media.lib;
    q('#nowPlaying').textContent = MV.Media.live ? MV.Media.live : (name === 'None' ? 'Nothing loaded' : `${name}  ·  ${L.pos + 1} / ${L.order.length}`);
    renderLibSoon();
  });
  MV.on('mediaError', n => toast(`Couldn't play ${n}, skipping`));

  // drag & drop (works on the output window and the popped-out controls)
  function wireDrop(win) {
    let n = 0;
    const body = win.document.body;
    // only real files from outside count; dragging a slider, selected text or an image inside the page doesn't
    const isFiles = e => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    win.addEventListener('dragstart', e => { if (!e.target.closest || !e.target.closest('[draggable="true"]')) e.preventDefault(); });
    win.addEventListener('dragenter', e => { if (!isFiles(e)) return; e.preventDefault(); n++; document.body.classList.add('dragging'); });
    win.addEventListener('dragleave', e => { if (!isFiles(e)) return; if (--n <= 0) { n = 0; document.body.classList.remove('dragging'); } });
    win.addEventListener('dragover', e => { if (isFiles(e)) e.preventDefault(); });
    win.addEventListener('dragend', () => { n = 0; document.body.classList.remove('dragging'); });
    win.addEventListener('drop', async e => {
      e.preventDefault(); n = 0; document.body.classList.remove('dragging');
      if (!isFiles(e)) return;
      const files = await MV.Media.filesFromDrop(e.dataTransfer);
      const audio = files.filter(f => (f.type || '').startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a|aac|opus)$/i.test(f.name));
      const media = files.filter(f => !audio.includes(f));
      if (audio.length) playSong(audio[0]);
      if (media.length) addFiles(media);
      $('#intro').classList.add('gone');
    });
    void body;
  }
  wireDrop(window);

  // ================= MATCH THE MUSIC =================
  // Listens for ~10 s at a time: how hard and steady the beat is, the tempo, how busy and how bright
  // the sound is, then picks the vibe whose profile is closest. It waits before switching so it doesn't flip-flop.
  const MT = { hit: .5, e: .5, dens: .5, flux: .3, b: .5, prev: new Float32Array(6), beats: 0, cand: null, candT: 0, since: 1e9, listen: 0, at: 0 };

  function musicProfile(dt) {
    const o = MV.Audio.out, r = o.raw, sn = MV.Audio.sense;
    if (sn.sil > 0) return;
    MT.fresh = Math.max(0, (MT.fresh || 0) - dt);
    const k = Math.min(1, dt / (MT.fresh > 0 ? 3 : 10));              // learns a new song quickly, then settles
    let f = 0, lo = r[0] + r[1] + 1e-4, hi = r[4] + r[5], tot = 1e-4;
    for (let i = 0; i < 6; i++) { f += Math.abs(r[i] - MT.prev[i]); MT.prev[i] = r[i]; tot += r[i]; }
    if (sn.section === 'breakdown' || sn.section === 'build') return; // a breakdown doesn't make it a calm song
    MT.flux += (clamp(f / tot / Math.max(dt, .008) * .3, 0, 1) - MT.flux) * k;
    MT.b += (clamp((hi / lo - .3) / .6, 0, 1) - MT.b) * k;
    MT.dens = (o.hitRate ?? .5) * (o.steady ? 1 : .3);                   // how often a real hit lands on the beat
    const tempo = o.steady ? clamp((o.bpm - 70) / 100, 0, 1) : 0;
    MT.e = clamp(Math.min(1, sn.pulse / .16) * .42 + MT.dens * .2 + tempo * .2 + MT.flux * .18, 0, 1);
  }
  // how well a vibe suits what's playing (0 = perfect). 87 and 174 BPM can be the same groove, so half and double count too.
  function vibeDist(f) {
    const bpm = MV.Audio.out.steady ? MV.Audio.out.bpm : 76;
    const t = Math.min(...[1, 2, .5].map(m => ((bpm * m - f.bpm) / 45) ** 2 + (m === 1 ? 0 : .3)));
    return (MT.e - f.e) ** 2 * 4 + t + (MT.b - f.b) ** 2 * .6;
  }
  const ENERGY_WORDS = ['Very calm', 'Calm', 'Laid back', 'Groovy', 'Energetic', 'Intense', 'All out'];
  const SECTION_WORDS = { breakdown: 'breakdown', build: 'building up', drop: 'drop' };
  function matchMusic(now, dt) {
    const real = Math.min(1, (now - (MT.last || now)) / 1000); MT.last = now;
    if (!V.match) return;
    if (MV.Audio.sense.sil > 0) { const el = q('#matchInfo'); if (MV.Audio.sense.sil > 2 && el.textContent !== 'Waiting for music.') el.textContent = 'Waiting for music.'; return; }
    MT.listen += real; MT.since += real;
    if (now - MT.at < 1000) return;
    const step = Math.min(2, (now - MT.at) / 1000); MT.at = now;
    let best = null, bd = 1e9;
    for (const n in VIBES) { const f = VIBES[n].fit; if (!f || VIBES[n].match === false) continue; const d = vibeDist(f); if (d < bd) { bd = d; best = n; } }
    const o = MV.Audio.out, sec = SECTION_WORDS[MV.Audio.sense.section];
    const info = MT.listen < 8 ? 'Listening to this song…' : [ENERGY_WORDS[Math.min(6, Math.floor(MT.e * 7))], o.steady ? o.bpm + ' BPM' : 'no clear beat', MT.b > .6 ? 'bright' : MT.b < .3 ? 'bass-heavy' : 'balanced'].join(', ') + (sec ? ` (${sec})` : '') + `. Best fit: ${best}.`;
    const el = q('#matchInfo'); if (el && el.textContent !== info) el.textContent = info;
    if (MT.listen < 8 || !best || best === VB.name) { MT.cand = null; MT.candT = 0; return; }
    if (best === MT.cand) MT.candT += step; else { MT.cand = best; MT.candT = 0; }
    const first = MT.since > 1e8;
    // within a song: only for a clearly better fit that has held for a while, and not too often
    const cf = VB.name && VIBES[VB.name] && VIBES[VB.name].fit;
    if (!first && bd > (cf ? vibeDist(cf) : 1e9) * .7) { MT.cand = null; MT.candT = 0; return; }
    if ((first && MT.candT >= 2) || (MT.candT >= 16 && MT.since >= 75)) {
      MT.since = 0; MT.cand = null; MT.candT = 0;
      MT.pending = best;                                          // switches on the next bar
    }
  }

  // ================= STREAM =================
  // Runs a live dance show by itself: time on the dancer with the footage kept readable, then a break
  // of heavier, abstract effects so they can rest, and back. Changes land on a beat.
  const CHAT = MV.SCENES.findIndex(s => s.chat);
  const DS = { on: false, phase: 'dance', chat: false, t: 0, len: 0, due: false, dueAt: 0, lost: false };
  const hasFootage = () => MV.Media.hasAny;
  const DANCE = MV.SCENES.map((s, i) => (s.dance ? i : -1)).filter(i => i >= 0);
  const DANCE_ONLY = DANCE.filter(i => MV.SCENES[i].dance === 2);
  // while you're on: every stream scene, or (your choice) only the ones that belong to the vibe
  const streamAll = () => DS.on && (V.streamSet === 'all' || VB.name === 'Stream');
  const mode = () => (!DS.on ? 'off' : DS.chat ? 'chat' : DS.phase);
  // how long this part lasts: around the setting, a little different every time
  function stageLen() {
    if (!DS.len) DS.len = (DS.phase === 'dance' ? P.danceSecs.v : P.breakSecs.v) * rand(.88, 1.12);
    return DS.len;
  }
  function stagePool(phase) {
    const vb = vibeDef(), own = (vb && vb.scenes) || [];
    if ((phase || DS.phase) === 'dance' && hasFootage()) return onOnly(streamAll() ? DANCE : vb && vb.dance ? vb.dance : [...new Set([...DANCE_ONLY, ...(own.length ? own.filter(i => DANCE.includes(i)) : DANCE)])], DANCE, MV.SCENES.map((s, i) => (s.m && i !== CHAT ? i : -1)).filter(i => i >= 0));
    // breaks: the vibe's own abstract scenes, topped up with the heavy ones
    const h = own.filter(i => !DANCE.includes(i) && i !== 10 && i !== 12 && i !== 23);
    const pool = [...new Set([...h, ...MV.HEAVY])];
    const fits = i => i !== CHAT && !((!hasFootage() || V.stageHide) && needsPic(i));
    return onOnly(pool.filter(fits), MV.SCENES.map((_, i) => i).filter(i => fits(i) && !DANCE.includes(i)));
  }
  function stageOn(v) {
    if (v && !HAND.has('order') && V.order === 'random') setSel('order', 'shuffle');                    // every scene gets its turn
    Object.assign(DS, { on: !!v, phase: 'dance', chat: false, t: 0, len: 0, due: false });
    if (v && R && !stagePool().includes(S.scene)) setScene(nextScene(), true);
    if (v && R) primeScenes();
    desk('awake', !!v);
    keepAwake(!!v);
    stageUI(); deckUI(true);
  }
  // 'dance' (you, with effects), 'chat' (you, clean and calm, stays until you leave) or 'break' (heavy effects)
  function setMode(m, quiet) {
    if (!DS.on) setSel('stage', true);
    if (m === mode() && quiet !== false) return;
    Object.assign(DS, { phase: m === 'break' ? 'break' : 'dance', chat: m === 'chat', t: 0, len: 0, due: false, dueAt: 0 });
    S.hold = false; S.beatCount = 0; S.autoTimer = 0; S.pending = null;
    if (m === 'chat') setScene(CHAT, true); else randomize(true);
    if (!quiet) toast({ dance: "You're dancing", chat: 'Chatting: staying on you', break: 'Break time' }[m]);
    stageUI(); deckUI(true);
  }
  // the Stream vibe: turns the stream on and goes through every scene that keeps you in view
  function goStream() { if (VB.name !== 'Stream') applyVibe('Stream', true); else if (!DS.on) setSel('stage', true); }
  // X and Ctrl+Alt+X: break / back.  C and Ctrl+Alt+C: chat / back.
  const toggleMode = m => setMode(mode() === m ? 'dance' : m);
  function stageTick(now) {
    const dt = Math.min(10, (now - (DS.last || now)) / 1000); DS.last = now;   // real seconds, even if frames are slow
    if (!DS.on) return;
    if (!hasFootage()) {
      if (DS.lost && DS.phase === 'dance') { DS.wasChat = DS.chat; setMode('break', true); }
      return;
    }
    if (DS.lost) { DS.lost = false; setMode(DS.wasChat ? 'chat' : 'dance', true); }
    if (S.hold || DS.chat || V.breaks === 'off') { DS.due = false; return; }
    DS.t += dt;
    if (!DS.due && DS.t >= stageLen() - .04 && !(waitsForDrop() && DS.t < stageLen() + 20)) { DS.due = true; DS.dueAt = now; }
    // switches on the next "one" (see onBeat); with no beat, it just goes
    if (DS.due && now - DS.dueAt > (beatLive() ? 4 * beatSecs() * 1000 + 400 : 1500)) stageSwitch(now - DS.dueAt > 6000);
  }
  // The song is winding up to a drop, or it just hit: don't leave for a break now, and come back from one on the drop.
  function waitsForDrop() {
    const s = MV.Audio.sense;
    return s.section === 'build' || (DS.phase === 'dance' && s.section === 'drop' && s.inSec < 10);
  }
  function stageSwitch(force) {
    if (!DS.on || (SX.t < 1 && !force) || waitingForYou()) return;
    setMode(DS.phase === 'dance' ? 'break' : 'dance', true);
  }
  function stageUI() {
    const m = mode();
    panel.dataset.mode = m;
    q('#modes').hidden = !DS.on;
    qa('#modes [data-mode]').forEach(b => { b.classList.toggle('on', b.dataset.mode === m); b.setAttribute('aria-pressed', b.dataset.mode === m); });
    q('#stageOff').hidden = DS.on; q('#stageOnBox').hidden = q('#lvClear').hidden = !DS.on;
    q('#stageAlert').hidden = !DS.on || hasFootage(); q('#poolHint').hidden = !DS.on;
    q('#vibeStream').hidden = !streamAll() || VB.name === 'Stream';
    const live = MV.Media.live, st = !live && RL.kind && RL.opening ? 'Looking for ' + (RL.kind === 'screen' ? RL.name : 'your camera') + '…' : DS.lost ? 'Footage lost. ' + (RL.kind ? 'Trying to get it back.' : 'Share it again.') : hasFootage() ? 'Using ' + (live === 'Screen share' ? RL.name || 'your shared window' : live || 'your media library') : 'No footage yet';
    if (q('#stageSrc').textContent !== st) q('#stageSrc').textContent = q('#stageMsg').textContent = st;
  }
  qa('#modes [data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  q('#bStage').addEventListener('click', () => { goStream(); if (!hasFootage()) goScreen(false); });
  q('#bStageEnd').addEventListener('click', () => { if (RL.opening) { RL.kind = null; RL.opening = false; } setSel('stage', false); if (VB.name === 'Stream') { VB.name = null; setSel('pool', 'auto'); qa('#vibes .vibe').forEach(b => b.classList.remove('on')); } toast('Stream ended'); });
  qa('[data-act=share]').forEach(b => b.addEventListener('click', () => goScreen(false)));
  qa('[data-act=obscam]').forEach(b => b.addEventListener('click', async () => {
    // prefer a virtual camera (OBS) over a webcam
    try {
      let cams = await MV.Media.listCameras();
      if (cams.length && cams.every(c => /^Camera \d+$/.test(c.label))) { const t = await md().getUserMedia({ video: true }); t.getTracks().forEach(x => x.stop()); cams = await MV.Media.listCameras(); }
      const v = cams.find(c => /obs|virtual/i.test(c.label));
      if (!v) { toast('No OBS virtual camera found. Click "Start Virtual Camera" in OBS first, or pick a camera in the Media tab.', 6000); openTab('media'); return; }
      await startCamera(v.id);
      if (b.dataset.start) goStream();
    } catch (e) { explain(e, 'Camera'); }
  }));

  // ---------- the Now / Next deck ----------
  const PL = { shown: '' };
  const inBeats = pl => (performance.now() - (S.lastBeatAt || 0) > 3000 ? 'waiting for a beat' : pl.beats <= 1 ? 'on the next beat' : `in ${pl.beats} beats`);
  const about = s => (s < 1.2 ? 'any moment now' : s < 60 ? 'in about ' + (s < 10 ? Math.ceil(s) : Math.round(s / 5) * 5) + ' s' : 'in about ' + (Math.round(s / 30) / 2) + ' min');
  function shot(el, i) { const v = shotPos(i); if (el.dataset.i !== String(i)) { el.dataset.i = i; el.style.backgroundPosition = v; } }
  function deckUI(force) {
    if (!q('#deck')) return;
    const now = performance.now(), pl = plan(now), m = mode();
    const cur = MV.SCENES[S.scene], nx = pl.scene >= 0 ? MV.SCENES[pl.scene] : null;
    if (nx) R.prepare(pl.scene);
    const el = (now - (S.lastSceneAt || now)) / 1000, frac = pl.s < Infinity ? clamp(el / (el + pl.s + .01), 0, 1) : 0;   // how far through this scene
    q('#nextBar').style.transform = `scaleX(${frac.toFixed(3)})`;
    const loading = S.want >= 0 ? MV.SCENES[S.want].name : '';
    const sub = loading ? 'Loading ' + loading + '…' : [VB.name, m === 'chat' ? 'staying on you' : m === 'break' ? 'break' : m === 'dance' && cur.dance ? 'you\'re on' : ''].filter(Boolean).join(', ') || 'Your own mix';
    const head = pl.kind === 'hold' ? 'Held' : pl.kind === 'chat' ? 'Chatting' : pl.kind === 'break' ? 'Break next' : pl.kind === 'back' ? 'Back to you' : 'Next';
    const when = pl.kind === 'hold' ? 'Stays until you press play' : pl.kind === 'chat' ? 'Stays on you until you switch' : pl.kind === 'none' ? 'whenever you press skip' : pl.when || (pl.beats != null ? inBeats(pl) : about(pl.s));
    const key = [cur.name, sub, head, nx && nx.name, when, S.hold].join('|');
    if (key === PL.shown && !force) return;
    PL.shown = key;
    q('#vibeNow').textContent = VB.name ? VB.name + ': ' + VIBES[VB.name].d.replace(/^./, c => c.toLowerCase()) : 'Sets the scenes, colors, pace and transitions';
    q('#nowName').textContent = cur.name; q('#nowSub').textContent = sub; shot(q('#nowShot'), S.scene);
    const quiet = pl.kind === 'hold' || pl.kind === 'chat';
    q('#deck').classList.toggle('quiet', quiet);
    q('#nextHead').textContent = head; q('#nextName').textContent = nx ? nx.name : pl.kind === 'hold' || pl.kind === 'chat' ? '' : 'no other scene is on'; q('#nextWhen').textContent = when;
    q('#bNextPic').style.visibility = nx ? '' : 'hidden';
    if (nx) shot(q('#nextShot'), pl.scene);
    qa('.bHold').forEach(b => { b.classList.toggle('on', !!S.hold); b.setAttribute('aria-pressed', !!S.hold); b.title = b.ariaLabel = S.hold ? 'Let scenes change again (A)' : 'Hold this scene (A)'; });
    qa('.scene').forEach(b => b.classList.toggle('next', !quiet && +b.dataset.i === pl.scene));
  }
  // skip: go to what the deck says is next, right now
  function skipNow() {
    const pl = plan(performance.now());
    if (pl.kind === 'break') return setMode('break');
    if (pl.kind === 'back' || pl.kind === 'chat') return setMode('dance');
    randomize(true); deckUI(true);
  }
  qa('.bHold').forEach(b => b.addEventListener('click', toggleHold));
  qa('.bSkip').forEach(b => b.addEventListener('click', skipNow));
  q('#bNowPic').addEventListener('click', () => { openTab('scenes'); showScene(S.scene); });
  q('#bNextPic').addEventListener('click', () => { openTab('scenes'); showScene(+q('#nextShot').dataset.i); });
  q('#bOther').addEventListener('click', swapNext);
  q('#nextWhen').addEventListener('click', () => {                                               // straight to where you set it
    openTab('show'); const c = q('#paceCard'); c.scrollIntoView({ block: 'nearest' }); c.classList.add('look'); setTimeout(() => c.classList.remove('look'), 1200);
  });

  // live picture settings
  function tuneLive() {
    MV.Media.opts.liveH = V.liveRes;
    MV.Media.opts.liveFps = V.eco ? 30 : 60;
    MV.Media.retuneLive();
  }
  // keep the display on during a stream
  let wake = null;
  async function keepAwake(on) {
    try {
      if (on && !wake && navigator.wakeLock && document.visibilityState === 'visible') { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => (wake = null)); }
      else if (!on && wake) wake.release();
    } catch (e) { /* not allowed here: fine */ }
  }
  document.addEventListener('visibilitychange', () => { if (DS.on) keepAwake(true); });

  // ---------- getting a lost live source back (VRChat restarted, virtual camera stopped) ----------
  const RL = { kind: null, name: '', camId: null, at: 0, tries: 0, busy: false };
  try {   // back after a graphics reset: pick the footage up again too
    const l = JSON.parse(sessionStorage.getItem('muvis.live') || '{}'); sessionStorage.removeItem('muvis.live');
    if (l.kind && Date.now() - (+sessionStorage.getItem('muvis.reloadAt') || 0) < 60000 && (l.kind === 'camera' || (DESK && DESK.reconnect))) Object.assign(RL, { kind: l.kind, name: l.name || '', camId: l.cam || null, at: performance.now() + 2500 });
  } catch (e) {}
  MV.on('liveLost', kind => {
    DS.lost = DS.on; DS.wasChat = DS.chat;
    if (kind === 'camera' && RL.camId) RL.kind = 'camera';
    else if (kind === 'screen' && DESK && DESK.reconnect && RL.name) RL.kind = 'screen';
    else RL.kind = null;
    RL.at = performance.now() + 2000; RL.tries = 0;
    toast(RL.kind ? 'Live footage lost. Trying to get it back…' : 'Live footage ended. Share it again when you\'re ready.', 5000);
  });
  // what to pick up again next time: the live source that's on, or the one still being looked for
  const lastLive = () => { const k = RL.kind || (MV.Media.live === 'Screen share' ? 'screen' : MV.Media.live ? 'camera' : ''); return k === 'screen' && RL.name ? { kind: k, name: RL.name } : k === 'camera' && RL.camId ? { kind: k, cam: RL.camId } : null; };
  function reconnectTick(now) {
    if (!RL.kind || RL.busy || now < RL.at) return;
    if (MV.Media.live) { RL.kind = null; return; }
    if (++RL.tries > 200) { RL.kind = null; return; }
    RL.at = now + (RL.tries < 10 ? 4000 : 10000);
    RL.busy = true;
    // desktop: browsers only allow screen capture right after a click, so the app itself makes the call
    if (RL.kind === 'screen') { DESK.reconnect(); setTimeout(() => (RL.busy = false), 3000); }
    else MV.Media.listCameras().then(c => (c.some(x => x.id === RL.camId) ? startCamera(RL.camId, true) : null)).catch(() => {}).finally(() => (RL.busy = false));
  }
  window.__muvisReconnect = async () => {
    if (!RL.kind || MV.Media.live) return;
    RL.auto = true;
    try { const st = await MV.Media.screen(null, true); st.getAudioTracks().forEach(t => t.stop()); RL.kind = null; toast(RL.opening ? 'Using ' + (RL.name || 'your window') + ' again' : 'Live footage is back'); RL.opening = false; }
    catch (e) { /* not open yet: tries again */ }
    RL.auto = false; RL.busy = false;
  };
  async function startCamera(id, quiet) {
    const label = await MV.Media.camera(id || null, quiet ? null : md());
    const tr = MV.Media.current.stream && MV.Media.current.stream.getVideoTracks()[0];
    const again = RL.opening; RL.kind = null; RL.opening = false; RL.camId = (tr && tr.getSettings().deviceId) || id;
    listCams();
    toast(quiet ? (again ? 'Using ' + (label || 'your camera') + ' again' : 'Live footage is back') : (label || 'Camera') + ' on');
  }
  if (DESK && DESK.onHotkey) DESK.onHotkey(k => (k === 'next' ? skipNow() : toggleMode(k === 'chat' ? 'chat' : 'break')));

  // ================= VIEW MODES =================
  function toggleUI() {
    if (popped) return;
    if (document.body.classList.contains('clean')) { setClean(false); return; }
    const hide = document.body.classList.toggle('hideui');
    if (hide) { toast('Controls hidden. Press H to bring them back.'); idleSoon(); } else $('#toastMain').classList.remove('show');
  }
  function setClean(on) {
    if (popped) return;
    document.body.classList.toggle('clean', on);
    if (!on) document.body.classList.remove('hideui');
  }
  $('#fab').addEventListener('click', toggleUI);
  q('#qHide').addEventListener('click', () => { if (popped) dock(); else toggleUI(); });
  q('#bClean').addEventListener('click', () => { setClean(true); toastAfterClean(); });
  // says how to get back: when it starts, and again when you click the clean picture
  let tipT;
  function toastAfterClean() {
    const t = $('#toastMain'), c = document.body.classList;
    t.textContent = 'Press O or Esc, or double-click, to bring the controls back.';
    c.add('tip'); t.classList.add('show');
    clearTimeout(tipT); tipT = setTimeout(() => { t.classList.remove('show'); c.remove('tip'); }, 2500);
  }
  canvas.addEventListener('click', () => { if (document.body.classList.contains('clean') && !popped) toastAfterClean(); });
  canvas.addEventListener('dblclick', () => { if (document.body.classList.contains('clean')) setClean(false); });

  let idleT;
  function idleSoon() { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.add('idle'), 2200); }
  ['pointermove', 'pointerdown'].forEach(ev => addEventListener(ev, idleSoon));

  function fullscreen() {
    if (popped) return toast('Click the output window and press F there.');
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => toast('Fullscreen isn\'t allowed here'));
  }
  q('#bFull').addEventListener('click', fullscreen);

  // ---------- pop-out controls ----------
  function popOut() {
    if (popped && ctlWin && !ctlWin.closed) { ctlWin.focus(); return; }
    const z = store.get('muvis.pop.v1') || { w: 420, h: 940 }, at = scroller.scrollTop;
    const w = window.open('', 'muvis-controls', `width=${z.w},height=${z.h}`);
    if (!w) return toast('Pop-up blocked. Allow pop-ups for this page and try again.', 5000);
    ctlWin = w;
    const d = w.document;
    d.open();
    d.write('<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>MuVis controls</title></head><body class="popped"></body></html>');
    d.close();
    const st = d.createElement('style'); st.textContent = $('#muvis-css').textContent; d.head.appendChild(st);
    document.querySelectorAll('link[rel=stylesheet][href^="https:"]').forEach(l => { const n = d.createElement('link'); n.rel = 'stylesheet'; n.href = l.href; d.head.appendChild(n); });
    d.body.appendChild(d.adoptNode(panel));
    popped = true; scroller.scrollTop = at;
    let zT; w.addEventListener('resize', () => { clearTimeout(zT); zT = setTimeout(() => { if (w.innerWidth > 300 && w.innerHeight > 300) store.set('muvis.pop.v1', { w: w.innerWidth, h: w.innerHeight }); }, 400); });
    document.body.classList.add('clean');
    document.body.classList.remove('hideui');
    q('#bPop').textContent = 'Dock controls';
    q('#qHide').textContent = 'Dock';
    w.addEventListener('keydown', onKey);
    w.addEventListener('keyup', onKeyUp);
    ['pointerdown', 'keydown'].forEach(ev => w.addEventListener(ev, () => MV.Audio.resume(), true));
    w.addEventListener('pagehide', dock);
    wireDrop(w);
    w.focus();
  }
  function dock() {
    if (!popped) return;
    popped = false; const at = scroller.scrollTop;
    try { document.body.appendChild(document.adoptNode(panel)); scroller.scrollTop = at; } catch (e) { location.reload(); return; }
    document.body.classList.remove('clean');
    const w = ctlWin; ctlWin = null;
    if (w && !w.closed) w.close();
    q('#bPop').textContent = 'Pop out controls';
    q('#qHide').textContent = 'Hide';
  }
  q('#bPop').addEventListener('click', () => (popped ? dock() : popOut()));
  setInterval(() => { if (popped && (!ctlWin || ctlWin.closed)) dock(); }, 800);
  addEventListener('beforeunload', () => { save(); if (ctlWin && !ctlWin.closed) ctlWin.close(); });

  // ================= STATE: save / presets / OBS link =================
  function snapshot(kind) {
    const o = { app: 'muvis', v: 3, P: {}, V: {}, scene: S.want >= 0 ? S.want : S.scene, palName: PAL.name, palStops: PAL.tgt, locked: [], mine: [], vibe: VB.name };
    for (const k in P) {
      if (kind === 'look' && (P[k].g === 'audio' || P[k].g === 'bands' || P[k].g === 'ov')) continue;
      if (kind === 'look' && k === 'scale') continue;
      o.P[k] = +(+P[k].t).toFixed(4);
      if (P[k].locked) o.locked.push(k);
      if (P[k].mine && kind === 'full') o.mine.push(k);
    }
    for (const k in SEL) if (kind === 'full' || !SEL[k].dev) o.V[k] = V[k];
    if (kind === 'full') { o.hand = [...HAND]; o.fav = [...fav]; o.off = [...off]; o.dev = devPref; o.live = lastLive(); o.simple = panel.classList.contains('simple'); o.folds = Object.fromEntries([...qa('details.card[id]')].map(d => [d.id, d.dataset.was !== undefined ? d.dataset.was === '1' : d.open])); o.ov = { title: OV.title, tag: OV.tag, logo: OV.logo }; o.tab = (qa('.tabs .on')[0] || {}).dataset?.tab; }
    return o;
  }
  function applyState(o) {
    if (!o || o.app !== 'muvis') return false;
    if ('vibe' in o) { VB.name = VIBES[o.vibe] ? o.vibe : null; qa('#vibes .vibe').forEach(b => b.classList.toggle('on', b.dataset.vibe === VB.name)); }
    for (const k in o.P || {}) if (P[k]) { const v = clamp(+o.P[k], P[k].min, P[k].max); P[k].t = v; if (o.instant !== false || P[k].step >= 1) P[k].v = v; }
    if (!(o.v >= 3) && o.P && 'kal' in o.P && !(o.mine || []).includes('kal') && !(vibeKal() > 1)) P.kal.t = P.kal.v = 1;   // saved before 2.6.1, when this number changed by itself without doing anything in most scenes
    if (o.locked) for (const k in P) { P[k].locked = o.locked.includes(k); P[k].mine = (o.mine || []).includes(k); }
    if (o.hand) { HAND.clear(); o.hand.forEach(k => HAND.add(k)); }
    if (MV.Palette.known(o.palName)) PAL.name = MV.Palette.known(o.palName);
    PAL.loading = true;
    for (const k in o.V || {}) if (SEL[k] && k !== 'followAudio') setSel(k, o.V[k]);
    PAL.loading = false;
    if (o.V && 'pace' in o.V && !SEL.pace.opts.some(x => x[0] === V.pace)) setSel('pace', 'auto');           // saved by 2.1
    if (o.V && V.auto === 'off') { V.auto = 'beats'; if (!('pace' in o.V)) setSel('pace', 'off'); }             // saved before 2.1
    paceUI();
    if (o.palName && !(o.V && o.V.palMode)) setSel('palMode', 'preset');
    const goodStops = Array.isArray(o.palStops) && o.palStops.length === 5 && o.palStops.every(c => Array.isArray(c) && c.length === 3);
    if (PAL.mode === 'random') setPalTarget(goodStops ? o.palStops : MV.Palette.random());
    if (o.instant !== false) PAL.cur = PAL.tgt.map(x => x.slice());
    if (typeof o.simple === 'boolean') setSimple(o.simple);
    if (o.folds) for (const id in o.folds) { const d = q('#' + id); if (d) d.open = !!o.folds[id]; }
    if (o.ov) setOverlayContent(o.ov);
    palUI();
    if (o.off) { off.clear(); o.off.forEach(i => MV.SCENES[i] && off.add(i)); S.decks = {}; NX.c = {}; }
    if (o.fav) { fav.clear(); o.fav.forEach(i => fav.add(i)); }
    if (o.fav || o.off) buildScenes();
    if (typeof o.scene === 'number') setScene(o.scene, true);
    if (o.dev) devPref = o.dev;
    if (o.live && DESK && V.relink && !MV.Media.live && !RL.kind) {   // same window or camera as last time
      Object.assign(RL, { kind: o.live.kind, name: o.live.name || '', camId: o.live.cam || null, at: performance.now() + 1500, tries: 0, opening: true });
    }
    syncSliders(true); autoUI();
    return true;
  }
  const KEY = 'muvis.state.v1', PKEY = 'muvis.presets.v1';
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  function save() { if (!OBS) store.set(KEY, snapshot('full')); }
  let saveT; function saveSoon() { clearTimeout(saveT); saveT = setTimeout(save, 600); }
  setInterval(save, 4000);

  const b64e = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const b64d = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

  // ---------- your looks ----------
  const LK = { edit: false, on: null };
  const looks = () => store.get(PKEY) || {};
  const lookCss = o => (Array.isArray(o.palStops) && o.palStops.length === 5 ? MV.Palette.css(o.palStops) : MV.Palette.css(MV.Palette.named(o.palName)));
  const lookShot = o => shotHtml(MV.SCENES[o.scene] ? o.scene : 0);
  function markLook(n) { LK.on = n; qa('#presetList .vibe').forEach(b => b.classList.toggle('on', b.dataset.load === n)); }
  function renderPresets() {
    const m = looks(), names = Object.keys(m), list = q('#presetList');
    list.classList.toggle('edit', LK.edit);
    list.innerHTML = names.map((n, i) => (LK.edit
      ? `<div class="lookrow">${lookShot(m[n])}<input data-name="${esc(n)}" value="${esc(n)}" maxlength="40" aria-label="Rename ${esc(n)}"><button class="btn sm" data-del="${esc(n)}">Delete</button></div>`
      : `<button class="vibe" data-load="${esc(n)}" title="${esc(n)}${i < 9 ? ` (Shift+${i + 1})` : ''}"><span class="crop">${lookShot(m[n])}</span><em style="background:${lookCss(m[n])}"></em><b${n.length > 13 ? ' class="long"' : ''}>${esc(n)}</b></button>`)).join('');
    q('#lookEmpty').hidden = names.length > 0;
    q('#lookMore').hidden = !LK.edit;
    q('#bLookEdit').textContent = LK.edit ? 'Done' : names.length ? 'Edit' : 'Paste one';
    markLook(LK.on);
  }
  function loadLook(n) {
    const o = Object.assign({ instant: false }, looks()[n]), sc = o.scene, stay = S.hold || (DS.on && DS.chat);
    if (!o.app) return;
    delete o.scene;
    applyState(o);
    if (!stay && MV.SCENES[sc]) setScene(sc, true, true);
    markLook(n); deckUI(true); save();
    toast('Loaded ' + n + (stay ? (S.hold ? '. The scene is still held.' : '. The scene stays while you chat.') : ''));
  }
  function renameLook(from, to) {
    const m = looks(); to = to.trim();
    if (!to || to === from || !m[from]) return renderPresets();
    if (m[to]) { toast('You already have a look called ' + to); return renderPresets(); }
    store.set(PKEY, Object.fromEntries(Object.entries(m).map(([k, v]) => [k === from ? to : k, v])));   // keeps its place
    if (LK.on === from) LK.on = to;
    renderPresets(); toast('Renamed to ' + to);
  }
  q('#presetList').addEventListener('click', e => {
    const l = e.target.closest('[data-load]'), d = e.target.closest('[data-del]');
    if (l) loadLook(l.dataset.load);
    if (d && !d.classList.contains('bad')) {                       // asks first, and forgets you asked after a moment
      d.classList.add('bad'); d.textContent = 'Really?';
      setTimeout(() => { if (d.isConnected) { d.classList.remove('bad'); d.textContent = 'Delete'; } }, 3000);
    } else if (d) { const m = looks(); delete m[d.dataset.del]; store.set(PKEY, m); renderPresets(); toast('Deleted ' + d.dataset.del); }
  });
  q('#presetList').addEventListener('change', e => { if (e.target.dataset.name) renameLook(e.target.dataset.name, e.target.value); });
  q('#presetList').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.name) e.target.blur(); });
  function newLook(on) {
    q('#lookNew').hidden = !on; q('#bLookSave').hidden = on;
    if (!on) return;
    const m = looks(), base = VB.name || MV.SCENES[S.scene].name, inp = q('#presetName'); let n = base;
    for (let i = 2; m[n]; i++) n = base + ' ' + i;
    inp.value = n; lookName(); inp.focus(); inp.select();
  }
  const lookName = () => (q('#bPresetSave').textContent = looks()[q('#presetName').value.trim()] ? 'Replace' : 'Save');
  q('#presetName').addEventListener('input', lookName);
  q('#presetName').addEventListener('keydown', e => { if (e.key === 'Enter') q('#bPresetSave').click(); else if (e.key === 'Escape') newLook(false); });
  q('#bLookSave').addEventListener('click', () => newLook(true));
  q('#bLookCancel').addEventListener('click', () => newLook(false));
  q('#bLookEdit').addEventListener('click', () => { LK.edit = !LK.edit; q('#lookMore').hidden = !LK.edit; if (!LK.edit) q('#presetText').hidden = true; renderPresets(); });
  q('#bPresetSave').addEventListener('click', () => {
    const name = q('#presetName').value.trim() || 'Look ' + (Object.keys(looks()).length + 1);
    const m = looks(); m[name] = snapshot('look'); store.set(PKEY, m);
    newLook(false); LK.on = name; renderPresets(); toast('Saved ' + name);
  });
  async function copyText(text) {
    try { await panel.ownerDocument.defaultView.navigator.clipboard.writeText(text); return true; } catch (e) { return false; }
  }
  q('#bExport').addEventListener('click', async () => {
    const t = q('#presetText'), txt = JSON.stringify(snapshot('look'));
    t.hidden = false; t.value = txt; t.select();
    toast((await copyText(txt)) ? 'Copied. Paste it anywhere to keep or share it.' : 'Copy the text in the box');
  });
  q('#bImport').addEventListener('click', () => {
    const t = q('#presetText');
    if (t.hidden || !t.value.trim()) { t.hidden = false; t.value = ''; t.focus(); toast('Paste a look into the box, then press Paste one in again'); return; }
    try { applyState(JSON.parse(t.value)) ? toast('Look loaded. Press Save this look to keep it.') : toast('That isn\'t a MuVis look'); }
    catch (e) { toast('That text couldn\'t be read as a look'); }
  });
  q('#bReset').addEventListener('click', () => {
    HAND.clear(); VB.name = null; NX.pin = -1; NX.c = {}; S.hold = false; off.clear(); markOff(); markLook(null);
    qa('#vibes .vibe').forEach(b => b.classList.remove('on'));
    for (const k in P) { P[k].v = P[k].t = P[k].d; P[k].locked = P[k].mine = false; }
    for (const k in SEL) if (!SEL[k].dev) setSel(k, SEL[k].v);
    PAL.name = 'Synthwave';
    setScene(0, true); syncSliders(true); R.clearTrails(); toast('Everything is back to normal. Your favorites and saved looks are still here.', 4000);
  });

  function obsLink() {
    const u = new URL(location.href); u.search = ''; u.hash = '';
    const ps = new URLSearchParams();
    ps.set('obs', '1');
    if (MV.Audio.isDevice && devPref) ps.set('audio', devPref.label || 'default');
    if (V.channel !== 'mix') ps.set('ch', V.channel);
    if (V.transparent) ps.set('transparent', '1');
    if (V.res !== 'auto') ps.set('res', V.res);
    ps.set('fps', String(V.fps));
    if (P.gain.v !== 1) ps.set('gain', (+P.gain.v).toFixed(2));
    if (V.bandMode !== 'auto') ps.set('bands', 'manual');
    const bg = [0, 1, 2, 3, 4, 5].map(i => (+P['b' + i].v).toFixed(2));
    if (bg.some(x => x !== '1.00')) ps.set('bg', bg.join(','));
    ps.set('p', b64e(JSON.stringify(Object.assign(snapshot('look'), off.size ? { off: [...off] } : {}, V.pool === 'fav' ? { fav: [...fav] } : {}))));
    if (OV.title || OV.tag) {
      const ov = { title: OV.title, tag: OV.tag, V: {}, P: {} };
      for (const k in SEL) if (k.startsWith('ov')) ov.V[k] = V[k];
      for (const k in P) if (P[k].g === 'ov') ov.P[k] = +(+P[k].v).toFixed(3);
      ps.set('ov', b64e(JSON.stringify(ov)));
    }
    return u.toString() + '?' + ps.toString();
  }
  q('#bObsLink').addEventListener('click', async () => {
    const link = obsLink(), t = q('#obsLink');
    t.hidden = false; t.value = link; t.select();
    if (!MV.Audio.isDevice) toast('Tip: pick an audio input first so the link includes it.', 4000);
    else toast((await copyText(link)) ? 'Link copied. Paste it into an OBS Browser Source.' : 'Copy the link from the box');
  });
  renderPresets();

  // ================= CAPTURE =================
  let rec = null, recStart = 0, snapReq = false;
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 8000);
  }
  const stamp = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`; };
  q('#bRec').addEventListener('click', () => {
    if (rec) { rec.stop(); return; }
    if (!window.MediaRecorder) return toast('Recording isn\'t supported in this browser');
    const tracks = [...canvas.captureStream(60).getVideoTracks(), ...MV.Audio.recStream.getAudioTracks()];
    const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(m => MediaRecorder.isTypeSupported(m)) || '';
    const chunks = [];
    rec = new MediaRecorder(new MediaStream(tracks), mime ? { mimeType: mime, videoBitsPerSecond: 16e6 } : {});
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      const type = rec.mimeType || 'video/webm';
      download(new Blob(chunks, { type }), `muvis_${stamp()}.${type.includes('mp4') ? 'mp4' : 'webm'}`);
      rec = null; q('#bRec').classList.remove('rec'); q('#bRec').textContent = 'Record';
    };
    rec.start(250); recStart = performance.now();
    q('#bRec').classList.add('rec');
  });
  q('#bSnap').addEventListener('click', () => (snapReq = true));
  q('#bErr').addEventListener('click', async () => {
    const txt = `MuVis error report\n${navigator.userAgent}\n${ERRS.length ? ERRS.join('\n') : 'No errors recorded.'}`;
    toast((await copyText(txt)) ? (ERRS.length ? 'Error report copied. Paste it to whoever is helping you.' : 'No errors recorded so far.') : txt.slice(0, 300), 5000);
  });

  // ================= KEYBOARD =================
  function onKey(e) {
    const t = e.target;
    if (t && t.matches && t.matches('input:not([type=range]):not([type=checkbox]), select, textarea')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase(), digit = e.shiftKey && !(k >= '0' && k <= '9') && /^Digit([1-9])$/.exec(e.code || '');
    if (digit) { const n = Object.keys(looks())[digit[1] - 1]; if (n) loadLook(n); return; }
    if ((k === ' ' || k === 'enter') && t && t.matches && t.matches(':focus-visible') && t.closest('button, summary, input')) return;
    if (k === ' ') { e.preventDefault(); e.shiftKey ? S.prevScene !== undefined && setScene(S.prevScene, false, true) : skipNow(); }
    else if (k >= '1' && k <= '9') setScene(+k - 1, false, true);
    else if (k === '0') setScene(9, false, true);
    else if (k === 'r') randomize();
    else if (k === 'p') { HAND.add('palMode'); newPalette(); }
    else if (k === 'a') toggleHold();
    else if (k === 'f') fullscreen();
    else if (k === 'h') toggleUI();
    else if (k === 'o') { if (!popped) { const c = document.body.classList.contains('clean'); c ? setClean(false) : (setClean(true), toastAfterClean()); } }
    else if (k === 'escape') setClean(false);
    else if (k === '.') MV.Media.next();
    else if (k === ',') MV.Media.prev();
    else if (k === 'k') { sceneTransition(.5); const o = [1, 2, 3, 4, 6, 8, 12]; const i = o.indexOf(Math.round(P.kal.v)); P.kal.v = P.kal.t = o[(i + 1) % o.length]; P.kal.mine = true; toast('Kaleidoscope ×' + P.kal.v); }
    else if (k === 'm') handSel('mirror', (V.mirror + 1) % 4);
    else if (k === 'i') handSel('invert', !V.invert);
    else if (k === 'w') handSel('mono', !V.mono);
    else if (k === 'x') toggleMode('break');
    else if (k === 'c') toggleMode('chat');
    else if (k === 'b') toggleBlackout();
    else if (k === 't') tap();
    else if (k === 's' && !e.repeat) ST.hold = true;
    else if (k === '/') { e.preventDefault(); document.body.classList.remove('hideui'); findOpen(true); }
    else if (k === 'l') setSel('ovShow', V.ovShow === 'off' ? 'always' : 'off');
  }
  addEventListener('keydown', onKey);
  function onKeyUp(e) { if (e.key.toLowerCase() === 's') ST.hold = false; }
  addEventListener('keyup', onKeyUp);
  addEventListener('blur', () => (ST.hold = false));

  // ================= INTRO =================
  $('#intro').querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
    $('#intro').classList.add('gone');
    MV.Audio.ensure();
    const go = b.dataset.go;
    if (go === 'device') { openTab('sound'); refreshDevices(true); toast('Pick your music input, then press "Listen to this input"', 4500); }
    else if (go === 'song') goSong();
    else if (go === 'tab') goScreen(true);
    else if (go === 'stage') { openTab('show'); goStream(); goScreen(false); }
    else if (go === 'media') { openTab('media'); q('#fMedia').click(); }
  }));

  // ================= AUTO QUALITY =================
  // Watches the frame time and draws at a lower resolution when the GPU falls behind, so it never
  // gets pushed into a driver reset; creeps back up when there's headroom again.
  // Footage scenes and effect scenes are tracked apart: footage is cheap to draw and has to stay sharp.
  const AQ = { fx: 1, sharp: 1, slow: 0, fast: 0, avg: 16.7, kind: '', settle: 0, test: null, quietUntil: 0 };
  function autoQuality(dt, now) {
    const ms = dt * 1000, target = 1000 / (+V.fps || 60), kind = sharpNow() ? 'sharp' : 'fx';
    if (kind !== AQ.kind) { AQ.kind = kind; AQ.settle = now + 1500; AQ.test = null; AQ.slow = AQ.fast = 0; }
    if (!V.autoQ || now < AQ.settle || SX.t < 1) return;
    AQ.avg += (ms - AQ.avg) * .05;
    const min = kind === 'sharp' ? .75 : .5;
    // did drawing less actually help? If not, something else is holding the graphics card (a game), so take the sharpness back
    if (AQ.test && now > AQ.test.at) {
      if (AQ.avg > AQ.test.avg * .93) { AQ[kind] = AQ.test.was; AQ.quietUntil = now + 60000; }
      AQ.test = null; AQ.slow = 0;
    }
    if (AQ.avg > target * 1.35) { AQ.slow += dt; AQ.fast = 0; } else if (AQ.avg < target * 1.2) { AQ.fast += dt; AQ.slow = 0; }
    if (AQ.slow > 1.5 && !AQ.test && now > AQ.quietUntil && AQ[kind] > min) {
      AQ.test = { was: AQ[kind], avg: AQ.avg, at: now + 3000 };
      AQ[kind] = Math.max(min, AQ[kind] - .15); AQ.slow = 0;
    }
    if (AQ.fast > 6 && AQ[kind] < 1) { AQ[kind] = Math.min(1, AQ[kind] + .05); AQ.fast = 0; }
  }
  const OWN_KAL = new Set([4, 7, 8, 9, 16]), IS_KAL = new Set([11, 30, 55]);   // scenes that fold by themselves; scenes that already are a kaleidoscope
  const SPINS = new Set([8, 9, 11, 16, 30]);   // picture scenes that look right turning; the rest keep people upright
  const powerK = () => .3 + P.power.v * 1.4;   // 0.3 .. 1.7, 1 in the middle
  // is your own footage or photo the main thing on screen right now?
  const sharpNow = () => MV.Media.hasAny && !(DS.on && DS.phase === 'break' && V.stageHide) && (MV.SCENES[S.scene].m && !SPINS.has(S.scene));
  function drawScale() {
    const base = sharpNow() ? Math.min(V.eco ? .85 : 1, P.scale.v + .25) : Math.min(V.eco ? .6 : 1, P.scale.v);
    return Math.max(.35, base * (V.autoQ ? (sharpNow() ? AQ.sharp : AQ.fx) : 1));
  }

  // ================= RENDER LOOP =================
  let last = performance.now(), lastDraw = 0, frames = 0, fpsT = 0, uiT = 0, lastRate = 1;
  const STEP = { n: 0, at: 0, beat: 0, bar: 0 };
  const FL = { calm: 0, low: 0, kick: 0, pump: 0, sub: 0, bass: 0, mid: 0, mid2: 0, lvl: 0 };   // eased copies of the music, for anything that moves the picture
  const lerp = (a, b, k) => a + (b - a) * k;
  // calm vibes also get a slower spectrum, so bars and curtains of light swell instead of flicker
  let spS = null, spO = null;
  function calmSpec(calm, dt) {
    const sp = MV.Audio.spec;
    if (calm < .02) { spS = null; return sp; }
    if (!spS) { spS = Float32Array.from(sp); spO = new sp.constructor(sp.length); }
    const up = 1 - Math.exp(-dt / .16), down = 1 - Math.exp(-dt / .5);
    for (let i = 0; i < sp.length; i++) spO[i] = i < 512 ? lerp(sp[i], (spS[i] += (sp[i] - spS[i]) * (sp[i] > spS[i] ? up : down)), calm) : sp[i];   // the second half is the waveform: that stays as it is
    return spO;
  }
  const mini = q('#miniSpec').getContext('2d');
  const beatDot = q('#beatDot');
  let accCss = '#8be0ff';

  function frame(now) {
    requestAnimationFrame(frame);
    try { frameBody(now); } catch (e) { reportError('render', e); }
  }
  function frameBody(now) {
    const cap = +V.fps;
    if (cap) {
      // keep the average on target even when the display's refresh isn't a multiple of it (144 Hz used to give 48)
      const iv = 1000 / cap;
      if (now - lastDraw < iv - 1) return;
      lastDraw = Math.max(lastDraw + iv, now - iv);
    } else lastDraw = now;
    const dt = Math.min(.1, (now - last) / 1000); last = now;

    const glide = .15 * Math.pow(5 / .15, P.smooth.v);   // 0.15 s .. 5 s
    const k = Math.min(1, dt / glide);
    for (const n in P) { const p = P[n]; if (p.step < 1) p.v += (p.t - p.v) * k; }
    trackImagePalette(now);
    wantTick();
    if (V.beatSrc === 'tap' && TAP.bpm) { S.beatPh += dt * TAP.bpm / 60; if (S.beatPh >= 1) { S.beatPh -= 1; MV.Audio.forceBeat(TAP.bpm); } }
    strobeTick(now);
    S.black += ((S.blackT ? 1 : 0) - S.black) * Math.min(1, dt * 4);
    overlayTick(now, dt);
    MV.Palette.ease(PAL.cur, PAL.tgt, Math.min(1, dt / (glide * 1.2)));
    if (SX.t < 1) SX.t = Math.min(1, SX.t + dt / SX.dur * (1 + MV.Audio.out.beat * 2));   // lurches forward on each beat
    S.palAt = ((S.palAt || 0) + dt * (.004 + P.colorSpeed.v * .035)) % 1;        // the color family drifts through the palette
    R.setPalette(MV.Palette.build(PAL.cur, P.colorRange.v, S.palAt));

    const A = MV.Audio.update(dt, now / 1000, P.sens.v, P.gain.v);
    const sp = P.speed.v;
    FL.lvl += (A.level - FL.lvl) * Math.min(1, dt * 3);           // speeds up and slows down smoothly instead of lurching on every kick
    S.T += dt * sp * (.6 + FL.lvl * .9) * (.72 + energy() * .45);   // slows in breakdowns, picks up on drops
    for (let i = 0; i < 6; i++) MV.Audio.bandGain[i] = P['b' + i].v;
    S.colorT += dt * P.colorSpeed.v * (.4 + A.upMid * 1.3);     // upper mids push color
    S.juliaPh += dt * sp * (.05 + A.lowMid * .35);              // lower mids drift fractals
    S.rotAcc = (S.rotAcc || 0) + dt * sp * A.lowMid * .12;       // ...and spin the view
    S.mRot += dt * P.mSpin.v;
    if (S.scene === 1) {
      S.zoomLn += dt * sp * (.14 + FL.sub * .2 + FL.bass * .15);
      if (S.zoomLn > 9.5) { S.zoomLn = 0; S.spot = Math.floor(Math.random() * MANDEL_SPOTS.length); }
    }
    const rdt = Math.min(2, (now - (S.lastTick || now)) / 1000); S.lastTick = now;   // real time, even when frames are slow
    if (autoOn() && pace().secs) {
      S.autoTimer += rdt;
      if (S.autoTimer >= pace().secs - .02) { S.autoTimer = 0; S.pendingAt = now; if (pace().mine) autoScene('timer'); else S.pending = 'timer'; }   // your seconds: right on time; Auto: on the next beat
    }
    // a waiting scene change happens on the next beat; with no beat for 2 s it just happens
    if (S.pending && now - (S.lastBeatAt || 0) > 2000 && now - (S.pendingAt || now) > 2000) autoScene(S.pending);
    if (S.pending && !S.pendingAt) S.pendingAt = now;

    // slideshow timing
    const Mm = MV.Media;
    if (V.advance !== 'auto') Mm.opts.xTime = P.xTime.v;
    autoEditTick(dt, A);
    if (Math.abs(P.vRate.v - lastRate) > .01) { lastRate = P.vRate.v; Mm.setRate(lastRate); }
    if (!Mm.live && Mm.lib.items.length > 1) {
      const cur = Mm.current;
      const timed = V.advance === 'timer' || (V.advance === 'videoEnd' && !cur.isVideo);
      if (timed && cur.el) { S.slideT += dt; if (S.slideT >= P.slideSecs.v) { S.slideT = 0; Mm.next(); } }
    }
    Mm.tick(dt * (1 + MV.Audio.out.beat * 1.5));
    const M = Mm.upload(R.gl, R.mediaTex);
    const kbDur = V.advance === 'timer' ? P.slideSecs.v : V.advance === 'auto' ? 8 : 12;
    const kbAmt = M.A.stream ? 0 : P.kb.v;                         // no drifting on live footage: it has its own movement
    const kbA = Mm.kenBurns(M.A, now, kbDur, kbAmt), kbB = Mm.kenBurns(M.B, now, kbDur, M.B.stream ? 0 : P.kb.v);

    musicProfile(dt);
    matchMusic(now, dt);
    stageTick(now);
    reconnectTick(now);
    audioTick(now);
    autoQuality(dt, now);
    const footage = M.hasA || M.hasB, pw = powerK(), chatty = DS.on && DS.chat;
    const scNow = MV.SCENES[S.scene];
    const onYou = DS.on && footage && (DS.chat || scNow.chat || (scNow.dance && (DS.phase === 'dance' || S.want >= 0)));       // keep the dancer upright, unwarped and readable
    const resting = DS.on && !onYou;
    const clean = chatty || scNow.chat, by = k => !clean && (P[k].mine || P[k].locked), clearV = clamp(P.clear.v + (.5 - P.power.v) * .5, 0, 1);      // set by hand: used in full, also on a stream. More Intensity = more effect on you
    // Kaleidoscope works in every scene: the ones that don't fold themselves get it on the finished picture
    const foldsItself = OWN_KAL.has(S.scene), kalN = !clean && !(IS_KAL.has(S.scene) && !by('kal')) ? Math.round(P.kal.v) : 1;
    if ((DS.on || scNow.dance === 2 || scNow.past) && M.hasA && M.A.isVideo) R.recordHistory(now, M.A.i);
    R.resize(drawScale(), V.res === 'auto' ? null : V.res.split('x').map(Number));

    const d = V.eco ? Math.min(.25, P.detail.v) : P.detail.v, jr = .7885 + FL.bass * .012, tnow = (now / 1000) % 3600;
    // easy on the eyes: halve beat jolts, cap flashes and zoom pulses
    const soft = V.comfort;
    const beatV = (soft ? A.beat * .85 : A.beat) * (chatty ? .35 : Math.min(1.35, .4 + pw * .6)) * (knowsBar() ? (A.bar === 0 ? 1.1 : .92) : 1) * (1 - FL.calm * .4);   // the first beat of the bar hits a little harder
    // Calm vibes get a slower, softer version of the low end, so they sway instead of jump.
    const grp = (vibeDef() || {}).grp, calm = FL.calm += ((grp === 'Calm' ? 1 : 0) - FL.calm) * Math.min(1, dt * 2);
    const flow = (k, v, up, down) => (FL[k] += (v - FL[k]) * (1 - Math.exp(-dt / (v > FL[k] ? up : down))));
    const react = .6 + .8 * P.power.v;                            // Intensity also sets how hard the scenes react
    const bassV = lerp(A.bass, flow('bass', A.bass, .16, .5), calm) * react, midBassV = lerp(flow('mid', A.midBass, .08, .3), flow('mid2', A.midBass, .3, .8), calm);
    // The bounce follows the kick, not how loud the bass is: a long bass note would just hold the picture zoomed in.
    flow('sub', Math.min(1, A.sub), .1, .4);
    const lo = Math.min(1.1, Math.max(A.sub, A.bass * .85)); flow('low', lo, .9, .35);
    const kick = Math.max(clamp((lo - FL.low * .9 - .03) * 2.4, 0, 1), Math.min(1, A.beat) * .9);
    flow('kick', kick, lerp(.035, .10, calm), lerp(.17, .42, calm)); flow('pump', FL.kick, .035, .035);
    const pump = FL.pump * P.bounce.v * .16 * lerp(1, .6, calm) * (onYou ? .85 : 1) * (chatty ? 0 : Math.min(1.25, .5 + pw * .5));
    // effects breathe with the song: quieter parts calm down, drops hit harder
    S.eF = energy();
    S.hit = (S.hit || 0) * Math.exp(-dt * .9);                    // a drop lands with a couple of seconds of extra glow
    const eF = S.eF;
    // a slower count for scenes that change shape on the beat: every beat, or every other one above ~94 BPM, so at most
    // about 1.5 a second; every 4th step starts on the first beat of a bar. Keeps going without a beat.
    const stepTo = n => { STEP.at = now; STEP.n = n % 4096; if (STEP.n % 4 === 0) STEP.bar = now; };
    if (S.lastBeatAt !== STEP.beat) {
      STEP.beat = S.lastBeatAt;
      const every = beatSecs() < .64 ? 2 : 1, n = Math.floor(S.beatN / every);
      if (S.beatN % every === 0 && now - STEP.at > 600 && n % 4096 !== STEP.n) stepTo(n);
    } else if (now - STEP.at > 2600) stepTo(STEP.n + 1);
    R.draw(S.scene, calmSpec(calm, dt), {
      T: S.T, uTime: tnow, uDt: dt, uBass: bassV, uMid: A.mid, uHigh: A.high, uLevel: A.level, uBeat: beatV,
      uSub: A.sub, uPump: pump, uMidBass: midBassV, uLowMid: A.lowMid, uUpMid: A.upMid,
      uHasMedia: footage && !(DS.on && DS.phase === 'break' && V.stageHide) ? 1 : 0, uYouOn: onYou ? 1 : 0, uClear: scNow.chat ? 1 : onYou && (MV.SCENES[S.scene].clr || S.scene >= 43) ? clearV : 0, uHasB: M.hasB ? 1 : 0,
      uAspA: M.A.aspect, uAspB: M.B.aspect, uFlipA: M.A.flip ? 1 : 0, uFlipB: M.B.flip ? 1 : 0,
      uXf: M.xf, uXType: M.xType, uKBz: kbA.z, uKBpan: kbA.pan, uKBzB: kbB.z, uKBpanB: kbB.pan,
      uFit: V.fit, uTiles: Math.round(P.tiles.v), uMZoom: P.mZoom.v, uMRot: onYou && !by('mSpin') ? 0 : S.mRot,
      uBright: P.mBright.v, uContrast: P.mContrast.v, uSat: P.mSat.v, uCMode: onYou && (clean || !HAND.has('cmode')) ? 0 : V.cmode, uEdge: P.mEdge.v,
      uMPix: onYou && !by('mPix') ? 0 : P.mPix.v, uKey: P.mKey.v, uMFlash: soft ? Math.min(P.mFlash.v, .3) : P.mFlash.v,
      uSx: SX.t, uSxType: SX.type, uCrisp: P.crisp.v, uFb: chatty || scNow.chat ? 0 : onYou && !by('fb') ? P.fb.v * (1 - clearV * .4) : P.fb.v, uFbZoom: P.fbZoom.v + pump * .05, uFbRot: P.fbRot.v + A.lowMid * .006 * (P.fbRot.v < 0 ? -1 : 1), uFbHue: P.fbHue.v,
      uWarp: chatty ? 0 : P.warp.v * pw, uMediaMix: P.mediaMix.v, uMediaLayer: DS.on ? 0 : P.mediaLayer.v, uMediaDisp: onYou && !by('mediaDisp') ? 0 : P.mediaDisp.v,
      uBlend: V.blend, uKal: foldsItself && !onYou ? Math.round(P.kal.v) : 1, uColorT: S.colorT, uFn: S.fn,
      uIterJ: 48 + d * 140, uIterM: (90 + S.zoomLn * 30) * (.6 + d * .8), uIterK: 8 + d * 14,
      uZoom: 1.6 * Math.exp(-S.zoomLn), uRot: onYou ? 0 : MV.SCENES[S.scene].m && footage && !SPINS.has(S.scene) ? Math.sin(S.T * .07) * .1 : Math.sin(S.T * .07) * .6 + S.rotAcc,
      uC: [jr * Math.cos(S.juliaPh), jr * Math.sin(S.juliaPh)],
      uCenter: MANDEL_SPOTS[S.spot],
      uK: [.8 + .15 * Math.sin(S.T * .13) + FL.bass * .04, .7 + .15 * Math.cos(S.T * .11)],
      uTint: P.tint.v,
      uLift: Math.min(1.15, eF * (.5 + pw * .5)), uStep: STEP.n, uStepT: Math.min(9, (now - STEP.at) / 1000), uBarT: Math.min(20, (now - STEP.bar) / 1000),
      uRip: rip,
    }, {
      uChroma: (chatty ? .1 : pw) * P.chroma.v * (onYou && !by('chroma') ? 1 - clearV * .4 : 1) * (.7 + .5 * eF), uHue: P.hue.v, uVign: P.vign.v, uMirror: onYou && (clean || !HAND.has('mirror')) ? 0 : V.mirror,
      uKalN: foldsItself && !onYou ? 1 : kalN, uKalA: (S.T * .06) % 6283.18, uKalWin: onYou ? clamp(clearV * 1.25, 0, .84) : 0, uBend: by('warp') && !chatty && !MV.SCENES[S.scene].soft ? P.warp.v * pw * .028 * (.5 + midBassV) : 0, uInvert: V.invert ? 1 : 0,
      uBeat: beatV, uFlash: (chatty ? 0 : pw) * (soft ? Math.min(P.flash.v, .35) : P.flash.v) * (.45 + .8 * eF), uGuard: soft ? 1 : 0, emaK: Math.min(1, dt * 1.4), uPoster: Math.round(P.poster.v), uHigh: A.high,
      uLimit: P.limit.v * (onYou ? .35 : 1), uMono: V.mono ? 1 : 0, uMonoHard: P.monoHard.v, uStrobe: chatty ? (V.strobeKind === 2 ? 1 : 0) : ST.value, uStrobeKind: V.strobeKind, uBlack: S.black,
      uOvOn: OV.empty ? 0 : 1, uOvAlpha: OV.alpha, uOvPulse: beatV * P.ovPulse.v * .08, uOvStyle: V.ovStyle === 1 ? 1 : 0, uOvGlow: P.ovGlow.v, uOvKeep: V.ovKeep ? 1 : 0, uOvAnchor: OV.anchor,
      uVib: P.vib.v, uPunch: P.punch.v, uGlow: (chatty ? .4 : .6 + pw * .4) * P.glow.v * (1 + A.upMid * .6) * (.85 + .3 * eF + (S.hit || 0) * .5), uGrain: P.grain.v, uAlpha: V.transparent ? 1 : 0, uTime: tnow, uBright: P.oBright.v,
    }, M.A.i, M.B.i);

    if (snapReq) { snapReq = false; canvas.toBlob(b => b && download(b, `muvis_${stamp()}.png`), 'image/png'); }

    // ---- UI (skipped when nobody can see the panel) ----
    const panelVisible = popped || !(document.body.classList.contains('hideui') || document.body.classList.contains('clean'));
    if (panelVisible) {
      devTick(A);
      hearTick(A, now);
      beatDot.style.opacity = .15 + A.beat * .85;
      if (!panel.classList.contains('slim')) {
      const cw = mini.canvas.width, ch = mini.canvas.height, n = 25, bw = cw / n;
      mini.clearRect(0, 0, cw, ch);
      mini.fillStyle = accCss;
      for (let i = 0; i < n; i++) {
        const v = MV.Audio.spec[Math.floor(i * 18)] / 255;
        const h = Math.max(2, v * ch);
        mini.globalAlpha = .35 + v * .65;
        mini.fillRect(i * bw + 1, (ch - h) / 2, bw - 4, h);
      }
      mini.globalAlpha = 1;
      }
    }
    frames++; fpsT += dt; uiT += dt;
    if (uiT > .25) {
      uiT = 0;
      if (panelVisible) syncSliders();
      accCss = MV.Palette.accent(PAL.cur);
      if (panelVisible) { const pn = q('#palNow'); if (pn) pn.style.background = MV.Palette.css(PAL.cur); }
      document.documentElement.style.setProperty('--acc', accCss);
      if (popped) panel.ownerDocument.documentElement.style.setProperty('--acc', accCss);
      stageUI(); deckUI();
      const bpm = q('#chipBpm');
      bpm.hidden = !A.steady; if (A.steady) bpm.textContent = A.bpm + ' BPM';
      if (rec) { const s = Math.floor((now - recStart) / 1000); q('#bRec').textContent = `Stop ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
    }
    if (fpsT > 1) {
      const sc = drawScale();
      q('#fps').textContent = `${Math.round(frames / fpsT)} fps · ${canvas.width}×${canvas.height} · drawing at ${Math.round(sc * 100)}%${V.autoQ && (sharpNow() ? AQ.sharp : AQ.fx) < .99 ? ' (auto)' : ''}`;
      frames = 0; fpsT = 0;
    }
  }

  // ================= STARTUP =================
  setScene(0, true);
  const saved = OBS ? null : store.get(KEY);
  if (saved) { applyState(saved); if (saved.tab) openTab(saved.tab); }
  if (url.get('p')) { try { applyState(JSON.parse(b64d(url.get('p')))); } catch (e) { console.warn('bad preset in URL', e); } }
  if (url.get('ch')) setSel('channel', url.get('ch'));
  if (url.get('transparent')) setSel('transparent', url.get('transparent') !== '0');
  if (url.get('res')) setSel('res', url.get('res'));
  if (url.get('fps')) setSel('fps', +url.get('fps'));
  if (url.get('gain')) P.gain.v = P.gain.t = clamp(+url.get('gain'), 0, 4);
  if (url.get('bands')) setSel('bandMode', url.get('bands') === 'manual' ? 'manual' : 'auto');
  if (url.get('bg')) url.get('bg').split(',').forEach((x, i) => { const p = P['b' + i]; if (p && isFinite(+x)) p.v = p.t = clamp(+x, 0, 3); });
  if (url.has('scene')) setScene(+url.get('scene') - 1, true);
  if (url.get('ov')) { try { const ov = JSON.parse(b64d(url.get('ov'))); for (const k in ov.V || {}) setSel(k, ov.V[k]); for (const k in ov.P || {}) if (P[k]) P[k].v = P[k].t = +ov.P[k]; setOverlayContent(ov); } catch (e) { console.warn('bad overlay in URL', e); } }
  for (const k in SEL) selUI[k] && selUI[k]();
  syncSliders(true); autoUI();
  palUI(); showHint(); tapUI();

  (async () => {
    const want = url.get('audio');
    if (want) {
      try {
        const r = await MV.Audio.useDevice(null, want === 'default' ? null : want);
        devPref = { id: r.id, label: r.label };
      } catch (e) { console.warn('MuVis: could not open audio input', want, e); }
    } else if (devPref && !OBS) {
      // reconnect to the input you picked last time (the browser asks again if it forgot)
      devBusy = true; devStatus('Reconnecting to ' + (devPref.label === 'default' ? 'the default input' : devPref.label) + '…', '');
      try { await MV.Audio.useDevice(devPref.id === 'default' ? null : devPref.id, devPref.label === 'default' ? null : devPref.label); }
      catch (e) { console.warn(e); devBusy = false; devStatus('Couldn\'t reconnect to ' + devPref.label + '. Pick it again above.', 'err'); }
      devBusy = false;
    }
    refreshDevices(false);
  })();

  paceUI();
  if (OBS || saved) $('#intro').classList.add('gone');
  stageUI(); deckUI(true); primeScenes();
  requestAnimationFrame(frame);

  MV.app = { handSel, off, setOff, scenePool, stagePool, upNext, nextScene, loadLook, openTab, randomize, setScene, P, V, S, ST, OV, R, snapshot, applyState, applyVibe, setSel, VIBES, MT, SX, DS, RL, AQ, NX, HAND, plan, setMode };   // handy from the console
})();
