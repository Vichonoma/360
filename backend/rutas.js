const express = require('express');
const multer = require('multer'); 
const QRCode = require('qrcode');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const { PORT, HOST, carpeta } = require('./config');
const { aplicarEfecto } = require('./efectos');
const { protegido } = require('./auth');
const router = express.Router();
router.use(express.json());
router.use(protegido);
const dirMarcos = path.join(__dirname, 'recursos', 'marcos');
const dirMusica = path.join(__dirname, 'recursos', 'musica');

// "Cumple de Ana" -> "cumple-de-ana"
const limpiar = (texto = '') =>
  texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const eventos = () =>
  fs.readdirSync(carpeta, { withFileTypes: true })
    .filter((d) => d.isDirectory()).map((d) => d.name);

const originales = (evento) => path.join(carpeta, evento, 'originales');
const finalizados = (evento) => path.join(carpeta, evento, 'finalizados');

router.param('evento', (req, res, next, evento) => {
  if (!eventos().includes(evento)) return res.status(404).send('El evento no existe');
  next();
});

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, originales(req.params.evento)),
    filename: (req, file, cb) => {
      const base = limpiar(req.body.nombre) || 'video';
      const patron = new RegExp(`^${base}-(\\d+)-`);
        const numeros = [originales, finalizados]
        .flatMap((dir) => fs.readdirSync(dir(req.params.evento)))
        .map((n) => Number(n.match(patron)?.[1] || 0));
      const numero = Math.max(0, ...numeros) + 1;
      const codigo = crypto.randomBytes(8).toString('hex');
      const extension = limpiar(path.extname(file.originalname)) || 'mp4';
      cb(null, `${base}-${numero}-${codigo}.${extension}`);
    }
  })
});

router.get('/opciones', (req, res) => {
  res.json({ marcos: fs.readdirSync(dirMarcos), musica: fs.readdirSync(dirMusica) });
});

router.get('/eventos', (req, res) => res.json(eventos().map((nombre) => {
  const archivoNombre = path.join(carpeta, nombre, '.nombre');
  return {
    nombre,
    titulo: fs.existsSync(archivoNombre) ? fs.readFileSync(archivoNombre, 'utf8') : nombre,
    fecha: fs.statSync(path.join(carpeta, nombre)).birthtime,
    videos: fs.readdirSync(originales(nombre)).length
  };
})));

router.post('/eventos', (req, res) => {
  const evento = limpiar(req.body.nombre);
  if (!evento) return res.status(400).send('Escribe un nombre');
  fs.mkdirSync(originales(evento), { recursive: true });
  fs.mkdirSync(finalizados(evento), { recursive: true });
  fs.writeFileSync(path.join(carpeta, evento, '.nombre'), String(req.body.nombre).trim().slice(0, 60));
  res.json({ evento });
});

router.get('/eventos/:evento/videos', (req, res) => {
  const { evento } = req.params;
  const orig = fs.readdirSync(originales(evento));
  const fin = fs.readdirSync(finalizados(evento));
  const soloEditados = fin.filter((f) => !orig.some((o) => path.parse(o).name === path.parse(f).name));

  res.json([...orig, ...soloEditados].map((archivo) => {
    const final = `${path.parse(archivo).name}.mp4`;
    const editado = fin.includes(final);
    return {
      archivo,
      editado,
      hayOriginal: orig.includes(archivo),
      original: `/videos/${evento}/originales/${archivo}`,
      final: editado
        ? `/videos/${evento}/finalizados/${final}?v=${fs.statSync(path.join(finalizados(evento), final)).mtimeMs}`
        : null
    };
  }));
});

router.post('/eventos/:evento/videos', upload.single('video'), (req, res) => {
  if (!req.file) return res.status(400).send('Falta el video');
  res.json({ archivo: req.file.filename });
});

const progreso = {};

router.get('/eventos/:evento/videos/:archivo/progreso', (req, res) => {
  const clave = `${req.params.evento}/${req.params.archivo}`;
  res.json({ porcentaje: progreso[clave] ?? 0 });
});

