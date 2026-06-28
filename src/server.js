const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
require('dotenv').config();

const { ingestDocument, ingestText, ingestUrl } = require('./services/documentParser');
const { getSetting, updateSetting } = require('./services/settingsService');
const { deleteFromGoogleDrive } = require('./services/driveService');
const systemLogger = require('./utils/logger');

const cors = require('cors');

const app = express();
const port = process.env.PORT || 3001;

// Database Connection for API
const dbPath = path.join(__dirname, '../database/vector_index.db');
const db = new Database(dbPath);

// Middleware
app.use(cors());
app.use(express.json());

// Setup Multer untuk Upload
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        let kategoriDir = 'lainnya';
        if (req.body.kategori === 'KEBIJAKAN') kategoriDir = 'kebijakan';
        else if (req.body.kategori === 'KEGIATAN') kategoriDir = 'kegiatan';
        else if (req.body.kategori === 'POTENSI') kategoriDir = 'potensi';
        
        const dir = path.join(__dirname, '../documents', kategoriDir);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
    },
    filename: function (req, file, cb) {
        cb(null, Date.now() + '-' + file.originalname);
    }
});

const upload = multer({ storage: storage });

const authenticate = (req, res, next) => {
    const password = req.headers['authorization'];
    if (password === process.env.ADMIN_PASSWORD) {
        next();
    } else {
        res.status(401).json({ error: 'Unauthorized' });
    }
};

app.post('/api/login', (req, res) => {
    const { password } = req.body;
    if (password === process.env.ADMIN_PASSWORD) {
        res.json({ success: true, token: process.env.ADMIN_PASSWORD });
    } else {
        res.status(401).json({ error: 'Invalid password' });
    }
});

app.get('/api/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    // Send initial data
    res.write(`data: ${JSON.stringify({ type: 'init', history: systemLogger.getHistory(), qr: systemLogger.getQR() })}\n\n`);

    const logListener = (logEntry) => {
        res.write(`data: ${JSON.stringify({ type: 'log', logEntry })}\n\n`);
    };

    const qrListener = (qrString) => {
        res.write(`data: ${JSON.stringify({ type: 'qr', qrString })}\n\n`);
    };

    systemLogger.on('log', logListener);
    systemLogger.on('qr', qrListener);

    req.on('close', () => {
        systemLogger.off('log', logListener);
        systemLogger.off('qr', qrListener);
    });
});

// Mengekspos folder dokumen secara publik agar AI bisa merujuknya sebagai Link Tautan
app.use('/files', express.static(path.join(__dirname, '../documents')));

// API Endpoints
app.get('/api/status', authenticate, (req, res) => {
    const status = global.waClient ? 'Connected' : 'Offline';
    res.json({ status, uptime: process.uptime() });
});

app.get('/api/settings/prompt', authenticate, (req, res) => {
    const prompt = getSetting('system_prompt');
    res.json({ prompt });
});

app.post('/api/settings/prompt', authenticate, (req, res) => {
    const { prompt } = req.body;
    if (!prompt) return res.status(400).json({ error: 'Prompt tidak boleh kosong' });
    updateSetting('system_prompt', prompt);
    res.json({ message: 'System Prompt berhasil diperbarui.' });
});

// API Disconnect Bot
app.post('/api/disconnect', authenticate, async (req, res) => {
    try {
        if (global.waClient) {
            try {
                // Mencoba mengirim sinyal logout resmi ke WhatsApp
                await global.waClient.logout();
            } catch (logoutErr) {
                console.warn('Socket WA sudah terputus. Menghapus sesi paksa...');
                // Jika koneksi sudah terputus, kita hapus folder secara manual
                const fs = require('fs');
                const path = require('path');
                const authPath = path.join(__dirname, '../baileys_auth_info');
                if (fs.existsSync(authPath)) {
                    fs.rmSync(authPath, { recursive: true, force: true });
                }
                
                // Matikan proses secara sengaja agar PM2 me-restart dan memunculkan QR baru dari awal
                setTimeout(() => {
                    process.exit(0);
                }, 1000);
            }
            res.json({ message: 'Sesi dihapus! Bot sedang di-restart untuk memunculkan QR Code baru...' });
        } else {
            res.status(400).json({ error: 'Client WhatsApp belum berjalan.' });
        }
    } catch (error) {
        console.error('Logout error:', error);
        res.status(500).json({ error: 'Terjadi kesalahan saat memutus koneksi.' });
    }
});

