// MuVis — app: parameters, randomness/autopilot, UI wiring, render loop.
(() => {
  const $ = s => document.querySelector(s);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  // ---------- tiny event bus ----------
  const subs = {};
  MV.on = (n, f) => (subs[n] = subs[n] || []).push(f);
  MV.emit = (n, v) => (subs[n] || []).forEach(f => f(v));

  // ---------- toast ----------
  let toastT;
  function toast(msg, ms = 2200) {
    const t = $('#toast');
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

  // ---------- parameters ----------
  // rand: [min,max] range used by Randomize. No rand = never randomized.
  const P = {
    speed:      { g: 'motion', label: 'Motion speed',      min: 0,    max: 3,    v: 1 },
    colorSpeed: { g: 'motion', label: 'Color speed',       min: 0,    max: 1,    v: .15, rand: [.03, .4] },
    hue:        { g: 'motion', label: 'Hue shift',         min: 0,    max: 6.283, v: 0,  rand: [0, 6.283] },
    warp:       { g: 'motion', label: 'Warp',              min: 0,    max: 2,    v: .5,  rand: [0, 1.4] },
    kal:        { g: 'motion', label: 'Kaleidoscope',      min: 1,    max: 16,   v: 1,   step: 1, randFn: () => Math.random() < .45 ? 1 : pick([2, 3, 4, 5, 6, 8, 12]) },
    detail:     { g: 'motion', label: 'Fractal detail',    min: 0,    max: 1,    v: .5 },
    pulse:      { g: 'motion', label: 'Bass pulse',        min: 0,    max: 2,    v: 1,   rand: [.3, 1.6] },
    fb:         { g: 'trails', label: 'Trail length',      min: 0,    max: .985, v: .85, rand: [.55, .96] },
    fbZoom:     { g: 'trails', label: 'Trail zoom',        min: .94,  max: 1.06, v: 1.012, rand: [.985, 1.035] },
    fbRot:      { g: 'trails', label: 'Trail spin',        min: -.05, max: .05,  v: .004, rand: [-.02, .02] },
    fbHue:      { g: 'trails', label: 'Trail hue drift',   min: 0,    max: .2,   v: .02, rand: [0, .07] },
    mediaMix:   { g: 'media',  label: 'Media inside fractal', min: 0, max: 1,    v: .6,  rand: [.2, 1] },
    mediaLayer: { g: 'media',  label: 'Media layer',       min: 0,    max: 1,    v: .5 },
    mediaDisp:  { g: 'media',  label: 'Media melt',        min: 0,    max: 1,    v: 0,   rand: [0, .6] },
    chroma:     { g: 'post',   label: 'RGB split',         min: 0,    max: 3,    v: .6,  rand: [0, 1.6] },
    vign:       { g: 'post',   label: 'Vignette',          min: 0,    max: 1,    v: .4 },
    flash:      { g: 'post',   label: 'Beat flash',        min: 0,    max: 1,    v: .3 },
    poster:     { g: 'post',   label: 'Posterize',         min: 0,    max: 16,   v: 0,   step: 1 },
    autoN:      { g: 'random', label: 'Autopilot every N', min: 2,    max: 64,   v: 14,  step: 1 },
    chaos:      { g: 'random', label: 'Chaos (beat nudges)', min: 0,  max: 1,    v: .35 },
    sens:       { g: 'perf',   label: 'Audio sensitivity', min: .2,   max: 3,    v: 1.2 },
    scale:      { g: 'perf',   label: 'Render quality',    min: .35,  max: 1,    v: .75 },
  };
  for (const k in P) { const p = P[k]; p.t = p.v; p.step = p.step || (p.max - p.min) / 200; }

  // ---------- palettes (iq-style cosine) ----------
  const PRESETS = [
    [[.5,.5,.5],[.5,.5,.5],[1,1,1],[0,.33,.67]],
    [[.5,.5,.5],[.5,.5,.5],[1,1,1],[0,.1,.2]],
    [[.5,.5,.5],[.5,.5,.5],[1,1,1],[.3,.2,.2]],
    [[.5,.5,.5],[.5,.5,.5],[1,1,.5],[.8,.9,.3]],
    [[.5,.5,.5],[.5,.5,.5],[1,.7,.4],[0,.15,.2]],
    [[.5,.5,.5],[.5,.5,.5],[2,1,0],[.5,.2,.25]],
    [[.8,.5,.4],[.2,.4,.2],[2,1,1],[0,.25,.25]],
  ];
  function randPalette() {
    if (Math.random() < .4) return PRESETS[Math.floor(Math.random() * PRESETS.length)].map(v => v.slice());
    return [
      [0, 0, 0].map(() => rand(.35, .65)),
      [0, 0, 0].map(() => rand(.3, .55)),
      [0, 0, 0].map(() => pick([.5, 1, 1, 1.5, 2]) * rand(.8, 1.2)),
      [0, 0, 0].map(() => Math.random()),
    ];
  }
  let pal = PRESETS[0].map(v => v.slice()), palT = pal.map(v => v.slice());
  function newPalette() { palT = randPalette(); }

  // ---------- scene state ----------
  const MANDEL_SPOTS = [
    [-0.743643887037151, 0.13182590420533],
    [-0.10109636384562, 0.95628651080914],
    [-1.2505704, 0.0201216],
    [-0.7746806106269, -0.1374168856037],
    [0.001643721971153, -0.822467633298876],
    [-1.768778833, -0.001738996],
  ];
  const S = {
    scene: 0, T: 0, colorT: 0, juliaPh: rand(0, 6.28), zoomLn: 0, spot: 0,
    mirror: 0, invert: 0, blend: 0, auto: 'timer', autoTimer: 0, beatCount: 0,
  };

  function setScene(i, quiet) {
    S.scene = (i + MV.SCENES.length) % MV.SCENES.length;
    document.querySelectorAll('#scenes .btn').forEach((b, j) => b.classList.toggle('on', j === S.scene));
    if (S.scene === 1) { S.zoomLn = 0; S.spot = Math.floor(Math.random() * MANDEL_SPOTS.length); }
    if (!quiet) toast(MV.SCENES[S.scene]);
  }

  function randomize(quiet) {
    let s; do { s = Math.floor(Math.random() * MV.SCENES.length); } while (s === S.scene);
    setScene(s, true);
    for (const k in P) {
      const p = P[k];
      if (p.locked) continue;
      if (p.randFn) p.t = p.v = p.randFn();
      else if (p.rand) p.t = rand(p.rand[0], p.rand[1]);
    }
    newPalette();
    S.juliaPh = rand(0, 6.28);
    if (!quiet) toast('🎲 ' + MV.SCENES[S.scene]);
  }

  // small random nudges on each beat, scaled by Chaos
  function chaosNudge() {
    const c = P.chaos.v;
    if (c <= 0) return;
    const keys = Object.keys(P).filter(k => P[k].rand && !P[k].locked);
    for (let n = 0; n < 2; n++) {
      const p = P[pick(keys)];
      const span = p.rand[1] - p.rand[0];
      p.t = clamp(p.t + (Math.random() - .5) * span * c * .6, p.min, p.max);
    }
    if (Math.random() < c * .12) newPalette();
    if (!P.kal.locked && Math.random() < c * .05) P.kal.t = P.kal.v = P.kal.randFn();
  }

  MV.Audio.onBeat(() => {
    chaosNudge();
    if (S.auto === 'beats' && ++S.beatCount >= P.autoN.v) { S.beatCount = 0; randomize(true); }
  });

  // ---------- UI: sliders ----------
  const sliderEls = {};
  for (const k in P) {
    const p = P[k], host = $('#g-' + p.g);
    if (!host) continue;
    const d = document.createElement('div');
    d.className = 'sl';
    d.innerHTML = `<div class="top"><span class="name" title="Click to lock from randomizing">${p.label}</span><span class="val"></span></div>
      <input type="range" id="p-${k}" min="${p.min}" max="${p.max}" step="${p.step}" value="${p.v}">`;
    const inp = d.querySelector('input'), val = d.querySelector('.val');
    inp.addEventListener('input', () => { p.v = p.t = +inp.value; val.textContent = fmt(p); });
    inp.addEventListener('pointerdown', () => (p.drag = true));
    inp.addEventListener('pointerup', () => (p.drag = false));
    d.querySelector('.name').addEventListener('click', () => { p.locked = !p.locked; d.classList.toggle('locked', p.locked); });
    host.appendChild(d);
    val.textContent = fmt(p);
    sliderEls[k] = { inp, val };
  }
  function fmt(p) { return p.step >= 1 ? String(Math.round(p.v)) : (+p.v).toFixed(Math.abs(p.max) < .2 ? 3 : 2); }
  function syncSliders() {
    for (const k in sliderEls) {
      const p = P[k], e = sliderEls[k];
      if (p.drag || document.activeElement === e.inp) continue;
      e.inp.value = p.v; e.val.textContent = fmt(p);
    }
  }

  // scenes grid
  $('#scenes').innerHTML = MV.SCENES.map((n, i) => `<button class="btn" title="Key ${i + 1}">${n}</button>`).join('');
  document.querySelectorAll('#scenes .btn').forEach((b, i) => b.addEventListener('click', () => setScene(i)));
  setScene(0, true);

  // selects
  $('#blend').addEventListener('change', e => (S.blend = +e.target.value));
  $('#mirror').addEventListener('change', e => (S.mirror = +e.target.value));
  $('#invert').addEventListener('change', e => (S.invert = e.target.checked ? 1 : 0));
  $('#auto').addEventListener('change', e => { S.auto = e.target.value; S.autoTimer = 0; S.beatCount = 0; });

  $('#bRand').addEventListener('click', () => randomize());
  $('#bPal').addEventListener('click', () => { newPalette(); toast('New palette'); });
  $('#bClearTrails').addEventListener('click', () => R.clearTrails());

  // ---------- sources ----------
  const aud = $('#aud');
  MV.on('audio', l => { $('#sAudio').textContent = l; ['bMic', 'bSong', 'bTabAudio'].forEach(id => $('#' + id).classList.remove('on')); });
  MV.on('media', l => { $('#sMedia').textContent = l; $('#bVidAudio').hidden = MV.Media.state.el !== MV.Media.vidFile; });

  function explain(err, what) {
    const blocked = /NotAllowed|Permission|denied|policy/i.test(err && (err.name + err.message));
    if (err && err.name === 'NotAllowedError' && what === 'Screen') return toast('Screen share cancelled');
    toast(blocked
      ? `${what} was blocked. Allow it in the browser's address bar. If this page is embedded somewhere, open it on its own (or run index.html locally).`
      : `${what} failed: ${err && err.message || err}`, 6000);
  }

  async function goMic() {
    try { await MV.Audio.useMic(); aud.pause(); $('#bMic').classList.add('on'); toast('Listening to the microphone'); }
    catch (e) { explain(e, 'Microphone'); }
  }
  function goSong() { MV.Audio.ensure(); $('#fAudio').click(); }
  function playSong(file) {
    aud.src = URL.createObjectURL(file); aud.hidden = false;
    aud.play().catch(() => {});
    MV.Audio.useElement(aud, '♪ ' + file.name);
    $('#bSong').classList.add('on');
  }
  async function goScreen(forAudio) {
    MV.Audio.ensure();
    try {
      const stream = await MV.Media.screen();
      if (MV.Audio.useStreamAudio(stream, 'Shared audio')) { aud.pause(); $('#bTabAudio').classList.add('on'); toast('Using the shared audio and video'); }
      else toast(forAudio ? 'No audio came through. Pick a tab and tick "Share audio" in the picker.' : 'Screen added (no audio shared)', 5000);
    } catch (e) { explain(e, 'Screen'); }
  }
  async function goCam() {
    try { await MV.Media.camera(); toast('Camera on'); } catch (e) { explain(e, 'Camera'); }
  }
  function handleFile(f) {
    if (!f) return;
    const url = URL.createObjectURL(f);
    if (f.type.startsWith('audio/')) { MV.Audio.ensure(); playSong(f); }
    else if (f.type.startsWith('video/')) { MV.Media.loadVideo(url, f.name); toast('Video loaded. Click "Use this video\'s sound" to make it drive the visuals.', 4000); }
    else if (f.type.startsWith('image/')) MV.Media.loadImage(url, f.name).catch(() => toast('Could not read that image'));
    else toast('That file type isn\'t supported');
  }

  $('#bMic').addEventListener('click', goMic);
  $('#bSong').addEventListener('click', goSong);
  $('#bTabAudio').addEventListener('click', () => goScreen(true));
  $('#bMedia').addEventListener('click', () => $('#fMedia').click());
  $('#bCam').addEventListener('click', goCam);
  $('#bScreen').addEventListener('click', () => goScreen(false));
  $('#bClear').addEventListener('click', () => MV.Media.clear());
  $('#bVidAudio').addEventListener('click', () => {
    const v = MV.Media.vidFile; v.muted = false; v.play().catch(() => {});
    MV.Audio.useElement(v, 'Video soundtrack'); aud.pause();
  });
  $('#fAudio').addEventListener('change', e => { handleFile(e.target.files[0]); e.target.value = ''; });
  $('#fMedia').addEventListener('change', e => { handleFile(e.target.files[0]); e.target.value = ''; });

  // drag & drop
  let dragN = 0;
  addEventListener('dragenter', e => { e.preventDefault(); dragN++; document.body.classList.add('dragging'); });
  addEventListener('dragleave', () => { if (--dragN <= 0) { dragN = 0; document.body.classList.remove('dragging'); } });
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => {
    e.preventDefault(); dragN = 0; document.body.classList.remove('dragging');
    [...e.dataTransfer.files].forEach(handleFile);
  });

  // intro
  document.querySelectorAll('#intro [data-go]').forEach(b => b.addEventListener('click', () => {
    $('#intro').classList.add('gone');
    MV.Audio.ensure();
    ({ mic: goMic, song: goSong, tab: () => goScreen(true), demo: () => {} })[b.dataset.go]();
  }));

  // ---------- UI visibility ----------
  function toggleUI() { document.body.classList.toggle('hideui'); }
  $('#toggle').addEventListener('click', toggleUI);
  let idleT;
  addEventListener('pointermove', () => {
    document.body.classList.remove('idle'); clearTimeout(idleT);
    idleT = setTimeout(() => document.body.classList.add('idle'), 2000);
  });

  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => toast('Fullscreen isn\'t allowed here'));
  }
  $('#bFull').addEventListener('click', fullscreen);

  // ---------- record & snapshot ----------
  let rec = null, recStart = 0;
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  $('#bRec').addEventListener('click', () => {
    if (rec) { rec.stop(); return; }
    if (!window.MediaRecorder) return toast('Recording isn\'t supported in this browser');
    const tracks = [...canvas.captureStream(60).getVideoTracks(), ...MV.Audio.recStream.getAudioTracks()];
    const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
      .find(m => MediaRecorder.isTypeSupported(m)) || '';
    const chunks = [];
    rec = new MediaRecorder(new MediaStream(tracks), mime ? { mimeType: mime, videoBitsPerSecond: 12e6 } : {});
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      const type = rec.mimeType || 'video/webm';
      download(new Blob(chunks, { type }), `muvis-${stamp()}.${type.includes('mp4') ? 'mp4' : 'webm'}`);
      rec = null; $('#bRec').classList.remove('rec'); $('#bRec').textContent = '● Record';
    };
    rec.start(250); recStart = performance.now();
    $('#bRec').classList.add('rec');
  });
  let snapReq = false;
  $('#bSnap').addEventListener('click', () => (snapReq = true));

  // ---------- keyboard ----------
  addEventListener('keydown', e => {
    if (e.target.tagName === 'SELECT' || (e.target.tagName === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); setScene(S.scene + 1); }
    else if (k >= '1' && k <= '8') setScene(+k - 1);
    else if (k === 'r') randomize();
    else if (k === 'p') { newPalette(); toast('New palette'); }
    else if (k === 'f') fullscreen();
    else if (k === 'h') toggleUI();
    else if (k === 'a') {
      const order = ['off', 'timer', 'beats'];
      S.auto = order[(order.indexOf(S.auto) + 1) % 3]; $('#auto').value = S.auto;
      toast('Autopilot: ' + $('#auto').selectedOptions[0].textContent);
    }
    else if (k === 'k') { const o = [1, 2, 3, 4, 6, 8, 12]; P.kal.v = P.kal.t = o[(o.indexOf(P.kal.v) + 1) % o.length]; toast('Kaleidoscope ×' + P.kal.v); }
    else if (k === 'm') { S.mirror = (S.mirror + 1) % 4; $('#mirror').value = S.mirror; }
    else if (k === 'i') { S.invert ^= 1; $('#invert').checked = !!S.invert; }
  });

  // ---------- render loop ----------
  let last = performance.now(), frames = 0, fpsT = 0, uiT = 0;
  const meters = [$('#mB'), $('#mM'), $('#mH')], beatDot = $('#beatDot');

  function frame(now) {
    const dt = Math.min(.1, (now - last) / 1000); last = now;

    // ease params toward targets (randomize/chaos glide instead of snapping)
    const k = Math.min(1, dt * 1.5);
    for (const n in P) { const p = P[n]; if (p.step < 1) p.v += (p.t - p.v) * k; }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) pal[i][j] += (palT[i][j] - pal[i][j]) * Math.min(1, dt * .8);

    const A = MV.Audio.update(dt, now / 1000, P.sens.v);
    const sp = P.speed.v;
    S.T += dt * sp * (.6 + A.level * .9);
    S.colorT += dt * P.colorSpeed.v * (.5 + A.mid);
    S.juliaPh += dt * sp * (.05 + A.mid * .3);
    if (S.scene === 1) {
      S.zoomLn += dt * sp * (.14 + A.bass * .25);
      if (S.zoomLn > 9.5) { S.zoomLn = 0; S.spot = Math.floor(Math.random() * MANDEL_SPOTS.length); }
    }
    if (S.auto === 'timer') { S.autoTimer += dt; if (S.autoTimer >= P.autoN.v) { S.autoTimer = 0; randomize(true); } }

    const hasMedia = MV.Media.upload(R.gl, R.mediaTex);
    R.resize(P.scale.v);

    const jr = .7885 + A.bass * .012;
    const d = P.detail.v;
    const spot = MANDEL_SPOTS[S.spot];
    R.draw(MV.Audio.spec, {
      T: S.T, uBass: A.bass, uMid: A.mid, uHigh: A.high, uLevel: A.level, uBeat: A.beat,
      uHasMedia: hasMedia ? 1 : 0, uMediaAspect: MV.Media.state.aspect, uMediaFlip: MV.Media.state.flip ? 1 : 0,
      uScene: S.scene,
      uFb: P.fb.v, uFbZoom: P.fbZoom.v + A.bass * .006 * P.pulse.v, uFbRot: P.fbRot.v, uFbHue: P.fbHue.v,
      uWarp: P.warp.v, uMediaMix: P.mediaMix.v, uMediaLayer: P.mediaLayer.v, uMediaDisp: P.mediaDisp.v,
      uBlend: S.blend, uPulse: P.pulse.v, uKal: Math.round(P.kal.v), uColorT: S.colorT,
      uIterJ: 48 + d * 140, uIterM: (90 + S.zoomLn * 30) * (.6 + d * .8), uIterK: 8 + d * 14,
      uZoom: 1.6 * Math.exp(-S.zoomLn), uRot: Math.sin(S.T * .07) * .6,
      uC: [jr * Math.cos(S.juliaPh), jr * Math.sin(S.juliaPh)],
      uCenter: spot,
      uK: [.8 + .15 * Math.sin(S.T * .13) + A.bass * .04, .7 + .15 * Math.cos(S.T * .11)],
      pa: pal[0], pb: pal[1], pc: pal[2], pd: pal[3],
    }, {
      uChroma: P.chroma.v, uHue: P.hue.v, uVign: P.vign.v, uMirror: S.mirror, uInvert: S.invert,
      uBeat: A.beat, uFlash: P.flash.v, uPoster: Math.round(P.poster.v), uHigh: A.high,
    });

    if (snapReq) {
      snapReq = false;
      canvas.toBlob(b => b && download(b, `muvis-${stamp()}.png`), 'image/png');
    }

    // lightweight UI updates
    meters[0].style.height = Math.min(100, A.bass * 70) + '%';
    meters[1].style.height = Math.min(100, A.mid * 70) + '%';
    meters[2].style.height = Math.min(100, A.high * 70) + '%';
    beatDot.style.opacity = .15 + A.beat * .85;
    frames++; fpsT += dt; uiT += dt;
    if (uiT > .25) {
      uiT = 0; syncSliders();
      const c = i => Math.round(255 * clamp(pal[0][i] + pal[1][i] * Math.cos(6.2832 * (pal[2][i] * (S.colorT + .3) + pal[3][i])), .35, 1));
      document.documentElement.style.setProperty('--acc', `rgb(${c(0)},${c(1)},${c(2)})`);
      if (rec) { const s = Math.floor((now - recStart) / 1000); $('#bRec').textContent = `■ Stop ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
    }
    if (fpsT > 1) { $('#fps').textContent = `${Math.round(frames / fpsT)} fps · ${canvas.width}×${canvas.height}`; frames = 0; fpsT = 0; }

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
