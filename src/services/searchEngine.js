const Database = require('better-sqlite3');
const path = require('path');
const axios = require('axios');

const dbPath = path.join(__dirname, '../../database/vector_index.db');
const db = new Database(dbPath);

async function searchDocuments(query) {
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
        
        // 2. Integrasi Eksternal: CekFakta.com (Anti-Hoaks)
        const lowerQuery = query.toLowerCase();
        const isHoaxCheck = lowerQuery.includes('hoaks') || lowerQuery.includes('hoax') || lowerQuery.includes('cek fakta') || lowerQuery.includes('benar atau salah');
        
        if (isHoaxCheck) {
            const searchKeyword = cleanQuery.replace(/hoaks|hoax|cek fakta|benar atau salah/gi, '').trim();
            let factCheckData = "";
            
            try {
                // Langkah 1: Cek API Google Fact Check
                const apiKey = process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || process.env.AI_2_KEY;
                if (apiKey && searchKeyword.length > 3) {
                    const url = `https://factchecktools.googleapis.com/v1alpha1/claims:search?query=${encodeURIComponent(searchKeyword)}&key=${apiKey}`;
                    const res = await axios.get(url, { timeout: 6000 });
                    
                    if (res.data && res.data.claims && res.data.claims.length > 0) {
                        const claims = res.data.claims.slice(0, 3).map(c => {
                            const review = c.claimReview[0];
                            return `- Klaim: ${c.text}\n  Fakta: ${review.textualRating} (Oleh: ${review.publisher.name})\n  Referensi: ${review.url}`;
                        }).join('\n\n');
                        factCheckData = `Hasil dari Google Fact Check API:\n${claims}`;
                    }
                }
            } catch (e) {
                console.warn("API Google Fact Check tidak membalas / ditolak (belum di-enable):", e.message);
            }

            // Langkah 2 & 3: Integrasi dengan LLM untuk NLP dan Scoring
            uniqueResults.push({
                kategori: 'CEK_FAKTA',
                judul_file: 'Sistem Deteksi Hoaks Berbasis AI',
                tanggal_kegiatan: null,
                content_text: `INSTRUKSI WAJIB UNTUK AI PENDETEKSI HOAKS:
Pengguna meminta pengecekan fakta/hoaks untuk kalimat: "${searchKeyword}".

${factCheckData ? factCheckData : 'Tidak ditemukan data langsung dari database Google Fact Check.'}

TUGAS ANDA SEBAGAI BOT:
Langkah 1: Jika ada data dari "Google Fact Check API" di atas, sampaikan fakta tersebut beserta sumbernya.
Langkah 2: Jika data API kosong, gunakan kemampuan AI NLP Anda untuk menganalisis klaim "${searchKeyword}". Evaluasi secara logis: apakah mengandung gaya bahasa provokatif, sensasional, memicu ketakutan, atau tidak rasional?
Langkah 3: Di akhir jawaban Anda, berikan Skor dan Peringatan wajib dengan format ini (buat tebal):
- **Skor Kredibilitas:** [Tentukan skor dari 0% - 100%, misal 80% Kemungkinan Aman / 10% Sangat Mencurigakan]
- **Peringatan AI:** [Berikan peringatan bahasa NLP Anda, misal: Gaya Bahasa Terdeteksi Sensasional / Klaim Bersifat Opini Provokatif / Aman dari Narasi Hoaks]`,
                score: 0.1
            });
            
            // Berhenti di sini, tidak perlu cari ke KB Sinjai jika ini adalah permintaan cek fakta
            return uniqueResults;
        }

        // 3. Integrasi Eksternal: Knowledge Base Sinjaikab
        try {
            const kbUrl = process.env.KB_SINJAI_URL || 'https://kb.sinjaikab.go.id/dilan';
            
            // Logika Ekstraksi Kata Utama (Main Words) dengan Stop Words Filter
            const stopWords = /\b(bagaimana|cara|membuat|mengurus|mendapatkan|apa|itu|siapa|kapan|dimana|tolong|berikan|jelaskan|info|informasi|tentang|dari|ke|di|pada|untuk|buat|akun|daftar)\b/gi;
            let searchKeyword = cleanQuery.replace(stopWords, '').replace(/\s+/g, ' ').trim();
            
            if (!searchKeyword || searchKeyword.length < 3) {
                // Fallback: Ambil 2 kata terakhir jika hasil filter kosong
                searchKeyword = cleanQuery.split(/\s+/).slice(-2).join(' ');
            }
            
            const kbSearchUrl = `${kbUrl}/pencarian?cari=${encodeURIComponent(searchKeyword)}`;
            
            // Kita coba fetch isinya untuk diberikan ke AI
            const res = await axios.get(kbSearchUrl, { timeout: 5000 });
            if (res.data) {
                // Parsing HTML dengan membersihkan tag script, style, lalu tag HTML lainnya
                let plainText = res.data
                    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
                    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
                    .replace(/<[^>]+>/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim();
                
                // Coba cari indeks kata kunci untuk mengambil snippet yang relevan
                const matchIndex = plainText.toLowerCase().indexOf(searchKeyword.toLowerCase().split(' ')[0]);
                let snippet = plainText;
                
                if (matchIndex > 100) {
                    snippet = plainText.substring(matchIndex - 100, matchIndex + 1500);
                } else {
                    // Lewati 300 karakter pertama karena biasanya berisi menu navigasi (Header Web)
                    snippet = plainText.substring(300, 1800);
                }
                
                uniqueResults.push({
                    kategori: 'KB_SINJAI',
                    judul_file: 'Knowledge Base Portal Sinjai',
                    tanggal_kegiatan: null,
                    content_text: `Hasil pencarian dari portal Knowledge Base Sinjaikab untuk "${searchKeyword}": \n"${snippet}..."\n\nJika pengguna bertanya hal umum, WAJIB sarankan mereka membaca selengkapnya di [Tautan Referensi: ${kbSearchUrl}]`,
                    score: 0.2
                });
            }
        } catch (e) {
            console.warn("Gagal menghubungi KB Sinjaikab:", e.message);
        }

        return uniqueResults;
    } catch (e) {
        // Fallback jika tabel FTS belum disinkronisasi
        console.warn("FTS5 Error (mungkin database perlu di-init ulang):", e.message);
        return [];
    }
}

module.exports = { searchDocuments };