const procesos = {};   // ediciones en curso, para poder cancelarlas

router.post('/eventos/:evento/videos/:archivo/editar', async (req, res) => {
  const { evento, archivo } = req.params;
  const { marco, musica } = req.body;
  const segundos = Math.min(60, Math.max(1, Number(req.body.segundos) || 8));
  const calidad = ['baja', 'media', 'alta'].includes(req.body.calidad) ? req.body.calidad : 'alta';

  if (!fs.readdirSync(originales(evento)).includes(archivo) ||
      (marco && !fs.readdirSync(dirMarcos).includes(marco)) ||
      (musica && !fs.readdirSync(dirMusica).includes(musica))) {
    return res.status(400).send('Video, marco o canción no válidos');
  }
  const clave = `${evento}/${archivo}`;
  const nombreBase = path.parse(archivo).name;
  const temporal = path.join(carpeta, evento, `.tmp-${nombreBase}.mp4`);
  progreso[clave] = 0;
  try {
    await aplicarEfecto(
      path.join(originales(evento), archivo),
      temporal,
      marco && path.join(dirMarcos, marco),
      musica && path.join(dirMusica, musica),
      (porcentaje) => { progreso[clave] = porcentaje; },
      { segundos, calidad, alIniciar: (p) => { procesos[clave] = p; } }
    );
    fs.renameSync(temporal, path.join(finalizados(evento), `${nombreBase}.mp4`));
    res.json({ ok: true });
  } catch (error) {
    const cancelado = procesos[clave]?.cancelado;
    fs.rmSync(temporal, { force: true });
    if (cancelado) return res.json({ cancelado: true });
    console.error(error);
    res.status(500).send('No se pudo procesar el video');
  } finally {
    delete progreso[clave];
    delete procesos[clave];
  }
});

router.post('/eventos/:evento/videos/:archivo/cancelar', (req, res) => {
  const proceso = procesos[`${req.params.evento}/${req.params.archivo}`];
  if (!proceso) return res.status(404).send('No hay una edición en curso');
  proceso.cancelado = true;
  proceso.kill();
  res.json({ ok: true });
});

router.delete('/eventos/:evento/videos/:archivo', (req, res) => {
  const { evento, archivo } = req.params;
  const editado = req.query.tipo === 'editado';
  if (progreso[`${evento}/${archivo}`] !== undefined) {
    return res.status(409).send('Espera a que termine la edición para eliminar');
  }
  const dir = editado ? finalizados(evento) : originales(evento);
  const nombre = editado ? `${path.parse(archivo).name}.mp4` : archivo;
  if (!fs.readdirSync(dir).includes(nombre)) {
    return res.status(404).send('El video no existe');
  }
    try {
    fs.rmSync(path.join(dir, nombre));
  } catch (error) {
    console.error(error);
    return res.status(500).send('No se pudo eliminar el video, intenta de nuevo');
  }
  res.json({ ok: true });
});

function codigoDe(evento) {
  const archivo = path.join(carpeta, evento, '.codigo');
  if (!fs.existsSync(archivo)) fs.writeFileSync(archivo, crypto.randomBytes(8).toString('hex'));
  return fs.readFileSync(archivo, 'utf8');
}

router.get('/eventos/:evento/qr', async (req, res) => {
  const link = `http://${HOST}:${PORT}/galeria.html?c=${codigoDe(req.params.evento)}`;
  res.json({ link, qr: await QRCode.toDataURL(link, { width: 400 }) });
});

router.get('/galeria/:codigo', (req, res) => {
  const evento = eventos().find((e) => codigoDe(e) === req.params.codigo);
  if (!evento) return res.status(404).send('Galería no encontrada');
  const videos = fs.readdirSync(finalizados(evento))
    .map((n) => `/videos/${evento}/finalizados/${n}`);
  res.json({ evento, videos });
});

module.exports = router;