const byId = id => document.getElementById(id);
const input = byId('input');
const log = byId('log');
const statusLine = byId('status');
const config = byId('config');
const notice = byId('notice');
let settings;
let busy = false;
let partial;
mika.onPartial(text => {
  if (!busy) return;
  if (!partial) partial = showMessage('assistant', text);
  else partial.textContent = text;
  statusLine.textContent = 'Mika 正在回复…';
  log.scrollTop = log.scrollHeight;
});
mika.onGreeting(text => showMessage('assistant', text));
byId('panel').onclick = () => mika.panel();
mika.onSettings(value => {
  settings = value;
  if (!busy) refreshStatus();
});

function describe(error) {
  return error.message.split('Error: ').pop();
}

function showMessage(role, content) {
  const bubble = document.createElement('article');
  bubble.className = role;
  bubble.textContent = content;
  log.appendChild(bubble);
  log.scrollTop = log.scrollHeight;
  return bubble;
}

function openSettings() {
  byId('base').value = settings.base;
  byId('model').value = settings.model;
  byId('voice').checked = !!settings.voice;
  notice.textContent = '';
  config.showModal();
}

function fields() {
  return { base: byId('base').value.trim(), model: byId('model').value.trim(), voice: byId('voice').checked };
}

function refreshStatus() {
  if (settings.base === 'http://127.0.0.1:7863/v1') {
    statusLine.textContent = 'WorkBuddy · ' + settings.model + ' · 对话和相关记忆将转发至云端';
    return;
  }
  statusLine.textContent = settings.model || '还没连接模型，点「设置」配置本地 AI';
}

byId('settings').onclick = openSettings;
byId('cancel').onclick = () => config.close();
byId('base').oninput = () => byId('models').replaceChildren();
byId('discover').onclick = async () => {
  notice.textContent = '正在读取模型…';
  byId('discover').disabled = byId('save').disabled = true;
  const current = fields();
  try {
    const names = await mika.models(current);
    if (current.base !== fields().base) return;
    byId('models').replaceChildren(...names.map(name => new Option(name, name)));
    if (!fields().model && names.length) byId('model').value = names[0];
    notice.textContent = names.length ? '已读取 ' + names.length + ' 个模型' : '服务中暂无模型';
  } catch (error) {
    notice.textContent = describe(error);
  } finally {
    byId('discover').disabled = byId('save').disabled = false;
  }
};
byId('save').onclick = async () => {
  if (!fields().model) {
    notice.textContent = '请填写或读取模型名称';
    return;
  }
  try {
    settings = await mika.save(fields());
    config.close();
    refreshStatus();
    input.focus();
  } catch (error) {
    notice.textContent = describe(error);
  }
};
byId('clear').onclick = async () => {
  if (!confirm('清空所有聊天记录？长期记忆会保留。')) return;
  await mika.clear();
  speechSynthesis.cancel();
  log.replaceChildren();
  refreshStatus();
};

async function send() {
  if (busy) return mika.stop();
  if (!settings.model) return openSettings();
  const content = input.value.trim();
  if (!content) return;
  busy = true;
  input.value = '';
  byId('settings').disabled = byId('clear').disabled = true;
  byId('send').textContent = '停止';
  statusLine.textContent = 'Mika 正在思考…';
  const bubble = showMessage('user', content);
  byId('memoryButton').disabled = true;
  try {
    const reply = await mika.send(content);
    if (partial) partial.textContent = reply;
    else showMessage('assistant', reply);
    refreshStatus();
    if (settings.voice) speak(reply);
  } catch (error) {
    partial?.remove();
    bubble.remove();
    input.value = content + (input.value ? '\n' + input.value : '');
    statusLine.textContent = describe(error);
  } finally {
    busy = false;
    partial = undefined;
    byId('memoryButton').disabled = false;
    byId('send').textContent = '发送';
    byId('settings').disabled = byId('clear').disabled = false;
    input.focus();
  }
}

byId('send').onclick = send;
input.onkeydown = event => {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  if (!busy) send();
};
mika.load().then(value => {
  settings = value.settings;
  for (const message of value.history) showMessage(message.role, message.content);
  refreshStatus();
  input.focus();
});

function speak(text) {
  const voice = speechSynthesis.getVoices().find(item => item.localService && /^zh/i.test(item.lang));
  if (!voice) {
    statusLine.textContent = '未找到本机中文语音';
    return;
  }
  speechSynthesis.cancel();
  const line = new SpeechSynthesisUtterance(text);
  line.voice = voice;
  line.onerror = () => { statusLine.textContent = '语音播放已中断'; };
  speechSynthesis.speak(line);
}

function renderFacts(facts) {
  byId('facts').replaceChildren();
  for (const fact of facts) {
    const label = document.createElement('small');
    label.textContent = fact.kind + ' · ' + new Date(fact.stamp).toLocaleDateString();
    const row = document.createElement('div');
    row.className = 'row';
    const field = document.createElement('textarea');
    field.maxLength = 220;
    field.value = fact.content;
    const save = document.createElement('button');
    save.textContent = '保存';
    save.onclick = () => updateFact(fact.id, field.value);
    const remove = document.createElement('button');
    remove.textContent = '删除';
    remove.onclick = () => updateFact(fact.id, null);
    row.append(field, save, remove);
    byId('facts').append(label, row);
  }
}

async function updateFact(id, content) {
  try {
    renderFacts(await mika.edit({ id, content }));
    if (!id) byId('newFact').value = '';
    byId('feedback').textContent = '已更新';
  } catch (error) {
    byId('feedback').textContent = describe(error);
  }
}

byId('memoryButton').onclick = async () => {
  const { facts, mood } = await mika.memory();
  byId('feedback').textContent = '';
  byId('mood').textContent = ['开心','好感','精力','好奇','害羞','烦躁']
    .map(key => key + ' ' + mood[key]).join('　');
  renderFacts(facts);
  byId('memory').showModal();
};
byId('closeMemory').onclick = () => byId('memory').close();
byId('add').onclick = () => updateFact(null, byId('newFact').value);
