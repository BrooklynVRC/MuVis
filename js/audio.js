// MuVis — audio input & analysis
// Sources: microphone, audio file, a video file's soundtrack, or tab/system audio
// from a screen share. With no source, a synthetic "demo" signal keeps things moving.

window.MV = window.MV || {};

MV.Audio = (() => {
  let ctx = null, analyser = null, recDest = null;
  let curSrc = null, curStream = null;
  let active = false;
  let label = 'Demo signal';
  const freq = new Uint8Array(1024);
  const timeD = new Uint8Array(2048);

  // 512x2 texture: row 0 = spectrum (log-ish mapped), row 1 = waveform
  const spec = new Uint8Array(512 * 2);

  const out = { bass: 0, mid: 0, high: 0, level: 0, beat: 0, rawBass: 0 };
  let bAvg = 0.2, lastBeat = 0;
  const beatListeners = [];

  function ensure() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.75;
      recDest = ctx.createMediaStreamDestination();
      analyser.connect(recDest); // analyser passes audio through unchanged
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function attach(node, audible, name, stream) {
    ensure();
    if (curSrc && curSrc !== node) { try { curSrc.disconnect(); } catch (e) {} }
    if (curStream && curStream !== stream) curStream.getAudioTracks().forEach(t => t.stop());
    curSrc = node; curStream = stream || null;
    node.connect(analyser);
    if (audible) node.connect(ctx.destination);
    active = true; label = name;
    MV.emit && MV.emit('audio', label);
  }

  // one MediaElementSource per element, ever (browser rule)
  function elementNode(el) {
    ensure();
    if (!el._mvNode) el._mvNode = ctx.createMediaElementSource(el);
    return el._mvNode;
  }

  async function useMic() {
    ensure();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    attach(ctx.createMediaStreamSource(stream), false, 'Microphone', stream);
  }

  function useElement(el, name) {
    attach(elementNode(el), true, name);
  }

  function useStreamAudio(stream, name) {
    ensure();
    const tracks = stream.getAudioTracks();
    if (!tracks.length) return false;
    attach(ctx.createMediaStreamSource(new MediaStream(tracks)), false, name, stream);
    return true;
  }

  function stop() {
    if (curSrc) { try { curSrc.disconnect(); } catch (e) {} }
    if (curStream) curStream.getAudioTracks().forEach(t => t.stop());
    curSrc = null; curStream = null; active = false; label = 'Demo signal';
    MV.emit && MV.emit('audio', label);
  }

  function band(a, b) {
    let s = 0;
    for (let i = a; i < b; i++) s += freq[i];
    return s / ((b - a) * 255);
  }

  function update(dt, t, sens) {
    let rb, rm, rh;
    if (active && analyser) {
      analyser.getByteFrequencyData(freq);
      analyser.getByteTimeDomainData(timeD);
      rb = band(1, 8); rm = band(8, 90); rh = band(90, 400);
      for (let i = 0; i < 512; i++) {
        const bin = Math.floor(2 + Math.pow(i / 511, 1.8) * 620);
        spec[i] = freq[bin];
        spec[512 + i] = timeD[i * 4];
      }
    } else {
      // synthetic 124 BPM groove
      const ph = (t * 124 / 60) % 1;
      rb = 0.3 + 0.6 * Math.exp(-ph * 5);
      rm = 0.3 + 0.15 * Math.sin(t * 1.3) + 0.1 * Math.exp(-((ph + 0.5) % 1) * 8);
      rh = 0.2 + 0.12 * Math.sin(t * 3.1) + 0.1 * Math.random();
      for (let i = 0; i < 512; i++) {
        const v = rb * Math.exp(-i / 60) + rm * 0.6 * Math.exp(-(((i - 180) / 90) ** 2)) +
          rh * 0.45 * Math.exp(-(((i - 380) / 80) ** 2)) + 0.06 * Math.random();
        spec[i] = Math.max(0, Math.min(255, v * 255));
        spec[512 + i] = 128 + 90 * Math.sin(i * 0.05 + t * 5) * Math.sin(i * 0.013 - t) * rb;
      }
    }
    out.rawBass = rb;
    const shape = (x, k) => Math.min(1.5, Math.pow(x, 1.4) * sens * k);
    const tb = shape(rb, 1.6), tm = shape(rm, 2.0), th = shape(rh, 2.6);
    const sm = (cur, tgt) => cur + (tgt - cur) * (tgt > cur ? 0.6 : 0.12);
    out.bass = sm(out.bass, tb); out.mid = sm(out.mid, tm); out.high = sm(out.high, th);
    out.level = (out.bass + out.mid + out.high) / 3;

    bAvg = bAvg * 0.97 + rb * 0.03;
    const now = performance.now();
    if (rb > bAvg * 1.22 + 0.035 / Math.max(0.3, sens) && rb > 0.18 && now - lastBeat > 230) {
      out.beat = 1; lastBeat = now;
      beatListeners.forEach(f => f());
    }
    out.beat *= Math.exp(-dt * 7);
    return out;
  }

  return {
    ensure, useMic, useElement, useStreamAudio, stop, update, spec, out,
    onBeat: f => beatListeners.push(f),
    get label() { return label; },
    get active() { return active; },
    get recStream() { ensure(); return recDest.stream; },
  };
})();
