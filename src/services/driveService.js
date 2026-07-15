const { google } = require('googleapis');
const fs = require('fs');
const path = require('path');

async function getDriveAuth() {
    const authOptions = {
        scopes: ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/drive'],
    };

    const tokenPath = path.join(__dirname, '../../token.json');
    const clientCredsPath = path.join(__dirname, '../../client_credentials.json');
    
    if (fs.existsSync(tokenPath) && fs.existsSync(clientCredsPath)) {
        console.log("Menggunakan OAuth2 Client ID (token.json)...");
        const credentials = JSON.parse(fs.readFileSync(clientCredsPath));
        const {client_secret, client_id, redirect_uris} = credentials.installed || credentials.web;
        const auth = new google.auth.OAuth2(client_id, client_secret, redirect_uris && redirect_uris.length > 0 ? redirect_uris[0] : 'urn:ietf:wg:oauth:2.0:oob');
        
        const token = JSON.parse(fs.readFileSync(tokenPath));
        auth.setCredentials(token);
        return auth;
    }

    const possibleKeys = [
        '../../google-credentials.json',
        '../../application_default_credentials.json'
    ];
    
    let foundKey = false;
    for (const key of possibleKeys) {
        const keyPath = path.join(__dirname, key);
        if (fs.existsSync(keyPath)) {
            console.log(`Menggunakan kredensial lokal: ${key}`);
            if (key.includes('application_default_credentials')) {
                process.env.GOOGLE_APPLICATION_CREDENTIALS = keyPath;
            } else {
                authOptions.keyFile = keyPath;
            }
            foundKey = true;
            break;
        }
    }
    
    if (!foundKey) {
        console.log(`Menggunakan sistem kredensial bawaan Google...`);
    }

    const auth = new google.auth.GoogleAuth(authOptions);
    await auth.getClient();
    return auth;
}

async function uploadToGoogleDrive(filePath, mimeType = 'application/pdf') {
    try {
        const auth = await getDriveAuth();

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
        const auth = await getDriveAuth();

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