app.post('/api/upload', authenticate, upload.single('document'), async (req, res) => {
    const { kategori, judul, tanggal } = req.body;
    const file = req.file;

    if (!file) {
        return res.status(400).json({ error: 'Tidak ada file yang diunggah' });
    }

    try {
        await ingestDocument(file.path, kategori, judul, tanggal);
        res.json({ message: 'Dokumen berhasil diunggah dan diproses.' });
    } catch (error) {
        console.error('Upload error:', error);
        res.status(500).json({ error: 'Gagal memproses dokumen' });
    }
});

app.post('/api/ingest-text', authenticate, async (req, res) => {
    const { kategori, judul, tanggal, content } = req.body;

    if (!content || !judul) {
        return res.status(400).json({ error: 'Judul dan Konten wajib diisi' });
    }

    try {
        await ingestText(content, kategori, judul, tanggal);
        res.json({ message: 'Data teks berhasil disimpan dan diindeks.' });
    } catch (error) {
        console.error('Ingest text error:', error);
        res.status(500).json({ error: 'Gagal memproses data teks' });
    }
});

app.post('/api/ingest-url', authenticate, async (req, res) => {
    const { kategori, judul, tanggal, url } = req.body;

    if (!url || !judul) {
        return res.status(400).json({ error: 'Judul dan URL wajib diisi' });
    }

    try {
        await ingestUrl(url, kategori, judul, tanggal);
        res.json({ message: 'Data dari URL berhasil diambil dan diindeks.' });
    } catch (error) {
        console.error('Ingest URL error:', error);
        res.status(500).json({ error: 'Gagal mengambil data dari URL: ' + error.message });
    }
});

app.get('/api/documents', authenticate, (req, res) => {
    try {
        const docs = db.prepare('SELECT DISTINCT judul_file, kategori, tanggal_kegiatan, uploader FROM tb_documents ORDER BY id DESC').all();
        res.json(docs);
    } catch (error) {
        console.error('Fetch documents error:', error);
        res.status(500).json({ error: 'Gagal mengambil daftar dokumen' });
    }
});

app.delete('/api/documents', authenticate, async (req, res) => {
    const { judul } = req.body;
    if (!judul) return res.status(400).json({ error: 'Judul wajib diisi' });

    try {
        // Cari tautan file (GDrive atau Lokal) sebelum menghapus dari database
        const doc = db.prepare('SELECT content_text FROM tb_documents WHERE judul_file = ? LIMIT 1').get(judul);
        if (doc && doc.content_text) {
            // Cek apakah ada link Google Drive
            const gdriveMatch = doc.content_text.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
            if (gdriveMatch && gdriveMatch[1]) {
                const fileId = gdriveMatch[1];
                await deleteFromGoogleDrive(fileId);
            } else {
                // Cek apakah ada link Fallback Lokal Server
                const localMatch = doc.content_text.match(/\/files\/(.+?)(?=\]|$)/i);
                if (localMatch && localMatch[1]) {
                    const decodedFilename = decodeURIComponent(localMatch[1]);
                    const localPath = path.join(__dirname, '../documents', decodedFilename);
                    if (fs.existsSync(localPath)) {
                        fs.unlinkSync(localPath);
                        console.log(`🧹 Storage Lokal Hemat! File terhapus: ${localPath}`);
                    }
                }
            }
        }

        db.prepare('DELETE FROM tb_documents WHERE judul_file = ?').run(judul);
        res.json({ message: `Dokumen "${judul}" berhasil dihapus beserta file pendukungnya.` });
    } catch (error) {
        console.error('Delete document error:', error);
        res.status(500).json({ error: 'Gagal menghapus dokumen' });
    }
});

app.listen(port, () => {
    console.log(`Server API Dashboard berjalan di http://localhost:${port}`);
});
