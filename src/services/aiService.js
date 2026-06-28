const axios = require('axios');
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { getSetting } = require("./settingsService");
require('dotenv').config();

function getConfiguredProviders() {
    const providers = [];
    let i = 1;
    
    // 1. Coba baca konfigurasi dinamis (AI_1, AI_2, dst)
    while (process.env[`AI_${i}_TYPE`]) {
        providers.push({
            name: `AI_${i}`,
            type: process.env[`AI_${i}_TYPE`].toLowerCase(), // 'openai' atau 'gemini'
            url: process.env[`AI_${i}_URL`],
            key: process.env[`AI_${i}_KEY`],
            model: process.env[`AI_${i}_MODEL`]
        });
        i++;
    }

    // 2. Jika tidak ada konfigurasi dinamis, gunakan Legacy Config (Groq -> Gemini -> DeepSeek)
    if (providers.length === 0 && process.env.GROQ_API_KEY) {
        providers.push({
            name: "Groq (Legacy)",
            type: "openai",
            url: process.env.GROQ_BASE_URL ? `${process.env.GROQ_BASE_URL.replace(/\/$/, '')}/chat/completions` : "https://api.groq.com/openai/v1/chat/completions",
            key: process.env.GROQ_API_KEY,
            model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile"
        });
        if (process.env.GEMINI_API_KEY) {
            providers.push({
                name: "Gemini (Legacy)",
                type: "gemini",
                key: process.env.GEMINI_API_KEY,
                model: process.env.GEMINI_MODELS || "gemini-2.0-flash-lite", // fallback pertama
                url: process.env.GEMINI_BASE_URL
            });
            // Masukkan model gemini kedua jika diset koma
            const geminiModels = process.env.GEMINI_MODELS ? process.env.GEMINI_MODELS.split(',') : ["gemini-2.0-flash-lite", "gemini-2.0-flash"];
            if (geminiModels.length > 1) {
                providers.push({
                    name: "Gemini Backup (Legacy)",
                    type: "gemini",
                    key: process.env.GEMINI_API_KEY,
                    model: geminiModels[1].trim(),
                    url: process.env.GEMINI_BASE_URL
                });
            }
        }
        if (process.env.DEEPSEEK_API_KEY) {
            providers.push({
                name: "DeepSeek (Legacy)",
                type: "openai",
                url: process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/chat/completions",
                key: process.env.DEEPSEEK_API_KEY,
                model: process.env.DEEPSEEK_MODEL || "deepseek-v4-pro"
            });
        }
    }
    
    return providers;
}

async function generateResponse(userMessage, contextResults, isAdmin = false) {
    const waktuSekarang = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Makassar' });

    const contextText = contextResults.map((res, index) => {
        let text = `[DOKUMEN ${index + 1}]\n`;
        text += `JUDUL: ${res.judul_file}\n`;
        text += `KATEGORI: ${res.kategori}\n`;
        if (res.tanggal_kegiatan) text += `TANGGAL REFERENSI: ${res.tanggal_kegiatan}\n`;
        text += `ISI: ${res.content_text}\n`;
        text += `-----------------------`;
        return text;
    }).join('\n\n');

    const systemPromptRaw = getSetting('system_prompt');
    const systemPrompt = systemPromptRaw
        .replace('{waktu_sekarang}', waktuSekarang)
        .replace('{konteks}', contextText || 'Tidak ada data dokumen yang relevan ditemukan.')
        .replace('{pertanyaan}', userMessage);

    const providers = getConfiguredProviders();

    if (providers.length === 0) {
        throw new Error("Belum ada satupun Provider AI yang dikonfigurasi di .env");
    }

    // Meloop hirarki prioritas AI dari .env
    for (const provider of providers) {
        try {
            console.log(`Mencoba AI Provider: ${provider.name} | Tipe: ${provider.type} | Model: ${provider.model}...`);
            
            if (provider.type === 'openai') {
                // Gunakan format standar OpenAI via Axios
                const response = await axios.post(provider.url, {
                    model: provider.model,
                    messages: [
                        { role: "system", content: systemPrompt },
                        { role: "user", content: userMessage }
                    ],
                    temperature: 0.7,
                    max_tokens: 1024
                }, {
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${provider.key}`
                    }
                });

                if (response.data && response.data.choices && response.data.choices[0]) {
                    console.log(`✅ Berhasil menggunakan ${provider.name}`);
                    return response.data.choices[0].message.content;
                }
                
            } else if (provider.type === 'gemini') {
                // Gunakan SDK Google Generative AI
                const genAI = new GoogleGenerativeAI(provider.key);
                const options = {};
                if (provider.url) options.baseUrl = provider.url;
                
                const model = genAI.getGenerativeModel({ model: provider.model }, options);
                const result = await model.generateContent(systemPrompt + "\n\nUser Message: " + userMessage);
                const text = await result.response.text();
                
                if (text) {
                    console.log(`✅ Berhasil menggunakan ${provider.name}`);
                    return text;
                }
            }
            
        } catch (error) {
            console.warn(`❌ Provider ${provider.name} Gagal: ${error.message}`);
            // Lanjutkan ke provider prioritas berikutnya di dalam loop
            continue;
        }
    }

    // Jika seluruh loop habis dan tidak ada yang mereturn nilai
    console.error("🚨 SEMUA PROVIDER AI DALAM HIRARKI GAGAL / LIMIT HABIS!");
    if (isAdmin) {
        return "Maaf, saat ini seluruh layanan AI dalam hirarki Anda sedang down atau limit habis. Mohon periksa API Key atau ganti endpoint provider lain di .env.";
    } else {
        throw new Error("QUOTA_EXHAUSTED");
    }
}

module.exports = { generateResponse };
