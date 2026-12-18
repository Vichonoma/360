const express = require('express');
const path = require('path');
const { PORT, carpeta } = require('./config');
const rutas = require('./rutas');

const app = express();
app.use(express.static(path.join(__dirname, '..', 'frontend')));
app.use(rutas);
app.use('/videos', express.static(carpeta));

app.listen(PORT, () => {
  console.log(`Escuchando en http://localhost:${PORT}`);
});