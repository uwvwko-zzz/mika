const { powerMonitor, screen, desktopCapturer } = require('electron');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const os = require('node:os');
const path = require('node:path');

function category(name) {
  if (/^(code|cursor|devenv|idea64|pycharm64|codex|webstorm64|clion64|rider64)$/i.test(name)) return '编程';
  if (/^(chrome|msedge|firefox|brave|opera)$/i.test(name)) return '浏览网页';
  if (/^(photoshop|illustrator|blender|krita|figma|live2d.*|cubism.*)$/i.test(name)) return '设计创作';
  if (/^(winword|excel|powerpnt|wps|wpp|et|obsidian|acrobat)$/i.test(name)) return '文档办公';
  if (/^(vlc|spotify|cloudmusic|qqmusic|potplayer.*)$/i.test(name)) return '影音';
  return name ? '其他应用' : '';
}

function times() {
  return os.cpus().reduce((acc, cpu) => {
    acc.idle += cpu.times.idle;
    acc.total += Object.values(cpu.times).reduce((a,b) => a+b,0);
    return acc;
  }, {idle:0,total:0});
}

module.exports = function awareness(pet) {
  const prefs = pet.system.prefs;
  const monitor = pet.brain.store.monitor;
  let child, retry, current = '', previous = '', sample = times(), last = Date.now();
  let activeSince = last;
  let cpu = 0;
  let ready = false;
  function start() {
    clearTimeout(retry);
    child?.kill();
    ready = false;
    current = previous = '';
    const worker = spawn('powershell.exe', ['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass',
      '-File',path.join(__dirname,'foreground.ps1'),'-Owner',String(process.pid)], {
      windowsHide:true, env:{...process.env, MIKA_FOREGROUND:prefs.foreground ? '1' : '0'},
    });
    child = worker;
    worker.on('error', error => console.warn(error.message));
    worker.stderr.resume();
    createInterface({input:worker.stdout}).on('line', line => {
      if (child !== worker) return;
      const match = /^(\d+) ([\w+/=]*)$/.exec(line);
      if (!match) return;
      ready = true;
      pet.notificationState = Number(match[1]);
      current = prefs.foreground ? Buffer.from(match[2],'base64').toString('utf8') : '';
      if (current) previous = current;
    });
    worker.on('close', () => {
      if (child !== worker || pet.isDestroyed()) return;
      ready = false;
      current = previous = '';
      pet.notificationState = 0;
      retry = setTimeout(start,10000);
    });
  }
  start();
  const timer = setInterval(() => {
    const now = Date.now();
    const delta = now-last;
    last = now;
    const idle = powerMonitor.getSystemIdleTime();
    if (idle >= 120 || delta > 30000) activeSince = now;
    else if (prefs.foreground && current && delta > 0) monitor.track(category(current),delta);
  },5000);
  pet.once('closed', () => {
    clearInterval(timer);
    clearTimeout(retry);
    child?.kill();
  });
  function snapshot(value) {
    if (value) {
      const changed = !!prefs.foreground !== !!value.foreground;
      prefs.foreground = !!value.foreground;
      prefs.shareCategory = prefs.foreground && !!value.shareCategory;
      pet.system.remember();
      if (changed) start();
    }
    const next = times();
    if (next.total > sample.total) cpu = Math.round(100 * (1-(next.idle-sample.idle)/(next.total-sample.total)));
    sample = next;
    return { foreground:!!prefs.foreground, shareCategory:!!prefs.shareCategory,
      ready, app:current || previous, category:category(current || previous),
      cpu, memory:Math.round(100*(1-os.freemem()/os.totalmem())),
      minutes:Math.floor((Date.now()-activeSince)/60000), idle:powerMonitor.getSystemIdleTime(),
      fullscreen:[2,3,4].includes(pet.notificationState), usage:monitor.activity(),
      displays:screen.getAllDisplays().map(d=>({id:String(d.id),label:d.label,width:d.size.width,height:d.size.height})) };
  }
  async function capture(id) {
    const sources = await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:1440,height:900}});
    const target = sources.find(source => source.display_id === id);
    if (!target || target.thumbnail.isEmpty()) throw Error('无法读取所选屏幕，请刷新后重试');
    return 'data:image/jpeg;base64,' + target.thumbnail.toJPEG(85).toString('base64');
  }
  function enrich(messages) {
    if (!prefs.foreground || !prefs.shareCategory || !previous || powerMonitor.getSystemIdleTime() >= 120) return messages;
    const label = category(previous);
    if (label !== '其他应用') messages[0].content += '\n最近使用的应用类别：' + label + '。仅了解类别，不知道具体内容。';
    return messages;
  }
  return {snapshot,capture,enrich};
};
