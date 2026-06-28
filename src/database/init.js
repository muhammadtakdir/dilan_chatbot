const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dbPath = path.join(__dirname, '../../database/vector_index.db');
const dbDir = path.dirname(dbPath);

if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
}

const db = new Database(dbPath);

db.exec(`
  CREATE TABLE IF NOT EXISTS tb_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kategori TEXT CHECK( kategori IN ('KEBIJAKAN', 'KEGIATAN', 'POTENSI', 'LAINNYA') ) NOT NULL,
    judul_file TEXT NOT NULL,
    tanggal_kegiatan TEXT,
    content_text TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tb_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE VIRTUAL TABLE IF NOT EXISTS tb_documents_fts USING fts5(
    judul_file, 
    content_text, 
    content='tb_documents', 
    content_rowid='id'
  );

  CREATE TRIGGER IF NOT EXISTS tb_documents_ai AFTER INSERT ON tb_documents BEGIN
    INSERT INTO tb_documents_fts(rowid, judul_file, content_text) 
    VALUES (new.id, new.judul_file, new.content_text);
  END;

  CREATE TRIGGER IF NOT EXISTS tb_documents_ad AFTER DELETE ON tb_documents BEGIN
    INSERT INTO tb_documents_fts(tb_documents_fts, rowid, judul_file, content_text) 
    VALUES('delete', old.id, old.judul_file, old.content_text);
  END;

  CREATE TRIGGER IF NOT EXISTS tb_documents_au AFTER UPDATE ON tb_documents BEGIN
    INSERT INTO tb_documents_fts(tb_documents_fts, rowid, judul_file, content_text) 
    VALUES('delete', old.id, old.judul_file, old.content_text);
    INSERT INTO tb_documents_fts(rowid, judul_file, content_text) 
    VALUES (new.id, new.judul_file, new.content_text);
  END;

  -- Rebuild the index to sync existing data
  INSERT INTO tb_documents_fts(tb_documents_fts) VALUES('rebuild');

  INSERT OR IGNORE INTO tb_settings (key, value) VALUES ('system_prompt', 'Anda adalah Asisten Digital cerdas yang membantu pengguna terkait data kebijakan dan kegiatan.\nWAKTU SAAT INI: {waktu_sekarang}.\n\nBerdasarkan data dokumen berikut:\n[START DATA]\n{konteks}\n[END DATA]\n\nJawab pertanyaan ini: "{pertanyaan}".\nAturan: \n1. Jawab hanya berdasarkan data di atas.\n2. Gunakan bahasa Indonesia yang ramah.\n3. Jika tidak ada di data, balas: "Maaf, data tidak ditemukan."');
`);

console.log('Database initialized successfully at:', dbPath);
db.close();
