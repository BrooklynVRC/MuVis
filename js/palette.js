// MuVis — color palettes.
// A palette is 5 colors stored in OKLCH (perceptual lightness, chroma, hue). The shader
// reads a 256-pixel looping gradient built from them. Blending happens in OKLCH along
// the shortest hue path, so gradients never pass through grey or brown midpoints.
// Palettes come from a named list, a harmony-based random generator, or the current image.

window.MV = window.MV || {};

MV.Palette = (() => {
  // ---------- color math ----------
  const s2l = c => (c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4));
  const l2s = c => (c <= .0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - .055);
  function rgb2lab(r, g, b) {
    r = s2l(r); g = s2l(g); b = s2l(b);
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
    const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
    const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
  }
  function lab2rgb(L, a, b) {
    const l = (L + .3963377774 * a + .2158037573 * b) ** 3;
    const m = (L - .1055613458 * a - .0638541728 * b) ** 3;
    const s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
    const c = v => Math.min(1, Math.max(0, l2s(v)));
    return [c(4.0767416621 * l - 3.3077115913 * m + .2309699292 * s), c(-1.2684380046 * l + 2.6097574011 * m - .3413193965 * s), c(-.0041960863 * l - .7034186147 * m + 1.707614701 * s)];
  }
  const lab2lch = ([L, a, b]) => [L, Math.hypot(a, b), ((Math.atan2(b, a) * 180 / Math.PI) + 360) % 360];
  const lch2rgb = ([L, C, h]) => lab2rgb(L, C * Math.cos(h * Math.PI / 180), C * Math.sin(h * Math.PI / 180));
  const hex2lch = hex => { const n = parseInt(hex.slice(1), 16); return lab2lch(rgb2lab((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255)); };
  const rgbCss = ([r, g, b]) => `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
  const hdiff = (a, b) => ((b - a + 540) % 360) - 180;

  // ---------- named palettes ----------
  const NAMED = {
    'Synthwave':  ['#f72585', '#b5179e', '#7209b7', '#4361ee', '#4cc9f0'],
    'Neon':       ['#00f5d4', '#00bbf9', '#9b5de5', '#f15bb5', '#fee440'],
    'Sunset':     ['#ff5d8f', '#ff8a5b', '#ffc857', '#f78fb3', '#9d4edd'],
    'Ocean':      ['#0096c7', '#48cae4', '#90e0ef', '#4895ef', '#3a0ca3'],
    'Aurora':     ['#00ffa3', '#03e1ff', '#7b2ff7', '#dc1fff', '#00c2a8'],
    'Tropical':   ['#06d6a0', '#ffd166', '#ef476f', '#118ab2', '#8338ec'],
    'Candy':      ['#ff6fae', '#ffc75f', '#5ee6b8', '#5bb8ff', '#b388ff'],
    'Fire':       ['#ff006e', '#ff4d00', '#ff9e00', '#ffd000', '#ff5c8a'],
    'Ice':        ['#e0fbfc', '#98f5e1', '#00b4d8', '#4361ee', '#b8c0ff'],
    'Forest':     ['#2ec4b6', '#80ed99', '#c7f464', '#57cc99', '#38a3a5'],
    'Berry':      ['#ff4d6d', '#c9184a', '#9d4edd', '#c77dff', '#ff8fab'],
    'Lime pop':   ['#c7f464', '#4ecdc4', '#ff6b6b', '#ffe66d', '#7bdff2'],
    'Moonlight':  ['#ffffff', '#c7d2fe', '#818cf8', '#a5b4fc', '#e0e7ff'],
    'Sakura':     ['#ffb7c5', '#ff7aa2', '#c8a2ff', '#8ecbff', '#ffe3a3'],
    'Shonen':     ['#ff3d2e', '#ff9f1c', '#ffe14d', '#2ec4ff', '#3d5afe'],
  };
  const named = n => (NAMED[n] || NAMED.Synthwave).map(hex2lch);

  // ---------- random, built from color harmony rules ----------
  const SCHEMES = {
    analogous:     [0, 22, 44, 66, 88],
    complementary: [0, 25, 180, 205, 340],
    triadic:       [0, 120, 240, 60, 180],
    split:         [0, 150, 210, 30, 330],
    tetradic:      [0, 90, 180, 270, 45],
  };
  function random(scheme) {
    const name = scheme || Object.keys(SCHEMES)[Math.floor(Math.random() * 5)];
    const base = Math.random() * 360;
    const Ls = [.86, .7, .78, .64, .82].sort(() => Math.random() - .5);
    return SCHEMES[name].map((o, i) => [Ls[i], .13 + Math.random() * .07, (base + o + 360) % 360]);
  }

  // ---------- from an image / video frame ----------
  const cv = document.createElement('canvas'); cv.width = cv.height = 40;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  function fromImage(el) {
    try { cx.drawImage(el, 0, 0, 40, 40); } catch (e) { return null; }
    let d;
    try { d = cx.getImageData(0, 0, 40, 40).data; } catch (e) { return null; }
    const px = [];
    for (let i = 0; i < d.length; i += 4) px.push(rgb2lab(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255));
    // k-means in OKLab
    const K = 8;
    let cent = [];
    for (let k = 0; k < K; k++) cent.push(px[Math.floor((k + .5) / K * px.length)].slice());
    let asg = new Int32Array(px.length);
    for (let it = 0; it < 7; it++) {
      for (let i = 0; i < px.length; i++) {
        let best = 0, bd = 1e9;
        for (let k = 0; k < K; k++) { const c = cent[k]; const dd = (px[i][0] - c[0]) ** 2 + (px[i][1] - c[1]) ** 2 + (px[i][2] - c[2]) ** 2; if (dd < bd) { bd = dd; best = k; } }
        asg[i] = best;
      }
      const sum = cent.map(() => [0, 0, 0, 0]);
      for (let i = 0; i < px.length; i++) { const s = sum[asg[i]]; s[0] += px[i][0]; s[1] += px[i][1]; s[2] += px[i][2]; s[3]++; }
      cent = sum.map((s, k) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3], s[3]] : [...cent[k].slice(0, 3), 0]));
    }
    // rank clusters: common AND colorful beats merely common
    const cl = cent.filter(c => c[3] > 0).map(c => { const lch = lab2lch(c); return { lch, score: Math.sqrt(c[3]) * (lch[1] + .03) * (lch[0] > .15 ? 1 : .3) }; })
      .sort((a, b) => b.score - a.score);
    const out = [];
    for (const c of cl) {
      if (out.every(o => Math.abs(o[0] - c.lch[0]) + Math.abs(hdiff(o[2], c.lch[2])) / 180 * Math.max(o[1], c.lch[1]) * 4 + Math.abs(o[1] - c.lch[1]) > .06)) out.push(c.lch.slice());
      if (out.length === 5) break;
    }
    if (!out.length) return null;
    while (out.length < 5) { const b = out[out.length % Math.max(1, out.length)]; out.push([Math.min(.92, b[0] + .12), b[1] * .85, (b[2] + 18) % 360]); }
    // make them screen-friendly: no muddy darks, a little extra chroma, true hues kept
    const avgC = out.reduce((a, c) => a + c[1], 0) / 5;
    for (const c of out) {
      c[0] = Math.min(.9, Math.max(.6, c[0] * .6 + .32));
      c[1] = Math.min(.24, Math.max(avgC < .04 ? .05 : .09, c[1] * 1.35));
    }
    return out.sort((a, b) => a[2] - b[2]);
  }

  // ---------- gradient texture ----------
  const bytes = new Uint8Array(256 * 4);
  function build(stops) {
    const n = stops.length;
    for (let i = 0; i < 256; i++) {
      const t = i / 256 * n, j = Math.floor(t);
      let f = t - j; f = f * f * (3 - 2 * f);
      const a = stops[j % n], b = stops[(j + 1) % n];
      const rgb = lch2rgb([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, (a[2] + hdiff(a[2], b[2]) * f + 360) % 360]);
      bytes[i * 4] = rgb[0] * 255; bytes[i * 4 + 1] = rgb[1] * 255; bytes[i * 4 + 2] = rgb[2] * 255; bytes[i * 4 + 3] = 255;
    }
    return bytes;
  }
  // ease current stops toward target stops (in OKLCH, shortest hue path)
  function ease(cur, tgt, k) {
    for (let i = 0; i < 5; i++) {
      cur[i][0] += (tgt[i][0] - cur[i][0]) * k;
      cur[i][1] += (tgt[i][1] - cur[i][1]) * k;
      cur[i][2] = (cur[i][2] + hdiff(cur[i][2], tgt[i][2]) * k + 360) % 360;
    }
  }
  const css = stops => `linear-gradient(90deg, ${stops.map(s => rgbCss(lch2rgb(s))).join(', ')})`;
  const accent = stops => rgbCss(lch2rgb(stops.slice().sort((a, b) => b[1] - a[1])[0].map((v, i) => (i === 0 ? Math.max(.72, v) : v))));

  return { NAMED, SCHEMES, named, random, fromImage, build, ease, css, accent, hex2lch };
})();
