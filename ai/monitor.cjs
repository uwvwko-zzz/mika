module.exports = function monitor(db, today) {
  db.exec(`CREATE TABLE IF NOT EXISTS activity(day TEXT,category TEXT,ms INTEGER,PRIMARY KEY(day,category));
    CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY, day TEXT, stamp INTEGER, task TEXT,
      model TEXT, duration INTEGER, status TEXT, tokens INTEGER);`);
  return {
    track(category, ms) {
      db.prepare('INSERT INTO activity VALUES(?,?,?) ON CONFLICT(day,category) DO UPDATE SET ms=ms+excluded.ms')
        .run(today(), category, ms);
    },
    activity: () => db.prepare('SELECT category,ms FROM activity WHERE day=? ORDER BY ms DESC').all(today()),
    record(task,model,started,status,tokens) {
      db.prepare('INSERT INTO requests(day,stamp,task,model,duration,status,tokens) VALUES(?,?,?,?,?,?,?)')
        .run(today(),started,task,model,Date.now()-started,status,Number.isInteger(tokens) ? tokens : null);
      db.exec('DELETE FROM requests WHERE id <= (SELECT max(id)-3000 FROM requests)');
    },
    stats() {
      return { daily:db.prepare("SELECT count(*) n, sum(status='成功') ok, avg(duration) latency, sum(tokens) tokens, count(tokens) measured FROM requests WHERE day=?").get(today()),
        rows:db.prepare('SELECT * FROM requests ORDER BY id DESC LIMIT 50').all() };
    },
    search(text) {
      return db.prepare("SELECT * FROM turns WHERE instr(lower(question),lower(?)) OR instr(lower(answer),lower(?)) ORDER BY id DESC LIMIT 80").all(text,text);
    },
  };
};
