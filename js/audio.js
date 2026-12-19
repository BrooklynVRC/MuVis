// MuVis — audio input & analysis
// Sources: any audio input device (mic, line-in, virtual cables like VB-Cable /
// VoiceMeeter / BlackHole, "Stereo Mix"), a song file, a video's soundtrack, or
// tab/system audio from a screen share. With nothing connected, a demo signal runs.
//
// Graph:  source -> inputGain -> (mix | left | right) -> analyser -> recorder
//         (file/video sources also go straight to the speakers)

window.MV = window.MV || {};

MV.Audio = (() => {
  let ctx = null, analyser = null, recDest = null, gainN = null, splitter = null;
  let curSrc = null, curStream = null;
  let active = false, label = 'Demo signal', channel = 'mix', deviceId = null;
  
  const freq = new Uint8Array(4096);
  const timeD = new Uint8Array(8192);
  const spec = new Uint8Array(512 * 2);   // row 0 spectrum, row 1 waveform
  const out = { sub: 0, bass: 0, midBass: 0, lowMid: 0, upMid: 0, treble: 0, mid: 0, high: 0, level: 0, beat: 0, rawBass: 0, bpm: 0 };
  let bAvg = .2, lastBeat = 0;
  const beatTimes = [];
  const beatListeners = [];

  function ensure() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 8192;            // ~6 Hz per bin, enough to separate sub-bass
      analyser.smoothingTimeConstant = .7;
      recDest = ctx.createMediaStreamDestination();
      analyser.connect(recDest);
      gainN = ctx.createGain();
      splitter = ctx.createChannelSplitter(2);
      gainN.connect(splitter);
      route();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function route() {
    if (!gainN) return;
    try { gainN.disconnect(analyser); } catch (e) {}
    try { splitter.disconnect(); } catch (e) {}
    if (channel === 'left') splitter.connect(analyser, 0);
    else if (channel === 'right') splitter.connect(analyser, 1);
    else gainN.connect(analyser);
  }

  function attach(node, audible, name, stream) {
    ensure();
    if (curSrc && curSrc !== node) { try { curSrc.disconnect(); } catch (e) {} }
    if (curStream && curStream !== stream) (curStream._audioOnly ? curStream.getTracks() : curStream.getAudioTracks()).forEach(t => t.stop());
    curSrc = node; curStream = stream || null; deviceId = null;
    node.connect(gainN);
    if (audible) node.connect(ctx.destination);
    active = true; label = name;
    peak.fill(.3); floor.fill(.1);
    MV.emit && MV.emit('audio', label);
  }

  function elementNode(el) {
    ensure();
    if (!el._mvNode) el._mvNode = ctx.createMediaElementSource(el);
    return el._mvNode;
  }

  // ----- devices -----
  async function listDevices(askPermission) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
    let devs = await navigator.mediaDevices.enumerateDevices();
    let inputs = devs.filter(d => d.kind === 'audioinput');
    if (askPermission && inputs.length && !inputs.some(d => d.label)) {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach(t => t.stop());
      devs = await navigator.mediaDevices.enumerateDevices();
      inputs = devs.filter(d => d.kind === 'audioinput');
    }
    return inputs.map((d, i) => ({ id: d.deviceId, label: d.label || `Input ${i + 1}`, named: !!d.label }));
  }

  // id: exact deviceId, or null for the system default. labelHint: matched if the id is stale.
  async function useDevice(id, labelHint) {
    ensure();
    let wanted = id;
    if (labelHint) {
      const list = await listDevices(false);
      const hit = list.find(d => d.id === id) || list.find(d => d.label && d.label.toLowerCase().includes(labelHint.toLowerCase()));
      if (hit) wanted = hit.id;
    }
    const base = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } };
    const constraints = { audio: wanted && wanted !== 'default' ? { ...base, deviceId: { exact: wanted } } : base };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    const track = stream.getAudioTracks()[0];
    const name = (track && track.label) || labelHint || 'Audio input';
    attach(ctx.createMediaStreamSource(stream), false, name, stream);
    deviceId = (track && track.getSettings && track.getSettings().deviceId) || wanted || 'default';
    return { id: deviceId, label: name };
  }

  function useElement(el, name) { attach(elementNode(el), true, name); }

  function useStreamAudio(stream, name) {
    ensure();
    const tracks = stream.getAudioTracks();
    if (!tracks.length) return false;
    attach(ctx.createMediaStreamSource(new MediaStream(tracks)), false, name, stream);
    return true;
  }

  function stop() {
    if (curSrc) { try { curSrc.disconnect(); } catch (e) {} }
    if (curStream) (curStream._audioOnly ? curStream.getTracks() : curStream.getAudioTracks()).forEach(t => t.stop());
    curSrc = null; curStream = null; active = false; label = 'Demo signal'; deviceId = null;
    MV.emit && MV.emit('audio', label);
  }

  // ---------- six frequency bands ----------
  const BANDS = [
    { key: 'sub',     name: 'Sub-bass',    lo: 15,   hi: 50 },
    { key: 'bass',    name: 'Bass',        lo: 50,   hi: 200 },
    { key: 'midBass', name: 'Mid-bass',    lo: 200,  hi: 400 },
    { key: 'lowMid',  name: 'Lower mids',  lo: 400,  hi: 900 },
    { key: 'upMid',   name: 'Upper mids',  lo: 900,  hi: 4000 },
    { key: 'treble',  name: 'Treble',      lo: 4000, hi: 20000 },
  ];
  const nb = BANDS.length;
  const peak = new Float32Array(nb).fill(.3), floor = new Float32Array(nb).fill(.1);
  const smooth = new Float32Array(nb), rawB = new Float32Array(nb), norm = new Float32Array(nb);
  let mode = 'auto', detect = true;
  const bandGain = new Float32Array(nb).fill(1);
  out.bands = smooth; out.raw = rawB; out.norm = norm;

  function binOf(hz) { const sr = ctx ? ctx.sampleRate : 48000; return Math.round(hz / (sr / analyser.fftSize)); }
  function bandRaw(lo, hi) {
    let a = Math.max(1, binOf(lo)), b = Math.min(freq.length - 1, Math.max(a + 1, binOf(hi)));
    let s = 0, m = 0;
    for (let i = a; i < b; i++) { s += freq[i]; if (freq[i] > m) m = freq[i]; }
    return (s / (b - a) * .6 + m * .4) / 255;   // mix of average and peak keeps sparse bands lively
  }

  function update(dt, t, sens, gain) {
    if (gainN) gainN.gain.value = gain;
    const live = active && analyser;
    if (live) {
      analyser.getByteFrequencyData(freq);
      analyser.getByteTimeDomainData(timeD);
      for (let i = 0; i < nb; i++) rawB[i] = bandRaw(BANDS[i].lo, BANDS[i].hi);
    } else {
      const ph = (t * 124 / 60) % 1, off = ((t * 124 / 60) + .5) % 1;
      rawB[0] = .25 + .55 * Math.exp(-ph * 7);
      rawB[1] = .3 + .6 * Math.exp(-ph * 5);
      rawB[2] = .3 + .2 * Math.sin(t * .9) ** 2 + .15 * Math.exp(-off * 6);
      rawB[3] = .3 + .15 * Math.sin(t * 1.3) + .1 * Math.exp(-off * 8);
      rawB[4] = .25 + .15 * Math.sin(t * 2.1) ** 2 + .1 * Math.random();
      rawB[5] = .2 + .12 * Math.sin(t * 3.1) + .12 * Math.random() * Math.exp(-((t * 248 / 60) % 1) * 4);
    }

    // per-band levels: auto = each band evened out on its own, manual = your gains
    for (let i = 0; i < nb; i++) {
      const r = rawB[i];
      let v;
      if (mode === 'auto') {
        peak[i] = Math.max(peak[i] * Math.pow(.85, dt), r, floor[i] + .06);
        floor[i] = Math.min(floor[i] + dt * .015, r);
        v = Math.max(0, (r - floor[i]) / Math.max(.06, peak[i] - floor[i]));
        v = Math.pow(v, 1.6) * bandGain[i] * sens * .9;
      } else {
        v = Math.pow(r, 1.4) * bandGain[i] * sens * 1.8;
      }
      norm[i] = Math.min(1.5, v);
      smooth[i] += (norm[i] - smooth[i]) * (norm[i] > smooth[i] ? .6 : (i < 2 ? .18 : .12));
    }
    const [sub, bass, midBass, lowMid, upMid, treble] = smooth;
    Object.assign(out, { sub, bass, midBass, lowMid, upMid, treble });
    out.mid = (lowMid + upMid) * .5;
    out.high = treble;
    out.level = (sub + bass + midBass + lowMid + upMid + treble) / 6;

    // spectrum + waveform texture (log-frequency, 20 Hz - 16 kHz)
    if (live) {
      const ag = mode === 'auto' ? Math.min(4, Math.max(.7, .55 / Math.max(.05, Math.max(...peak)))) : gain > 0 ? 1 : 0;
      for (let i = 0; i < 512; i++) {
        const hz = 20 * Math.pow(800, i / 511);
        spec[i] = Math.min(255, freq[Math.min(freq.length - 1, Math.max(1, binOf(hz)))] * ag);
        spec[512 + i] = Math.max(0, Math.min(255, 128 + (timeD[i * 4] - 128) * (mode === 'auto' ? ag * 1.5 : 1)));
      }
    } else {
      for (let i = 0; i < 512; i++) {
        const v = rawB[1] * Math.exp(-i / 60) + rawB[3] * .6 * Math.exp(-(((i - 180) / 90) ** 2)) +
          rawB[5] * .45 * Math.exp(-(((i - 380) / 80) ** 2)) + .06 * Math.random();
        spec[i] = Math.max(0, Math.min(255, v * 255));
        spec[512 + i] = 128 + 90 * Math.sin(i * .05 + t * 5) * Math.sin(i * .013 - t) * rawB[1];
      }
    }

    // beats come from the bass band (the kick drum)
    const kb = norm[1];
    out.rawBass = kb;
    bAvg = bAvg * .95 + kb * .05;
    const now = performance.now();
    if (detect && kb > bAvg * 1.25 + .05 && kb > .25 && now - lastBeat > 230) {
      out.beat = 1;
      beatTimes.push(now); if (beatTimes.length > 16) beatTimes.shift();
      if (beatTimes.length > 4) {
        const iv = []; for (let i = 1; i < beatTimes.length; i++) iv.push(beatTimes[i] - beatTimes[i - 1]);
        iv.sort((a, b) => a - b);
        let bpm = 60000 / iv[iv.length >> 1];
        while (bpm < 70) bpm *= 2; while (bpm > 180) bpm /= 2;
        out.bpm = Math.round(bpm);
      }
      lastBeat = now;
      beatListeners.forEach(f => f());
    }
    if (detect && now - lastBeat > 4000) out.bpm = 0;
    out.beat *= Math.exp(-dt * 7);
    return out;
  }

  return {
    ensure, listDevices, useDevice, useElement, useStreamAudio, stop, update, spec, out, BANDS, bandGain,
    setMode(m) { mode = m; },
    resume() { if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); },
    get ctxState() { return ctx ? ctx.state : 'none'; },
    // tap tempo: switch off detection and fire beats from an external clock
    setDetect(v) { detect = v; },
    forceBeat(bpm) { out.beat = 1; lastBeat = performance.now(); if (bpm) out.bpm = Math.round(bpm); beatListeners.forEach(f => f()); },
    onBeat: f => beatListeners.push(f),
    setChannel(c) { channel = c; route(); },
    get label() { return label; },
    get active() { return active; },
    get deviceId() { return deviceId; },
    get isDevice() { return active && !!deviceId; },
    get recStream() { ensure(); return recDest.stream; },
  };
})();
