const crypto = require('crypto');

const CLAVE = process.env.CLAVE;
if (!CLAVE) {
  console.error('Falta la CLAVE. Crea backend/.env y enciende con: node --env-file=.env server.js');
  process.exit(1);
}

const sesiones = new Set();
const fallos = new Map();   // ip -> { cuenta, hasta }

const hash = (texto) => crypto.createHash('sha256').update(texto).digest();
const iguales = (a, b) => crypto.timingSafeEqual(hash(a), hash(b));

const leerSesion = (req) => (req.headers.cookie || '').split(';')
  .map((c) => c.trim()).find((c) => c.startsWith('sesion='))?.slice(7);

function entrar(req, res) {
  const f = fallos.get(req.ip);
  if (f && f.hasta > Date.now()) return res.status(429).send('Demasiados intentos, espera un minuto');

  if (!iguales(String(req.body?.clave || ''), CLAVE)) {
    const cuenta = (f?.cuenta || 0) + 1;
    fallos.set(req.ip, cuenta >= 5 ? { cuenta: 0, hasta: Date.now() + 60000 } : { cuenta, hasta: 0 });
    return res.status(401).send('Clave incorrecta');
  }
  fallos.delete(req.ip);
  const token = crypto.randomBytes(24).toString('hex');
  sesiones.add(token);
  res.setHeader('Set-Cookie', `sesion=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`);
  res.json({ ok: true });
}

function salir(req, res) {
  sesiones.delete(leerSesion(req));
  res.setHeader('Set-Cookie', 'sesion=; HttpOnly; Path=/; Max-Age=0');
  res.json({ ok: true });
}

function protegido(req, res, next) {
  if (req.path.startsWith('/galeria/')) return next();   // pública: la ven los invitados
  if (sesiones.has(leerSesion(req))) return next();
  res.status(401).send('Necesitas la clave');
}

module.exports = { entrar, salir, protegido };