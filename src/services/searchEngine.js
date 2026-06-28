const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.join(__dirname, '../../database/vector_index.db');
const db = new Database(dbPath);

function searchDocuments(query) {
    const cleanQuery = query.replace(/[^a-zA-Z0-9\s]/g, ' ').trim();
    if (!cleanQuery) return [];

    const keywords = cleanQuery.split(/\s+/).filter(w => w.length > 2);
    if (keywords.length === 0) return [];
    
    // Gabungkan dengan operator OR untuk pencarian luas
    const matchQuery = keywords.map(w => `"${w}"*`).join(' OR ');

    try {
        const stmt = db.prepare(`
            SELECT d.id, d.kategori, d.judul_file, d.tanggal_kegiatan, d.content_text, 
                   bm25(tb_documents_fts) as raw_score
            FROM tb_documents_fts fts
            JOIN tb_documents d ON fts.rowid = d.id
            WHERE tb_documents_fts MATCH ?
            ORDER BY raw_score ASC
            LIMIT 15
        `);

        const results = stmt.all(matchQuery);

        const uniqueResults = [];
        const seenTitles = new Set();
        
        for (const [index, r] of results.entries()) {
            const identifier = `${r.judul_file}-${r.content_text.substring(0, 20)}`;
            if (!seenTitles.has(identifier)) {
                uniqueResults.push({
                    kategori: r.kategori,
                    judul_file: r.judul_file,
                    tanggal_kegiatan: r.tanggal_kegiatan,
                    content_text: r.content_text,
                    score: index * 0.1 // Skor simulasi agar kompatibel dengan handler (<0.4 = relevan)
                });
                seenTitles.add(identifier);
            }
            if (uniqueResults.length >= 7) break;
        }
        
        return uniqueResults;
    } catch (e) {
        // Fallback jika tabel FTS belum disinkronisasi
        console.warn("FTS5 Error (mungkin database perlu di-init ulang):", e.message);
        return [];
    }
}

module.exports = { searchDocuments };
