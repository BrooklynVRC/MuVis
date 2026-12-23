// MuVis desktop app (Electron).
// Same visualizer as the web version, plus what a browser can't do well:
//   - audio inputs and cameras just work (no permission prompts, devices remembered)
//   - Windows: capture system audio ("what you hear") without a virtual cable
//   - never pauses when covered or in the background, so OBS Window Capture stays live
const { app, BrowserWindow, session, desktopCapturer, ipcMain, shell, Menu, systemPreferences, webContents, powerSaveBlocker, globalShortcut, screen } = require('electron');
const path = require('path');
const fs = require('fs');

// keep rendering at full speed even when the window is covered, minimized or unfocused
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
// keep every compiled scene between launches (the default cache is small), so only the first start after an update has to build them
app.commandLine.appendSwitch('gpu-program-cache-size-kb', '65536');
app.commandLine.appendSwitch('gpu-disk-cache-size-kb', '131072');
// let audio start without waiting for a click
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const ROOT = path.join(__dirname, '..');
let win = null;
let quickPick = 0;      // reconnecting: skip the thumbnails
let blocker = null;

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

// only our own local page is ever loaded, so it can have the devices it asks for
const ALLOWED = new Set(['media', 'display-capture', 'fullscreen', 'clipboard-sanitized-write', 'clipboard-read', 'speaker-selection']);
const isOurs = url => !url || url.startsWith('file:') || url === 'about:blank';

function askForSource(list, audio) {
  return new Promise(resolve => {
    if (!win || win.isDestroyed()) return resolve(null);
    const id = Math.random().toString(36).slice(2);
    const timer = setTimeout(() => { ipcMain.removeAllListeners('pick-source:' + id); resolve(null); }, 120000);
    ipcMain.once('pick-source:' + id, (_e, choice) => { clearTimeout(timer); resolve(choice); });
    win.webContents.send('pick-source', { id, list, audio, platform: process.platform });
  });
}

// remember where the two windows were, as long as that spot is still on a screen
const boundsFile = () => path.join(app.getPath('userData'), 'windows.json');
let spots = {};
function loadSpots() { try { spots = JSON.parse(fs.readFileSync(boundsFile(), 'utf8')) || {}; } catch (e) { spots = {}; } }
function spot(name, fallback) {
  const b = spots[name];
  if (!b || !(b.width > 200) || !(b.height > 200)) return fallback;
  const on = screen.getAllDisplays().some(({ workArea: a }) => b.x + b.width > a.x + 80 && b.x < a.x + a.width - 80 && b.y >= a.y - 20 && b.y < a.y + a.height - 60);
  return on ? { x: b.x, y: b.y, width: b.width, height: b.height } : { ...fallback, width: Math.min(b.width, fallback.width * 2), height: Math.min(b.height, fallback.height * 2) };
}
function keepSpot(w, name) {
  let t;
  const put = () => { if (w.isDestroyed() || w.isMinimized() || w.isFullScreen()) return; spots[name] = { ...w.getNormalBounds(), max: w.isMaximized() }; try { fs.writeFileSync(boundsFile(), JSON.stringify(spots)); } catch (e) { /* read-only profile: fine */ } };
  const soon = () => { clearTimeout(t); t = setTimeout(put, 500); };
  w.on('resize', soon); w.on('move', soon); w.on('close', put);
  if (spots[name] && spots[name].max) w.maximize();
}

function createWindow() {
  win = new BrowserWindow({
    ...spot('main', { width: 1600, height: 900 }), minWidth: 640, minHeight: 400,
    backgroundColor: '#000000',
    title: 'MuVis',
    icon: path.join(ROOT, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.loadFile(path.join(ROOT, 'index.html'));

  // pop-out controls window (opened as about:blank by the page); external links go to the browser
  win.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (frameName === 'muvis-controls' || url === 'about:blank' || url === '') {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          ...spot('controls', { width: 440, height: 960 }), minWidth: 360, title: 'MuVis controls', backgroundColor: '#0c0c12', autoHideMenuBar: true,
          icon: path.join(ROOT, 'build', 'icon.png'),
          webPreferences: { backgroundThrottling: false },
        },
      };
    }
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('did-create-window', (w, { frameName }) => { if (frameName === 'muvis-controls') keepSpot(w, 'controls'); });
  keepSpot(win, 'main');
  win.webContents.on('will-navigate', (e, url) => {
    if (isOurs(url)) return;
    e.preventDefault();
    if (/^https?:/i.test(url)) shell.openExternal(url);
  });
  win.on('closed', () => { win = null; });
}

app.whenReady().then(async () => {
  loadSpots();
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((wc, perm, cb) => cb(ALLOWED.has(perm) && isOurs(wc.getURL())));
  ses.setPermissionCheckHandler((wc, perm) => ALLOWED.has(perm));
  ses.setDevicePermissionHandler(() => true);

  // screen / window capture: show our own picker inside MuVis
  ses.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: Date.now() < quickPick ? { width: 0, height: 0 } : { width: 320, height: 180 }, fetchWindowIcons: false });
      const list = sources
        .filter(s => !/^MuVis( controls)?$/.test(s.name))
        .map(s => ({ id: s.id, name: s.name, thumb: s.thumbnail.isEmpty() ? '' : s.thumbnail.toDataURL() }));
      const choice = await askForSource(list, !!request.audioRequested);
      const src = choice && sources.find(s => s.id === choice.id);
      if (!src) return callback({});
      const res = { video: src };
      if (choice.audio && process.platform === 'win32') res.audio = 'loopback';   // everything you hear
      callback(res);
    } catch (e) {
      console.error(e);
      callback({});
    }
  });

  if (process.platform === 'darwin') {
    try { await systemPreferences.askForMediaAccess('microphone'); } catch (e) { /* ignore */ }
  }

  const mac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : []),
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'togglefullscreen' }, { type: 'separator' }, { role: 'reload' }, { role: 'toggleDevTools' }] },
    { role: 'windowMenu' },
    { label: 'Help', submenu: [{ label: 'MuVis on GitHub', click: () => shell.openExternal('https://github.com/BrooklynVRC/MuVis') }] },
  ]));

  // dance stream: display stays on, and Ctrl+Alt+X / C / N (break, chat, next) work from inside any app
  ipcMain.on('awake', (_e, on) => {
    if (on && blocker === null) blocker = powerSaveBlocker.start('prevent-display-sleep');
    if (!on && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; }
    for (const [key, what] of [['X', 'break'], ['C', 'chat'], ['N', 'next']]) {
      globalShortcut.unregister('Control+Alt+' + key);
      if (on) globalShortcut.register('Control+Alt+' + key, () => { if (win && !win.isDestroyed()) win.webContents.send('hotkey', what); });
    }
  });
  // a lost window capture: Chromium only allows capture after a user gesture, so start it from here
  ipcMain.on('reconnect', () => {
    if (!win || win.isDestroyed()) return;
    quickPick = Date.now() + 3000;
    win.webContents.executeJavaScript('window.__muvisReconnect && window.__muvisReconnect(); 0', true).catch(() => {});
  });

  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
void webContents;
