const fs = require('fs');
const pdf = require('pdf-parse');
const path = require('path');
const Database = require('better-sqlite3');
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { uploadToGoogleDrive } = require('./driveService');

const dbPath = path.join(__dirname, '../../database/vector_index.db');
const db = new Database(dbPath);

// Tambahkan kolom uploader jika belum ada
try {
    db.prepare('ALTER TABLE tb_documents ADD COLUMN uploader TEXT').run();
} catch (e) {
    // Abaikan jika sudah ada
}

function findSimilarTitle(kategori, newTitle) {
    if (!newTitle) return newTitle;
    try {
        const existing = db.prepare('SELECT DISTINCT judul_file FROM tb_documents WHERE kategori = ?').all(kategori);
        const newLower = newTitle.toLowerCase().trim();
        for (const row of existing) {
            const existLower = row.judul_file.toLowerCase().trim();
            // Jika mirip (salah satu mengandung yang lain)
            if (newLower.length > 5 && existLower.length > 5 && (newLower.includes(existLower) || existLower.includes(newLower))) {
                return row.judul_file; // Gabungkan ke data lama
            }
        }
    } catch (e) {
        console.error("Gagal cek duplikasi judul", e);
    }
    return newTitle;
}

async function parsePDF(filePath) {
    const dataBuffer = fs.readFileSync(filePath);
    try {
        const data = await pdf(dataBuffer);
        if (data.text.trim().length < 100) {
            console.log(`PDF teks kosong atau hasil scan (${data.text.trim().length} char). Menggunakan Gemini OCR...`);
            return await performOCR(dataBuffer);
        }
        return data.text;
    } catch (error) {
        console.warn('Ekstraksi PDF Standar Gagal, mencoba Gemini OCR...', error.message);
        return await performOCR(dataBuffer);
    }
}

/**
 * OCR Menggunakan Gemini Native PDF Support dengan sistem Retry yang lebih agresif.
 */
async function performOCR(dataBuffer) {
    // Daftar model untuk dicoba.
    const models = ["gemini-2.0-flash-lite", "gemini-2.0-flash"];
    let lastError = null;

    for (const modelName of models) {
        let attempts = 0;
        const maxAttempts = 2; // Coba 2 kali per model jika terkena Rate Limit

        while (attempts < maxAttempts) {
            try {
                console.log(`Mencoba OCR dengan model: ${modelName} (Percobaan ${attempts + 1})...`);
                const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
                const model = genAI.getGenerativeModel({ model: modelName });

                const result = await model.generateContent([
                    {
                        inlineData: {
                            data: dataBuffer.toString("base64"),
                            mimeType: "application/pdf"
                        }
                    },
                    "Tolong ekstrak seluruh teks dari dokumen PDF hasil scan ini dengan akurat. Ekstrak data mentah, angka, tabel, dan informasi penting lainnya. Jangan berikan kata pengantar."
                ]);

                const text = result.response.text();
                if (text && text.trim().length > 0) {
                    console.log(`OCR Berhasil menggunakan ${modelName}.`);
                    return text;
                }
            } catch (error) {
                lastError = error;
                console.warn(`Model ${modelName} gagal:`, error.message);
                
                if (error.message.includes("429")) {
                    // Jika Rate Limit, tunggu lebih lama (30 detik) karena PDF biasanya memakan banyak token
                    console.log("Terkena Rate Limit. Menunggu 30 detik sebelum mencoba lagi...");
                    await new Promise(resolve => setTimeout(resolve, 30000));
                    attempts++;
                    continue; // Coba lagi model yang sama
                }
                break; // Jika error lain (seperti 404), langsung ganti model
            }
            attempts++;
        }
    }

    console.error('Seluruh model Gemini gagal melakukan OCR setelah beberapa percobaan.');
    return "Gagal mengekstrak teks dari dokumen scan (Quota Exhausted).";
}

function chunkText(text, kategori) {
    if (!text || text.includes("Gagal mengekstrak teks")) return [];
    
    // Dokumen kecil (seperti Undangan) tidak perlu dipotong
    if (kategori === 'KEGIATAN') {
        return [text];
    }
    
    // Dokumen besar (Kebijakan, Potensi, Data Lainnya) dipotong agar AI bisa fokus
    const chunks = [];
    const chunkSize = 1500; // Ukuran sedikit lebih besar untuk analisis lebih baik
    const overlap = 200;
    
    let start = 0;
    while (start < text.length) {
        let end = start + chunkSize;
        chunks.push(text.substring(start, end));
        start = end - overlap;
    }
    
    return chunks;
}

