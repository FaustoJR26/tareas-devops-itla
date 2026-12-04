// Builds an app backed by a REAL SQLite file in a temp folder (integration with the DB).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Writable } = require('stream');
const { openDatabase } = require('../../src/db');
const { createApp } = require('../../src/app');
const { createMetrics } = require('../../src/metrics');
const { createLogger } = require('../../src/logger');

function buildTestApp(opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tareas-it-'));
  const dbPath = path.join(dir, 'test.db');
  const db = openDatabase(dbPath);
  const logs = [];
  const destination = new Writable({ write(c, _e, cb) { logs.push(JSON.parse(c.toString())); cb(); } });
  const app = createApp({
    db,
    metrics: createMetrics({ collectDefault: false }),
    logger: createLogger({ level: 'info', appVersion: 'test', destination }),
    appVersion: 'test',
    ...opts
  });
  const cleanup = () => {
    if (db.open) db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  };
  return { app, db, dbPath, logs, cleanup };
}

module.exports = { buildTestApp };
