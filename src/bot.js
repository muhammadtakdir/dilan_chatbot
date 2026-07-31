const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const { Boom } = require('@hapi/boom');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const os = require('os');
const { handleMessage } = require('./handlers/messageHandler');
const systemLogger = require('./utils/logger');

function startHeartbeat(sock) {
    setInterval(async () => {
        const now = new Date();
        // Kirim laporan setiap jam 08:00 pagi (waktu lokal Armbian)
        if (now.getHours() === 8 && now.getMinutes() === 0) {
            const adminNumbers = process.env.ADMIN_NUMBERS ? process.env.ADMIN_NUMBERS.split(',') : [];
            if (adminNumbers.length === 0) return;

            const totalMem = (os.totalmem() / 1024 / 1024 / 1024).toFixed(2);
            const freeMem = (os.freemem() / 1024 / 1024 / 1024).toFixed(2);
            const loadAvg = os.loadavg()[0].toFixed(2);
            const uptime = (os.uptime() / 3600).toFixed(1);

            let alertMsg = "";
            if (loadAvg > 2.0) alertMsg += "⚠️ CPU Load Armbian cukup tinggi.\n";
            if (os.freemem() < 200 * 1024 * 1024) alertMsg += "⚠️ Sisa RAM Armbian menipis (<200MB).\n";

            const message = `🤖 *Laporan Harian Server Bot*\n\n` +
                            `📈 *Status Hardware (Armbian):*\n` +
                            `- Uptime Server: ${uptime} Jam\n` +
                            `- RAM Tersisa: ${freeMem} GB / ${totalMem} GB\n` +
                            `- CPU Load (1m): ${loadAvg}\n\n` +
                            `${alertMsg}` +
                            `Sistem AI & RAG Bot WhatsApp siap melayani.`;

            for (const admin of adminNumbers) {
                try {
                    // Mendukung nomor WA biasa atau ID Komunitas (LID)
                    const jid = admin.includes('@') ? admin : (admin.length > 14 ? `${admin}@lid` : `${admin}@s.whatsapp.net`);
                    await sock.sendMessage(jid, { text: message });
                } catch (e) {
                    systemLogger.logError(`Gagal mengirim heartbeat ke ${admin}: ${e.message}`);
                }
            }
        }
    }, 60000); // Mengecek waktu setiap 1 menit
}

async function connectToWhatsApp() {
    const { state, saveCreds } = await useMultiFileAuthState('baileys_auth_info');
    const { version, isLatest } = await fetchLatestBaileysVersion();
    systemLogger.logInfo(`Menggunakan WA v${version.join('.')}, isLatest: ${isLatest}`);
    
    const sock = makeWASocket({
        version,
        auth: state,
        printQRInTerminal: false,
        logger: pino({ level: 'silent' }),
        browser: Browsers.macOS('Desktop'), // Mengubah ke macOS Desktop agar lebih stabil
        syncFullHistory: false // Matikan sync full history untuk hemat RAM
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;
        
        if (qr) {
            systemLogger.logInfo('Menunggu pemindaian QR Code...');
            systemLogger.setQR(qr);
            qrcode.generate(qr, { small: true });
        }

        if (connection === 'close') {
            const statusCode = (lastDisconnect?.error instanceof Boom)?.output?.statusCode;
            const errorMsg = String(lastDisconnect?.error).toLowerCase();
            
            // Anggap invalid jika logged out (401), forbidden (403), atau conflict session
            const isInvalidSession = statusCode === DisconnectReason.loggedOut || 
                                     statusCode === 401 || 
                                     statusCode === 403 || 
                                     errorMsg.includes('conflict');
            
            systemLogger.logError('Koneksi terputus: ' + lastDisconnect.error);
            
            if (isInvalidSession) {
                systemLogger.logInfo('Sesi telah invalid (Logout/Conflict). Menghapus folder kredensial agar bisa scan QR baru...');
                const fs = require('fs');
                const path = require('path');
                const authPath = path.join(__dirname, '../baileys_auth_info');
                try {
                    if (fs.existsSync(authPath)) {
                        fs.rmSync(authPath, { recursive: true, force: true });
                        systemLogger.logInfo('Folder kredensial berhasil dihapus.');
                    }
                } catch (err) {
                    systemLogger.logError('Gagal menghapus kredensial (file mungkin sedang dipakai): ' + err.message);
                }
                
                // Beri jeda 5 detik agar file/port benar-benar terlepas sebelum membuat QR baru
                setTimeout(() => {
                    connectToWhatsApp();
                }, 5000);
            } else {
                // Beri jeda 5 detik untuk error jaringan biasa agar tidak terjadi infinite loop / rate limit dari Meta
                setTimeout(() => {
                    connectToWhatsApp();
                }, 5000);
            }
        } else if (connection === 'open') {
            systemLogger.setQR(null); // Clear QR when ready
            systemLogger.logInfo('Bot WhatsApp sudah siap dan online!');
            
            if (!global.heartbeatStarted) {
                startHeartbeat(sock);
                global.heartbeatStarted = true;
                systemLogger.logInfo('Heartbeat monitoring server aktif (laporan jam 08:00 pagi).');
            }
        }
    });

    sock.ev.on('messages.upsert', async m => {
        if (m.type === 'notify') {
            for (const msg of m.messages) {
                // Jangan merespon pesan dari diri sendiri
                if (!msg.key.fromMe) {
                    await handleMessage(sock, msg);
                }
            }
        }
    });

    // Simpan client ke global agar bisa diakses dari server.js (API)
    global.waClient = sock;
}

connectToWhatsApp();

// Jalankan server API untuk Dashboard
require('./server');