async function ingestDocument(filePath, kategori, judulFile, tanggalKegiatan = null, uploader = 'Dashboard') {
    try {
        const finalJudul = findSimilarTitle(kategori, judulFile);
        if (finalJudul !== judulFile) {
            console.log(`Menggabungkan data: "${judulFile}" ke dalam "${finalJudul}" [${kategori}]`);
        } else {
            console.log(`Memproses: ${finalJudul} [${kategori}]`);
        }
        
        const text = await parsePDF(filePath);
        
        if (!text || text.trim().length === 0 || text.includes("Gagal mengekstrak teks")) {
            console.error('Teks kosong atau gagal OCR, dokumen tidak disimpan.');
            return finalJudul;
        }
        
        // Prioritas Pertama: Coba Upload ke Google Drive
        let fileUrl = await uploadToGoogleDrive(filePath);
        let usedDrive = false;

        if (fileUrl) {
            usedDrive = true;
        } else {
            // Prioritas Kedua (Fallback): Jika GDrive belum di-setup, gunakan file server lokal Armbian
            const publicUrl = process.env.PUBLIC_URL || `http://${require('os').networkInterfaces()['eth0']?.[0]?.address || 'localhost'}:3001`;
            if (filePath && filePath.includes('documents')) {
                const relativePath = filePath.split(/[/\\]documents[/\\]/)[1];
                if (relativePath) {
                    const parts = relativePath.replace(/\\/g, '/').split('/');
                    const encodedParts = parts.map(p => encodeURIComponent(p));
                    fileUrl = `${publicUrl}/files/${encodedParts.join('/')}`;
                }
            }
        }

        const chunks = chunkText(text, kategori);
        const insert = db.prepare('INSERT INTO tb_documents (kategori, judul_file, tanggal_kegiatan, content_text, uploader) VALUES (?, ?, ?, ?, ?)');
        
        const transaction = db.transaction((docChunks) => {
            for (const chunk of docChunks) {
                if (chunk && chunk.trim().length > 0) {
                    // Sisipkan link tautan di bagian akhir teks chunk agar AI membacanya
                    const finalChunkText = fileUrl ? `${chunk}\n\n[Tautan Referensi: ${fileUrl}]` : chunk;
                    insert.run(kategori, finalJudul, tanggalKegiatan, finalChunkText, uploader);
                }
            }
        });
        
        transaction(chunks);
        console.log(`Berhasil mengimpor ${chunks.length} chunks dari ${finalJudul} beserta link tautan.`);
        
        // Auto-Cleanup: HAPUS file fisik LOKAL jika sukses pindah ke Google Drive!
        // Jika gagal/tidak di-setup (fallback), biarkan file-nya ada agar server lokal bisa menyajikannya.
        if (usedDrive) {
            try {
                if (fs.existsSync(filePath)) {
                    fs.unlinkSync(filePath);
                    console.log(`🧹 Storage Armbian Hemat! File sementara dihapus: ${filePath}`);
                }
            } catch (delErr) {
                console.error(`Gagal menghapus file sementara: ${filePath}`, delErr.message);
            }
        }
        
        return finalJudul;
    } catch (error) {
        console.error("Gagal saat ingesti dokumen:", error.message);
        throw error;
    }
}

async function ingestText(content, kategori, judulFile, tanggalKegiatan = null, uploader = 'Dashboard') {
    try {
        const finalJudul = findSimilarTitle(kategori, judulFile);
        if (finalJudul !== judulFile) {
            console.log(`Menggabungkan teks: "${judulFile}" ke dalam "${finalJudul}" [${kategori}]`);
        } else {
            console.log(`Memproses Teks Manual: ${finalJudul} [${kategori}]`);
        }
        
        const chunks = chunkText(content, kategori);
        const insert = db.prepare('INSERT INTO tb_documents (kategori, judul_file, tanggal_kegiatan, content_text, uploader) VALUES (?, ?, ?, ?, ?)');
        
        const transaction = db.transaction((docChunks) => {
            for (const chunk of docChunks) {
                if (chunk && chunk.trim().length > 0) {
                    insert.run(kategori, finalJudul, tanggalKegiatan, chunk, uploader);
                }
            }
        });
        
        transaction(chunks);
        console.log(`Berhasil mengimpor ${chunks.length} chunks teks manual dari ${finalJudul}`);
        return finalJudul;
    } catch (error) {
        console.error("Gagal saat ingesti teks:", error.message);
        throw error;
    }
}

async function ingestUrl(url, kategori, judulFile, tanggalKegiatan = null, uploader = 'Dashboard') {
    const axios = require('axios');
    const cheerio = require('cheerio');

    try {
        const finalJudul = findSimilarTitle(kategori, judulFile);
        console.log(`Memproses URL: ${url} [Kategori: ${kategori}] ke judul ${finalJudul}`);
        
        const response = await axios.get(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36' }
        });
        
        const $ = cheerio.load(response.data);
        
        // Hapus elemen yang tidak perlu
        $('script, style, nav, footer, header').remove();
        
        const content = $('body').text().replace(/\s+/g, ' ').trim();
        
        if (!content) throw new Error("Gagal mengambil teks dari halaman web.");

        const chunks = chunkText(content, kategori);
        const insert = db.prepare('INSERT INTO tb_documents (kategori, judul_file, tanggal_kegiatan, content_text, uploader) VALUES (?, ?, ?, ?, ?)');
        
        const transaction = db.transaction((docChunks) => {
            for (const chunk of docChunks) {
                if (chunk && chunk.trim().length > 0) {
                    insert.run(kategori, finalJudul, tanggalKegiatan, chunk, uploader);
                }
            }
        });
        
        transaction(chunks);
        console.log(`Berhasil mengimpor ${chunks.length} chunks dari URL: ${finalJudul}`);
        return finalJudul;
    } catch (error) {
        console.error("Gagal saat ingesti URL:", error.message);
        throw error;
    }
}

module.exports = { ingestDocument, ingestText, ingestUrl };
