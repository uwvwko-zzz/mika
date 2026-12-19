const { app, BrowserWindow, Menu, screen, ipcMain, Tray, nativeImage, globalShortcut } = require('electron');
const { createServer } = require('node:http');
const { createReadStream, statSync, mkdirSync } = require('node:fs');
const path = require('node:path');
// Configure paths before system.cjs reads preferences and Electron acquires its lock.
const dataRoot = path.resolve(__dirname, '..', 'data');
for (const [key, folder] of Object.entries({
  userData: dataRoot,
  sessionData: path.join(dataRoot, 'runtime'),
  crashDumps: path.join(dataRoot, 'crashes'),
})) {
  mkdirSync(folder, { recursive: true });
  app.setPath(key, folder);
}
app.setAppLogsPath(path.join(dataRoot, 'logs'));

const openChat = require('./chat.cjs');
const system = require('./system.cjs');

const root = path.resolve(__dirname, '..', 'cubism');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.moc3': 'application/octet-stream',
};

const server = createServer((request, response) => {
  let file;
  try {
    const url = new URL(request.url, 'http://localhost');
    file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    const relative = path.relative(root, file);
    if (relative.startsWith('..') || path.isAbsolute(relative) ||
        !types[path.extname(file)] || !statSync(file).isFile()) {
      response.writeHead(404).end();
      return;
    }
  } catch {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { 'Content-Type': types[path.extname(file)] });
  createReadStream(file).on('error', () => response.destroy()).pipe(response);
});

const actions = [
  ['眨眼', 'blink'], ['说话', 'talk'], ['转头', 'turn'], ['眼球跟随', 'gaze'],
  ['挥手打招呼', 'wave'], ['伸懒腰', 'stretch'], ['坐下','sit'], ['站起来','stand'], ['羽翼摆动', 'wind'], ['发梢、丝带和裙摆', 'fabric'],
  ['待机呼吸', 'breath'], ['全部演示', 'all'],
];
let window;
let sizePanel;
let basePetHeight;
let petScale = 100;
let lastMenuAt = 0;
let tray;
let passThrough = false;
// True while the cursor sits on an opaque character pixel. The transparent
// parts of the pet window stay click-through so the desktop underneath stays usable.
let overPet = false;
const toggleKey = 'Ctrl+Alt+M';

function updateMousePolicy() {
  if (!window || window.isDestroyed()) return;
  // forward:true keeps delivering mouse-move events to the page even while
  // click-through is active, so the renderer can report when the cursor
  // re-enters the character.
  window.setIgnoreMouseEvents(passThrough || !overPet, { forward: true });
}

function togglePassThrough() {
  if (!window || window.isDestroyed()) return;
  passThrough = !passThrough;
  window.passThrough = passThrough;
  window.initiative?.cancel();
  if (passThrough) {
    overPet = false;
    window.webContents.send('mika:cursor', null);
  }
  updateMousePolicy();
  updateTray();
}

function passThroughItem() {
  const shortcut = globalShortcut.isRegistered(toggleKey) ? '  (Ctrl+Alt+M)' : '';
  return { label: '\u9f20\u6807\u7a7f\u900f' + shortcut, type: 'checkbox',
    checked: passThrough, click: togglePassThrough };
}

function updateTray() {
  tray.setToolTip(passThrough ? 'Mika - \u70b9\u51fb\u6062\u590d\u4ea4\u4e92' : 'Mika');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '和 Mika 聊天', click: () => openChat(window) },
    { label: 'Mika 控制面板', click: () => openChat(window, 'panel') },
    passThroughItem(),
    { label: '\u9000\u51fa\u684c\u5ba0', click: () => app.quit() },
  ]));
}

