const $ = id => document.getElementById(id);
const tabs = [...document.querySelectorAll('[data-tab]')];
let active;
let facts = [];
let draft = false;
let personality;

function renderPersona(fields) {
  $('traits').replaceChildren();
  for (const [key, text] of Object.entries(fields)) {
    const label = node('label', key);
    const field = document.createElement('textarea');
    field.name = key;
    field.maxLength = 1500;
    field.rows = Math.max(3, Math.ceil(text.length / 36));
    field.value = text;
    field.oninput = () => { $('personaState').textContent = '有未保存的修改'; };
    label.append(field);
    $('traits').append(label);
  }
}
$('restore').onclick = () => {
  renderPersona(personality.defaults);
  $('personaState').textContent = '已载入默认值，保存后生效';
};
$('applyPersona').onclick = async () => {
  const fields = [...$('traits').querySelectorAll('textarea')];
  try {
    personality = await mika.savePersona(Object.fromEntries(fields.map(field => [field.name, field.value])));
    $('personaState').textContent = '已保存，下一条消息生效';
  } catch (error) { report(error); }
};

function node(tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

function report(error) {
  $('notice').textContent = error.message.split('Error: ').pop();
}

function renderFacts() {
  const query = $('search').value.trim().toLowerCase();
  $('count').textContent = '长期记忆 · ' + facts.length;
  $('facts').replaceChildren();
  for (const fact of facts) {
    if (fact.id && !(fact.kind + fact.content).toLowerCase().includes(query)) continue;
    const card = node('article', '');
    const row = node('div', '');
    row.className = 'row';
    const field = document.createElement('textarea');
    field.maxLength = 220;
    field.value = fact.content;
    const save = node('button', '保存');
    const remove = node('button', fact.id ? '删除' : '取消');
    remove.className = 'danger';
    row.append(node('small', fact.kind + ' · ' + new Date(fact.stamp).toLocaleDateString()), save, remove);
    card.append(row, field);
    $('facts').append(card);
    async function update(content) {
      try {
        const updated = await mika.edit({id: fact.id, content});
        if (fact.id && content !== null) {
          fact.content = content.trim();
          field.value = fact.content;
        } else if (fact.id) {
          facts = facts.filter(item => item !== fact);
          card.remove();
        } else {
          facts = updated;
          renderFacts();
        }
        $('count').textContent = '长期记忆 · ' + facts.length;
        $('notice').textContent = '记忆已更新';
      } catch (error) { report(error); }
    }
    save.onclick = () => update(field.value);
    remove.onclick = () => {
      if (!fact.id) {
        facts = facts.filter(item => item !== fact);
        renderFacts();
      } else if (confirm('删除这条长期记忆？')) update(null);
    };
  }
  if (!$('facts').childElementCount) $('facts').append(node('p', query ? '没有匹配的记忆' : '还没有长期记忆。'));
}

$('search').oninput = renderFacts;
$('add').onclick = () => {
  if (!facts.some(item => !item.id)) facts.unshift({kind:'手动', stamp:Date.now(), content:''});
  $('search').value = '';
  renderFacts();
  $('facts').querySelector('textarea').focus();
};

async function preview() {
  const query = $('query').value.trim();
  const { messages, recalled } = await mika.context(query);
  if (query !== $('query').value.trim()) return;
  const system = messages.shift().content;
  messages.pop();
  $('summary').textContent = '最近 ' + messages.length + ' 条消息 · 仅在本机组装，未发送给模型';
  const details = document.createElement('details');
  details.append(node('summary', '系统提示词 · 人格、状态与召回记忆'), node('pre', system));
  $('messages').replaceChildren(details);
  const memories = document.createElement('article');
  memories.append(node('strong', '本次带入的记忆 · ' + recalled.length));
  for (const [date, kind, content] of recalled) {
    const line = document.createElement('p');
    line.append(node('small', date + ' · ' + kind), node('div', content));
    memories.append(line);
  }
  $('messages').prepend(memories);
  for (const message of messages) {
    const card = document.createElement('article');
    card.append(node('small', message.role === 'user' ? '老师' : 'Mika'), node('pre', message.content));
    $('messages').append(card);
  }
  if (query) $('messages').append(node('article', '待发送 · ' + query));
}
$('preview').onclick = () => preview().catch(report);
$('query').onkeydown = event => {
  if (event.key === 'Enter' && !event.isComposing) $('preview').click();
};

function config() {
  return {base:$('base').value.trim(), model:$('model').value.trim(), voice:$('voice').checked};
}
function syncBase() {
  const base = config().base.replace(/\/+$/, '');
  const service = $('provider');
  service.value = [...service.options].some(option => option.value === base) ? base : '';
  $('hint').textContent = base === service.options[0].value
    ? '自动使用 WORKBUDDY_API_KEY。对话及相关记忆将经代理转发到云端。'
    : '使用本机 OpenAI 兼容接口。WorkBuddy 密钥仅用于默认代理地址。';
  $('models').replaceChildren(new Option('请读取模型列表', ''));
}
function applySettings(settings) {
  $('current').textContent = '当前模型 · ' + settings.model;
  if (draft) return;
  $('base').value = settings.base;
  $('model').value = settings.model;
  $('voice').checked = settings.voice;
  syncBase();
}
$('api').oninput = () => { draft = true; };
$('provider').onchange = () => {
  $('base').value = $('provider').value;
  $('model').value = '';
  syncBase();
};
$('base').oninput = syncBase;
$('models').onchange = () => { if ($('models').value) $('model').value = $('models').value; };
$('discover').onclick = async () => {
  const current = config();
  $('discover').disabled = true;
  $('notice').textContent = '正在读取模型…';
  try {
    const names = await mika.models(current);
    if (config().base !== current.base) return;
    $('models').replaceChildren(new Option('选择模型', ''), ...names.map(name => new Option(name, name)));
    if (names.includes(config().model)) $('models').value = config().model;
    $('notice').textContent = '已读取 ' + names.length + ' 个模型';
  } catch (error) { report(error); }
  finally { $('discover').disabled = false; }
};
$('save').onclick = async () => {
  if (!config().model) {
    $('notice').textContent = '请选择模型或填写模型 ID';
    return;
  }
  try {
    const settings = await mika.save(config());
    draft = false;
    applySettings(settings);
    $('notice').textContent = '已保存，下一条消息生效';
  } catch (error) { report(error); }
};

async function show(tab) {
  if (active === 'vision' && tab !== active) clearShot();
  active = tab;
  $('notice').textContent = '';
  for (const button of tabs) {
    const selected = button.dataset.tab === tab;
    button.classList.toggle('active', selected);
    $(button.dataset.tab).hidden = !selected;
    if (selected) $('title').textContent = button.textContent;
  }
  document.querySelector('main').scrollTop = 0;
  if (tab === 'home') return home();
  if (tab === 'desktop' || tab === 'vision') return renderDesktop(await mika.desktop(), true);
  if (tab === 'metrics') return renderMetrics();
  if (tab === 'history') return findMessages();
  if (tab === 'diary') return diary();
  if (tab === 'system') return fillSystem(await mika.system());
  if (tab === 'context') return preview();
  if (tab === 'persona') {
    if (!personality) {
      personality = await mika.persona();
      renderPersona(personality.current);
    }
    return;
  }
  if (tab === 'initiative') return fillSchedule(await mika.schedule());
  if (tab === 'api') return;
  const data = await mika.memory();
  facts = data.facts;
  $('stats').replaceChildren();
  for (const key of ['开心','好感','精力','好奇','害羞','烦躁']) {
    const card = node('article', key + '　' + data.mood[key]);
    const meter = document.createElement('meter');
    meter.max = 100;
    meter.value = data.mood[key];
    card.append(meter);
    $('stats').append(card);
  }
  $('last').textContent = data.mood.last ? '最近互动 · ' + data.mood.last + '　' + new Date(data.mood.time).toLocaleString() : '';
  renderFacts();
}
for (const button of tabs) button.onclick = () => show(button.dataset.tab).catch(report);
$('refresh').onclick = async () => {
  try {
    if (active === 'api') {
      draft = false;
      applySettings((await mika.load()).settings);
    }
    await show(active);
  } catch (error) { report(error); }
};
mika.onSettings(applySettings);
mika.load().then(data => applySettings(data.settings)).catch(report);
show('home').catch(report);

function duration(seconds) {
  const minutes = Math.floor(seconds / 60);
  return minutes >= 60 ? Math.floor(minutes/60) + '时 ' + minutes%60 + '分' : minutes + ' 分钟';
}

function cards(id, values) {
  const container = $(id);
  container.replaceChildren();
  for (const [label,value] of values) {
    const card = document.createElement('article');
    card.append(node('small',label),node('b',value));
    container.append(card);
  }
}
function renderDesktop(data, initial) {
  if (initial) {
    $('foreground').checked = data.foreground;
    $('shareCategory').checked = data.shareCategory;
    $('shareCategory').disabled = !data.foreground;
    const selected = $('displays').value;
    $('displays').replaceChildren(...data.displays.map((display,i) =>
      new Option((i+1) + ' · ' + display.label + ' · ' + display.width + ' × ' + display.height,display.id)));
    if (data.displays.some(d => d.id === selected)) $('displays').value = selected;
  }
  cards('loads',[['CPU',data.cpu+'%'],['内存',data.memory+'%'],['连续使用',duration(data.minutes*60)]]);
  $('program').textContent = !data.foreground ? '应用感知已关闭' :
    data.app ? data.app + ' · ' + data.category : '等待切换应用';
  $('presence').textContent = (data.ready ? data.fullscreen ? '全屏免打扰状态' : '普通桌面' : '正在连接桌面服务') +
    ' · ' + (data.idle >= 120 ? '空闲中' : '使用中');
  const total = data.usage.reduce((sum,row) => sum + row.ms,0);
  $('usage').replaceChildren();
  if (!total) $('usage').append(node('small','尚无应用使用记录'));
  for (const row of data.usage) {
    const bar = document.createElement('progress');
    bar.max = total;
    bar.value = row.ms;
    $('usage').append(node('div',row.category + ' · ' + (row.ms < 60000 ? '不足 1 分钟' : duration(row.ms/1000))),bar);
  }
}
$('foreground').onchange = () => {
  $('shareCategory').disabled = !$('foreground').checked;
  if (!$('foreground').checked) $('shareCategory').checked = false;
};
$('saveAwareness').onclick = async () => {
  try {
    const data = await mika.desktop({foreground:$('foreground').checked,shareCategory:$('shareCategory').checked});
    renderDesktop(data,true);
    $('notice').textContent = '桌面感知设置已保存';
  } catch (error) { report(error); }
};
let destination;
function clearShot() {
  destination = undefined;
  $('shot').removeAttribute('src');
  $('shot').hidden = true;
  $('askScreen').disabled = true;
  $('analysisText').textContent = $('destination').textContent = '';
}
$('discard').onclick = $('displays').onchange = clearShot;
$('take').onclick = async () => {
  clearShot();
  const id = $('displays').value;
  $('take').disabled = true;
  try {
    const image = await mika.capture(id);
    const {settings} = await mika.load();
    if (active !== 'vision' || id !== $('displays').value) return;
    destination = settings;
    $('destination').textContent = (settings.base.includes(':7863/') ? 'WorkBuddy 云端 · ' : settings.base + ' · ') + settings.model;
    $('shot').src = image;
    $('shot').hidden = false;
    $('askScreen').disabled = false;
  } catch (error) { report(error); }
  finally { $('take').disabled = false; }
};
$('askScreen').onclick = async () => {
  const target = destination;
  if (!target) return;
  $('askScreen').disabled = true;
  $('analysisText').textContent = '正在分析…';
  try {
    const reply = await mika.vision({...target,image:$('shot').src,question:$('question').value.trim()});
    if (destination === target) $('analysisText').textContent = reply;
  } catch (error) {
    if (destination === target) $('analysisText').textContent = error.message;
  } finally { if (destination === target) $('askScreen').disabled = false; }
};
async function renderMetrics() {
  const {daily,rows} = await mika.stats();
  cards('numbers',[['今日请求',daily.n],['平均耗时',daily.n ? (daily.latency/1000).toFixed(2)+' 秒' : '—'],
    ['已报告 Token',daily.tokens ?? '—']]);
  $('coverage').textContent = '成功 ' + (daily.ok || 0) + ' 次 · ' + daily.measured + ' 次返回用量，未报告的显示为 —';
  $('requests').replaceChildren();
  for (const item of rows) {
    const row = document.createElement('tr');
    for (const value of [new Date(item.stamp).toLocaleString(),item.task,item.model,
      (item.duration/1000).toFixed(2)+'s',item.tokens ?? '—',item.status]) row.append(node('td',value));
    $('requests').append(row);
  }
}
async function findMessages() {
  const rows = await mika.search($('keyword').value.trim());
  $('found').textContent = '显示 ' + rows.length + ' 条记录，最多 80 条';
  $('matches').replaceChildren();
  for (const row of rows) {
    const card = node('article','');
    card.append(node('small',row.day || '早期记录'));
    if (row.question) card.append(node('pre','老师 · ' + row.question));
    card.append(node('pre','Mika · ' + row.answer));
    $('matches').append(card);
  }
}
$('findForm').onsubmit = event => { event.preventDefault(); findMessages().catch(report); };
$('exportDiary').onclick = async () => {
  try { if (await mika.exportDiary($('days').value)) $('notice').textContent = '日记已导出'; }
  catch (error) { report(error); }
};

async function home() {
  const {today,totals,mood,preview} = await mika.home();
  if (active !== 'home') return;
  if (preview) $('avatar').src = preview;
  $('date').textContent = today.day + ' · 陪伴第 ' + totals.days + ' 天';
  $('moodTitle').textContent = mood.last === '入睡' ? '未花正在小睡' :
    mood.烦躁 > 40 ? '有点闹脾气' : mood.害羞 > 35 ? '有点害羞' :
    mood.开心 >= 65 ? '今天心情不错 ☆' : '安静地陪着老师';
  const level = mood.好感 >= 80 ? '默契' : mood.好感 >= 50 ? '亲近' : mood.好感 >= 25 ? '熟悉' : '初识';
  $('bond').textContent = level + ' · 好感 ' + mood.好感 + ' / 100';
  $('totals').replaceChildren();
  for (const [title, value] of [['累计陪伴',duration(totals.seconds)],['今日互动',today.touches+' 次'],['今日聊天',today.chats+' 轮']]) {
    const card = node('article','');
    card.append(node('small',title),node('b',value));
    $('totals').append(card);
  }
  $('activity').textContent = '在线 ' + duration(today.seconds) + ' · 主动发言 ' + today.greetings + ' 次 · 精力 ' + mood.精力;
  $('lastEvent').textContent = mood.last ? '最近互动 · ' + mood.last + '　' + new Date(mood.time).toLocaleString() : '';
}
setInterval(() => {
  if (active === 'home' && !document.hidden && document.hasFocus()) home().catch(report);
  if (active === 'desktop' && !document.hidden) mika.desktop().then(data => renderDesktop(data, false)).catch(report);
}, 2500);
$('readToday').onclick = () => show('diary').catch(report);

function entry(row) {
  $('journalMeta').textContent = row.day + ' · ' + (row.entry ? '未花的日记' : '本地记录') + ' · ' + duration(row.seconds);
  $('journalText').textContent = row.entry || row.draft;
  $('write').textContent = row.entry ? '重新生成' : '生成日记';
}
async function diary(day) {
  const data = await mika.diary(day);
  $('days').replaceChildren(...data.days.map(value => new Option(value,value)));
  $('days').value = data.row.day;
  entry(data.row);
}
$('days').onchange = () => diary($('days').value).catch(report);
$('write').onclick = async () => {
  const day = $('days').value;
  $('write').disabled = true;
  $('notice').textContent = '未花正在写日记…';
  try {
    const row = await mika.writeDiary(day);
    if (day === $('days').value) entry(row);
    if (active === 'diary') $('notice').textContent = '日记已保存';
  } catch (error) { report(error); }
  finally { $('write').disabled = false; }
};

const switches = ['startup','remember','pinned','eco','diary','backups'];
function control(key) { return $(key === 'diary' ? 'diaryAuto' : key); }
function fillSystem(settings) {
  for (const key of switches) control(key).checked = settings[key];
  $('folderPath').textContent = '数据库、人格与配置 · ' + settings.folder;
  if (settings.error) $('notice').textContent = settings.error;
}
$('saveSystem').onclick = async () => {
  const value = Object.fromEntries(switches.map(key => [key, control(key).checked]));
  try {
    const saved = await mika.system(value);
    $('notice').textContent = '系统设置已保存';
    fillSystem(saved);
  } catch (error) { report(error); }
};
$('backup').onclick = async () => {
  try {
    await mika.backup();
    $('notice').textContent = '备份已完成';
  } catch (error) { report(error); }
};
$('folder').onclick = () => mika.folder().catch(report);

function fillSchedule({config, count}) {
  for (const [name, value] of Object.entries(config)) {
    const field = $('scheduleForm').elements.namedItem(name);
    if (field.type === 'checkbox') field.checked = value;
    else field.value = value;
  }
  $('daily').textContent = '今日已主动发言 ' + count + ' 次，上限 ' + config.limit + ' 次';
}
$('scheduleForm').onsubmit = async event => {
  event.preventDefault();
  const values = {};
  for (const field of event.target.querySelectorAll('input')) {
    values[field.name] = field.type === 'checkbox' ? field.checked :
      field.type === 'number' ? field.valueAsNumber : field.value;
  }
  try {
    fillSchedule(await mika.schedule(values));
    $('notice').textContent = '主动聊天设置已保存';
  } catch (error) { report(error); }
};

// Frameless control panel window controls.
$('minimize').onclick = () => mika.window('minimize');
$('close').onclick = () => mika.window('close');
