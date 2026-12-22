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
  const beatListeners = [];

  function ensure() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 8192;            // ~6 Hz per bin, enough to separate sub-bass
      analyser.smoothingTimeConstant = .7;
      recDest = ctx.createMediaStreamDestination();
      analyser.connect(recDest);
      // a small, unsmoothed analyser just for finding drum hits (the big one is too slow and smeared for that)
      onAn = ctx.createAnalyser();
      onAn.fftSize = 1024;
      onAn.smoothingTimeConstant = 0;
      onBuf = new Float32Array(onAn.frequencyBinCount);
      onPrev = new Float32Array(onAn.frequencyBinCount).fill(-100);
      analyser.connect(onAn);
      startWorklet();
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
    peak.fill(.3); floor.fill(.1); barReset();
    Object.assign(SN, { section: 'groove', high: 0, pk: 0, tr: 0, lull: 0, inSec: 0, sil: 0 });
    Object.assign(TP, { bpm: 0, conf: 0, cand: 0, candN: 0, next: 0, hitR: .5 }); odfN = 0;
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
    if (track) track.addEventListener('ended', () => { if (curStream === stream) { stop(); MV.emit && MV.emit('audioLost'); } });   // only fires when the device goes away, not when we stop it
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


  // ---------- tempo ----------
  // 1. Onset strength: how much new energy just arrived in the lows (kick, bass) and highs (snare, hats),
  //    100 times a second. Measured inside the audio thread (AudioWorklet), so it keeps perfect time
  //    even when the visuals stall. Falls back to a timer if worklets aren't available.
  // 2. Tempo: autocorrelation of the last 6 s of onsets, lightly biased toward 90-140 BPM. Held steady:
  //    small drifts are smoothed, half/double-time readings of the same groove are ignored, and a real
  //    tempo change has to show up consistently for ~2 s before it's accepted.
  // 3. Beats: a steady grid at that tempo, pulled into phase by the actual drum hits. The grid keeps
  //    going through breakdowns (softly), so everything that counts beats stays in time.
  let onAn = null, onBuf = null, onPrev = null, wk = null, wkLast = 0;
  const RATE = 100, HIST = 600;
  const odf = new Float32Array(HIST), odfLo = new Float32Array(HIST);   // all hits, and mostly just the kick and bass
  let odfT = 0;
  let odfW = 0, odfN = 0;
  const TP = { bpm: 0, conf: 0, cand: 0, candN: 0, next: 0, lastPoll: 0, lastEst: 0, mean: 0, dev: 1, v1: 0, v2: 0,
               lastOnset: 0, lastFire: 0, silentSince: 0, off: 0, beatAt: 0, beatHit: false, hitR: .5, perr: .25 };

  const WORKLET = `
  class MVOnset extends AudioWorkletProcessor {
    constructor(){ super(); this.hop = Math.round(sampleRate / ${RATE}); this.n = 0; this.a = 0; this.b = 0; this.h = 0;
      this.eL = 0; this.eH = 0; this.pL = 0; this.pH = 0; this.aL = .01; this.aH = .01; this.buf = []; this.low = []; this.kL = 1 - Math.exp(-2 * Math.PI * 160 / sampleRate); this.kH = 1 - Math.exp(-2 * Math.PI * 2500 / sampleRate); }
    process(inputs){
      const ch = inputs[0];
      if (ch && ch.length) {
        const l = ch[0], r = ch[1] || ch[0];
        for (let i = 0; i < l.length; i++) {
          const x = (l[i] + r[i]) * .5;
          this.a += (x - this.a) * this.kL; this.b += (this.a - this.b) * this.kL;   // lows
          this.h += (x - this.h) * this.kH; const hi = x - this.h;                   // highs
          this.eL += this.b * this.b; this.eH += hi * hi;
          if (++this.n >= this.hop) {
            // rise in loudness, scaled by the recent average level: a big kick scores higher than a soft bass note
            const L = Math.sqrt(this.eL / this.n), H = Math.sqrt(this.eH / this.n);
            this.aL += (L - this.aL) * .01; this.aH += (H - this.aH) * .01;
            const quiet = Math.max(L, H) < 1e-4;
            const dl = quiet ? 0 : Math.max(0, L - this.pL) / (this.aL + 1e-4), dh = quiet ? 0 : .4 * Math.max(0, H - this.pH) / (this.aH + 1e-4);
            this.buf.push(dl + dh); this.low.push(dl + .3 * dh);
            this.pL = L; this.pH = H; this.eL = this.eH = 0; this.n = 0;
            if (this.buf.length >= 4) { this.port.postMessage({ v: this.buf, lo: this.low, t: currentTime }); this.buf = []; this.low = []; }
          }
        }
      }
      return true;
    }
  }
  registerProcessor('mv-onset', MVOnset);`;
  async function startWorklet() {
    if (!ctx || !ctx.audioWorklet || wk) return;
    try {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(url);
      wk = new AudioWorkletNode(ctx, 'mv-onset', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      const mute = ctx.createGain(); mute.gain.value = 0;
      analyser.connect(wk); wk.connect(mute); mute.connect(ctx.destination);   // keeps it running, makes no sound
      wk.port.onmessage = e => {
        const { v, lo, t } = e.data;
        wkLast = performance.now();
        const lag = Math.max(0, (ctx.currentTime - t) * 1000);
        for (let i = 0; i < v.length; i++) pushOdf(v[i], wkLast - lag - (v.length - 1 - i) * (1000 / RATE), lo[i]);
      };
    } catch (e) { wk = null; }
  }

  // fallback onset strength (main thread)
  function odfValue(now) {
    if (active && onAn) {
      onAn.getFloatFrequencyData(onBuf);
      let lo = 0, hi = 0, loud = -200;
      const nlo = 9, nhi = Math.min(onBuf.length, 120);
      for (let i = 1; i < nhi; i++) {
        const v = Math.max(-100, onBuf[i]);
        const d = v - onPrev[i];
        if (d > 0) { if (i < nlo) lo += d; else hi += d; }
        onPrev[i] = v;
        if (v > loud) loud = v;
      }
      if (loud < -85) return 0;
      return (lo / (nlo - 1) + hi / (nhi - nlo) * .5) * .12;
    }
    // demo signal: a kick at 124 BPM with off-beat hats
    const t = now / 1000, ph = (t * 124 / 60) % 1, hp = (t * 248 / 60) % 1;
    return 2.2 * Math.exp(-ph * 30) + .6 * Math.exp(-hp * 40) + Math.random() * .15;
  }

  // ---------- which beat is the "one" ----------
  // Chords, bass notes and crashes tend to change on the first beat of a bar. Once per beat, compare the
  // notes with the beat before and keep score for each of the four beats. Needs no extra audio work.
  const BAR = { n: -1, one: 0, conf: 0, at: 0, wait: 0, acc: new Float32Array(4), low: 0, lowAvg: 0, sum: new Float32Array(6), k: 0, prev: null, pcs: null };
  function barReset() { BAR.acc.fill(0); BAR.conf = 0; BAR.wait = 0; BAR.prev = null; }
  const unit = v => { let m = 0, e = 0; for (const x of v) m += x; m /= v.length; for (let i = 0; i < v.length; i++) { v[i] -= m; e += v[i] * v[i]; } e = Math.sqrt(e) + 1e-6; for (let i = 0; i < v.length; i++) v[i] /= e; return v; };
  const differ = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d += a[i] * b[i]; return (1 - d) * .5; };
  function barTick(planned) {
    const per = TP.bpm ? 60000 / TP.bpm : 0;
    if (!per) { BAR.n = -1; BAR.conf = 0; out.bar = 0; out.barConf = 0; out.step = 1; return; }
    const step = BAR.at ? Math.max(1, Math.round((planned - BAR.at) / per)) : 1;   // counts beats missed in a stall too
    out.step = Math.min(16, step);
    BAR.at = planned; BAR.n = (BAR.n + step) & 3;
    if (active && BAR.k > 1) {
      if (!BAR.pcs) { BAR.pcs = new Int8Array(freq.length); for (let i = 1; i < freq.length; i++) BAR.pcs[i] = ((Math.round(12 * Math.log2(i * ctx.sampleRate / analyser.fftSize / 440)) % 12) + 12) % 12; }
      const a = binOf(200), b = binOf(1700), c = binOf(38), d = binOf(220), notes = new Float32Array(12), bass = new Float32Array(d - c), lev = new Float32Array(6);
      for (let i = a; i < b; i++) { const v = freq[i] / 255; notes[BAR.pcs[i]] += v * v * v * v * v * v; }
      for (let i = c; i < d; i++) { const v = freq[i] / 255; bass[i - c] = v * v * v * v; }
      for (let i = 0; i < 6; i++) lev[i] = BAR.sum[i] / BAR.k;
      unit(notes); unit(bass);
      if (BAR.prev && step === 1) {
        let jump = 0; for (let i = 0; i < 6; i++) jump += Math.max(0, lev[i] - BAR.prev.lev[i]) / 6;
        score((BAR.n + 3) & 3, 1.5 * differ(notes, BAR.prev.notes) + .4 * differ(bass, BAR.prev.bass) + .6 * jump + Math.max(0, BAR.low - BAR.lowAvg));   // what we just heard was the beat before
      }
      BAR.lowAvg += (BAR.low - BAR.lowAvg) * .15;
      BAR.prev = { notes, bass, lev };
    }
    BAR.sum.fill(0); BAR.k = 0; BAR.low = 0;
    out.bar = (BAR.n - BAR.one + 4) & 3; out.barConf = active ? BAR.conf : 1;
  }
  function score(i, v) {
    const A = BAR.acc; let best = 0, second = -1, sum = 0;
    for (let k = 0; k < 4; k++) A[k] *= .985;
    A[i] += v;
    for (let k = 0; k < 4; k++) { sum += A[k]; if (A[k] > A[best]) best = k; }
    for (let k = 0; k < 4; k++) if (k !== best && A[k] > second) second = A[k];
    if (best !== BAR.one && A[best] > A[BAR.one] * 1.12) { if (++BAR.wait >= 4) { BAR.one = best; BAR.wait = 0; } } else BAR.wait = 0;
    BAR.conf = best === BAR.one ? (A[best] - second) / (sum / 4 + 1e-6) * Math.min(1, sum / 1.2) : 0;
  }

  // planned: when this beat was due (for checking afterwards whether a real hit landed on it)
  function fire(strength, onset, planned) {
    TP.lastFire = performance.now();
    if (TP.beatAt) TP.hitR += ((TP.beatHit ? 1 : 0) - TP.hitR) * .06;
    TP.beatAt = planned || TP.lastFire; TP.beatHit = !!onset;
    out.hitRate = TP.hitR;
    barTick(TP.beatAt);
    out.beat = Math.max(out.beat, Math.min(1, strength));
    beatListeners.forEach(f => { try { f(onset); } catch (e) { console.error(e); } });
  }

  // one onset-strength sample (at time tMs); finds drum hits and keeps the beat grid in phase
  function pushOdf(v, tMs, lo = v) {
    odf[odfW] = v; odfLo[odfW] = lo; odfT = tMs; odfW = (odfW + 1) % HIST; odfN++;
    TP.mean += (v - TP.mean) * .02;
    TP.dev += (Math.abs(v - TP.mean) - TP.dev) * .02;
    const prev = TP.v1, isPeak = TP.v1 > TP.v2 && TP.v1 >= v;
    TP.v2 = TP.v1; TP.v1 = v;
    if (v > 0) TP.silentSince = tMs;
    if (!isPeak || prev < TP.mean + 1.6 * TP.dev || tMs - TP.lastOnset < 110) return;
    const strength = Math.min(1, (prev - TP.mean) / (TP.dev * 5));
    const at = tMs - 1000 / RATE;
    TP.lastOnset = at;
    if (!detect) return;
    const now = performance.now();
    if (TP.bpm) {
      const per = 60000 / TP.bpm;
      if (!TP.next) return;
      if (TP.beatAt && Math.abs(at - TP.beatAt) < per * .2 && strength > .25) { TP.beatHit = true; out.beat = Math.max(out.beat, .45 + strength * .6); }
      const eNext = at - TP.next, ePrev = at - (TP.next - per);
      if (Math.abs(eNext) < per * .2) {
        // a hit right around the predicted beat: play the beat on the hit and pull the grid in
        TP.next += eNext * .5 + per;
        fire(.45 + strength * .7, true, at);
      } else if (ePrev > 0 && ePrev < per * .2) {
        TP.next += ePrev * .25;                                   // a little behind: nudge the grid
        out.beat = Math.max(out.beat, .45 + strength * .6);
      }
    } else if (strength > .35 && now - TP.lastFire > 250) {
      fire(.4 + strength * .6, true);                             // no tempo yet: follow the hits
    }
  }

  function estimateTempo() {
    const N = Math.min(odfN, HIST);
    if (N < 300) return;
    const x = new Float32Array(N);
    let m = 0;
    for (let i = 0; i < N; i++) { x[i] = odf[(odfW - N + i + HIST) % HIST]; m += x[i]; }
    m /= N;
    let e0 = 0;
    for (let i = 0; i < N; i++) { x[i] = Math.max(0, x[i] - m); e0 += x[i] * x[i]; }
    if (e0 < 1e-9) return;
    // round each hit off a little, so a tempo that falls between two samples still lines up with itself
    for (let n = 0; n < 2; n++) { let p = 0; for (let i = 0; i < N; i++) { const c = x[i]; x[i] = .25 * p + .5 * c + .25 * (i + 1 < N ? x[i + 1] : 0); p = c; } }
    e0 = 0; let mean = 0; for (let i = 0; i < N; i++) { e0 += x[i] * x[i]; mean += x[i] / N; }
    const minL = Math.floor(RATE * 60 / 185), maxL = Math.ceil(RATE * 60 / 68);
    const top = Math.min(maxL * 4 + 4, Math.floor(N * .75)), r = new Float32Array(top + 3);
    for (let L = minL >> 1; L <= top; L++) {
      let acc = 0;
      for (let i = L; i < N; i++) acc += x[i] * x[i - L];
      r[L] = acc / (N - L);
    }
    const norm = e0 / N, at = l => { const i = Math.floor(l), f = l - i; return r[i] * (1 - f) + r[i + 1] * f; };
    // The real beat lines up with itself one, two, three and four beats later. A rhythm that only
    // looks like a beat (every beat and a half, say) falls out of step on some of those.
    const W = [.7, 1, .3, 1];
    let best = 0, bestS = -1;
    for (let L = minL; L <= maxL; L += .25) {
      let sum = 0, w = 0;
      for (let k = 0; k < 4; k++) if (L * (k + 1) <= top) { sum += W[k] * at(L * (k + 1)); w += W[k]; }
      const sc = sum / w * (.7 + .3 * Math.exp(-.5 * Math.log2(RATE * 60 / L / 126) ** 2));
      if (sc > bestS) { bestS = sc; best = L; }
    }
    if (best < 1 || bestS <= 0) return;
    // twice as fast is just as strong, and still a normal tempo: then that's the beat
    if (best / 2 >= minL && RATE * 60 / (best / 2) <= 150 && at(best / 2) > .8 * at(best)) best /= 2;
    // read it off four beats at once, for an exact tempo
    let fine = best, fineS = -1;
    for (let l = best * .985; l <= best * 1.015; l += best * .001) { const v = l * 4 <= top ? at(l * 4) + at(l * 2) : at(l * 2); if (v > fineS) { fineS = v; fine = l; } }
    const cand = RATE * 60 / fine;
    const conf = Math.max(0, Math.min(1, (at(best) - mean * mean) / (norm - mean * mean + 1e-9)));   // above what chance alone would give
    TP.conf += (conf - TP.conf) * .3;
    if (conf < .12) return;                                       // not rhythmic enough to say: keep what we have

    if (!TP.bpm) {
      if (TP.cand && Math.abs(cand / TP.cand - 1) < .03) { if (++TP.candN >= 2) { TP.bpm = cand; TP.candN = 0; } }
      else { TP.cand = cand; TP.candN = 1; }
      return;
    }
    const ratio = cand / TP.bpm;
    if (Math.abs(ratio - 1) < .035) { TP.bpm += (cand - TP.bpm) * .25; TP.candN = 0; return; }   // same tempo: follow small drift
    if (Math.abs(ratio - 2) < .08 || Math.abs(ratio - .5) < .04 || Math.abs(ratio - 1.5) < .05 || Math.abs(ratio - 2 / 3) < .03 || Math.abs(ratio - 4 / 3) < .04 || Math.abs(ratio - .75) < .03) return;   // same groove counted differently
    if ((SN.section === 'breakdown' || SN.section === 'build') && SN.inSec < 25) { TP.candN = 0; return; }   // fills and rolls aren't a new tempo
    if (SN.section === 'drop' && SN.inSec < 6) return;
    if (TP.cand && Math.abs(cand / TP.cand - 1) < .03) { if (++TP.candN >= 4) { TP.bpm = cand; TP.candN = 0; if (TP.conf > .3 && SN.pulse > .08) newSong(); } }   // a real change, seen for ~2 s
    else { TP.cand = cand; TP.candN = 1; }
  }

  // Where in the bar's grid do the kick and bass land? Lays the last few seconds of them over one beat and
  // finds the spot where they pile up. Off-beat hats and stabs can be just as loud, but they aren't down there.
  const FB = 24, fh = new Float32Array(FB);
  function lockPhase() {
    if (!TP.bpm || !TP.next) return;
    const n = Math.min(odfN, 400), per = 60000 / TP.bpm, step = 1000 / RATE;
    if (n < 250) return;
    let m = 0; for (let i = 0; i < n; i++) m += odfLo[(odfW - n + i + HIST) % HIST]; m /= n;
    fh.fill(0);
    for (let i = 0; i < n; i++) {
      const x = Math.max(0, odfLo[(odfW - n + i + HIST) % HIST] - m); if (!x) continue;
      let k = ((odfT - (n - 1 - i) * step - TP.next) / per) % 1; if (k < 0) k += 1; k *= FB;
      const a = Math.floor(k), f = k - a; fh[a % FB] += x * x * (1 - f); fh[(a + 1) % FB] += x * x * f;
    }
    let sum = 0, best = 0, bv = -1; const h = i => fh[(i - 1 + FB) % FB] + 2 * fh[i % FB] + fh[(i + 1) % FB];
    for (let i = 0; i < FB; i++) { const v = h(i); sum += v; if (v > bv) { bv = v; best = i; } }
    if (sum <= 0) return;
    let second = 0; for (let d = 4; d <= FB - 4; d++) second = Math.max(second, h((best + d) % FB));
    if ((bv - second) / (sum / FB) < .5) { TP.off = 0; return; }              // no clear spot (a breakdown, a drum fill): keep the grid as it is
    const l = h((best + FB - 1) % FB), r = h((best + 1) % FB), pk = l - 2 * bv + r;
    let d = (best + (pk ? .5 * (l - r) / pk : 0)) / FB; if (d > .5) d -= 1;     // how far off the grid is, in beats
    TP.perr += (Math.abs(d) - TP.perr) * .3; out.phaseErr = TP.perr;
    if (Math.abs(d) < .1) { TP.next += d * per * .35; TP.off = 0; }
    else if (++TP.off >= 2) { TP.next += d * per; TP.off = 0; barReset(); }    // sitting on the wrong spot: move over
  }

  function poll() {
    const now = performance.now();
    if (!TP.lastPoll) TP.lastPoll = now;
    const useWk = active && wk && now - wkLast < 300;
    if (!useWk) {
      // timer fallback (and the demo signal): one sample per 10 ms; after a stall, don't invent data
      const steps = Math.floor((now - TP.lastPoll) / (1000 / RATE));
      if (steps > 0) {
        for (let k = 1; k < Math.min(steps, 20); k++) pushOdf(0, now - (steps - k) * 10);
        pushOdf(odfValue(now), now);
        TP.lastPoll = now;
      }
    } else TP.lastPoll = now;
    if (now - TP.silentSince > 8000) { TP.bpm = 0; TP.conf = 0; TP.cand = 0; TP.next = 0; }   // long silence: forget the tempo
    if (!detect) return;                                          // tap tempo is in charge
    if (!active) { TP.bpm = 124; TP.conf = .9; TP.hitR = .9; }    // demo signal: exactly its own tempo
    else if (now - TP.lastEst > 500) { TP.lastEst = now; estimateTempo(); lockPhase(); }
    out.bpm = Math.round(TP.bpm);
    out.tempoConf = TP.conf;
    if (TP.bpm > 0 && (TP.conf > .34 || (TP.conf > .2 && SN.pulse > .08))) TP.sureAt = now;
    out.steady = TP.bpm > 0 && now - (TP.sureAt || -1e9) < 3000;   // a beat you could actually clap to (and no flicker when it's borderline)
    if (!TP.bpm) return;
    const per = 60000 / TP.bpm;
    if (!TP.next) TP.next = now + per * .5;
    else if (TP.next < now - per) TP.next += per * Math.floor((now - TP.next) / per);   // after a stall: skip ahead, stay in time
    if (now >= TP.next) {
      // no hit landed on this beat (a breakdown, a quiet bar): keep time, softly
      const due = TP.next;
      TP.next += per;
      if (now - TP.lastFire > per * .5) { if (active) fire(TP.conf > .25 ? .3 : .2, false, due); else fire(.85, true, due); }
    }
  }
  setInterval(poll, 1000 / RATE);

  // ---------- song sections ----------
  // Follows the shape of the song from the six band levels that are already measured (a few additions
  // per frame): groove, breakdown (the bass drops out), build (tension rises without it) and drop
  // (it comes back). Also notices a new song. `lift` is how hard the visuals should go right now, 0..1.
  const SN = { section: 'groove', lift: .55, pk: 0, top: 0, tr: 0, high: 0, pulse: .1, hi: 0, hiMin: 1, lull: 0, inSec: 0, sil: 0, song: 0 };
  const senseListeners = [];
  const tell = what => senseListeners.forEach(f => { try { f(what); } catch (e) { console.error(e); } });
  function newSong() { barReset(); Object.assign(SN, { section: 'groove', high: 0, lull: 0, inSec: 0 }); SN.song++; tell('song'); }
  function sense(dt) {
    const lo = (rawB[0] + rawB[1]) * .5, hi = (rawB[3] + rawB[4] + rawB[5]) / 3, ease = (a, b, sec) => a + (b - a) * Math.min(1, dt / sec);
    if (lo + hi + rawB[2] < .08) { SN.sil += dt; SN.lift = ease(SN.lift, .2, 1.5); return; }
    if (SN.sil > .3) { newSong(); Object.assign(TP, { bpm: 0, conf: 0, cand: 0, candN: 0, next: 0 }); odfN = 0; out.bpm = 0; }   // a pause: new song, new tempo
    SN.sil = 0;
    SN.pk = Math.max(lo, SN.pk - dt * .35);
    SN.top = Math.max(lo, SN.top - dt * .1); SN.tr = Math.min(lo, SN.tr + dt * .1);
    SN.pulse = ease(SN.pulse, SN.top - SN.tr, 2.5);                    // how hard the low end pumps
    SN.hi = ease(SN.hi, hi, .8);
    SN.inSec += dt;
    const away = SN.high > .25 && SN.pk < SN.high - .15;            // the bass this song normally has is missing
    SN.high = SN.pk > SN.high ? ease(SN.high, SN.pk, 1.5) : ease(SN.high, SN.pk, away ? 160 : 12);
    const go = s => { SN.section = s; SN.inSec = 0; };
    if (SN.section === 'groove' || SN.section === 'drop') {
      SN.lull = away ? SN.lull + dt : 0;
      if (SN.lull > 1.2) { go('breakdown'); SN.hiMin = SN.hi; }
      else if (SN.section === 'drop' && SN.inSec > 12) go('groove');
    } else {
      SN.hiMin = Math.min(SN.hiMin, SN.hi);
      if (SN.pk > SN.high - .07) { const real = SN.lull + SN.inSec > 3; SN.lull = 0; go(real ? 'drop' : 'groove'); if (real) tell('drop'); }
      else { if (SN.section === 'breakdown' && SN.hi > SN.hiMin + .06) { SN.lull += SN.inSec; go('build'); } if (SN.inSec > 40) { SN.lull = 0; go('groove'); } }
    }
    const base = .32 + .34 * Math.min(1, SN.pulse / .16);           // steady, pumping music sits higher than ambient
    const want = SN.section === 'drop' ? 1 - .28 * Math.min(1, SN.inSec / 12) : SN.section === 'breakdown' ? .28 : SN.section === 'build' ? Math.min(.85, .4 + (SN.hi - SN.hiMin) * 2.2) : base;
    SN.lift = ease(SN.lift, want, SN.section === 'drop' ? .15 : .9);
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

    for (let i = 0; i < nb; i++) BAR.sum[i] += rawB[i];
    BAR.k++; BAR.low = Math.max(BAR.low, (rawB[0] + rawB[1]) * .5);
    if (live) sense(dt); else { SN.section = 'groove'; SN.lift += (.62 - SN.lift) * Math.min(1, dt); }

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

    out.rawBass = norm[1];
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
    forceBeat(bpm) { out.beat = 1; if (bpm) { out.bpm = Math.round(bpm); TP.bpm = bpm; out.steady = true; } barTick(performance.now()); beatListeners.forEach(f => f(true)); },
    onBeat: f => beatListeners.push(f),
    onSense: f => senseListeners.push(f),   // 'drop' or 'song'
    sense: SN,
    setChannel(c) { channel = c; route(); },
    get label() { return label; },
    get active() { return active; },
    get deviceId() { return deviceId; },
    get isDevice() { return active && !!deviceId; },
    get recStream() { ensure(); return recDest.stream; },
  };
})();
