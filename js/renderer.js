// MuVis — WebGL2 renderer: ping-pong feedback buffers + post pass.

window.MV = window.MV || {};

MV.Renderer = (canvas, onError) => {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false });
  if (!gl) return null;

  let useHalf = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));

  function shader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const e = gl.getShaderInfoLog(s);
      onError('Shader error: ' + e);
      throw new Error(e);
    }
    return s;
  }
  function program(vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'a');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const e = gl.getProgramInfoLog(p); onError(e); throw new Error(e); }
    const cache = {};
    p.set = (n, ...v) => {
      let l = cache[n];
      if (l === undefined) l = cache[n] = gl.getUniformLocation(p, n);
      if (l === null) return;
      if (v.length === 1) gl.uniform1f(l, v[0]);
      else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
      else gl.uniform3f(l, v[0], v[1], v[2]);
    };
    p.sampler = (n, unit) => gl.uniform1i(gl.getUniformLocation(p, n), unit);
    return p;
  }

  const sceneP = program(MV.VERT, MV.SCENE_FRAG);
  const postP = program(MV.VERT, MV.POST_FRAG);
  gl.useProgram(sceneP); sceneP.sampler('uPrev', 0); sceneP.sampler('uMedia', 1); sceneP.sampler('uSpec', 2);
  gl.useProgram(postP); postP.sampler('uTex', 0);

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
  const mediaTex = tex();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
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
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    return { t, f };
  }

  let tg = [], cur = 0, tw = 0, th = 0;

  function resize(scale) {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const W = Math.max(2, Math.round(innerWidth * dpr)), H = Math.max(2, Math.round(innerHeight * dpr));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const s = Math.round(scale * 20) / 20;
    const w = Math.max(2, Math.round(W * s)), h = Math.max(2, Math.round(H * s));
    if (w !== tw || h !== th) {
      tg.forEach(x => { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); });
      tg = [target(w, h), target(w, h)];
      tw = w; th = h;
    }
  }

  function clearTrails() {
    tg.forEach(x => { gl.bindFramebuffer(gl.FRAMEBUFFER, x.f); gl.viewport(0, 0, tw, th); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); });
  }

  function draw(spec, sceneU, postU) {
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, specTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, 2, gl.RED, gl.UNSIGNED_BYTE, spec);

    const src = tg[cur], dst = tg[cur ^ 1];
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f);
    gl.viewport(0, 0, tw, th);
    gl.useProgram(sceneP);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.t);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mediaTex);
    sceneP.set('R', tw, th);
    for (const k in sceneU) { const v = sceneU[k]; Array.isArray(v) ? sceneP.set(k, ...v) : sceneP.set(k, v); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    cur ^= 1;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(postP);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dst.t);
    for (const k in postU) postP.set(k, postU[k]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return { gl, mediaTex, resize, draw, clearTrails };
};
