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
                    const url = `https://factchecktools.googleapis.com/v1alpha1/claims:search?query=${encodeURIComponent(searchKeyword)}&languageCode=id&key=${apiKey}`;
                    const res = await axios.get(url, { timeout: 6000 });
                    
                    if (res.data && res.data.claims && res.data.claims.length > 0) {
                        const claims = res.data.claims.slice(0, 3).map(c => {
                            const review = c.claimReview[0];
                            return `- Klaim: ${c.text}\n  Fakta: ${review.textualRating} (Oleh: ${review.publisher.name})\n  Referensi: ${review.url}`;
                        }).join('\n\n');
                        factCheckData = `Hasil dari Google Fact Check API:\n${claims}`;
                    } else {
                        // Langkah 1.5: Fallback Pencarian Berita Bebas API (Web Scraper via Bing)
                        try {
                            const searchUrl = `https://www.bing.com/search?q=${encodeURIComponent(searchKeyword)}`;
                            const searchRes = await axios.get(searchUrl, { 
                                headers: { 
                                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36',
                                    'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'
                                },
                                timeout: 8000 
                            });
                            
                            const cheerio = require('cheerio');
                            const $ = cheerio.load(searchRes.data);
                            let news = [];
                            
                            $('.b_algo').each((i, el) => {
                                if (i < 3) { // Ambil 3 hasil teratas
                                    const title = $(el).find('h2 a').text().trim();
                                    const link = $(el).find('h2 a').attr('href') || 'Tanpa Link';
                                    
                                    // Berbagai kemungkinan lokasi snippet teks di Bing
                                    let snippet = $(el).find('.b_caption p').text().trim();
                                    if (!snippet) snippet = $(el).find('p').text().trim();
                                    if (!snippet) snippet = $(el).find('.b_algoSlug').text().trim();
                                    
                                    if (title && snippet) {
                                        news.push(`- Judul: ${title}\n  Tautan: ${link}\n  Kutipan: ${snippet}`);
                                    }
                                }
                            });
                            
                            if (news.length > 0) {
                                factCheckData = `Berikut adalah HASIL PENCARIAN WEB (Bing) mengenai klaim tersebut:\n${news.join('\n\n')}`;
                            } else {
                                console.warn("Pencarian Bing berhasil ditembus, tapi struktur HTML tidak menemukan hasil berita.");
                            }
                        } catch (scrapeErr) {
                            console.warn("Gagal melakukan pencarian web alternatif (Bing):", scrapeErr.message);
                        }
                    }
                }
            } catch (e) {
                const errorDetail = e.response && e.response.data ? JSON.stringify(e.response.data) : e.message;
                console.warn("API Google Fact Check error:", errorDetail);
            }

            // Langkah 2 & 3: Integrasi dengan LLM untuk NLP dan Scoring
            uniqueResults.push({
                kategori: 'CEK_FAKTA',
                judul_file: 'Sistem Deteksi Hoaks Berbasis AI',
                tanggal_kegiatan: null,
                content_text: `INSTRUKSI WAJIB UNTUK AI PENDETEKSI HOAKS:
Pengguna meminta verifikasi fakta untuk klaim: "${searchKeyword}".

${factCheckData ? factCheckData : 'Tidak ditemukan data langsung dari database Google Fact Check maupun Pencarian Web.'}

TUGAS ANDA SEBAGAI BOT:
Langkah 1 (Verifikasi Bukti): Baca dengan cermat data "HASIL PENCARIAN WEB" atau "Fact Check API" di atas. Jika terdapat judul/kutipan berita yang membenarkan atau membantah klaim tersebut, JADIKAN DATA TERSEBUT SEBAGAI PATOKAN UTAMA. Jelaskan kebenarannya secara objektif berdasarkan berita tersebut beserta link sumbernya.
Langkah 2 (Analisis NLP AI): Jika (dan HANYA JIKA) kedua data di atas benar-benar kosong atau tidak relevan, barulah gunakan kemampuan NLP murni Anda untuk menganalisis sentimen kalimat tersebut (apakah provokatif, tidak logis, dll).
Langkah 3 (Skor Akhir): Di akhir jawaban Anda, berikan Skor dan Kesimpulan wajib dengan format ini (buat tebal):
- **Status Fakta / Skor Kredibilitas:** [Misal: Fakta Valid dari Berita / 90% Hoaks / 10% Aman]
- **Catatan Analisis:** [Jelaskan singkat alasan Anda berdasarkan berita web yang ditemukan, ATAU berdasarkan gaya bahasa NLP jika tidak ada berita]`,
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
