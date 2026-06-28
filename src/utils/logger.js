const EventEmitter = require('events');

class Logger extends EventEmitter {
    constructor() {
        super();
        this.currentQR = null;
        this.logHistory = [];
    }

    logInfo(message) {
        const timestamp = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Makassar' });
        const logEntry = { type: 'info', message, timestamp };
        this.logHistory.push(logEntry);
        if (this.logHistory.length > 100) this.logHistory.shift();
        this.emit('log', logEntry);
        console.log(`[INFO] ${timestamp}: ${message}`);
    }

    logError(message) {
        const timestamp = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Makassar' });
        const logEntry = { type: 'error', message, timestamp };
        this.logHistory.push(logEntry);
        if (this.logHistory.length > 100) this.logHistory.shift();
        this.emit('log', logEntry);
        console.error(`[ERROR] ${timestamp}: ${message}`);
    }

    setQR(qrString) {
        this.currentQR = qrString;
        this.emit('qr', qrString);
    }

    getQR() {
        return this.currentQR;
    }

    getHistory() {
        return this.logHistory;
    }
}

// Singleton instance
const systemLogger = new Logger();
module.exports = systemLogger;
