# Smart WhatsApp Bot RAG (Retrieval-Augmented Generation)

Asisten WhatsApp pintar berbasis AI yang mampu menjawab pertanyaan berdasarkan berbagai sumber data (PDF, Teks Manual, Website) menggunakan sistem RAG yang canggih.

## 🚀 Fitur Utama

- **Triple-AI Engine**: Menggunakan **Groq (Llama 3.3)** untuk respon super cepat, **Google Gemini** sebagai backup & OCR, dan **DeepSeek** sebagai lapis ketiga, anti mogok jika limit habis.
- **WhatsApp WebSockets (Baileys)**: Engine super ringan (~30MB RAM) yang sangat cocok untuk VPS/Armbian.
- **Multi-Mode Ingestion (RAG)**: 
  - **Via Dashboard**: Upload PDF, copy-paste Teks, atau scraping URL otomatis.
  - **Via WhatsApp**: Admin dapat langsung mengupload PDF atau teks lewat chat dengan command `#tambah` atau `#tambah-teks`. Bot otomatis menggabungkan dokumen yang mirip.
- **Google Drive Integration (Zero-Storage Architecture)**: 
  - **Auto-Upload & Cleanup**: PDF yang diunggah otomatis di-hosting ke Google Drive (dengan tautan publik yang akan dirujuk AI). File lokal akan otomatis dihapus untuk **menghemat 100% penyimpanan server**.
  - **Synchronized Deletion**: Saat Admin menghapus pengetahuan dari Web Dashboard, bot akan dengan cerdas memanggil API GDrive untuk ikut **menghapus file asli di Cloud** secara permanen, menjamin 0% sampah digital.
- **Customer Service Escalation & Admin Reply**: Jika pengguna meminta bantuan *Customer Service* atau limit AI harian habis, bot akan secara otomatis meneruskan pesan ke semua Admin. Admin dapat membalasnya dengan `#balas 628xxx pesan`. Balasan akan otomatis ditandatangani dengan inisial nama Admin (contoh: `👨‍💼 ~ Andi`).
- **Server Heartbeat**: Bot akan melapor kondisi kebugaran mesin (RAM, CPU, Uptime) kepada Admin WA setiap pagi hari.
- **Smart RAG**: Pencarian cerdas menggunakan Fuse.js dengan sistem chunking yang dioptimalkan.
- **Remote Dashboard Web**: Panel kontrol canggih tempat Anda bisa memutus tautan bot (logout) dan memunculkan QR Code langsung di browser, tanpa perlu menyentuh terminal server lagi!

## 🛠️ Persyaratan Sistem

- **Node.js**: Versi 18+.
- **Browser**: Google Chrome terpasang (untuk WhatsApp-web.js).
- **API Keys**: Groq API Key & Gemini API Key.

## 📦 Instalasi & Menjalankan

1. Masuk ke direktori: `cd wa-bot-rag`
2. Instal dependensi: `npm install`
3. Konfigurasi `.env`:
   - Masukkan kunci utama: API Keys (Groq, Gemini, DeepSeek), PORT, dan `GDRIVE_FOLDER_ID` (opsional).
   - Pengaturan Admin & Inisial Nama: `ADMIN_NUMBERS=6281234567:Andi,6289876543:Budi`
   - **Konfigurasi AI Lanjutan (Dynamic Priority)**: Anda bebas menyusun urutan, prioritas, dan jenis model API dari vendor mana pun di seluruh dunia tanpa harus mengubah kode aplikasi. Cukup tambahkan ke `.env`:
     ```env
     # Prioritas 1: Groq (OpenAI Compatible)
     AI_1_TYPE=openai
     AI_1_URL=https://api.groq.com/openai/v1/chat/completions
     AI_1_KEY=gsk_...
     AI_1_MODEL=llama-3.3-70b-versatile

     # Prioritas 2: Google Gemini (Gemini SDK)
     AI_2_TYPE=gemini
     AI_2_KEY=AIza...
     AI_2_MODEL=gemini-2.0-flash

     # Prioritas 3: DeepSeek (OpenAI Compatible)
     AI_3_TYPE=openai
     AI_3_URL=https://api.deepseek.com/chat/completions
     AI_3_KEY=sk_...
     AI_3_MODEL=deepseek-chat
     ```
     *(Catatan: Jika Anda tidak mendefinisikan `AI_1`, bot otomatis akan menggunakan konfigurasi bawaan `GROQ_API_KEY`, `GEMINI_API_KEY`, dst).*
4. **Otentikasi Google Drive & Manajemen Penyimpanan (Zero-Storage Architecture)**:
   Sistem ini menggunakan *Google Application Default Credentials (ADC)* standar keamanan tingkat tinggi yang sangat direkomendasikan untuk produksi.
   
   **A. Persiapan di Google Cloud Console (Browser):**
   - Buka Google Cloud Console dan buat *Project* baru.
   - Aktifkan **Google Drive API** di menu *APIs & Services > Library*.
   - Konfigurasi *OAuth consent screen* (Pilih *External*, isi data dasar, dan WAJIB tambahkan email Gmail Anda di bagian *Test users*).
   - Masuk ke menu *Credentials > Create Credentials > OAuth client ID*.
   - Pilih Application type: **Desktop app**. Salin `Client ID` dan `Client Secret` yang muncul.
   
   **B. Generate Kredensial via gcloud CLI (Di PC/Laptop Windows Anda):**
   - Install program **Google Cloud CLI** di komputer lokal/Windows Anda.
   - Buka Command Prompt, lalu jalankan perintah ini (ganti dengan Client ID & Secret Anda):
     `gcloud auth application-default login --client-id=MASUKKAN_CLIENT_ID --client-secret=MASUKKAN_CLIENT_SECRET --scopes=openid,https://www.googleapis.com/auth/userinfo.email,https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/drive.file`
   - Login lewat browser yang muncul. Setelah sukses, sebuah file bernama `application_default_credentials.json` akan otomatis terbuat di PC Anda (lokasinya biasanya di `%APPDATA%\gcloud\`).
   - Salin (*copy*) file JSON tersebut ke server Armbian Anda, dan letakkan ke dalam direktori `~/.config/gcloud/` (buat foldernya secara manual jika belum ada).

   **C. Mengarahkan Upload ke Folder Khusus (Opsional):**
   - Buat folder kosong di Google Drive Anda (misal: "Dokumen Bot RAG").
   - *(Catatan: Karena ADC menggunakan identitas akun Google Anda langsung, Anda tidak perlu repot membagikan/share akses folder ke email bot. Folder itu sudah otomatis milik Anda).*
   - Ambil **ID Folder** dari tautan URL browser (deretan karakter acak panjang setelah kata `folders/`).
   - Buka file `.env` di server Armbian, lalu tambahkan baris ini:
     `GDRIVE_FOLDER_ID=KODE_ID_FOLDER_ANDA`

5. Inisialisasi DB: `npm run init-db`
6. Jalankan bot: `pm2 start src/bot.js --name "wa-bot-rag"`
7. Buka Web Dashboard, QR Code WhatsApp akan langsung tampil di sana!

## 📂 Manajemen Pengetahuan

Gunakan Dashboard untuk menginput data dengan kategori:
- **KEBIJAKAN**: Regulasi, Perda, Perbup.
- **KEGIATAN**: Undangan, Jadwal, Surat Dinas.
- **POTENSI**: Profil daerah, Peluang investasi, Sektor unggulan.
- **LAINNYA**: Data pendukung tambahan.

---
Bot ini dirancang untuk memberikan jawaban akurat berdasarkan data nyata yang Anda berikan, mendukung analisis strategis dan efisiensi informasi.
