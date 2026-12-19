// Bridge between the MuVis page and the desktop app. Exposes only what the page needs.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('muvisDesktop', {
  platform: process.platform,
  // the app asks the page to show its screen/window picker; the page answers with { id, audio } or null
  onPickSource(fn) {
    ipcRenderer.removeAllListeners('pick-source');
    ipcRenderer.on('pick-source', (_e, req) => {
      fn(req, choice => ipcRenderer.send('pick-source:' + req.id, choice || null));
    });
  },
});
