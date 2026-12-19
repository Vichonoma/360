const express = require('express');
const path = require('path');
const { PORT, carpeta } = require('./config');
const { entrar, salir } = require('./auth');
const rutas = require('./rutas');

const app = express();
app.use(express.static(path.join(__dirname, '..', 'frontend')));
app.use('/videos', express.static(carpeta));   // antes de las rutas protegidas
app.post('/entrar', express.json(), entrar);
app.post('/salir', express.json(), salir);
app.use(rutas);

app.listen(PORT, () => {
  console.log(`Escuchando en http://localhost:${PORT}`);
});