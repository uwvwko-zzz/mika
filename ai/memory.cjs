const { DatabaseSync } = require('node:sqlite');

// Local character n-grams work offline even when no embedding model is installed.
function vector(text) {
  const chars = Array.from(text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));
  const counts = new Map();
  for (let i = 0; i < chars.length; i++) {
    for (const token of [chars[i], chars.slice(i, i + 2).join('')]) {
      counts.set(token, (counts.get(token) || 0) + token.length);
    }
  }
  const norm = Math.hypot(...counts.values()) || 1;
  for (const [key, value] of counts) counts.set(key, value / norm);
  return counts;
}

function extract(text) {
  const facts = [];
  for (const line of text.split(/[。！!?？\n]/)) {
    const value = line.trim().slice(0, 220);
    if (!value || /密码|密钥|验证码|token|api.?key|不要记|别记/i.test(value)) continue;
    if (/^(?:以后)?(?:请)?(?:我叫|叫我|称呼我)/.test(value)) facts.push(['称呼', value]);
    else if (/^我(?:最|很|不|比较)?(?:喜欢|讨厌|偏爱|爱吃)/.test(value)) facts.push(['偏好', value]);
    else if (/^我(?:是|住在|正在学|的专业|的生日)/.test(value)) facts.push(['档案', value]);
    else if (/^(?:请记住|记住|我今天|今天我|我明天|明天我|我下周|下周我|我完成了)/.test(value)) facts.push(['事件', value]);
  }
  return facts.slice(0, 5);
}

module.exports = function memory(file) {
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE IF NOT EXISTS turns(id INTEGER PRIMARY KEY, question TEXT, answer TEXT);
    CREATE TABLE IF NOT EXISTS facts(id INTEGER PRIMARY KEY, kind TEXT, content TEXT UNIQUE, stamp INTEGER);
    CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY, data TEXT);`);
  if (!db.prepare('PRAGMA table_info(turns)').all().some(column => column.name === 'day')) {
    db.exec('ALTER TABLE turns ADD COLUMN day TEXT');
  }
  const journal = require('./journal.cjs')(db);
  const monitor = require('./monitor.cjs')(db,journal.today);
  const list = () => db.prepare('SELECT * FROM facts ORDER BY stamp DESC,id DESC').all();
  function history(limit) {
    return db.prepare('SELECT * FROM turns ORDER BY id DESC LIMIT ?').all(limit).reverse()
      .flatMap(row => row.question === null ? [{role:'assistant',content:row.answer}]
        : [{role:'user',content:row.question}, {role:'assistant',content:row.answer}]);
  }
  function recall(text) {
    const query = vector(text.slice(0, 500));
    return list().map(row => {
      let score = 0;
      for (const [token, weight] of vector(row.content)) score += weight * (query.get(token) || 0);
      if (row.kind === '称呼') score += 2;
      return { ...row, score };
    }).sort((a,b) => b.score - a.score).slice(0, 6)
      .map(row => [new Date(row.stamp).toLocaleDateString('zh-CN'), row.kind, row.content]);
  }
  function saveState(state) {
    db.prepare('INSERT OR REPLACE INTO state VALUES(1,?)').run(JSON.stringify(state));
  }
  function summaryDue() {
    return db.prepare('SELECT count(question) AS n FROM turns').get().n % 10 === 9;
  }
  function commit(question, answer, state, schedule, notes = {}) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('INSERT INTO turns(question,answer,day) VALUES(?,?,?)').run(question, answer, journal.today());
      journal.add(question === null ? 'greetings' : 'chats', 1);
      if (question === null) {
        saveSchedule(schedule);
        db.exec('COMMIT');
        return;
      }
      const facts = extract(question);
      const privateText = /密码|密钥|验证码|token|api.?key|不要记|别记|不想被记|不要保存/i;
      if (privateText.test(question)) facts.length = 0;
      else if (Array.isArray(notes.facts)) {
        for (const item of notes.facts.slice(0,3)) {
          if (!['偏好','档案','事件','约定'].includes(item?.kind)) continue;
          const quote = typeof item.quote === 'string' ? item.quote.trim() : '';
          if (quote.length < 3 || quote.length > 220 || !question.includes(quote)) continue;
          if (!facts.some(([,text]) => text.includes(quote) || quote.includes(text))) facts.push([item.kind,quote]);
        }
      }
      if (typeof notes.summary === 'string' && notes.summary.trim() &&
          !privateText.test(notes.summary) && !history(10).some(m => privateText.test(m.content))) {
        facts.push(['对话摘要', notes.summary.trim().slice(0,220)]);
      }
      for (const [kind, content] of facts) {
        if (kind === '称呼') db.prepare('DELETE FROM facts WHERE kind=?').run(kind);
        db.prepare('INSERT OR IGNORE INTO facts(kind,content,stamp) VALUES(?,?,?)').run(kind,content,Date.now());
      }
      saveState(state);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function edit({id, content}) {
    if (content === null) db.prepare('DELETE FROM facts WHERE id=?').run(id);
    else {
      const value = content.trim();
      if (!value || value.length > 220) throw Error('记忆需要 1～220 个字');
      if (id) db.prepare('UPDATE facts SET content=?,stamp=? WHERE id=?').run(value,Date.now(),id);
      else db.prepare('INSERT INTO facts(kind,content,stamp) VALUES(?,?,?)').run('手动',value,Date.now());
    }
    return list();
  }
  function saveSchedule(value) {
    db.prepare('INSERT OR REPLACE INTO state VALUES(2,?)').run(JSON.stringify(value));
  }
  return { list, history, recall, commit, edit, saveState, saveSchedule, summaryDue, journal, monitor,
    backup: target => db.prepare('VACUUM INTO ?').run(target),
    persona: () => JSON.parse(db.prepare('SELECT data FROM state WHERE id=3').get()?.data || 'null'),
    savePersona: value => db.prepare('INSERT OR REPLACE INTO state VALUES(3,?)').run(JSON.stringify(value)),
    schedule: () => JSON.parse(db.prepare('SELECT data FROM state WHERE id=2').get()?.data || '{}'),
    loadState: () => JSON.parse(db.prepare('SELECT data FROM state WHERE id=1').get()?.data || '{}'),
    clear: () => { db.exec('DELETE FROM turns'); },
    close: () => db.close() };
};
