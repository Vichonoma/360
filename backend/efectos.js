const { execFile, spawn } = require('child_process');
const { promisify } = require('util');
const ejecutar = promisify(execFile);

const CALIDADES = {
  baja:  { ancho: 720,  alto: 1280, crf: 28 },
  media: { ancho: 1080, alto: 1920, crf: 23 },
  alta:  { ancho: 1080, alto: 1920, crf: 18 }
};

async function tieneAudio(archivo) {
  const { stdout } = await ejecutar('ffprobe', ['-v', 'error', '-select_streams', 'a',
    '-show_entries', 'stream=index', '-of', 'csv=p=0', archivo]);
  return stdout.trim() !== '';
}

async function duracion(archivo) {
  const { stdout } = await ejecutar('ffprobe', ['-v', 'error', '-show_entries',
    'format=duration', '-of', 'csv=p=0', archivo]);
  return parseFloat(stdout) || 8;
}

function correr(args, total, alProgresar, alIniciar) {
  return new Promise((ok, fallo) => {
    const p = spawn('ffmpeg', ['-progress', 'pipe:1', '-nostats', ...args]);
    if (alIniciar) alIniciar(p);
    let texto = '', errores = '';
    p.stdout.on('data', (d) => {
      texto += d;
      const m = [...texto.matchAll(/out_time_us=(\d+)/g)].pop();
      if (m && alProgresar) alProgresar(Math.min(99, Math.round(Number(m[1]) / 1e6 / total * 100)));
      texto = texto.slice(-200);
    });
    p.stderr.on('data', (d) => { errores += d; });
    p.on('error', fallo);
    p.on('close', (codigo) => (codigo === 0 ? ok() : fallo(new Error(errores.slice(-500)))));
  });
}

async function aplicarEfecto(entrada, salida, marco, musica, alProgresar, opciones = {}) {
  const { ancho, alto, crf } = CALIDADES[opciones.calidad] || CALIDADES.alta;
  const segundos = opciones.segundos || 8;

  const args = ['-y', '-i', entrada];
  if (marco) args.push('-i', marco);
  if (musica) args.push('-stream_loop', '-1', '-i', musica);

  let filtro =
    `[0:v]trim=duration=${segundos},setpts=PTS-STARTPTS,fps=30,` +
    `scale=${ancho}:${alto}:force_original_aspect_ratio=increase,crop=${ancho}:${alto},setsar=1,split[a][b];` +
    '[b]reverse,setpts=2*(PTS-STARTPTS)[lento];' +
    '[a][lento]concat=n=2:v=1:a=0[unido];';
  filtro += marco
    ? `[1:v]scale=${ancho}:${alto}[borde];[unido][borde]overlay=0:0,fps=30[v]`
    : '[unido]fps=30[v]';

  const mapas = ['-map', '[v]'];
  if (musica) {
    mapas.push('-map', `${marco ? 2 : 1}:a`, '-shortest');
  } else if (await tieneAudio(entrada)) {
    filtro += `;[0:a]atrim=duration=${segundos},asetpts=PTS-STARTPTS,asplit[c][d];` +
      '[d]areverse,atempo=0.5[r];[c][r]concat=n=2:v=0:a=1[audio]';
    mapas.push('-map', '[audio]');
  }

  args.push('-filter_complex', filtro, ...mapas,
    '-c:v', 'libx264', '-crf', String(crf), '-c:a', 'aac', '-b:a', '192k',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart', salida);

  const total = Math.min(segundos, await duracion(entrada)) * 3;   // el resultado dura el triple
  await correr(args, total, alProgresar, opciones.alIniciar);
}

module.exports = { aplicarEfecto };