// MuVis — visual media: a library of photos/videos (files or whole folders) played as
// a slideshow with transitions, plus live sources (webcam, screen/tab capture).
// Two slots (current + previous) let the shader blend between items.

window.MV = window.MV || {};

MV.Media = (() => {
  const IMG_EXT = /\.(jpe?g|png|gif|webp|bmp|avif|svg)$/i;
  const VID_EXT = /\.(mp4|webm|mov|m4v|ogv|mkv)$/i;

  const opts = {
    xTime: 1.2,          // transition seconds
    xType: -1,           // -1 random, else index into TRANSITIONS
    videoRate: 1,
    randomStart: true,   // start videos at a random point
    followAudio: false,  // current video's soundtrack drives the visuals
    advance: 'timer',    // manual | timer | beats | videoEnd
    shuffle: false,
    liveH: 1440,         // tallest live picture to take in (0 = full size)
    liveFps: 60,
    mirrorCam: 'auto',   // auto: mirror webcams, but not virtual cameras (OBS, VRChat...), whose text would read backwards
    gentle: true,        // easy on the eyes: no glitch/flash in random transitions
  };
  const TRANSITIONS = ['Crossfade', 'Dissolve', 'Wipe', 'Zoom through', 'Glitch blocks', 'Luma burn', 'Push', 'Iris', 'Pixel morph', 'Flash', 'Liquid', 'Hard cut', 'Bitshift', 'Morph', 'Glitch slice', 'Pixel sort', 'Chroma warp'];
  const CUT = 11;

  let token = 0;
  const slots = [];
  let cur = 0, xf = 1, xType = 0;

  function mkSlot(i) {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.loop = true; v.preload = 'auto';
    const s = { i, video: v, el: null, isVideo: false, stream: null, aspect: 16 / 9, flip: false, dirty: false, ready: false, up: false, name: '', kb: null, shownAt: 0, tok: 0 };
    v.addEventListener('ended', () => { if (slots[cur] === s && opts.advance === 'videoEnd') next(); });
    return s;
  }
  slots.push(mkSlot(0), mkSlot(1));

  const lib = { items: [], order: [], pos: -1 };
  let live = null;   // label of the live source currently shown, if any

  const emit = (n, v) => MV.emit && MV.emit(n, v);
  const rnd = (a, b) => a + Math.random() * (b - a);

  function release(s) {
    s.tok = ++token;
    if (s.stream) s.stream.getVideoTracks().forEach(t => t.stop());
    if (s.el === s.video) { s.video.pause(); s.video.removeAttribute('src'); s.video.load(); }
    Object.assign(s, { el: null, stream: null, ready: false, up: false, isVideo: false, dirty: false, name: '', flip: false, screen: false, fresh: undefined });
  }

  // swap roles; the new current slot is cleaned and returned
  function begin(name) {
    const old = slots[cur];
    cur ^= 1;
    const s = slots[cur];
    release(s);
    s.name = name; s.shownAt = performance.now();
    s.kb = { z0: rnd(0, .3), z1: rnd(0, .3), p0: [rnd(-.05, .05), rnd(-.05, .05)], p1: [rnd(-.05, .05), rnd(-.05, .05)] };
    // random never picks a hard cut; in "easy on the eyes" mode it also skips glitch and flash
    // "mix it up" leans on the music-video style ones; easy on the eyes only drops the white flash
    const pool = opts.gentle ? [12, 13, 14, 15, 16, 4, 3, 10, 8, 13, 12] : [12, 13, 14, 15, 16, 4, 9, 3, 10, 8];
    xType = opts.xType < 0 ? pool[Math.floor(Math.random() * pool.length)] : opts.xType;
    xf = old.el ? 0 : 1;
    if (!old.el) release(old);
    if (old.el === old.video) old.video.muted = true;
    return s;
  }

  function loadImageInto(s, url) {
    const tok = s.tok;
    const img = new Image();
    img.onload = () => {
      if (s.tok !== tok) return;
      let el = img;
      const max = 4096;
      if (img.naturalWidth > max || img.naturalHeight > max) {
        const k = max / Math.max(img.naturalWidth, img.naturalHeight);
        const c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        el = c;
      }
      s.el = el; s.isVideo = false; s.dirty = true; s.ready = true;
      s.aspect = (el.naturalWidth || el.width) / (el.naturalHeight || el.height);
      s.shownAt = performance.now();
    };
    img.onerror = () => { if (s.tok === tok) { emit('mediaError', s.name); next(); } };
    img.src = url;
  }

  function loadVideoInto(s, url) {
    const v = s.video, tok = s.tok;
    v.loop = opts.advance !== 'videoEnd';
    v.muted = !opts.followAudio;
    v.onloadedmetadata = () => {
      if (s.tok !== tok) return;
      if (opts.randomStart && isFinite(v.duration) && v.duration > 6 && opts.advance !== 'videoEnd') v.currentTime = rnd(0, v.duration - 4);
      v.playbackRate = opts.videoRate;
      v.play().catch(() => {});
    };
    v.onerror = () => { if (s.tok === tok && v.getAttribute('src')) { emit('mediaError', s.name); next(); } };
    v.src = url;
    s.el = v; s.isVideo = true;
    if (opts.followAudio && MV.Audio) MV.Audio.useElement(v, '🎬 ' + s.name);
  }

  // ---------- library ----------
  function kindOf(f) {
    if ((f.type || '').startsWith('image/') || IMG_EXT.test(f.name)) return 'image';
    if ((f.type || '').startsWith('video/') || VID_EXT.test(f.name)) return 'video';
    return null;
  }
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  function add(files) {
    const fresh = [];
    for (const f of files) {
      const kind = kindOf(f);
      if (!kind) continue;
      fresh.push({ file: f, name: f.webkitRelativePath || f.name, kind, url: URL.createObjectURL(f), thumb: null, id: ++token });
    }
    fresh.sort((a, b) => collator.compare(a.name, b.name));
    if (!fresh.length) return 0;
    const startIdx = lib.items.length;
    const wasEmpty = lib.pos < 0;
    lib.items.push(...fresh);
    rebuildOrder();
    fresh.forEach(it => thumbQ.push(it)); pumpThumbs();
    if (wasEmpty || (!live && !slots[cur].el)) gotoItem(opts.shuffle ? lib.order[0] : startIdx);
    emit('library');
    return fresh.length;
  }

  function rebuildOrder() {
    const curItem = lib.pos >= 0 ? lib.order[lib.pos] : undefined;
    lib.order = lib.items.map((_, i) => i);
    if (opts.shuffle) {
      for (let i = lib.order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [lib.order[i], lib.order[j]] = [lib.order[j], lib.order[i]]; }
    }
    lib.pos = curItem === undefined ? -1 : lib.order.indexOf(curItem);
  }

  function show(pos) {
    const n = lib.order.length;
    if (!n) return;
    if (opts.shuffle && pos >= n) { rebuildOrder(); pos = 0; }
    lib.pos = ((pos % n) + n) % n;
    const it = lib.items[lib.order[lib.pos]];
    live = null;
    const s = begin(it.name.split('/').pop());
    if (it.kind === 'image') loadImageInto(s, it.url); else loadVideoInto(s, it.url);
    emit('media', s.name);
    emit('library');
  }
  function next() { if (lib.order.length) show(lib.pos + 1); }
  function prev() { if (lib.order.length) show(lib.pos - 1); }
  function gotoItem(idx) { const p = lib.order.indexOf(idx); if (p >= 0) show(p); }
  function randomItem() { if (lib.order.length > 1) show(lib.pos + 1 + Math.floor(Math.random() * (lib.order.length - 1))); }

  function remove(idx) {
    const it = lib.items[idx];
    if (!it) return;
    const wasCurrent = lib.order[lib.pos] === idx;
    URL.revokeObjectURL(it.url);
    lib.items.splice(idx, 1);
    lib.order = lib.order.filter(i => i !== idx).map(i => (i > idx ? i - 1 : i));
    if (wasCurrent) { lib.pos--; if (lib.items.length) { if (!live) next(); } else if (!live) clear(); }
    else lib.pos = Math.min(lib.pos, lib.order.length - 1);
    emit('library');
  }

  function clearLibrary() {
    lib.items.forEach(it => URL.revokeObjectURL(it.url));
    lib.items = []; lib.order = []; lib.pos = -1;
    if (!live) clear();
    emit('library');
  }

  function setShuffle(v) { opts.shuffle = v; rebuildOrder(); emit('library'); }

  // ---------- live sources ----------
  const VIRTUAL = /obs|virtual|vrchat|spout|vtube|ndi|capture|elgato|cam ?link|droidcam|xsplit|streamlabs/i;
  const wantFlip = label => opts.mirrorCam === 'on' || (opts.mirrorCam === 'auto' && !VIRTUAL.test(label || ''));
  function liveSize() {
    const c = { frameRate: { ideal: opts.liveFps, max: opts.liveFps } };
    if (opts.liveH) { c.width = { max: Math.round(opts.liveH * 16 / 9) }; c.height = { max: opts.liveH }; }
    return c;
  }
  // change size / frame rate / mirroring of what's already coming in
  function retuneLive() {
    for (const s of slots) {
      if (!s.stream) continue;
      const t = s.stream.getVideoTracks()[0];
      if (!t) continue;
      if (!s.screen) s.flip = wantFlip(t.label);
      const c = s.screen ? liveSize() : { width: { ideal: opts.liveH ? Math.round(opts.liveH * 16 / 9) : 1920 }, height: { ideal: opts.liveH || 1080 }, frameRate: { ideal: opts.liveFps } };
      t.applyConstraints(c).catch(() => {});
    }
  }
  function streamVideo(stream) {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.srcObject = stream;
    v.play().catch(() => {});
    return v;
  }
  function showStream(stream, label, flip) {
    const s = begin(label);
    s.el = streamVideo(stream); s.stream = stream; s.isVideo = true; s.flip = flip;
    // only send a picture to the graphics card when a new one has actually arrived
    if (s.el.requestVideoFrameCallback) {
      const el = s.el, tok = s.tok;
      s.fresh = true; s.freshAt = 0;
      const onFrame = () => { if (s.tok !== tok) return; s.fresh = true; s.freshAt = performance.now(); el.requestVideoFrameCallback(onFrame); };
      el.requestVideoFrameCallback(onFrame);
    }
    live = label;
    const vt = stream.getVideoTracks()[0];
    if (vt) vt.addEventListener('ended', () => { if (slots[cur] === s) { const was = s.screen ? 'screen' : 'camera'; live = null; lib.items.length ? show(lib.pos) : clear(); emit('liveLost', was); } });
    emit('media', label);
  }
  async function camera(deviceId, md) {
    const h = opts.liveH || 1080;
    const video = { width: { ideal: Math.round(h * 16 / 9) }, height: { ideal: h }, frameRate: { ideal: opts.liveFps } };
    if (deviceId) video.deviceId = { exact: deviceId };
    const stream = await (md || navigator.mediaDevices).getUserMedia({ video, audio: false });
    const label = (stream.getVideoTracks()[0] || {}).label || '';
    showStream(stream, 'Camera', wantFlip(label));
    return label;
  }
  async function listCameras() {
    const d = await navigator.mediaDevices.enumerateDevices();
    return d.filter(x => x.kind === 'videoinput').map((x, i) => ({ id: x.deviceId, label: x.label || `Camera ${i + 1}` }));
  }
  async function screen(md, quiet) {
    const stream = await (md || navigator.mediaDevices).getDisplayMedia({ video: liveSize(), audio: !quiet });
    showStream(stream, 'Screen share', false);
    slots[cur].screen = true;
    return stream;
  }
  function backToLibrary() { if (lib.items.length) show(Math.max(0, lib.pos)); }

  function clear() {
    live = null;
    release(slots[0]); release(slots[1]); xf = 1;
    emit('media', 'None');
  }

  // ---------- per-frame ----------
  function isReady(s) {
    if (!s.el) return false;
    if (s.isVideo) return s.el.readyState >= 2 && s.el.videoWidth > 0;
    return s.ready;
  }
  function tick(dt) {
    const a = slots[cur];
    if (xf < 1 && (a.up || !a.el)) {
      xf += dt / (xType === CUT ? .02 : Math.max(.02, opts.xTime));
      if (xf >= 1) { xf = 1; release(slots[cur ^ 1]); }
    }
  }
  function upload(gl, texs) {
    for (const s of [slots[cur], slots[cur ^ 1]]) {
      if (s !== slots[cur] && xf >= 1) continue;
      if (!isReady(s)) continue;
      if (s.isVideo) {
        s.aspect = s.el.videoWidth / s.el.videoHeight;
        if (s.fresh === false && s.up && performance.now() - s.freshAt < 400) continue;   // same picture as last time
        if (s.fresh !== undefined) s.fresh = false;
      }
      else if (!s.dirty) continue;
      s.dirty = false;
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, texs[s.i]);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s.el); s.up = true; } catch (e) {}
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    }
    const A = slots[cur], B = slots[cur ^ 1];
    const hasA = A.up && !!A.el, hasB = xf < 1 && B.up && !!B.el;
    return { hasA, hasB, A, B, xf: hasA ? xf : 0, xType };
  }
  function kenBurns(s, now, dur, amt) {
    if (!s || !s.kb || amt <= 0) return { z: 1, pan: [0, 0] };
    let t = ((now - s.shownAt) / 1000) / Math.max(1, dur);
    t = t % 2; if (t > 1) t = 2 - t;
    t = t * t * (3 - 2 * t);
    const k = s.kb;
    return {
      z: 1 + amt * (k.z0 + (k.z1 - k.z0) * t),
      pan: [amt * (k.p0[0] + (k.p1[0] - k.p0[0]) * t), amt * (k.p0[1] + (k.p1[1] - k.p0[1]) * t)],
    };
  }

  // video controls used by beat actions
  function curVideo() { const s = slots[cur]; return s.el === s.video ? s.video : null; }
  function jumpRandom() { const v = curVideo(); if (v && isFinite(v.duration) && v.duration > 2) v.currentTime = rnd(0, v.duration - 1); }
  function stutter() { const v = curVideo(); if (v) v.currentTime = Math.max(0, v.currentTime - .35); }
  function setRate(r) { opts.videoRate = r; slots.forEach(s => { s.video.playbackRate = r; }); }
  function setFollowAudio(on) {
    opts.followAudio = on;
    const v = curVideo();
    if (on && v) { v.muted = false; MV.Audio.useElement(v, '🎬 ' + slots[cur].name); }
    else if (!on) { slots.forEach(s => (s.video.muted = true)); if (MV.Audio.label.startsWith('🎬')) MV.Audio.stop(); }
  }
  function setAdvance(m) { opts.advance = m; slots.forEach(s => (s.video.loop = m !== 'videoEnd')); }

  // ---------- thumbnails (lazy, one at a time) ----------
  const thumbQ = [];
  let thumbBusy = false;
  async function makeThumb(it) {
    const W = 112;
    if (it.kind === 'image') {
      try {
        const bmp = await createImageBitmap(it.file);
        const c = document.createElement('canvas');
        c.width = W; c.height = Math.max(1, Math.round(W * bmp.height / bmp.width));
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        bmp.close && bmp.close();
        return c.toDataURL('image/jpeg', .7);
      } catch (e) { return null; }
    }
    return new Promise(res => {
      const v = document.createElement('video');
      v.muted = true; v.preload = 'auto';
      let finished = false;
      const done = r => { if (finished) return; finished = true; clearTimeout(to); v.removeAttribute('src'); v.load(); res(r); };
      const to = setTimeout(() => done(null), 6000);
      v.onloadeddata = () => { v.currentTime = Math.min(1.5, (v.duration || 2) * .1); };
      v.onseeked = () => {
        const c = document.createElement('canvas');
        c.width = W; c.height = Math.max(1, Math.round(W * v.videoHeight / v.videoWidth));
        try { c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); done(c.toDataURL('image/jpeg', .7)); } catch (e) { done(null); }
      };
      v.onerror = () => done(null);
      v.src = it.url;
    });
  }
  async function pumpThumbs() {
    if (thumbBusy) return;
    thumbBusy = true;
    while (thumbQ.length) {
      const it = thumbQ.shift();
      if (!lib.items.includes(it)) continue;
      it.thumb = await makeThumb(it);
      emit('thumb', it);
    }
    thumbBusy = false;
  }

  // ---------- folder drops ----------
  async function filesFromDrop(dt) {
    const entries = [...(dt.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    if (!entries.length) return [...dt.files];
    const out = [];
    const walk = async (e, path) => {
      if (e.isFile) {
        const f = await new Promise(r => e.file(r, () => r(null)));
        if (f) { try { Object.defineProperty(f, 'webkitRelativePath', { value: path + f.name }); } catch (x) {} out.push(f); }
      } else if (e.isDirectory) {
        const rd = e.createReader();
        let batch;
        do {
          batch = await new Promise(r => rd.readEntries(r, () => r([])));
          for (const c of batch) await walk(c, path + e.name + '/');
        } while (batch.length);
      }
    };
    for (const e of entries) await walk(e, '');
    return out;
  }

  return {
    opts, TRANSITIONS, lib, slots,
    add, next, prev, gotoItem, randomItem, remove, clearLibrary, setShuffle,
    camera, listCameras, screen, retuneLive, backToLibrary, clear,
    tick, upload, kenBurns, jumpRandom, stutter, setRate, setFollowAudio, setAdvance,
    filesFromDrop, kindOf,
    get live() { return live; },
    get current() { return slots[cur]; },
    get hasAny() { return !!slots[cur].el || !!slots[cur ^ 1].el; },
  };
})();
