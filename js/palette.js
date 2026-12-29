// MuVis — color palettes.
// A palette is 5 colors stored in OKLCH (perceptual lightness, chroma, hue). The shader
// reads a 256-pixel looping gradient built from them. Blending happens in OKLCH along
// the shortest hue path that avoids mustard and lime, so gradients never pass through grey or brown midpoints.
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

  // From one hue to another: the short way round, unless that runs through yellow-green and the long way doesn't.
  // Pink to teal then travels by purple and blue instead of by mustard and lime.
  function route(a, b) {
    const d = hdiff(a, b); if (Math.abs(d) < 60) return d;
    const alt = d > 0 ? d - 360 : d + 360;
    const cost = x => { let c = Math.abs(x) / 360; for (let i = 1; i < 12; i++) c += Math.max(0, 1 - Math.abs(hdiff(108, a + x * i / 12)) / 45) * .5; return c; };
    return cost(alt) < cost(d) ? alt : d;
  }

  // ---------- named palettes ----------
  const NAMED = {
    'Synthwave':  ['#f72585', '#b5179e', '#7209b7', '#4361ee', '#4cc9f0'],
    'Neon':       ['#00d5ff', '#2f7bff', '#7a4dff', '#f02bd0', '#9148ff'],
    'Midnight':   ['#3f6bff', '#6d4dff', '#a86bff', '#2fa4ff', '#17c8e8'],
    'Violet hour':['#6a5cff', '#a863ff', '#ff6fc4', '#ff9a86', '#7d6bff'],
    'Infrared':   ['#ff2340', '#ff4470', '#ff7a5c', '#b41fe0', '#5a24ff'],
    'Signal':     ['#ff2a1c', '#ff5b38', '#fff1ea', '#ff3b2b', '#d3122f'],
    'Cobalt':     ['#1a3dff', '#3f74ff', '#eef3ff', '#2f5dff', '#1028d8'],
    'Gold':       ['#ffdf9e', '#ffbe55', '#ff9142', '#e2603f', '#fff0cf'],
    'Chrome':     ['#eef4ff', '#b5c6ea', '#7d93d0', '#b9a8f2', '#9adcf5'],
    'Sunset':     ['#ff3f6c', '#ff7a48', '#ffb35e', '#d83f93', '#7c33d4'],
    'Ocean':      ['#0a7fe0', '#00b2e4', '#63e2ee', '#2d6cff', '#4326c4'],
    'Aurora':     ['#19e8a6', '#18bfe4', '#5b62ff', '#ae42ff', '#12cbb6'],
    'Tropical':   ['#00c6ab', '#1fa3e4', '#5f5cff', '#ff4d9e', '#7a6cff'],
    'Haze':       ['#ff7db0', '#ffa394', '#c793ff', '#86adff', '#93dfe2'],
    'Fire':       ['#ff2d2d', '#ff5c22', '#ff983d', '#ffcb82', '#cc1a4c'],
    'Ice':        ['#dcf4ff', '#8bd9ff', '#3b9fff', '#4b63ea', '#b7c4ff'],
    'Forest':     ['#17c48f', '#6bdc9c', '#12a5a6', '#2c84dc', '#1fb4c4'],
    'Berry':      ['#ff4070', '#c91d6e', '#8e30e4', '#5e42ff', '#ff83a6'],
    'Acid':       ['#c2f83f', '#3df59d', '#06cff5', '#5c70ff', '#10dcc4'],
    'Moonlight':  ['#ffffff', '#c7d2fe', '#818cf8', '#a5b4fc', '#e0e7ff'],
    'Sakura':     ['#ffb0c8', '#ff7ca6', '#cf9aff', '#92b6ff', '#ffd4cc'],
    'Shonen':     ['#ff2f3a', '#ff6c2c', '#ffc552', '#ff4a5e', '#2f6bff'],
  };
  // the order around the loop with the gentlest steps, so neighbors belong together (a hue jump is the most jarring step)
  function tour(st) {
    const step = (a, b) => (Math.abs(hdiff(a[2], b[2])) / 60 * Math.min(1, Math.min(a[1], b[1]) * 12)) ** 2 + (Math.abs(a[0] - b[0]) * 3) ** 2;
    let best = st, bc = 1e9;
    const walk = (path, rest, c) => {
      if (c >= bc) return;
      if (!rest.length) { c += step(path[path.length - 1], path[0]); if (c < bc) { bc = c; best = path; } return; }
      rest.forEach((x, i) => walk([...path, x], rest.filter((_, j) => j !== i), c + step(path[path.length - 1], x)));
    };
    walk([st[0]], st.slice(1), 0);
    return best;
  }
  const OLD = { 'Candy': 'Haze', 'Lime pop': 'Acid' };                     // renamed; saved looks still find them
  const known = n => (NAMED[n] ? n : OLD[n]);                              // today's name for a palette, or undefined
  const named = n => (NAMED[n] || NAMED[OLD[n]] || NAMED.Synthwave).map(hex2lch);

  // ---------- random, built from color harmony rules ----------
  const SCHEMES = {
    analogous:     [0, 22, 44, 66, 88],
    complementary: [0, 25, 180, 205, 340],
    triadic:       [0, 120, 240, 60, 180],
    split:         [0, 150, 210, 30, 330],
    tetradic:      [0, 90, 180, 270, 45],
  };
  function random(scheme) {
    const name = scheme || ['analogous', 'analogous', 'split', 'complementary', 'triadic'][Math.floor(Math.random() * 5)];
    const base = Math.random() * 360;
    const Ls = [.86, .7, .78, .64, .82].sort(() => Math.random() - .5);
    return tour(SCHEMES[name].map((o, i) => [Ls[i], .13 + Math.random() * .07, (base + o + 360) % 360]));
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
    return tour(out);
  }

  // ---------- gradient texture ----------
  // range: how much of the palette is on screen at once. 1 = all five colors; lower keeps to one family of neighbors
  // plus a small accent from further along, and `at` slowly walks that family through the whole palette.
  const bytes = new Uint8Array(256 * 4);
  function build(stops, range = 1, at = 0) {
    const n = stops.length;
    for (let i = 0; i < 256; i++) {
      const u = i / 256, w = .5 - .5 * Math.cos(u * Math.PI * 2);           // out and back, so the loop never has a seam
      const s = range > .97 ? u : at + range * Math.pow(w, 1.5);             // mostly the home color, the accent only at the tip
      const t = (s - Math.floor(s)) * n, j = Math.floor(t) % n;
      let f = t - Math.floor(t); f = f * f * (3 - 2 * f);
      const a = stops[j % n], b = stops[(j + 1) % n];
      const rgb = lch2rgb([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, (a[2] + route(a[2], b[2]) * f + 720) % 360]);
      bytes[i * 4] = rgb[0] * 255; bytes[i * 4 + 1] = rgb[1] * 255; bytes[i * 4 + 2] = rgb[2] * 255; bytes[i * 4 + 3] = 255;
    }
    return bytes;
  }
  // ease current stops toward target stops (in OKLCH, shortest hue path)
  function ease(cur, tgt, k) {
    for (let i = 0; i < 5; i++) {
      cur[i][0] += (tgt[i][0] - cur[i][0]) * k;
      cur[i][1] += (tgt[i][1] - cur[i][1]) * k;
      cur[i][2] = (cur[i][2] + route(cur[i][2], tgt[i][2]) * k + 720) % 360;
    }
  }
  const css = stops => `linear-gradient(90deg, ${stops.map(s => rgbCss(lch2rgb(s))).join(', ')})`;
  const accent = stops => rgbCss(lch2rgb(stops.slice().sort((a, b) => b[1] - a[1])[0].map((v, i) => (i === 0 ? Math.max(.72, v) : v))));

  return { NAMED, SCHEMES, known, named, random, fromImage, build, ease, css, accent, hex2lch };
})();