function showSizePanel(pet) {
  if (sizePanel && !sizePanel.isDestroyed()) {
    sizePanel.focus();
    return;
  }
  const bounds = pet.getBounds();
  const area = screen.getDisplayMatching(bounds).workArea;
  const width = 300;
  const height = 140;
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
  const panel = new BrowserWindow({
    parent: pet, width, height, title: 'Mika 大小调节',
    x: clamp(bounds.x + bounds.width - width, area.x, area.x + area.width - width),
    y: clamp(bounds.y - height - 8, area.y, area.y + area.height - height),
    resizable: false, minimizable: false, maximizable: false, autoHideMenuBar: true, show: false,
    webPreferences: { preload: path.join(__dirname, 'size-panel.cjs') },
  });
  sizePanel = panel;
  const origin = pet.getBounds();
  const work = screen.getDisplayMatching(origin).workArea;
  // Position is always anchored to the pet's CURRENT location, never clamped
  // into the work area. Clamping here made the pet jump back on-screen the
  // instant the panel opened (visible when part of the pet was off-screen).
  const fit = percent => {
    const height = Math.min(Math.round(basePetHeight * percent / 100), work.height, Math.floor(work.width / .59));
    const width = Math.round(height * .59);
    return {
      width, height,
      x: Math.round(origin.x + (origin.width - width) / 2),
      y: Math.round(origin.y + origin.height - height),
    };
  };
  // Keep the window's TOP-LEFT pinned at the pet's current top-left while the
  // panel is open. Moving the window and cancelling that move with a CSS
  // translate can never be atomic across processes, so it always flashes one
  // frame of jump. With a stationary top-left the character never translates;
  // scaling from the stage's bottom-centre is enough to preview the size.
  const big = fit(200);
  const outer = { width: big.width, height: big.height, x: origin.x, y: origin.y };
  const preview = { target: origin };
  const applyPreview = value => {
    const target = fit(value);
    preview.target = target;
    petScale = value;
    pet.webContents.send('mika:preview', {
      width: origin.width, height: origin.height,
      scale: target.height / origin.height,
    });
  };
  const onSize = (event, value, commit) => {
    if (event.sender !== panel.webContents || !Number.isInteger(value) || value < 50 || value > 200) return;
    if (pet.isDestroyed()) return;
    applyPreview(value);
    if (commit) pet.system.remember();
  };
  ipcMain.on('mika:size', onSize);
  function finishPreview() {
    if (pet.isDestroyed()) return;
    pet.webContents.send('mika:preview', null);
    pet.setBounds(preview.target);
    pet.previewing = false;
    pet.system.remember();
  }
  panel.on('closed', () => {
    finishPreview();
    ipcMain.removeListener('mika:size', onSize);
    sizePanel = undefined;
  });
  panel.once('ready-to-show', () => {
    panel.show();
    if (pet.isDestroyed()) return;
    pet.previewing = true;
    // Pin the stage to the ORIGINAL pixel size FIRST. This visual change is a
    // no-op (stage already equals origin size), but afterwards growing the
    // window cannot resize the stage, so ResizeObserver never clears the
    // canvas -> no flash. The top-left stays put, so no jump either.
    const pin =
      "(() => { const s = document.getElementById('stage')?.style;" +
      "if (s) { s.width='" + origin.width + "px'; s.height='" + origin.height +
        "px'; s.transformOrigin='50% 100%'; } })();";
    void pet.webContents.executeJavaScript(pin).catch(() => {}).then(() => {
      if (pet.isDestroyed()) return;
      pet.setBounds(outer);
      applyPreview(petScale);
    });
  });
  const markup = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
    <style>
      body { margin: 14px 18px; font: 15px 'Microsoft YaHei', sans-serif; color: #282338; background: #fbf8ff; }
      label { display: flex; justify-content: space-between; }
      input { display: block; width: 100%; margin: 10px 0 0; accent-color: #7452ae; }
    </style>
    <label for="size">角色大小 <output id="percent">${petScale}%</output></label>
    <input id="size" type="range" min="50" max="200" value="${petScale}">
  </html>`;
  void panel.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(markup));
}

let menuWindow;
let menuData;
let menuCursor;
let menuToken = 0;
let menuOpening = false;
// The radial menu is a fixed square; it never resizes to fit content.
const MENU_SIZE = 408;

function menuState(reset) {
  const pet = window;
  if (!pet || pet.isDestroyed()) return null;
  return {
    open: reset ? ++menuToken : menuToken,
    actions,
    expressions: menuData?.expressions || [],
    selected: menuData?.selected ?? -1,
    viewLabel: menuData?.viewLabel || '',
    viewReady: menuData?.viewReady !== false,
    passThrough,
    shortcut: globalShortcut.isRegistered(toggleKey) ? toggleKey : '',
    santaHat: pet.system.prefs.santaHat !== false,
    shoes: pet.system.prefs.shoes !== false,
    neckBow: pet.system.prefs.neckBow !== false,
    stockings: pet.system.prefs.stockings !== false,
    pinned: pet.isAlwaysOnTop(),
  };
}

function hideMenu() {
  if (menuWindow && !menuWindow.isDestroyed()) menuWindow.hide();
}

function ensureMenuWindow() {
  if (menuWindow && !menuWindow.isDestroyed()) return menuWindow;
  menuWindow = new BrowserWindow({
    width: MENU_SIZE, height: MENU_SIZE, show: false, frame: false, transparent: true,
    // movable must stay true: the hub is the drag handle, and a non-movable
    // window silently refuses to be dragged.
    resizable: false, movable: true, skipTaskbar: true, alwaysOnTop: true,
    // The pet window is itself always-on-top. 'screen-saver' puts the menu above
    // it, otherwise the pet draws over the menu (the native menu never had this
    // problem because it is owned by the system).
    type: 'panel',
    hasShadow: false, backgroundColor: '#00000000', title: 'Mika 菜单',
    webPreferences: { preload: path.join(__dirname, 'menu-preload.cjs'), sandbox: true },
  });
  menuWindow.setAlwaysOnTop(true, 'screen-saver');
  menuWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  menuWindow.webContents.on('will-navigate', event => event.preventDefault());
  menuWindow.on('blur', hideMenu);
  menuWindow.on('closed', () => { menuWindow = undefined; });
  menuWindow.loadFile(path.join(__dirname, 'menu.html'));
  return menuWindow;
}

function sendMenuState(reset) {
  const state = menuState(reset);
  if (!state) return;
  const win = ensureMenuWindow();
  if (reset) {
    // Show immediately with a provisional size at the cursor, then let the
    // renderer's measurement (mika-menu:ready) refine it. Waiting for the
    // measurement before showing left the window hidden forever, because
    // layout/animation callbacks do not run in a hidden window.
    const area = screen.getDisplayMatching({ x: menuCursor.x, y: menuCursor.y, width: 1, height: 1 }).workArea;
    const width = Math.min(MENU_SIZE, area.width);
    const height = Math.min(MENU_SIZE, area.height);
    win.setBounds({
      // Centre the disc on the cursor rather than hanging it off to one side.
      x: Math.round(Math.max(area.x, Math.min(menuCursor.x - width / 2, area.x + area.width - width))),
      y: Math.round(Math.max(area.y, Math.min(menuCursor.y - height / 2, area.y + area.height - height))),
      width, height,
    });
    menuOpening = true;
    win.showInactive();
  }
  const send = () => win.webContents.send('mika-menu:state', state);
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send);
  else send();
}

ipcMain.on('mika-menu:ready', (event, size) => {
  if (!menuWindow || event.sender !== menuWindow.webContents) return;
  const bounds = menuWindow.getBounds();
  // When opening, anchor at the cursor. Otherwise keep wherever the window is
  // now, so a menu the user dragged (possibly onto another monitor) is not
  // yanked back to the monitor where the right-click happened.
  const anchor = menuOpening && menuCursor
    ? { x: menuCursor.x - 12, y: menuCursor.y - 12 }
    : { x: bounds.x, y: bounds.y };
  const area = screen.getDisplayMatching({ x: anchor.x, y: anchor.y, width: 1, height: 1 }).workArea;
  const width = Math.max(120, Math.min(size?.width || MENU_SIZE, area.width));
  const height = Math.max(120, Math.min(size?.height || MENU_SIZE, area.height));
  menuOpening = false;
  menuWindow.setBounds({
    x: Math.round(Math.max(area.x, Math.min(anchor.x, area.x + area.width - width))),
    y: Math.round(Math.max(area.y, Math.min(anchor.y, area.y + area.height - height))),
    width, height,
  });
  if (!menuWindow.isVisible()) menuWindow.showInactive();
});

ipcMain.on('mika-menu:close', event => {
  if (menuWindow && event.sender === menuWindow.webContents) hideMenu();
});

// Drag the menu by its grip. The offset between cursor and window origin is
// captured once, then the window follows the absolute cursor point, so it stays
// correct across monitors with different DPI (CSS px deltas do not).
let menuGrab = null;
ipcMain.on('mika-menu:drag', (event, phase) => {
  if (!menuWindow || event.sender !== menuWindow.webContents || menuWindow.isDestroyed()) return;
  const bounds = menuWindow.getBounds();
  const cursor = screen.getCursorScreenPoint();
  if (phase === 'start') {
    menuGrab = { x: cursor.x - bounds.x, y: cursor.y - bounds.y };
    return;
  }
  if (phase === 'end') {
    menuGrab = null;
    return;
  }
  if (phase !== 'move' || !menuGrab) return;
  menuWindow.setBounds({
    x: Math.round(cursor.x - menuGrab.x),
    y: Math.round(cursor.y - menuGrab.y),
    width: bounds.width, height: bounds.height,
  });
});

let dockTimer;
function dockSeatedPet(pet) {
  clearInterval(dockTimer);
  if (pet.previewing) return;
  const from=pet.getBounds();
  const display=screen.getDisplayMatching(from);
  const area=display.workArea;
  // Align to whole device pixels so DIP rounding cannot resize the canvas.
  const scale=display.scaleFactor;
  const step=[1,2,4,5,8,10,16,20].find(n=>Math.abs(n*scale-Math.round(n*scale))<1e-6)||1;
  const height=Math.round(basePetHeight*petScale/100);
  const width=Math.round(height*.59);
  const x=Math.max(area.x,Math.min(from.x,area.x+area.width-width));
  const y=area.y+step*Math.max(0,Math.floor((area.height-height)/step));
  if(Math.abs(from.y-y)<step && from.x===x) return;
  const start=Date.now();
  let previous;
  dockTimer=setInterval(()=>{
    if(pet.isDestroyed() || pet.previewing) return clearInterval(dockTimer);
    const t=Math.min(1,(Date.now()-start)/950);
    const f=t*t*(3-2*t);
    const top=area.y+step*Math.round((from.y-area.y+(y-from.y)*f)/step);
    const left=Math.round(from.x+(x-from.x)*f);
    if(!previous || previous.y!==top || previous.x!==left){
      previous={x:left,y:top,width,height};
      pet.setBounds(previous);
    }
    if(t===1) clearInterval(dockTimer);
  },16);
}

ipcMain.on('mika-menu:action', (event, message) => {
  if (!menuWindow || event.sender !== menuWindow.webContents) return;
  const pet = window;
  if (!pet || pet.isDestroyed()) return;
  switch (message?.type) {
    case 'chat': hideMenu(); openChat(pet); break;
    case 'panel': hideMenu(); openChat(pet, 'panel'); break;
    case 'size': hideMenu(); showSizePanel(pet); break;
    case 'quit': app.quit(); break;
    case 'action':
      if(message.id==='sit') dockSeatedPet(pet);
      else if(['stand','wave','stretch'].includes(message.id)) clearInterval(dockTimer);
      pet.webContents.send('mika:action', message.id); sendMenuState(false); break;
    case 'expression': pet.webContents.send('mika:expression', message.index); sendMenuState(false); break;
    case 'view': hideMenu(); pet.webContents.send('mika:action', 'view'); break;
    case 'pass': togglePassThrough(); sendMenuState(false); break;
    case 'santaHat': pet.system.setSantaHat(pet.system.prefs.santaHat === false); sendMenuState(false); break;
    case 'shoes': pet.system.setShoes(pet.system.prefs.shoes === false); sendMenuState(false); break;
    case 'neckBow': pet.system.setNeckBow(pet.system.prefs.neckBow === false); sendMenuState(false); break;
    case 'stockings': pet.system.setStockings(pet.system.prefs.stockings === false); sendMenuState(false); break;
    case 'pinned': pet.setAlwaysOnTop(!pet.isAlwaysOnTop()); pet.system.remember(); sendMenuState(false); break;
  }
});

async function popup() {
  const pet = window;
  if (passThrough || !pet || pet.isDestroyed()) return;
  const now = Date.now();
  if (now - lastMenuAt < 120) return;
  lastMenuAt = now;
  menuCursor = screen.getCursorScreenPoint();
  hideMenu();
  try {
    menuData = await pet.webContents.executeJavaScript(`(() => {
      const picker = document.getElementById('expression');
      const view = document.getElementById('view');
      return {
        expressions: Array.from(picker.options, option => option.text),
        selected: picker.selectedIndex,
        viewLabel: view.textContent,
        viewReady: !view.disabled,
      };
    })()`);
  } catch {
    return;
  }
  if (pet.isDestroyed()) return;
  menuOpening = true;
  sendMenuState(true);
}

// Renderer-driven drag: the pet window is moved with setPosition in response
// to pointer deltas reported by the page. No global mouse hook is involved.
// Renderer-driven drag. The renderer only signals the drag lifecycle; the
// actual position is computed here from the absolute cursor point. Renderer
// CSS-pixel coordinates (screenX) are discontinuous across monitors with
// different DPI (screenX = physical / devicePixelRatio), so incremental
// deltas computed there lurch at the boundary. Absolute cursor + a fixed grab
// offset stays continuous and cannot accumulate error.
function bindDrag(pet) {
  let grab = null;
  let size = null;
  ipcMain.on('mika:drag', (event, dx, dy, phase) => {
    if (pet.isDestroyed() || event.sender !== pet.webContents) return;
    if (phase === 'end') {
      grab = null;
      size = null;
      return;
    }
    if (phase !== 'start' && phase !== 'move') return;
    const bounds = pet.getBounds();
    const cursor = screen.getCursorScreenPoint();
    if (phase === 'start') {
      clearInterval(dockTimer);
      // Remember where inside the window the cursor grabbed it (DIP space).
      grab = { x: cursor.x - bounds.x, y: cursor.y - bounds.y };
      // Pin the size for the whole drag. On a high-DPI display getBounds() can
      // already carry a 1px rounding error; re-applying it would nudge the
      // Live2D stage. Use the canonical size derived from petScale instead.
      const h = Math.round(basePetHeight * petScale / 100);
      size = Number.isFinite(h) && h > 0
        ? { width: Math.round(h * .59), height: h }
        : { width: bounds.width, height: bounds.height };
      return;
    }
    if (!grab) return;
    // Keep the grabbed point under the cursor at all times.
    pet.setBounds({
      x: Math.round(cursor.x - grab.x),
      y: Math.round(cursor.y - grab.y),
      width: size.width, height: size.height,
    });
  });
}

function createWindow(port) {
  const saved = system.position();
  basePetHeight = 480;
  petScale = saved.scale;
  window = new BrowserWindow({
    ...saved.bounds,
    transparent: true, frame: false, resizable: false, alwaysOnTop: saved.pinned,
    backgroundColor: '#00000000', hasShadow: false,
    skipTaskbar: true, show: false, title: 'Mika',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs') },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.on('context-menu', popup);
  window.on('system-context-menu', event => {
    event.preventDefault();
  });
  const pet = window;
  let previous;
  bindDrag(pet);
  ipcMain.on('mika:hit', (event, over) => {
    if (pet.isDestroyed() || event.sender !== pet.webContents) return;
    overPet = !!over;
    updateMousePolicy();
  });
  pet.brain = require('../ai/core.cjs')(path.join(app.getPath('userData'), 'mika.db'));
  pet.system = system.attach(pet, () => petScale);
  pet.awareness = require('./awareness.cjs')(pet);
  openChat.bindPet(pet);
  ipcMain.on('mika:interaction', (event, kind) => {
    if (pet.isDestroyed() || event.sender !== pet.webContents) return;
    pet.brain.interact(kind);
    if (['stroke','head','face','drag','hair','wing','bow'].includes(kind)) pet.brain.store.journal.add('touches',1);
    pet.initiative.interact(kind);
    pet.webContents.send('mika:mood', pet.brain.current());
  });
  pet.webContents.on('did-finish-load', () => pet.webContents.send('mika:mood', pet.brain.current()));
  app.once('will-quit', () => pet.brain.store.close());
  const cursorTimer = setInterval(() => {
    if (passThrough || !pet.isVisible()) {
      previous = undefined;
      return;
    }
    const point = screen.getCursorScreenPoint();
    const bounds = pet.getContentBounds();
    const x = point.x - bounds.x;
    const y = point.y - bounds.y;
    // Gaze/head tracking reacts within a halo around the pet window instead of
    // only inside the rectangle, so the eyes keep following the cursor nearby.
    // The renderer uses the same fraction to spread the follow angle over it.
    const pad = Math.max(bounds.width, bounds.height) * 1.2;
    const inside = x >= -pad && y >= -pad && x < bounds.width + pad && y < bounds.height + pad;
    const key = inside ? `${x},${y}` : '';
    if (key === previous) return;
    previous = key;
    pet.webContents.send('mika:cursor', inside ? { x, y } : null);
  }, 33);
  window.once('ready-to-show', () => {
    const face = nativeImage.createFromPath(path.join(root, 'native-gaze', 'Face_Original.png'));
    const icon = face.isEmpty() ? nativeImage.createFromPath(process.execPath) : face.resize({ width: 32, height: 32 });
    tray = new Tray(icon);
    tray.on('click', () => {
      if (passThrough) togglePassThrough();
      else void popup();
    });
    globalShortcut.register(toggleKey, togglePassThrough);
    updateTray();
    updateMousePolicy();
    window.show();
  });
  window.on('closed', () => {
    clearInterval(cursorTimer);
    overPet = false;
    window = undefined;
  });
  window.loadURL(`http://127.0.0.1:${port}/web/winged.html?nativeGaze=1&desktopPet=1`);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => window?.focus());
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    server.listen(0, '127.0.0.1', () => createWindow(server.address().port));
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    globalShortcut.unregister(toggleKey);
    tray?.destroy();
    server.close();
  });
}
