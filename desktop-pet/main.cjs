const { app, BrowserWindow, Menu, screen, ipcMain, Tray, nativeImage, globalShortcut } = require('electron');
const { createServer } = require('node:http');
const { spawn } = require('node:child_process');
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
  ['羽翼摆动', 'wind'], ['发梢、丝带和裙摆', 'fabric'],
  ['待机呼吸', 'breath'], ['全部演示', 'all'],
];
let window;
let dragHelper;
let sizePanel;
let basePetHeight;
let petScale = 100;
let lastMenuAt = 0;
let tray;
let passThrough = false;
const toggleKey = 'Ctrl+Alt+M';

function togglePassThrough() {
  if (!window || window.isDestroyed()) return;
  passThrough = !passThrough;
  window.passThrough = passThrough;
  window.initiative?.cancel();
  window.setIgnoreMouseEvents(passThrough);
  if (passThrough) {
    window.webContents.send('mika:cursor', null);
    window.webContents.send('mika:drag-motion', 0, false);
  }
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
  let preview;
  function finishPreview() {
    if (!preview || pet.isDestroyed()) return;
    const { target } = preview;
    preview = undefined;
    pet.setBounds(target);
    pet.previewing = false;
    pet.system.remember();
    pet.webContents.send('mika:preview', null);
  }

  const onSize = (event, value, commit) => {
    if (event.sender !== panel.webContents || !Number.isInteger(value) || value < 50 || value > 200) return;
    if (pet.isDestroyed()) return;
    if (!preview && value === petScale) return;
    if (!preview) {
      const origin = pet.getBounds();
      const work = screen.getDisplayMatching(origin).workArea;
      const fit = percent => {
        const height = Math.min(Math.round(basePetHeight * percent / 100), work.height, Math.floor(work.width / .59));
        const width = Math.round(height * .59);
        return {
          width, height,
          x: clamp(Math.round(origin.x + (origin.width - width) / 2), work.x, work.x + work.width - width),
          y: clamp(origin.y + origin.height - height, work.y, work.y + work.height - height),
        };
      };
      preview = { origin, fit, outer: fit(200), target: origin };
      pet.previewing = true;
      if (!commit) pet.setBounds(preview.outer);
    }
    const { origin, outer, fit } = preview;
    const target = fit(value);
    preview.target = target;
    petScale = value;
    if (commit) return finishPreview();
    pet.webContents.send('mika:preview', {
      width: origin.width, height: origin.height,
      x: target.x - outer.x, y: target.y - outer.y,
      scale: target.height / origin.height,
    });
  };
  ipcMain.on('mika:size', onSize);
  panel.on('closed', () => {
    finishPreview();
    ipcMain.removeListener('mika:size', onSize);
    sizePanel = undefined;
  });
  panel.once('ready-to-show', () => panel.show());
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

async function popup() {
  const pet = window;
  if (passThrough || !pet || pet.isDestroyed()) return;
  const now = Date.now();
  if (now - lastMenuAt < 120) return;
  lastMenuAt = now;
  let state;
  try {
    state = await pet.webContents.executeJavaScript(`(() => {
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
  const menu = Menu.buildFromTemplate([
    { label: '和 Mika 聊天', click: () => openChat(pet) },
    { label: 'Mika 控制面板', click: () => openChat(pet, 'panel') },
    { type: 'separator' },
    ...actions.map(([label, id]) => ({
      label,
      click: () => pet.webContents.send('mika:action', id),
    })),
    { type: 'separator' },
    { label: '切换表情', enabled: state.expressions.length > 0,
      submenu: state.expressions.map((label, index) => ({
        label, type: 'radio', checked: index === state.selected,
        click: () => pet.webContents.send('mika:expression', index),
      })) },
    { label: state.viewLabel === '全身' ? '返回全身' : '脸部特写', enabled: state.viewReady,
      click: () => pet.webContents.send('mika:action', 'view') },
    { label: '大小调节…', click: () => showSizePanel(pet) },
    { type: 'separator' },
    passThroughItem(),
    { label: '始终置顶', type: 'checkbox', checked: pet.isAlwaysOnTop(),
      click: item => { pet.setAlwaysOnTop(item.checked); pet.system.remember(); } },
    { label: '退出桌宠', click: () => app.quit() },
  ]);
  menu.popup({ window: pet });
}

function startMouseHelper(pet, hwnd, delay = 1000) {
  if (pet.isDestroyed()) return;
  const started = Date.now();
  const script = path.join(__dirname, 'native-drag.ps1');
  const helper = spawn('powershell.exe', ['-NoProfile', '-NonInteractive',
    '-ExecutionPolicy', 'Bypass', '-File', script], { windowsHide: true });
  helper.on('error', console.error);
  helper.stdin.on('error', console.error);
  let helperOutput = '';
  helper.stdout.setEncoding('utf8');
  helper.stdout.on('data', chunk => {
    helperOutput += chunk;
    const lines = helperOutput.split('\n');
    helperOutput = lines.pop();
    for (const line of lines) {
      const message = line.trim();
      if (message.startsWith('display ')) {
        if (window) window.notificationState = Number(message.slice(8));
        continue;
      }
      if (passThrough) continue;
      if (message === 'menu') void popup();
      const tap = /^tap (\d+) (\d+) (\d+) (\d+)$/.exec(message);
      if (tap && window && !window.isDestroyed()) {
        const [, x, y, width, height] = tap.map(Number);
        if (width && height) window.webContents.send('mika:tap', x / width, y / height);
      }
      const drag = /^(move|drag) (-?\d+)$/.exec(message);
      if (drag && window && !window.isDestroyed()) {
        window.webContents.send('mika:drag-motion', Number(drag[2]), drag[1] === 'move');
      }
    }
  });
  helper.stderr.on('data', data => console.error(String(data)));
  dragHelper = helper;
  helper.once('close', () => {
    if (pet.isDestroyed() || helper !== dragHelper) return;
    pet.webContents.send('mika:drag-motion', 0, false);
    const retry = Date.now() - started > 30000 ? 1000 : Math.min(delay * 2, 30000);
    setTimeout(() => startMouseHelper(pet, hwnd, retry), delay);
  });
  helper.stdin.write(String(hwnd) + '\n');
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
  pet.brain = require('../ai/core.cjs')(path.join(app.getPath('userData'), 'mika.db'));
  pet.system = system.attach(pet, () => petScale);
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
    const inside = x >= 0 && y >= 0 && x < bounds.width && y < bounds.height;
    const key = inside ? `${x},${y}` : '';
    if (key === previous) return;
    previous = key;
    pet.webContents.send('mika:cursor', inside ? { x, y } : null);
  }, 33);
  window.once('ready-to-show', () => {
    const handle = window.getNativeWindowHandle();
    const hwnd = handle.length === 8 ? handle.readBigUInt64LE() : BigInt(handle.readUInt32LE());
    startMouseHelper(pet, hwnd);
    const face = nativeImage.createFromPath(path.join(root, 'native-gaze', 'Face_Original.png'));
    const icon = face.isEmpty() ? nativeImage.createFromPath(process.execPath) : face.resize({ width: 32, height: 32 });
    tray = new Tray(icon);
    tray.on('click', () => {
      if (passThrough) togglePassThrough();
      else void popup();
    });
    globalShortcut.register(toggleKey, togglePassThrough);
    updateTray();
    window.show();
  });
  window.on('closed', () => {
    clearInterval(cursorTimer);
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
    dragHelper?.stdin.end();
    server.close();
  });
}
