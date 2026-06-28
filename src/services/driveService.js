const { google } = require('googleapis');
const fs = require('fs');
const path = require('path');

async function uploadToGoogleDrive(filePath, mimeType = 'application/pdf') {
    try {
        const authOptions = {
            scopes: ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/drive'],
        };

        // Mendukung file JSON jika ada, namun akan beralih ke ADC (gcloud) jika tidak ada
        const keyPath = path.join(__dirname, '../../google-credentials.json');
        if (fs.existsSync(keyPath)) {
            authOptions.keyFile = keyPath;
        } else {
            console.log(`Menggunakan Application Default Credentials (gcloud CLI) untuk mengunggah ${path.basename(filePath)}...`);
        }

        const auth = new google.auth.GoogleAuth(authOptions);

        // Validasi apakah sesi gcloud atau file JSON valid
        try {
            await auth.getClient();
        } catch (authErr) {
            console.warn("⚠️ Otentikasi Google Drive gagal! Pastikan Anda sudah menjalankan 'gcloud auth application-default login'. Bot beralih ke memori lokal.");
            return null;
        }

        const drive = google.drive({ version: 'v3', auth });
        const fileName = path.basename(filePath);

        console.log(`Mengunggah ${fileName} ke Google Drive...`);

        // Upload file
        const fileMetadata = {
            name: fileName,
            // Jika Anda sudah menyiapkan ID folder GDrive di .env
            parents: process.env.GDRIVE_FOLDER_ID ? [process.env.GDRIVE_FOLDER_ID] : undefined
        };
        
        const media = {
            mimeType: mimeType,
            body: fs.createReadStream(filePath),
        };

        const file = await drive.files.create({
            resource: fileMetadata,
            media: media,
            fields: 'id, webViewLink',
        });

        const fileId = file.data.id;

        // Jadikan file Publik (Siapa saja yang memiliki link dapat melihat)
        // Tanpa ini, AI bisa membagikan linknya tapi orang yang mengklik tidak akan punya akses
        await drive.permissions.create({
            fileId: fileId,
            requestBody: {
                role: 'reader',
                type: 'anyone',
            },
        });

        console.log(`Upload sukses! Link Publik GDrive: ${file.data.webViewLink}`);
        return file.data.webViewLink; // Ini adalah link yang bisa dibuka siapapun

    } catch (error) {
        console.error("Gagal mengupload ke Google Drive:", error.message);
        return null;
    }
}

async function deleteFromGoogleDrive(fileId) {
    try {
        const authOptions = {
            scopes: ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/drive'],
        };
        const keyPath = path.join(__dirname, '../../google-credentials.json');
        if (fs.existsSync(keyPath)) {
            authOptions.keyFile = keyPath;
        }

        const auth = new google.auth.GoogleAuth(authOptions);
        
        try {
            await auth.getClient();
        } catch (authErr) {
            return false;
        }

        const drive = google.drive({ version: 'v3', auth });
        console.log(`Menghapus file dari Google Drive (ID: ${fileId})...`);
        await drive.files.delete({ fileId: fileId });
        console.log(`Berhasil menghapus dari Google Drive!`);
        return true;
    } catch (error) {
        console.error("Gagal menghapus dari Google Drive:", error.message);
        return false;
    }
}

module.exports = { uploadToGoogleDrive, deleteFromGoogleDrive };
