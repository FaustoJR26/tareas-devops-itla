// SQLite access layer (better-sqlite3: synchronous, fast and file based).
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS tareas (
     id          INTEGER PRIMARY KEY AUTOINCREMENT,
     titulo      TEXT    NOT NULL,
     descripcion TEXT    NOT NULL DEFAULT '',
     completada  INTEGER NOT NULL DEFAULT 0 CHECK (completada IN (0, 1)),
     creada_en   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
     actualizada_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
   )`
];

function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    // dbPath comes from trusted configuration (DB_PATH), never from user input.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new Database(dbPath);
  // WAL improves concurrency between readers and the writer.
  if (dbPath !== ':memory:') db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  for (const sql of MIGRATIONS) db.exec(sql);
  return db;
}

function isHealthy(db) {
  try {
    return db.prepare('SELECT 1 AS ok').get().ok === 1;
  } catch {
    return false;
  }
}

module.exports = { openDatabase, isHealthy };
