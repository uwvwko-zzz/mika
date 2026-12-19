const { app, screen, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const root = app.getPath('userData');
const file = path.join(root,'mika-system.json');
const folder = path.join(root,'Mika Backups');
const startup = { name:'MikaDesktopPet', path:process.execPath, args:[path.join(__dirname,'main.cjs')] };
let prefs = { remember:true, eco:true, backups:true, diary:true, pinned:true };
if (fs.existsSync(file)) {
  try { Object.assign(prefs, JSON.parse(fs.readFileSync(file,'utf8'))); }
  catch (error) { console.warn(error.message); }
}
function persist() {
  fs.writeFileSync(file+'.tmp',JSON.stringify(prefs));
  fs.renameSync(file+'.tmp',file);
}
function position() {
  const saved = prefs.remember && prefs.bounds;
  const area = (saved ? screen.getDisplayMatching(saved) : screen.getPrimaryDisplay()).workArea;
  const scale = saved ? prefs.scale || 100 : 100;
  const height = Math.min(area.height, Math.round(480*scale/100));
  const width = Math.round(height*.59);
  const maxX = area.x+area.width-width;
  const maxY = area.y+area.height-height;
  return { scale, pinned:prefs.pinned, bounds:{width,height,
    x:Math.max(area.x, Math.min(saved ? saved.x : maxX-18,maxX)),
    y:Math.max(area.y, Math.min(saved ? saved.y : maxY-14,maxY))} };
}
function attach(pet, scale) {
  const store = pet.brain.store;
  const journal = store.journal;
  const started = Date.now();
  let last = started;
  let saveTimer;
  let error = '';
  function track() {
    const time = Date.now();
    journal.elapsed(last,time);
    last = time;
  }
  function remember() {
    if (pet.isDestroyed() || pet.previewing) return;
    prefs.pinned = pet.isAlwaysOnTop();
    if (prefs.remember) {
      prefs.bounds = pet.getBounds();
      prefs.scale = scale();
    }
    persist();
  }
  function backup(auto) {
    const prefix = auto ? 'daily-' : 'manual-';
    const name = prefix + journal.today() + (auto ? '' : '-' + Date.now());
    const final = path.join(folder,name);
    if (auto && fs.existsSync(final)) return;
    fs.mkdirSync(folder,{recursive:true});
    const temp = fs.mkdtempSync(path.join(folder,'.pending-'));
    store.backup(path.join(temp,'mika.db'));
    for (const name of ['mika-system.json','mika-chat.json']) {
      const source = path.join(root,name);
      if (fs.existsSync(source)) fs.copyFileSync(source,path.join(temp,name));
    }
    fs.renameSync(temp,final);
    error = '';
  }
  function runBackup() {
    if (!prefs.backups) return;
    try { backup(true); } catch (e) { error = e.message; }
  }
  function settings() {
    return { ...prefs, startup:app.getLoginItemSettings(startup).openAtLogin, folder, error };
  }
  function apply(value) {
    for (const key of ['remember','eco','backups','diary','pinned','startup']) {
      if (typeof value[key] !== 'boolean') throw Error('设置不完整');
    }
    if (value.startup !== settings().startup) app.setLoginItemSettings({...startup,openAtLogin:value.startup});
    for (const key of ['remember','eco','backups','diary','pinned']) prefs[key] = value[key];
    pet.setAlwaysOnTop(prefs.pinned);
    remember();
    pet.webContents.send('mika:eco',prefs.eco);
    runBackup();
    return settings();
  }
  journal.add('seconds',0);
  function setSantaHat(enabled) {
    prefs.santaHat = enabled;
    pet.webContents.send('mika:santaHat', enabled);
    persist();
  }
  pet.webContents.on('did-finish-load', () => pet.webContents.send('mika:santaHat', prefs.santaHat !== false));
  function setShoes(enabled) {
    prefs.shoes = enabled;
    pet.webContents.send('mika:shoes', enabled);
    persist();
  }
  pet.webContents.on('did-finish-load', () => pet.webContents.send('mika:shoes', prefs.shoes !== false));
  function setNeckBow(enabled) {
    prefs.neckBow = enabled;
    pet.webContents.send('mika:neckBow', enabled);
    persist();
  }
  pet.webContents.on('did-finish-load', () => pet.webContents.send('mika:neckBow', prefs.neckBow !== false));
  function sendStockings() {
    pet.webContents.send('mika:stockings', prefs.stockings !== false);
  }
  function setStockings(enabled) {
    prefs.stockings = enabled;
    sendStockings();
    persist();
  }
  pet.webContents.on('did-finish-load', sendStockings);
  pet.webContents.on('did-finish-load', () => pet.webContents.send('mika:eco',prefs.eco));
  pet.on('move', () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(remember,400);
  });
  const timer = setInterval(track,30000);
  const backupTimer = setInterval(runBackup,3600000);
  pet.once('close', () => {
    clearTimeout(saveTimer);
    clearInterval(timer);
    clearInterval(backupTimer);
    track();
    remember();
  });
  remember();
  runBackup();
  return { remember, settings, apply, backup, prefs, started, setStockings, setSantaHat, setShoes, setNeckBow,
    async openFolder() {
      fs.mkdirSync(folder,{recursive:true});
      const message = await shell.openPath(folder);
      if (message) throw Error(message);
    }
  };
}
module.exports = { attach, position };
