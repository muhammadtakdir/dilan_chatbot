const Database = require('better-sqlite3');
const path = require('path');
const NodeCache = require('node-cache');

const dbPath = path.join(__dirname, '../../database/vector_index.db');
const db = new Database(dbPath);
const cache = new NodeCache({ stdTTL: 300 }); // Cache 5 menit

function getSetting(key) {
    const cached = cache.get(key);
    if (cached) return cached;

    const row = db.prepare('SELECT value FROM tb_settings WHERE key = ?').get(key);
    if (row) {
        cache.set(key, row.value);
        return row.value;
    }
    return null;
}

function updateSetting(key, value) {
    const stmt = db.prepare('INSERT OR REPLACE INTO tb_settings (key, value) VALUES (?, ?)');
    stmt.run(key, value);
    cache.set(key, value);
}

module.exports = { getSetting, updateSetting };
