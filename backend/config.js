const path = require('path');
const fs = require('fs');

const PORT = 3000;
const HOST = '192.168.1.110';
const carpeta = path.join(__dirname, 'videos');
fs.mkdirSync(carpeta, { recursive: true });
fs.mkdirSync(path.join(__dirname, 'recursos', 'marcos'), { recursive: true });
fs.mkdirSync(path.join(__dirname, 'recursos', 'musica'), { recursive: true });

module.exports = { PORT, HOST, carpeta };