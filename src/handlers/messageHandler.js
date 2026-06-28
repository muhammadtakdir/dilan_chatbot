const { searchDocuments } = require('../services/searchEngine');
const { generateResponse } = require('../services/aiService');
const systemLogger = require('../utils/logger');

// Simpan cooldown di memori
const cooldowns = new Map();

async function handleMessage(sock, msg) {
    // 1. Filter Pesan
    const sender = msg.key.remoteJid;
    if (!sender) return;

    // Abaikan jika pesan dari status atau broadcast
    if (sender === 'status@broadcast') return;

    const messageContent = msg.message?.conversation || 
                           msg.message?.extendedTextMessage?.text || 
                           msg.message?.imageMessage?.caption || 
                           msg.message?.documentMessage?.caption ||
                           msg.message?.documentWithCaptionMessage?.message?.documentMessage?.caption ||
                           "";
                           
    if (!messageContent) return;

    const lowerBody = messageContent.toLowerCase();

    // --- ADMIN COMMANDS ---
    // Format ADMIN_NUMBERS di .env: 628123456789:Andi,628987654321:Budi
    const adminNumbersStr = process.env.ADMIN_NUMBERS || '';
    const adminList = adminNumbersStr.split(',').map(s => s.trim()).filter(s => s.length > 0);
    const adminMap = new Map();
    adminList.forEach(entry => {
        const parts = entry.split(':');
        // Bersihkan dari embel-embel @ jika pengguna menyalin mentah-mentah dari log
        const cleanAdminNum = parts[0].split('@')[0];
        adminMap.set(cleanAdminNum, parts[1] || 'Admin');
    });
    
    const adminNumbers = Array.from(adminMap.keys());
    
    // PERBAIKAN: Gunakan msg.key.participant agar bisa membaca nomor asli pengirim meskipun di dalam Grup!
    const realSender = msg.key.participant || msg.key.remoteJid;
    const senderNumber = realSender.split('@')[0];
    const isAdmin = adminMap.has(senderNumber);
    const adminName = adminMap.get(senderNumber);

    if (lowerBody.startsWith('#tambah ') || lowerBody.startsWith('#tambah-teks ')) {
        if (!isAdmin) {
            return await sock.sendMessage(sender, { text: `⛔ Maaf, Anda tidak memiliki akses untuk menambahkan data. Nomor Anda (${senderNumber}) tidak terdaftar sebagai Admin.` }, { quoted: msg });
        }
        
        if (lowerBody.startsWith('#tambah ')) {
            const { downloadMediaMessage } = require('@whiskeysockets/baileys');
        const { ingestDocument } = require('../services/documentParser');
        const path = require('path');
        const fs = require('fs');

        const parts = messageContent.split(' ');
        const kategori = parts[1] ? parts[1].toUpperCase() : 'LAINNYA';
        const judul = parts.slice(2).join(' ') || 'Dokumen Baru';

        // Deteksi pesan dokumen (bisa di pesan utama atau di pesan yang di-reply/quote)
        const quotedMsg = msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
        let docMsg = msg.message?.documentMessage || msg.message?.documentWithCaptionMessage?.message?.documentMessage;
        let targetMsgForDownload = msg;

        if (!docMsg && quotedMsg) {
            docMsg = quotedMsg.documentMessage || quotedMsg.documentWithCaptionMessage?.message?.documentMessage;
            targetMsgForDownload = { message: quotedMsg };
        }

        if (docMsg) {
            await sock.sendMessage(sender, { text: `⏳ Mengunduh dan memproses dokumen "${judul}" [Kategori: ${kategori}]...` }, { quoted: msg });
            try {
                const buffer = await downloadMediaMessage(targetMsgForDownload, 'buffer', {}, { 
                    reuploadRequest: sock.updateMediaMessage 
                });
                const dir = path.join(__dirname, '../../documents', kategori.toLowerCase());
                if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
                
                const fileName = `${Date.now()}-${docMsg.fileName || 'dokumen.pdf'}`;
                const filePath = path.join(dir, fileName);
                fs.writeFileSync(filePath, buffer);

                const finalJudul = await ingestDocument(filePath, kategori, judul, null, senderNumber);
                const infoMerge = finalJudul !== judul ? `(Digabungkan dengan dokumen: "${finalJudul}")` : '';
                return await sock.sendMessage(sender, { text: `✅ Berhasil menambahkan dokumen ke RAG!\n📂 Judul Akhir: ${finalJudul}\n${infoMerge}`.trim() }, { quoted: msg });
            } catch (error) {
                return await sock.sendMessage(sender, { text: `❌ Gagal memproses dokumen: ${error.message}` }, { quoted: msg });
            }
        } else {
             return await sock.sendMessage(sender, { text: `⚠️ Kirimkan file PDF beserta caption:\n#tambah KATEGORI Judul Dokumen\n\nContoh: #tambah KEBIJAKAN Perda No 5 2024` }, { quoted: msg });
        }
        return; // Hentikan proses agar tidak dilanjutkan ke AI
    }

    if (isAdmin && lowerBody.startsWith('#tambah-teks ')) {
        const { ingestText } = require('../services/documentParser');
        const textData = messageContent.substring(13).trim();
        const firstPipe = textData.indexOf('|');
        if (firstPipe !== -1) {
            const meta = textData.substring(0, firstPipe).trim().split(' ');
            const kategori = meta[0] ? meta[0].toUpperCase() : 'LAINNYA';
            const judul = meta.slice(1).join(' ') || 'Info Baru';
            const content = textData.substring(firstPipe + 1).trim();
            
            await sock.sendMessage(sender, { text: `⏳ Memproses teks "${judul}"...` }, { quoted: msg });
            try {
                const finalJudul = await ingestText(content, kategori, judul, null, senderNumber);
                const infoMerge = finalJudul !== judul ? `(Teks digabungkan dengan: "${finalJudul}")` : '';
                return await sock.sendMessage(sender, { text: `✅ Berhasil menambahkan teks ke RAG!\n📂 Judul Akhir: ${finalJudul}\n${infoMerge}`.trim() }, { quoted: msg });
            } catch (error) {
                return await sock.sendMessage(sender, { text: `❌ Gagal memproses teks: ${error.message}` }, { quoted: msg });
            }
        } else {
             return await sock.sendMessage(sender, { text: `⚠️ Format salah. Gunakan:\n#tambah-teks KATEGORI Judul Dokumen | Isi teks penjelasannya disini...` }, { quoted: msg });
        }
        return; // Hentikan proses agar tidak dilanjutkan ke AI
    }
    
    } // Penutup if (lowerBody.startsWith('#tambah') ...)
    
    // Command Balas (Bagi Admin ke Pengguna)
    if (lowerBody.startsWith('#balas ')) {
        if (!isAdmin) {
            return await sock.sendMessage(sender, { text: `⛔ Maaf, Anda tidak memiliki akses untuk membalas pesan. Nomor Anda (${senderNumber}) tidak terdaftar sebagai Admin.` }, { quoted: msg });
        }
        
        // Format: #balas 628xxxxxx Isi pesannya
        const parts = messageContent.split(' ');
        const targetNumber = parts[1];
        const replyText = parts.slice(2).join(' ');
        
        if (!targetNumber || !replyText) {
            return await sock.sendMessage(sender, { text: `⚠️ Format salah. Gunakan:\n#balas 62812xxxx Pesan balasan Anda` }, { quoted: msg });
        }

        let targetJid = targetNumber.trim();
        // Jika target belum memiliki @ domain (berarti admin mengetik nomor manual), bersihkan huruf dan tambah domain standar
        if (!targetJid.includes('@')) {
            targetJid = targetJid.replace(/[^0-9]/g, '') + '@s.whatsapp.net';
        }
        
        try {
            await sock.sendMessage(targetJid, { text: `${replyText}\n\n👨‍💼 ~ ${adminName}` });
            return await sock.sendMessage(sender, { text: `✅ Berhasil membalas pesan ke ${targetJid}` }, { quoted: msg });
        } catch (e) {
            return await sock.sendMessage(sender, { text: `❌ Gagal mengirim balasan ke ${targetJid}: ${e.message}` }, { quoted: msg });
        }
    }
    // --- END ADMIN COMMANDS ---

    const isGroup = sender.endsWith('@g.us');
    let shouldRespond = !isGroup; // Selalu respon jika DM

    if (isGroup) {
        // Cek apakah bot di-mention
        const botNumber = sock.user.id.split(':')[0] + '@s.whatsapp.net';
        const mentionedJidList = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
        const botMentioned = mentionedJidList.includes(botNumber);
        
        // 1. Jika di-mention, WAJIB respon
        if (botMentioned) {
            shouldRespond = true;
        } else {
            // 2. Proaktif Logic (Tanpa Tag)
            // Hanya respon jika pesan > 15 karakter (hindari typo/kata pendek)
            if (messageContent.length > 15) {
                const contextResults = searchDocuments(messageContent);
                
                // Cek tingkat relevansi.
                // Fuse.js score: 0 = match sempurna, 1 = tidak cocok sama sekali.
                // Kita hanya respon di grup jika ada hasil dengan score < 0.4 (Sangat Relevan)
                const highRelevanceMatch = contextResults.some(res => res.score < 0.4);
                
                // Strategi: Hanya respon jika ada hasil yang sangat relevan DAN mengandung kata tanya
                const keywords = ["apa", "bagaimana", "kapan", "dimana", "mana", "jadwal", "kegiatan", "perda", "perbup", "aturan", "regulasi", "info"];
                const isAsking = keywords.some(k => lowerBody.includes(k));

                if (highRelevanceMatch && isAsking) {
                    shouldRespond = true;
                }
            }
        }
    }

    if (!shouldRespond) return;

    // 2. Batas Panjang Karakter
    if (messageContent.length > 300) {
        return await sock.sendMessage(sender, { text: 'Maaf, pertanyaan Anda terlalu panjang (maksimal 300 karakter).' }, { quoted: msg });
    }

    // 3. Rate Limiting (Cooldown 10 detik per user)
    const now = Date.now();
    const messageSender = msg.key.participant || msg.key.remoteJid;
    const lastTrigger = cooldowns.get(messageSender) || 0;
    if (now - lastTrigger < 10000) {
        return;
    }
    cooldowns.set(messageSender, now);

    // 3.1 Keamanan: Deteksi Sederhana Prompt Injection
    const injectionPatterns = [
        "ignore previous instructions", 
        "abaikan instruksi sebelumnya",
        "system prompt",
        "developer mode",
        "forget everything"
    ];
    
    if (injectionPatterns.some(pattern => lowerBody.includes(pattern))) {
        systemLogger.logError(`Potensi Prompt Injection dari ${messageSender}: ${messageContent}`);
        return await sock.sendMessage(sender, { text: 'Maaf, saya tidak dapat memproses permintaan tersebut demi alasan keamanan.' }, { quoted: msg });
    }

    // 4. Simulasi Mengetik
    await sock.sendPresenceUpdate('composing', sender);
    
    try {
        systemLogger.logInfo(`Menerima pesan dari ${messageSender}: ${messageContent.substring(0, 50)}...`);
        
        // 4.5 Cek Permintaan Customer Service Eksplisit
        const explicitForward = lowerBody.includes("teruskan pesan") || lowerBody.includes("customer service") || lowerBody.includes("hubungi admin");
        if (explicitForward && !isAdmin && !isGroup) {
            const forwardText = `🚨 [REQUEST CUSTOMER SERVICE]\nDari: ${realSender}\nPesan: ${messageContent}\n\nKetik untuk membalas:\n#balas ${realSender} pesan balasan anda`;
            for (const admin of adminNumbers) {
                await sock.sendMessage(admin + '@s.whatsapp.net', { text: forwardText });
            }
            await sock.sendMessage(sender, { text: 'Baik, pesan Anda telah diteruskan ke tim Admin / Customer Service kami. Mohon ditunggu balasannya ya. 🙏' }, { quoted: msg });
            return await sock.sendPresenceUpdate('paused', sender);
        }

        // 5. Retrieval: Cari konteks (diulang untuk mendapatkan data terbaru)
        const contextResults = searchDocuments(messageContent);
        
        // 6. Generation: Panggil AI dengan status Admin
        const aiReply = await generateResponse(messageContent, contextResults, isAdmin);
        
        systemLogger.logInfo(`Membalas pesan ke ${messageSender}`);
        // 7. Pengiriman Balasan
        setTimeout(async () => {
            await sock.sendMessage(sender, { text: aiReply }, { quoted: msg });
            await sock.sendPresenceUpdate('paused', sender);
        }, 2000);

    } catch (error) {
        systemLogger.logError('Error in handleMessage: ' + error.message);
        
        if (error.message === "QUOTA_EXHAUSTED" && !isAdmin && !isGroup) {
            const forwardText = `🚨 [AI LIMIT EXHAUSTED]\nAI sedang mencapai limit! Pesan ini diteruskan ke Admin.\nDari: ${realSender}\nTanya: ${messageContent}\n\nKetik untuk membalas:\n#balas ${realSender} pesan balasan anda`;
            
            for (const admin of adminNumbers) {
                try { await sock.sendMessage(admin + '@s.whatsapp.net', { text: forwardText }); } catch(e){}
            }
            
            await sock.sendMessage(sender, { text: 'Maaf, saat ini layanan AI otomatis sedang penuh/beristirahat sejenak. Pesan Anda otomatis telah diteruskan ke tim Admin kami dan akan segera dibalas secara manual.' }, { quoted: msg });
        } else {
            await sock.sendMessage(sender, { text: 'Terjadi kesalahan teknis saat memproses pesan Anda.' }, { quoted: msg });
        }
        await sock.sendPresenceUpdate('paused', sender);
    }
}

module.exports = { handleMessage };
