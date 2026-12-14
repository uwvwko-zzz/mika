const { BrowserWindow, ipcMain, powerMonitor, screen } = require('electron');
const path = require('node:path');

const minute = 60000;
const touches = { head:'轻拍头顶', face:'戳脸颊', bow:'碰了胸前的蝴蝶结', wing:'轻碰翅膀', hair:'拨了拨发梢' };
const defaults = {
  clickTalk:true, clickVoice:false,
  enabled:true, min:30, max:60, cooldown:15, limit:12, interaction:true,
  memory:true, breaks:true, fullscreen:true, sleep:true, quiet:false,
  start:'23:00', end:'08:00', voice:false,
};

function quietTime(config, now) {
  const time = now.toTimeString().slice(0,5);
  if (!config.quiet) return false;
  return config.start < config.end ? time >= config.start && time < config.end
    : time >= config.start || time < config.end;
}

module.exports = function initiative({pet, brain, open, busy, generate, generateClick, notify}) {
  const state = brain.store.schedule();
  let config = { ...defaults, ...state.config };
  let controller;
  let bubble;
  let isClick = false;
  let loaded = false;
  let closeTimer;
  let lastLine = '';
  let lastClick = 0;
  let clickTimer;
  let clickRequest;
  let count = 0;
  let pendingLine;
  let sleeping = false;
  let workStart = Date.now();
  let interaction;
  let next = Date.now() + 20000;
  let nextAttempt = 0;
  const save = () => brain.store.saveSchedule(state);
  function resetDay() {
    const day = new Date().toDateString();
    if (state.day !== day) Object.assign(state, { day, count:0 });
  }
  resetDay();
  function schedule() {
    next = Date.now() + minute * (config.min + Math.random() * (config.max - config.min));
  }
  if (state.last) schedule();
  function cancel(chatting = false) {
    clearTimeout(clickTimer);
    clickTimer = undefined;
    clickRequest?.abort();
    count = 0;
    controller?.abort();
    bubble?.close();
    interaction = null;
    if (chatting) {
      state.last = Date.now();
      schedule();
      save();
    }
  }
  function configure(value) {
    resetDay();
    if (value) {
      for (const [key, fallback] of Object.entries(defaults)) {
        const item = value[key];
        if (typeof item !== typeof fallback ||
            (typeof item === 'number' && (!Number.isInteger(item) || item < 1 || item > 1440)) ||
            (typeof item === 'string' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(item))) throw Error('请检查时间与次数设置');
      }
      if (value.min > value.max || (value.quiet && value.start === value.end)) throw Error('请检查时间范围');
      cancel();
      config = state.config = value;
      schedule();
      save();
    }
    return { config, count:state.count };
  }
  async function respond(kind) {
    clickTimer = undefined;
    if (pet.isDestroyed() || blocked(true)) return;
    const current = new AbortController();
    clickRequest = current;
    lastClick = Date.now();
    const repeats = count;
    count = 0;
    try {
      const signal = AbortSignal.any([current.signal,AbortSignal.timeout(18000)]);
      const messages = [
        {role:'system', content:Object.values(brain.persona().current).join('\n') +
          '\n这是桌宠点击互动。只说一句自然的中文短句，最多30字，贴合点击部位，不要 JSON、引号或动作旁白。'},
        {role:'user', content:JSON.stringify({动作:touches[kind],连续点击次数:repeats,心情:brain.current(),上句避免重复:lastLine})},
      ];
      const raw = await generateClick(messages,signal);
      if (signal.aborted || pet.isDestroyed() || blocked(true)) return;
      let text = raw.trim();
      if (text.startsWith('{')) text = JSON.parse(text).text;
      if (typeof text !== 'string' || !text.trim()) return;
      lastLine = Array.from(text.trim()).slice(0,55).join('');
      if (bubble && isClick) {
        pendingLine = lastLine;
        if (loaded) showLine(bubble);
      } else if (!bubble) display({text:lastLine},true);
    } catch (error) {
      if (!current.signal.aborted) console.warn('Mika click:',error.message);
    } finally {
      if (clickRequest === current) clickRequest = undefined;
    }
  }
  function interact(kind) {
    if (kind === 'sleep') {
      sleeping = true;
      if (config.sleep) cancel();
      return;
    }
    if (kind === 'wake') sleeping = false;
    if (Object.hasOwn(touches,kind)) {
      if (!config.clickTalk || blocked(true) || (bubble && !isClick)) return;
      interaction = null;
      controller?.abort();
      clickRequest?.abort();
      clearTimeout(clickTimer);
      count++;
      clickTimer = setTimeout(() => respond(kind),Math.max(300,2000 - (Date.now()-lastClick)));
      return;
    }
    if (config.interaction && config.enabled && !controller) {
      interaction = { time:Date.now(), reason:'老师刚刚与未花互动，最近的事件是' + brain.current().last };
    }
  }
  function blocked(click = false) {
    return (!click && !config.enabled) || !pet.isVisible() || quietTime(config, new Date()) ||
      (config.sleep && sleeping) || (config.fullscreen && [2,3,4].includes(pet.notificationState)) ||
      powerMonitor.getSystemIdleState(120) === 'locked';
  }
  function place() {
    if (!bubble) return;
    const pos = pet.getBounds();
    const area = screen.getDisplayMatching(pos).workArea;
    const x = pos.x + Math.round((pos.width - 296) / 2);
    const y = pos.y - 140;
    const right = area.x + area.width;
    const side = pos.x >= area.x + 296 ? pos.x - 296 : pos.x + pos.width;
    bubble.setPosition(Math.max(area.x, Math.min(right - 296, y < area.y ? side : x)),
      Math.max(area.y, Math.min(area.y + area.height - 144, y < area.y ? pos.y : y)));
  }
  function showLine(win) {
    clearTimeout(closeTimer);
    win.webContents.send('greeting', pendingLine, isClick ? config.clickVoice : config.voice, isClick);
    if (isClick) pet.webContents.send('mika:action','talk');
    closeTimer = setTimeout(() => { if (!win.isDestroyed()) win.close(); }, isClick ? 5300 : 13500);
  }
  function display(answer, click = false) {
    const win = new BrowserWindow({
      width:296, height:144, parent:pet, show:false, frame:false, transparent:true,
      focusable:false, skipTaskbar:true, resizable:false, hasShadow:false,
      webPreferences:{ preload:path.join(__dirname,'bubble.cjs'), sandbox:true },
    });
    bubble = win;
    isClick = click;
    pendingLine = answer.text;
    loaded = false;
    win.setIgnoreMouseEvents(!!pet.passThrough);
    place();
    win.once('closed', () => {
      if (bubble !== win) return;
      clearTimeout(closeTimer);
      bubble = undefined;
      isClick = false;
    });
    win.webContents.once('did-finish-load', () => {
      if (win.isDestroyed()) return;
      if (pet.isDestroyed() || blocked(click)) return win.destroy();
      loaded = true;
      win.showInactive();
      showLine(win);
      if (!click) pet.webContents.send('mika:reply', answer);
    });
    win.loadFile(path.join(__dirname,'bubble.html'));
  }
  function clicked(event) {
    if (bubble && event.sender === bubble.webContents) {
      bubble.close();
      open();
    }
  }
  ipcMain.on('mika:continue', clicked);
  pet.on('move', place);
  pet.on('resize', place);

  async function tick() {
    const now = Date.now();
    resetDay();
    const idle = powerMonitor.getSystemIdleTime();
    if (idle < 5 && config.enabled) pet.webContents.send('mika:active');
    if (idle >= 120) workStart = now;
    if (blocked(isClick)) {
      if (controller || bubble) cancel();
      return;
    }
    if (controller || bubble || clickTimer || clickRequest || busy() || (config.sleep && idle >= 120) || now < nextAttempt ||
        state.count >= config.limit || now - (state.last || 0) < config.cooldown * minute) return;
    const recent = interaction && now - interaction.time < 25000;
    const rest = config.breaks && now - workStart >= 60 * minute;
    if (recent && now - interaction.time < 2500) return;
    if (!recent && !rest && now < next) return;
    const reason = recent ? interaction.reason : rest ? '电脑持续使用约一小时，可以提醒休息'
      : state.last ? '适合轻松闲聊，可接续之前的话题或关心近期的事' : '桌宠刚启动，可以向老师问好';
    interaction = null;
    if (rest) workStart = now;
    schedule();
    nextAttempt = now + config.cooldown * minute;
    controller = new AbortController();
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]);
      const raw = await generate(brain.initiative(reason, config.memory), signal);
      if (signal.aborted || pet.isDestroyed() || blocked() || busy()) return;
      const answer = brain.parseInitiative(raw);
      if (!answer || brain.store.history(1).at(-1)?.content === answer.text) return;
      const updated = { ...state, count:state.count + 1, last:Date.now() };
      brain.store.commit(null, answer.text, null, updated);
      Object.assign(state, updated);
      notify(answer.text);
      display(answer);
    } catch (error) {
      if (!controller.signal.aborted) console.warn('Mika initiative:', error.message);
    } finally {
      controller = undefined;
    }
  }
  const timer = setInterval(tick, 3000);
  pet.once('closed', () => {
    clearInterval(timer);
    ipcMain.removeListener('mika:continue', clicked);
    cancel();
  });
  return { configure, interact, cancel };
};
