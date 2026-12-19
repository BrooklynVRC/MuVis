// MuVis: screen-share smarts.
// Looks at a shared screen a couple of times a second and finds the album cover
// (a big, solid, roughly square picture) and song lyrics (big lines of text on a flat
// background, like Spotify's lyrics view). Works with any music app that shows them;
// nothing here reads the app itself, only the pixels.
window.MV = window.MV || {};
MV.ScreenAI = (() => {
  const W = 256;
  const cv = document.createElement('canvas');
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const thumb = document.createElement('canvas'); thumb.width = thumb.height = 64;
  const tx = thumb.getContext('2d', { willReadFrequently: true });

  const st = {
    cover: null,      // {x,y,w,h} 0..1 of the frame, top-left origin
    lyrics: null,     // {x,y,w,h}
    bg: [0, 0, 0],    // flat background color 0..1
    coverId: 0,       // bumps when the album cover changes (new song)
    seen: false,      // looks like a music app (cover or lyrics found)
    at: 0,
    candCover: null, coverHits: 0, coverMiss: 0,
    candLyr: null, lyrHits: 0, lyrMiss: 0,
    sig: null, bgSig: null,
  };

  const lum = (r, g, b) => .2126 * r + .7152 * g + .0722 * b;
  const iou = (a, b) => {
    if (!a || !b) return 0;
    const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y), x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
    const i = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
    return i / (a.w * a.h + b.w * b.h - i);
  };

  function analyze(el) {
    const vw = el.videoWidth, vh = el.videoHeight;
    if (!vw || !vh) return null;
    const H = Math.max(36, Math.min(256, Math.round(W * vh / vw)));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    try { cx.drawImage(el, 0, 0, W, H); } catch (e) { return null; }
    const d = cx.getImageData(0, 0, W, H).data;
    const n = W * H;

    // background = the most common color (quantized)
    const hist = new Map();
    for (let i = 0; i < n; i += 3) {
      const k = (d[i * 4] >> 4) << 8 | (d[i * 4 + 1] >> 4) << 4 | (d[i * 4 + 2] >> 4);
      hist.set(k, (hist.get(k) || 0) + 1);
    }
    let bk = 0, bc = 0;
    for (const [k, c] of hist) if (c > bc) { bc = c; bk = k; }
    const br = ((bk >> 8) * 16 + 8) / 255, bgc = (((bk >> 4) & 15) * 16 + 8) / 255, bb = ((bk & 15) * 16 + 8) / 255;
    const bgL = lum(br, bgc, bb);

    // per-pixel: differs from the background? brighter than it?
    const fg = new Uint8Array(n), bright = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const r = d[i * 4] / 255, g = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255;
      const df = Math.max(Math.abs(r - br), Math.abs(g - bgc), Math.abs(b - bb));
      if (df > .13) { fg[i] = 1; if (lum(r, g, b) - bgL > .2) bright[i] = 1; }
    }

    // ---- cover: a big block of solid "not background" cells, roughly square ----
    const C = 8, cw = Math.floor(W / C), ch = Math.floor(H / C);
    const solid = new Uint8Array(cw * ch);
    for (let cy = 0; cy < ch; cy++) for (let cx2 = 0; cx2 < cw; cx2++) {
      let s = 0;
      for (let y = 0; y < C; y++) { const row = (cy * C + y) * W + cx2 * C; for (let x = 0; x < C; x++) s += fg[row + x]; }
      solid[cy * cw + cx2] = s > C * C * .86 ? 1 : 0;
    }
    let cover = null, best = 0;
    const seen = new Uint8Array(cw * ch);
    for (let s0 = 0; s0 < cw * ch; s0++) {
      if (!solid[s0] || seen[s0]) continue;
      const stack = [s0]; seen[s0] = 1;
      let cnt = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
      while (stack.length) {
        const k = stack.pop(), x = k % cw, y = (k / cw) | 0; cnt++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
          const nk = ny * cw + nx;
          if (solid[nk] && !seen[nk]) { seen[nk] = 1; stack.push(nk); }
        }
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1, ar = bw / bh, fill = cnt / (bw * bh);
      const area = bw * bh / (cw * ch);
      if (ar > .72 && ar < 1.38 && fill > .8 && area > .012 && area < .85 && cnt > best) {
        best = cnt;
        cover = { x0: x0 * C, y0: y0 * C, x1: (x1 + 1) * C, y1: (y1 + 1) * C };
      }
    }
    if (cover) {
      // tighten the edges to the pixel
      const col = x => { let s = 0, m = 0; for (let y = cover.y0; y < cover.y1; y++) { s += fg[y * W + x]; m++; } return s / m; };
      const row = y => { let s = 0, m = 0; for (let x = cover.x0; x < cover.x1; x++) { s += fg[y * W + x]; m++; } return s / m; };
      let a = cover.x0, b = cover.x1 - 1, c0 = cover.y0, c1 = cover.y1 - 1;
      while (a > 0 && col(a - 1) > .6) a--; while (b < W - 1 && col(b + 1) > .6) b++;
      while (c0 > 0 && row(c0 - 1) > .6) c0--; while (c1 < H - 1 && row(c1 + 1) > .6) c1++;
      while (a < b && col(a) < .5) a++; while (b > a && col(b) < .5) b--;
      while (c0 < c1 && row(c0) < .5) c0++; while (c1 > c0 && row(c1) < .5) c1--;
      const pw = b - a + 1, ph = c1 - c0 + 1;
      // square it up (covers are square); shrink 1px so no UI edge sneaks in
      const side = Math.min(pw, ph) - 2, cxp = (a + b + 1) / 2, cyp = (c0 + c1 + 1) / 2;
      cover = side > 6 ? { x: (cxp - side / 2) / W, y: (cyp - side / 2) / H, w: side / W, h: side / H } : null;
    }

    // ---- lyrics: big lines of text on the background ----
    let lyrics = null;
    const inCover = (x, y) => cover && x >= cover.x * W - 2 && x <= (cover.x + cover.w) * W + 2 && y >= cover.y * H - 2 && y <= (cover.y + cover.h) * H + 2;
    const rowCnt = new Float32Array(H), rowMin = new Int32Array(H).fill(W), rowMax = new Int32Array(H).fill(-1);
    // only columns that are mostly background (skips sidebars and panels), and only
    // pixels right next to background (text strokes, not solid blocks)
    const colOk = new Uint8Array(W);
    for (let x = 0; x < W; x++) { let s = 0; for (let y = 0; y < H; y++) s += fg[y * W + x]; colOk[x] = s < H * .6 ? 1 : 0; }
    for (let y = 0; y < H; y++) for (let x = 2; x < W - 2; x++) {
      const i = y * W + x;
      if (!fg[i] || !colOk[x] || inCover(x, y)) continue;
      if (fg[i - 2] && fg[i + 2] && fg[i - 1] && fg[i + 1] && (y < 2 || fg[i - 2 * W]) && (y >= H - 2 || fg[i + 2 * W])) continue;
      rowCnt[y]++; if (x < rowMin[y]) rowMin[y] = x; if (x > rowMax[y]) rowMax[y] = x;
    }
    const lines = [];
    for (let y = 0; y < H;) {
      if (rowCnt[y] < W * .02) { y++; continue; }
      let y2 = y, gap = 0, lo = W, hi = -1, brightN = 0, fgN = 0;
      while (y2 < H && gap < 2) {
        if (rowCnt[y2] >= W * .02) { gap = 0; lo = Math.min(lo, rowMin[y2]); hi = Math.max(hi, rowMax[y2]); fgN += rowCnt[y2]; for (let x = 0; x < W; x++) if (colOk[x]) brightN += bright[y2 * W + x]; }
        else gap++;
        y2++;
      }
      const h = y2 - gap - y;
      const dens = fgN / (h * Math.max(1, hi - lo + 1));
      // lyric lines are tall (big font) and look like text (not a solid block)
      if (h >= Math.max(3, H * .02) && h <= H * .16 && hi - lo > W * .14 && dens < .6) lines.push({ y0: y, y1: y + h, x0: lo, x1: hi, bright: brightN / fgN });
      y = y2;
    }
    // lyrics views sit on a colored background (the album's color); plain gray/black UI is track lists
    const bgChroma = Math.max(br, bgc, bb) - Math.min(br, bgc, bb);
    if (lines.length >= 2 && bgChroma > .08) {
      // keep the biggest group of lines close together
      let groups = [], g = [lines[0]];
      for (let i = 1; i < lines.length; i++) {
        if (lines[i].y0 - lines[i - 1].y1 < H * .09) g.push(lines[i]); else { groups.push(g); g = [lines[i]]; }
      }
      groups.push(g);
      groups.sort((a, b) => b.length - a.length);
      const L = groups[0];
      if (L.length >= 2) {
        const x0 = Math.min(...L.map(l => l.x0)), x1 = Math.max(...L.map(l => l.x1)), y0 = L[0].y0, y1 = L[L.length - 1].y1;
        const pad = 3;
        lyrics = { x: Math.max(0, x0 - pad) / W, y: Math.max(0, y0 - pad) / H, w: Math.min(W, x1 - x0 + pad * 2) / W, h: Math.min(H, y1 - y0 + pad * 2) / H };
        if (lyrics.h < .12) lyrics = null;   // one or two small lines is just UI text
      }
    }
    return { cover, lyrics, bg: [br, bgc, bb], vw, vh };
  }

  // a small signature of the cover so we can tell when the song changes
  function signature(el, r, vw, vh) {
    try { tx.drawImage(el, r.x * vw, r.y * vh, r.w * vw, r.h * vh, 0, 0, 8, 8); } catch (e) { return null; }
    const d = tx.getImageData(0, 0, 8, 8).data, s = [];
    for (let i = 0; i < d.length; i += 4) s.push(d[i], d[i + 1], d[i + 2]);
    return s;
  }
  const sigDiff = (a, b) => { if (!a || !b) return 1; let t = 0; for (let i = 0; i < a.length; i++) t += Math.abs(a[i] - b[i]); return t / a.length / 255; };

  // call every frame; does the work a few times a second
  function update(now, el, onEvent) {
    if (now - st.at < 450) return st;
    st.at = now;
    const r = analyze(el);
    if (!r) return st;
    st.bg = r.bg;

    // cover, with hysteresis so it doesn't flicker
    if (r.cover) {
      if (iou(r.cover, st.candCover) > .75) st.coverHits++; else st.coverHits = 1;
      st.candCover = r.cover; st.coverMiss = 0;
      if (st.coverHits >= 2) {
        const was = st.cover;
        st.cover = r.cover;
        const sig = signature(el, r.cover, r.vw, r.vh);
        if (!was) { st.sig = sig; st.coverId++; onEvent && onEvent('cover', st); }
        else if (sigDiff(sig, st.sig) > .14) { st.sig = sig; st.coverId++; onEvent && onEvent('track', st); }
      }
    } else if (++st.coverMiss >= 4) { if (st.cover) { st.cover = null; onEvent && onEvent('nocover', st); } st.coverHits = 0; }

    if (r.lyrics) {
      if (iou(r.lyrics, st.candLyr) > .4) st.lyrHits++; else st.lyrHits = 1;
      st.candLyr = r.lyrics; st.lyrMiss = 0;
      if (st.lyrHits >= 2) st.lyrics = r.lyrics;
      // lyrics view with no big cover: the background color is the album color, so a big change means a new song
      if (!st.cover) {
        const bs = r.bg.map(v => v * 255);
        if (st.bgSig && sigDiff(bs, st.bgSig) > .1) { st.coverId++; onEvent && onEvent('track', st); }
        st.bgSig = bs;
      }
    } else if (++st.lyrMiss >= 4) { st.lyrics = null; st.lyrHits = 0; }

    const seen = !!(st.cover || st.lyrics);
    if (seen && !st.seen) onEvent && onEvent('found', st);
    st.seen = seen;
    return st;
  }

  // the cover, cropped, for color extraction
  function coverCanvas(el) {
    if (!st.cover || !el.videoWidth) return null;
    const r = st.cover, vw = el.videoWidth, vh = el.videoHeight;
    try { tx.drawImage(el, r.x * vw, r.y * vh, r.w * vw, r.h * vh, 0, 0, 64, 64); } catch (e) { return null; }
    return thumb;
  }

  function reset() {
    Object.assign(st, { cover: null, lyrics: null, seen: false, candCover: null, coverHits: 0, coverMiss: 0, candLyr: null, lyrHits: 0, lyrMiss: 0, sig: null, bgSig: null });
  }

  return { st, update, analyze, coverCanvas, reset };
})();
