// MuVis — WebGL2 renderer: one small program per scene (compiled in parallel in the
// background), ping-pong feedback buffers, and a post pass.

window.MV = window.MV || {};

MV.Renderer = (canvas, onError) => {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: false });
  if (!gl) return null;

  let useHalf = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  const par = gl.getExtension('KHR_parallel_shader_compile');

  function shader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    return s;
  }
  // adds cached uniform setters to a linked program
  function wrap(p) {
    const cache = {};
    p.set = (n, ...v) => {
      let l = cache[n];
      if (l === undefined) l = cache[n] = gl.getUniformLocation(p, n);
      if (l === null) return;
      if (v[0] instanceof Float32Array) gl.uniform3fv(l, v[0]);
      else if (v.length === 1) gl.uniform1f(l, v[0]);
      else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
      else if (v.length === 4) gl.uniform4f(l, v[0], v[1], v[2], v[3]);
      else gl.uniform3f(l, v[0], v[1], v[2]);
    };
    p.sampler = (n, unit) => gl.uniform1i(gl.getUniformLocation(p, n), unit);
    return p;
  }
  function link(vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs);
    gl.bindAttribLocation(p, 0, 'a');
    gl.linkProgram(p);
    return p;
  }
  function checkLinked(p, fs, what) {
    if (gl.getProgramParameter(p, gl.LINK_STATUS)) return true;
    const e = gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(p);
    console.error(what, e);
    onError(`Shader error (${what}): ${e}`);
    return false;
  }

  const vs = shader(gl.VERTEX_SHADER, MV.VERT);
  const postFs = shader(gl.FRAGMENT_SHADER, MV.POST_FRAG);
  const postP = link(vs, postFs);
  if (!checkLinked(postP, postFs, 'post')) throw new Error('post shader');
  wrap(postP);
  gl.useProgram(postP); postP.sampler('uTex', 0); postP.sampler('uPal', 5); postP.sampler('uOv', 6); postP.sampler('uEma', 8);
  const emaFs = shader(gl.FRAGMENT_SHADER, MV.EMA_FRAG);
  const emaP = link(vs, emaFs);
  if (!checkLinked(emaP, emaFs, 'brightness average')) throw new Error('ema shader');
  wrap(emaP);
  gl.useProgram(emaP); emaP.sampler('uTex', 0); emaP.sampler('uPrevEma', 1);

  const cpFs = shader(gl.FRAGMENT_SHADER, MV.COPY_FRAG);
  const cpP = link(vs, cpFs);
  if (!checkLinked(cpP, cpFs, 'copy')) throw new Error('copy shader');
  wrap(cpP);
  gl.useProgram(cpP); cpP.sampler('uTex', 1);

  // stream: three tiny programs that work out where the dancer is
  const small = (src, what, units) => {
    const fs = shader(gl.FRAGMENT_SHADER, src), p = link(vs, fs);
    if (!checkLinked(p, fs, what)) throw new Error(what + ' shader');
    wrap(p); gl.useProgram(p);
    for (const n in units) p.sampler(n, units[n]);
    return p;
  };
  const movP = small(MV.MOVE_FRAG, 'movement', { uNow: 0, uOld: 1, uMove: 2, uCalm: 4 });
  const calP = small(MV.CALM_FRAG, 'camera movement', { uMove: 2, uCalm: 4 });
  const whoP = small(MV.WHO_FRAG, 'dancer mask', { uNow: 0, uOld: 1, uMove: 2, uWho: 3, uCalm: 4 });

  const silP = small(MV.SIL_FRAG, 'silhouette', { uNow: 0, uSil: 1, uMove: 2, uWho: 3, uCalm: 4 });

  // ----- scene programs -----
  const progs = [];
  let lastReady = -1;
  function start(n) {
    if (progs[n]) return progs[n];
    const fs = shader(gl.FRAGMENT_SHADER, MV.SCENE_FRAG.replace('#version 300 es', '#version 300 es\n#define SCENE ' + n + '\n#define PHOTO ' + (MV.SCENES[n].m ? 1 : 0) + '\n#define SOFT ' + (MV.SCENES[n].soft ? 1 : 0) + '\n#define SEES ' + (MV.SCENES[n].sees || MV.SCENES[n].past ? 1 : 0)));
    return (progs[n] = { p: link(vs, fs), fs, ready: false, failed: false });
  }
  function poll(n) {
    const e = start(n);
    if (e.ready || e.failed) return e.ready;
    if (par && !gl.getProgramParameter(e.p, par.COMPLETION_STATUS_KHR)) return false;
    if (!checkLinked(e.p, e.fs, MV.SCENES[n] ? MV.SCENES[n].name : 'scene ' + n)) { e.failed = true; return false; }
    wrap(e.p);
    gl.useProgram(e.p);
    e.p.sampler('uPrev', 0); e.p.sampler('uMedia', 1); e.p.sampler('uSpec', 2); e.p.sampler('uCover', 3); e.p.sampler('uPal', 5);
    e.p.sampler('uSil', 4); e.p.sampler('uHist0', 9); e.p.sampler('uHist1', 10); e.p.sampler('uHist2', 11); e.p.sampler('uHist3', 12); e.p.sampler('uWho', 13); e.p.sampler('uCalm', 14); e.p.sampler('uMove', 15);
    e.ready = true;
    return true;
  }

  // Transitions are small programs of their own, one per style: 'MEDIA_FRAG' photo to photo, 'SX_FRAG' scene to scene.
  const fx = {};
  function fxPoll(kind, t) {
    const e = fx[kind + t] || (fx[kind + t] = (() => { const fs = shader(gl.FRAGMENT_SHADER, MV[kind].replace('#version 300 es', '#version 300 es\n#define XT ' + t)); return { p: link(vs, fs), fs, ready: false, failed: false }; })());
    if (e.ready || e.failed) return e.ready ? e.p : null;
    if (par && !gl.getProgramParameter(e.p, par.COMPLETION_STATUS_KHR)) return null;
    if (!checkLinked(e.p, e.fs, kind + ' ' + t)) { e.failed = true; return null; }
    wrap(e.p); gl.useProgram(e.p);
    e.p.sampler('uPrev', 0); e.p.sampler('uMedia', 1); e.p.sampler('uSpec', 2); e.p.sampler('uMediaB', 3); e.p.sampler('uPal', 5); e.p.sampler('uFreeze', 7);
    e.ready = true;
    return e.p;
  }
  // the style asked for, or a plain crossfade while that one is still being made
  const fxGet = (kind, t) => fxPoll(kind, t) || fxPoll(kind, 0);
  const FX = [['SX_FRAG', 0], ['MEDIA_FRAG', 0], ['MEDIA_FRAG', 99]];
  for (let t = 1; t < 18; t++) { FX.push(['SX_FRAG', t]); if (t < 17) FX.push(['MEDIA_FRAG', t]); }

  // Everything else gets ready in the background, a little at a time: transitions first (they're tiny), then the scenes
  // you're most likely to see next (see first()), then the rest. A scene someone is waiting for goes ahead of all of it.
  let warmAt = 0, urgent = -1, order = [];
  const all = MV.SCENES.map((_, i) => i);
  function first(list) { order = [...new Set([...list.filter(i => MV.SCENES[i]), ...all])]; }
  first([]);
  function warmUp(now, current) {
    let busy = 0;
    for (const i of all) if (progs[i] && !progs[i].ready && !progs[i].failed && i !== current) { poll(i); if (!progs[i].ready) busy++; }
    for (const k in fx) if (!fx[k].ready && !fx[k].failed) { const m = /^(.*_FRAG)(\d+)$/.exec(k); fxPoll(m[1], +m[2]); if (!fx[k].ready) busy++; }
    if (urgent >= 0 && progs[urgent] && !progs[urgent].ready && !progs[urgent].failed) return;
    if (busy >= (par ? 2 : 1) || now < warmAt || !isReady(current)) return;
    warmAt = now + (par ? 60 : 400);
    const f = FX.find(([k, t]) => !fx[k + t]);
    if (f) { fxPoll(f[0], f[1]); return; }
    const n = order.find(i => !progs[i]);
    if (n !== undefined) { if (par) start(n); else poll(n); }
  }
  // get a scene's program ready ahead of time (the one shown as "next")
  function prepare(n) { if (n >= 0 && n < MV.SCENES.length && !isReady(n)) { urgent = n; poll(n); } }
  function sceneProgram(n) {
    if (poll(n)) { lastReady = n; return progs[n].p; }
    return lastReady >= 0 ? progs[lastReady].p : null;
  }
  const failed = n => !!(progs[n] && progs[n].failed);
  function isReady(n) { return !!(progs[n] && progs[n].ready); }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  function tex() {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const mediaTex = [tex(), tex()];
  mediaTex.forEach(t => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); });
  const palTex = tex();
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(1024).fill(200));
  function setPalette(bytes) {
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, palTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
  }
  const ovTex = tex();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  function setOverlay(cnv) {
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, ovTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cnv);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  }
  const specTex = tex();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 512, 2, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1024));

  function target(w, h) {
    const t = tex();
    if (useHalf) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && useHalf) {
      gl.deleteFramebuffer(f); gl.deleteTexture(t); useHalf = false;
      return target(w, h);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.generateMipmap(gl.TEXTURE_2D);
    return { t, f };
  }

  // mixT: two photos mid-transition as one picture. pat: the stand-in pattern. tmp: the new scene, before the transition is drawn over it
  let tg = [], cur = 0, tw = 0, th = 0, frz = null, mixT = null, tmp = null, pat = null;
  const PW = 640, PH = 360;   // the stand-in pattern is soft: a small one is plenty
  // 1x1 running average of brightness (ping-pong)
  const ema = [0, 1].map(() => {
    const t = tex();
    if (useHalf) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 1, 1, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, 1, 1); gl.clearColor(.3, .3, .3, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f };
  });
  let emaCur = 0;
  // copy the frame on screen right now, so the next scene can transition out of it
  function freeze() {
    if (!frz || !tg[cur]) return;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, tg[cur].f);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, frz.f);
    gl.blitFramebuffer(0, 0, tw, th, 0, 0, tw, th, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  }

  // ----- short footage history (dance stream): eight small copies, about 90 ms apart, all on the GPU -----
  const HW = 640, HH = 360, HN = 8;
  let hist = null, histI = 0, histAt = 0;
  // the world without the dancer (color) and where the dancer is (alpha), learned from the same copies;
  // where things moved lately; and one pixel that says whether the camera itself is moving
  let who = null, move = null, calm = null, sil = null, whoI = 0, whoN = 0, silI = 0, silAt = 0;
  const SW = 320, SH = 180;
  const pair = (w, h, mips, n = 2, half = false) => Array.from({ length: n }, () => {
    const t = tex();
    if (half) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    if (mips) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f };
  });
  function recordHistory(now, slot) {
    if (now - histAt < 90) return;
    const fresh = !hist || now - histAt > 1000, restart = !hist || now - histAt > 8000;   // a short hiccup doesn't forget the world
    histAt = now;
    if (!hist) hist = Array.from({ length: HN }, () => {
      const t = tex();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, HW, HH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, f };
    });
    gl.useProgram(cpP);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mediaTex[slot]);
    gl.viewport(0, 0, HW, HH);
    for (let n = 0; n < (fresh ? HN : 1); n++) {
      histI = (histI + 1) % HN;
      gl.bindFramebuffer(gl.FRAMEBUFFER, hist[histI].f);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (!who) { who = pair(HW, HH, true); move = pair(HW / 2, HH / 2, true); calm = pair(1, 1); }
    const o = whoI, n = whoI ^= 1;
    const bind = (u, t) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); };
    const pass = (p, w, h, to, mips) => {
      gl.useProgram(p); p.set('uReset', restart ? 1 : 0); p.set('uTick', whoN);
      gl.viewport(0, 0, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (mips) { bind(4, to.t); gl.generateMipmap(gl.TEXTURE_2D); }
    };
    whoN = (whoN + 1) % 1200;
    bind(0, hist[histI].t); bind(1, hist[(histI - 4 + HN) % HN].t); bind(2, move[o].t); bind(4, calm[o].t);
    pass(movP, HW / 2, HH / 2, move[n], true);
    bind(2, move[n].t); bind(4, calm[o].t);
    pass(calP, 1, 1, calm[n]);
    bind(3, who[o].t); bind(4, calm[n].t);
    pass(whoP, HW, HH, who[n], true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // the silhouette follows the footage every frame, eased so it never flickers
  function silhouette(now, tex_) {
    if (sil && now - silAt < 14) return;                                  // 60 times a second is plenty, also on a 240 Hz screen
    if (!sil) sil = pair(SW, SH, true, 2, useHalf);
    const dt = (now - silAt) / 1000, o = silI, n = silI ^= 1; silAt = now;
    [tex_, sil[o].t, move[whoI].t, who[whoI].t, calm[whoI].t].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    gl.useProgram(silP); silP.set('uK', 1 - Math.exp(-Math.min(dt, .2) * 22)); silP.set('uFresh', dt > 1 ? 1 : 0);
    gl.viewport(0, 0, SW, SH); gl.bindFramebuffer(gl.FRAMEBUFFER, sil[n].f); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, sil[n].t); gl.generateMipmap(gl.TEXTURE_2D);
  }

  function resize(scale, fixed) {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let W = Math.max(2, Math.round(innerWidth * dpr)), H = Math.max(2, Math.round(innerHeight * dpr));
    if (fixed) { W = fixed[0]; H = fixed[1]; }
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const s = Math.round(scale * 20) / 20;
    const w = Math.max(2, Math.round(W * s)), h = Math.max(2, Math.round(H * s));
    if (w !== tw || h !== th) {
      // carry the picture over (and the frozen frame a transition is using), so a size change is never seen
      const old = tg.length ? { a: tg[cur], frz, w: tw, h: th } : null, gone = tg.concat([frz, mixT, tmp].filter(Boolean));
      mixT = tmp = null;
      tg = [target(w, h), target(w, h)];
      frz = target(w, h);
      cur = 0;
      if (old) for (const [from, to] of [[old.a, tg[0]], [old.frz, frz]]) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.f);
        gl.blitFramebuffer(0, 0, old.w, old.h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gone.forEach(x => { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); });
      tw = w; th = h;
    }
  }

  function clearTrails() {
    tg.forEach(x => { gl.bindFramebuffer(gl.FRAMEBUFFER, x.f); gl.viewport(0, 0, tw, th); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); });
  }

  function draw(scene, spec, sceneU, postU, texA, texB) {
    const sp = sceneProgram(scene);
    warmUp(performance.now(), scene);
    const src = tg[cur], dst = tg[cur ^ 1];
    let out = src;
    if (sp) {
      const bind = (u, t) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); };
      const setAll = (p, over) => { p.set('R', tw, th); for (const k in sceneU) { const v = over && k in over ? over[k] : sceneU[k]; Array.isArray(v) ? p.set(k, ...v) : p.set(k, v); } };
      const plain = !sceneU.uHasMedia, moving = sceneU.uHasMedia && sceneU.uHasB && sceneU.uXf < 1;
      const mp = plain ? fxPoll('MEDIA_FRAG', 99) : moving ? fxGet('MEDIA_FRAG', Math.round(sceneU.uXType)) : null;
      const xp = sceneU.uSx < 1 ? fxGet('SX_FRAG', Math.round(sceneU.uSxType)) : null;
      if (plain && mp && !pat) pat = pair(PW, PH, false, 1)[0];
      if (moving && mp && !mixT) mixT = pair(tw, th, false, 1, useHalf)[0];   // half floats: a flash goes past white
      const pic = plain ? pat : mixT;
      if (xp && !tmp) tmp = target(tw, th);
      const mem = scene >= 43 || MV.SCENES[scene].past || MV.SCENES[scene].sees;                      // scenes that look back at older footage
      const live = mem && hist && !mp && performance.now() - histAt < 1500;   // photos have no history, and an old one would leave ghosts
      if (live && MV.SCENES[scene].sees) silhouette(performance.now(), mediaTex[texA]);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, specTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, 2, gl.RED, gl.UNSIGNED_BYTE, spec);
      gl.viewport(0, 0, tw, th);
      bind(5, palTex); bind(1, mediaTex[texA]);
      let over = null;
      if (mp) {
        bind(3, mediaTex[texB]);
        if (plain) gl.viewport(0, 0, PW, PH);
        gl.bindFramebuffer(gl.FRAMEBUFFER, pic.f); gl.useProgram(mp); setAll(mp);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.viewport(0, 0, tw, th);
        bind(1, pic.t);
        // that picture is already placed and zoomed: the scene uses it as it is
        over = { uAspA: tw / th, uFlipA: 0, uKBz: 1 / sceneU.uMZoom, uKBpan: [0, 0], uMRot: 0, uFit: 2, uMPix: 0 };
      }
      bind(0, src.t); bind(3, mediaTex[texA]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, xp ? tmp.f : dst.f);
      gl.useProgram(sp);
      if (mem) {
        bind(4, live && sil ? sil[silI].t : mediaTex[texA]);
        for (let i = 0; i < 4; i++) {
          gl.activeTexture(gl.TEXTURE9 + i);
          gl.bindTexture(gl.TEXTURE_2D, live ? hist[(histI - i * 2 + HN) % HN].t : mp ? pic.t : mediaTex[texA]);
        }
        [who, calm, move].forEach((x, i) => { gl.activeTexture(gl.TEXTURE13 + i); gl.bindTexture(gl.TEXTURE_2D, live ? x[whoI].t : mediaTex[texA]); });
        sp.set('uWhoOn', live ? 1 : 0);
      }
      setAll(sp, over);
      sp.set('uAspC', sceneU.uAspA); sp.set('uFlipC', sceneU.uFlipA);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (xp) {   // the old scene turning into this one
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); gl.useProgram(xp);
        bind(0, tmp.t); bind(7, frz.t); setAll(xp);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      cur ^= 1;
      out = dst;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(postP);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, out.t);
    gl.generateMipmap(gl.TEXTURE_2D);   // smallest mip = average brightness of the frame
    const maxLod = Math.floor(Math.log2(Math.max(tw, th)));
    // update the running brightness average
    const en = ema[emaCur ^ 1], ep = ema[emaCur];
    gl.bindFramebuffer(gl.FRAMEBUFFER, en.f);
    gl.viewport(0, 0, 1, 1);
    gl.useProgram(emaP);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, ep.t);
    emaP.set('uMaxLod', maxLod); emaP.set('uK', postU.emaK || .03);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    emaCur ^= 1;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(postP);
    gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, en.t);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, out.t);
    postP.set('uMaxLod', maxLod);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, palTex);
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, ovTex);
    postP.set('R', canvas.width, canvas.height);
    for (const k in postU) { const v = postU[k]; Array.isArray(v) ? postP.set(k, ...v) : postP.set(k, v); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return { gl, mediaTex, resize, draw, prepare, first, recordHistory, clearTrails, isReady, failed, setPalette, setOverlay, freeze, get parallel() { return !!par; } };
};
