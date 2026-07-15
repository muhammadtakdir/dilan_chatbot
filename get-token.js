 const fs = require('fs');
    const { google } = require('googleapis');
    const readline = require('readline');

    const SCOPES = ['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/drive'];

    // Baca file kredensial Anda
    fs.readFile('client_credentials.json', (err, content) => {
        if (err) return console.log('Error memuat file:', err);
        const credentials = JSON.parse(content);
        const {client_secret, client_id, redirect_uris} = credentials.installed || credentials.web;
        const oAuth2Client = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0] || 'urn:ietf:wg:oauth:2.0:oob');

        const authUrl = oAuth2Client.generateAuthUrl({
            access_type: 'offline',
            scope: SCOPES,
        });
        console.log('🔗 BUKA LINK INI DI BROWSER ANDA:\n', authUrl);

        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        rl.question('\nTempelkan kode yang muncul di sini: ', (code) => {
            rl.close();
            oAuth2Client.getToken(code, (err, token) => {
                if (err) return console.error('Gagal mendapatkan token', err);
                fs.writeFileSync('token.json', JSON.stringify(token));
                console.log('✅ BERHASIL! File token.json telah dibuat.');
            });
        });
    });