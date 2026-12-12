const { app, BrowserWindow, ipcMain, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const windows = new Map();
const workBuddy = 'http://127.0.0.1:7863/v1';
const defaults = { base: workBuddy, model: 'cn:hy4flash-free', voice: false };

function validate(settings) {
  const url = new URL(settings.base.trim());
  if (!['http:', 'https:'].includes(url.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash) {
    throw Error('请填写本机服务地址，例如 http://127.0.0.1:11434/v1');
  }
  return { base: url.href.replace(/\/+$/, ''), model: settings.model.trim(), voice: !!settings.voice };
}

module.exports = function openChat(pet, view = 'chat') {
  const existing = windows.get(view);
  if (existing) {
    existing.show();
    existing.focus();
    return;
  }
  const pos = pet.getBounds();
  const area = screen.getDisplayMatching(pos).workArea;
  const dashboard = view === 'panel';
  const width = Math.min(dashboard ? 860 : 385, area.width);
  const height = Math.min(dashboard ? 650 : 530, area.height);
  const left = pos.x - width - 12;
  const right = pos.x + pos.width + 12;
  const panel = new BrowserWindow({
    width, height, minWidth: dashboard ? 620 : 300, minHeight: 340, parent: pet,
    x: left >= area.x ? left : Math.min(right, area.x + area.width - width),
    y: Math.max(area.y, Math.min(pos.y, area.y + area.height - height)),
    title: '和 Mika 聊天', autoHideMenuBar: true, backgroundColor: '#faf8ff',
    webPreferences: { preload: path.join(__dirname, 'chat-preload.cjs'), sandbox: true },
  });
  if (!pet.initiative) bindChat(pet);
  windows.set(view, panel);
  panel.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  panel.webContents.on('will-navigate', event => event.preventDefault());
  panel.on('closed', () => {
    windows.delete(view);

  });
  panel.loadFile(path.join(__dirname, view + '.html'));
};

async function query(config, messages, signal, update) {
  const listing = !messages;
  const headers = {};
  if (config.base === workBuddy) {
    const key = process.env.WORKBUDDY_API_KEY;
    if (!key) throw Error('未找到 WORKBUDDY_API_KEY，请检查用户环境变量并重启 Mika');
    headers.Authorization = 'Bearer ' + key;
  }
  const options = { signal, redirect: 'error', headers };
  if (!listing) {
    options.method = 'POST';
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify({
      model: config.model, stream: !!update,
      messages: messages,
    });
  }
  const response = await fetch(config.base + (listing ? '/models' : '/chat/completions'), options);
  if (update && [400, 422, 501].includes(response.status)) return query(config, messages, signal);
  if (!response.ok) throw Error('服务返回 HTTP ' + response.status + '，请检查地址和模型名称');
  if (update && response.headers.get('content-type')?.includes('text/event-stream')) {
    return require('./stream.cjs')(response, update, signal);
  }
  const result = await response.json();
  if (listing) return result.data.map(item => item.id).filter(Boolean);
  const reply = result.choices?.[0]?.message?.content;
  if (typeof reply !== 'string' || !reply.trim()) throw Error('没有收到有效的文本回复');
  signal.throwIfAborted();
  return reply;
}

module.exports.bindPet = bindChat;
function bindChat(pet) {
  const file = path.join(app.getPath('userData'), 'mika-chat.json');
  let settings = defaults;
  try { settings = validate(JSON.parse(fs.readFileSync(file, 'utf8'))); }
  catch (error) { if (error.code !== 'ENOENT') console.warn('Mika chat settings:', error.message); }
  let request;
  const { brain } = pet;
  const journal = brain.store.journal;
  let writing;
  let retryAfter = 0;
  async function writeDiary(day) {
    if (writing) throw Error('日记正在生成，请稍候');
    writing = new AbortController();
    try {
      const prompt = journal.prompt(day, brain.persona().current);
      const signal = AbortSignal.any([writing.signal, AbortSignal.timeout(90000)]);
      const raw = await query(settings, prompt, signal);
      signal.throwIfAborted();
      let entry = raw;
      try { entry = JSON.parse(raw)?.text || raw; } catch {}
      return journal.write(day,entry);
    } finally { writing = undefined; }
  }
  async function checkDiary() {
    if (!pet.system?.prefs.diary || request || writing || Date.now() < retryAfter) return;
    const day = journal.pending();
    if (!day) return;
    try { await writeDiary(day); }
    catch { retryAfter = Date.now() + 3600000; }
  }
  const diaryTimer = setInterval(checkDiary,60000);
  const startup = setTimeout(checkDiary,12000);
  pet.once('closed', () => {
    clearInterval(diaryTimer);
    clearTimeout(startup);
    writing?.abort();
  });
  pet.initiative = require('./initiative.cjs')({
    pet, brain, open: () => module.exports(pet),
    busy: () => !!request || windows.get('chat')?.isFocused() || !settings.model,
    generate: (messages, signal) => query(settings, messages, signal),
    notify: text => windows.get('chat')?.webContents.send('mika:greeting', text),
  });
  ipcMain.handle('mika:chat', async (event, action, data) => {
    if (![...windows.values()].some(win => win.webContents === event.sender)) return;
    if (action === 'schedule') return pet.initiative.configure(data);
    if (action === 'home') {
      const image = await pet.webContents.capturePage();
      const date = journal.today();
      journal.add('seconds',0,date);
      return { today:journal.read(date), totals:journal.totals(), mood:brain.current(),
        preview:image.isEmpty() ? '' : image.resize({height:380}).toDataURL() };
    }
    if (action === 'diary') {
      const days = journal.days();
      return { days, row:journal.read(data || days[0]) };
    }
    if (action === 'writeDiary') return writeDiary(data);
    if (action === 'system') {
      if (data && !data.diary) writing?.abort();
      return data ? pet.system.apply(data) : pet.system.settings();
    }
    if (action === 'backup') return pet.system.backup(false);
    if (action === 'folder') return pet.system.openFolder();
    if (['save', 'clear', 'edit', 'send'].includes(action)) pet.initiative.cancel(action === 'send');
    if (action === 'panel') return module.exports(pet, 'panel');
    if (action === 'context') return brain.context(data);
    if (action === 'persona') return brain.persona();
    if (action === 'memory') return { facts:brain.store.list(), mood:brain.current() };
    if (action === 'load') return { settings, history: brain.store.history(100) };
    if (action === 'stop') {
      if (request?.owner === event.sender) request.abort();
      return;
    }
    if (request) throw Error('请先停止当前请求');
    if (action === 'savePersona') {
      pet.initiative.cancel();
      return brain.savePersona(data);
    }
    if (action === 'edit') return brain.store.edit(data);
    if (action === 'clear') {
      writing?.abort();
      return brain.store.clear();
    }
    if (action === 'save') {
      const next = validate(data);
      fs.writeFileSync(file + '.tmp', JSON.stringify(next));
      fs.renameSync(file + '.tmp', file);
      settings = next;
      for (const win of windows.values()) win.webContents.send('mika:settings', next);
      return settings;
    }
    const listing = action === 'models';
    const config = listing ? validate(data) : settings;
    if (!listing && !config.model) throw Error('请先在设置里填写模型名称');
    request = new AbortController();
    const pending = request;
    pending.owner = event.sender;
    const cancel = () => pending.abort();
    event.sender.once('destroyed', cancel);
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(listing ? 10000 : 120000)]);
    try {
      const update = text => {
        if (!signal.aborted && !event.sender.isDestroyed()) event.sender.send('mika:partial', text);
      };
      const reply = await query(config, listing ? null : brain.messages(data), signal, listing ? null : update);
      signal.throwIfAborted();
      if (listing) return reply;
      const answer = brain.complete(data, reply);
      if (!pet.isDestroyed()) {
        pet.webContents.send('mika:reply', answer);
        pet.webContents.send('mika:mood', brain.current());
      }
      return answer.text;
    } catch (error) {
      if (signal.aborted) throw Error(request.signal.aborted ? '已停止' : '本地模型响应超时');
      if (error instanceof TypeError) throw Error('连接失败，请检查本地服务是否启动、地址和接口格式是否正确');
      throw error;
    } finally {
      event.sender.removeListener('destroyed', cancel);
      request = undefined;
    }
  });
}
