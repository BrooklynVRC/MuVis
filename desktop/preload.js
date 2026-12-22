// Bridge between the MuVis page and the desktop app. Exposes only what the page needs.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('muvisDesktop', {
  platform: process.platform,
  awake: on => ipcRenderer.send('awake', !!on),          // dance stream running: keep the display on, enable the global shortcuts
  reconnect: () => ipcRenderer.send('reconnect'),        // get a lost window capture back
  onHotkey(fn) { ipcRenderer.removeAllListeners('hotkey'); ipcRenderer.on('hotkey', (_e, what) => fn(what)); },
  // the app asks the page to show its screen/window picker; the page answers with { id, audio } or null
  onPickSource(fn) {
    ipcRenderer.removeAllListeners('pick-source');
    ipcRenderer.on('pick-source', (_e, req) => {
      fn(req, choice => ipcRenderer.send('pick-source:' + req.id, choice || null));
    });
  },
});
