// MuVis — visual media sources: images, video files, webcam, screen/tab capture.

window.MV = window.MV || {};

MV.Media = (() => {
  const vidFile = document.createElement('video');
  vidFile.loop = true; vidFile.muted = true; vidFile.playsInline = true; vidFile.crossOrigin = 'anonymous';

  const state = { el: null, isVideo: false, stream: null, aspect: 16 / 9, flip: false, dirty: false, label: 'None' };

  function stopStream(keepAudio) {
    if (state.stream) {
      state.stream.getVideoTracks().forEach(t => t.stop());
      if (!keepAudio) state.stream.getAudioTracks().forEach(t => t.stop());
    }
  }

  function set(el, opts) {
    if (state.stream && state.stream !== opts.stream) stopStream(true);
    if (state.el === vidFile && el !== vidFile) vidFile.pause();
    Object.assign(state, { el, isVideo: !!opts.isVideo, stream: opts.stream || null, flip: !!opts.flip, dirty: true, label: opts.label });
    if (!opts.isVideo) state.aspect = (el.naturalWidth || el.width) / (el.naturalHeight || el.height);
    MV.emit && MV.emit('media', state.label);
  }

  function clear() {
    stopStream(true);
    if (state.el === vidFile) vidFile.pause();
    Object.assign(state, { el: null, isVideo: false, stream: null, flip: false, label: 'None' });
    MV.emit && MV.emit('media', state.label);
  }

  function streamVideo(stream) {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.srcObject = stream;
    v.play().catch(() => {});
    return v;
  }

  function loadImage(url, name) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        // keep textures within sane limits
        const max = 4096;
        let el = img;
        if (img.width > max || img.height > max) {
          const k = max / Math.max(img.width, img.height);
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          el = c;
        }
        set(el, { label: 'Image: ' + name });
        res();
      };
      img.onerror = rej;
      img.src = url;
    });
  }

  function loadVideo(url, name) {
    vidFile.src = url;
    vidFile.play().catch(() => {});
    set(vidFile, { isVideo: true, label: 'Video: ' + name });
  }

  async function camera() {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    set(streamVideo(stream), { isVideo: true, stream, flip: true, label: 'Camera' });
  }

  // returns the stream so the caller can also route its audio
  async function screen() {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 60 }, audio: true });
    const v = streamVideo(stream);
    set(v, { isVideo: true, stream, label: 'Screen share' });
    const vt = stream.getVideoTracks()[0];
    if (vt) vt.addEventListener('ended', () => { if (state.stream === stream) clear(); });
    return stream;
  }

  // uploads the current frame into the bound texture; returns true if media is usable
  function upload(gl, tex) {
    const el = state.el;
    if (!el) return false;
    if (state.isVideo) {
      if (el.readyState < 2 || !el.videoWidth) return state.ready === el;
      state.aspect = el.videoWidth / el.videoHeight;
    } else if (!state.dirty) {
      return true;
    }
    state.dirty = false;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el); state.ready = el; }
    catch (e) { /* frame not ready */ }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    return state.ready === el;
  }

  return { state, vidFile, loadImage, loadVideo, camera, screen, clear, upload };
})();
