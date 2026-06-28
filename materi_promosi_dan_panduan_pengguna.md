# 🚀 MATERI PROMOSI (BANNER) & PANDUAN PENGGUNA BOT RAG PEMKAB SINJAI

Dokumen ini berisi draf teks yang bisa Anda gunakan/desain ulang untuk keperluan spanduk (banner), brosur, poster, maupun disebarkan sebagai pesan pengumuman (broadcast) kepada warga atau pegawai Pemkab Sinjai.

---

## BAGIAN 1: TEKS UNTUK BANNER / POSTER (MARKETING)

**[Headline - Pilihan 1]**
"Tanya Seputar Pemkab Sinjai? Kini Cukup Lewat WhatsApp! 24 Jam Non-Stop."

**[Headline - Pilihan 2]**
"Smart Assistant Pemkab Sinjai: Cerdas, Cepat, dan Akurat Berbasis AI Terkini."

**[Poin Keunggulan Utama (Selling Points)]**
✅ **Teknologi RAG (Retrieval-Augmented Generation)**: AI hanya membaca potongan data yang paling relevan (Super Cepat & Super Hemat Token).
✅ **Database Pengetahuan Tanpa Batas**: Memproses ribuan dokumen PDF Perda, Perbup, dan Surat Edaran dalam hitungan milidetik.
✅ **Layanan Terintegrasi Customer Service**: AI kebingungan? Pesan Anda otomatis diteruskan langsung ke Admin/Tim CS kami untuk dibalas secara personal!
✅ **Sinkronisasi Cloud Cerdas**: Data terintegrasi langsung dengan ekosistem Google Drive (Zero-Storage Architecture).

---

## BAGIAN 2: PANDUAN UNTUK PENGGUNA UMUM (END-USER)

Bagian ini bisa Anda sebarkan (broadcast) atau jadikan pesan sambutan (welcome message) bagi pengguna baru.

**Hai! 👋 Selamat datang di Layanan Smart Assistant Pemkab Sinjai.**
Saya adalah Asisten Virtual (AI) yang siap membantu menjawab pertanyaan Anda terkait kebijakan, jadwal kegiatan, dan informasi seputar Kabupaten Sinjai. 

**Cara Menggunakan Bot Ini:**
1. **Mengobrol Natural**: Tidak perlu format kaku! Cukup ketik pertanyaan Anda seperti biasa. 
   *(Contoh: "Kapan jadwal pelantikan bupati?" atau "Tolong rangkumkan Perda Nomor 5 Tahun 2024.")*
2. **Download Dokumen**: Jika jawaban saya bersumber dari dokumen resmi, saya akan melampirkan *Link Google Drive* di akhir jawaban agar Anda bisa mengunduh PDF aslinya.
3. **Panggil Admin (Customer Service)**: Jika Anda memiliki kendala teknis atau pertanyaan yang tidak bisa saya jawab, cukup ketik **"Tolong teruskan pesan ini ke admin"** di dalam chat Anda. Tim Admin kami akan segera membalasnya!

---

## BAGIAN 3: PANDUAN CEPAT UNTUK ADMIN (CUSTOMER SERVICE)

Dokumentasi khusus untuk Anda dan tim internal yang mengelola bot.

**A. Mengunggah Data Baru via WhatsApp**
Anda tidak perlu selalu membuka Web Dashboard untuk menambah ilmu bot. Cukup chat bot dengan format berikut (Hanya berlaku untuk nomor yang didaftarkan di `.env`):
- **Upload PDF**: Kirim file PDF ke bot, berikan caption: 
  `#tambah [KATEGORI] [Judul Dokumen]`
  *(Contoh: `#tambah KEBIJAKAN Peraturan Bupati Sinjai 2024`)*
- **Upload Teks Singkat**:
  `#tambah-teks [KATEGORI] [Judul] | [Isi Teks/Informasinya]`
  *(Contoh: `#tambah-teks KEGIATAN Jadwal Rapat | Rapat paripurna diadakan jam 10 pagi ini di Gedung A.`)*

**B. Membalas Pesan Warga (Eskalasi CS)**
Jika ada pengguna yang meminta dihubungkan ke admin, bot akan mengirimkan pesan notifikasi kepada Anda yang berisi:
`🚨 [REQUEST CUSTOMER SERVICE] Dari: 62812xxx...`

Untuk membalasnya dari HP Anda (tanpa perlu menyimpan nomor pengguna), cukup ketik:
`#balas [NomorPengguna] [Isi Balasan Anda]`
*(Contoh: `#balas 628123456789 Halo Bapak, untuk pengurusan tersebut silakan datang ke loket 3.`)*
Pesan tersebut akan otomatis terkirim ke pengguna dengan tanda tangan inisial Anda di akhirnya.

**C. Kategori Data yang Tersedia:**
- `KEBIJAKAN` (Aturan, Perda, Surat Keputusan)
- `KEGIATAN` (Jadwal, Undangan, Rapat)
- `POTENSI` (Data investasi, statistik daerah)
- `LAINNYA` (Informasi umum)
