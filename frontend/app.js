const $ = (id) => document.getElementById(id);
let eventoActual = '';
let actual = null;   // video abierto
let pestana = 'originales';

function cambiarPestana(nombre) {
  pestana = nombre;
  $('ver-originales').className = nombre === 'originales' ? '' : 'secundario';
  $('ver-editados').className = nombre === 'editados' ? '' : 'secundario';
  $('zona-grabar').hidden = nombre === 'editados';
  $('zona-qr').hidden = nombre !== 'editados';
  $('carpeta-qr').hidden = true;
  return cargarVideos();
}


$('ver-originales').onclick = () => cambiarPestana('originales');
$('ver-editados').onclick = () => cambiarPestana('editados');

async function pedir(url, opciones) {
  const res = await fetch(url, opciones);
  if (res.status === 401 && url !== '/entrar') { mostrarAcceso(); throw new Error('Necesitas la clave'); }
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

const json = (datos) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(datos)
});
const nombreDe = (archivo) => archivo.replace(/-[0-9a-f]{16}\..+$/, '');

let temporizador;
const avisar = (texto) => {
  clearTimeout(temporizador);
  $('estado').textContent = texto;
  $('aviso').textContent = texto;
  if (texto && !texto.endsWith('...')) temporizador = setTimeout(() => avisar(''), 3000);
};



// ---------- Menú de eventos ----------
const COLORES = ['#c5b2ff', '#85e6ba', '#f0c27a', '#ff7788'];
const carpetaSvg = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
const flecha = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 6l6 6-6 6"/></svg>';
const fechaCorta = (f) => new Date(f)
  .toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })
  .replace(/\./g, '').toUpperCase();

async function mostrarMenu() {
  avisar('');
  $('vista-evento').hidden = true;
  $('menu').hidden = false;
  $('salir').hidden = false;
  const eventos = await pedir('/eventos');
  $('contador').textContent = `${eventos.length} ${eventos.length === 1 ? 'evento' : 'eventos'}`;
  $('eventos').replaceChildren(...eventos.map((e, i) => {
    const boton = document.createElement('button');
    boton.className = 'evento';
    boton.innerHTML = `
      <span class="arriba"><span class="icono" style="color:${COLORES[i % COLORES.length]}">${carpetaSvg}</span>${flecha}</span>
      <strong class="nombre"></strong>
      <small>${fechaCorta(e.fecha)}</small>
      <small>${e.videos} ${e.videos === 1 ? 'video' : 'videos'}</small>`;
    boton.querySelector('.nombre').textContent = e.titulo;
    boton.onclick = () => abrirEvento(e.nombre, e.titulo);
    return boton;
  }));
}

async function abrirEvento(nombre, titulo = nombre) {
  eventoActual = nombre;
  avisar('');
  $('menu').hidden = true;
  $('salir').hidden = true;
  $('vista-evento').hidden = false;
  $('titulo-evento').textContent = titulo;
  $('lista').replaceChildren();
  await cambiarPestana('originales');
}

// ---------- Cuadrícula ----------
async function cargarVideos() {
  const videos = await pedir(`/eventos/${eventoActual}/videos`);
  const visibles = videos.filter((v) => pestana === 'editados' ? v.editado : v.hayOriginal);
  $('lista').replaceChildren(...visibles.map((v) => {
    const tarjeta = document.createElement('button');
    tarjeta.className = 'tarjeta';
    const fuente = pestana === 'editados' ? v.final : v.original;
    tarjeta.innerHTML = `
      <video src="${fuente}#t=0.5" preload="metadata" muted playsinline></video>
      <span>${nombreDe(v.archivo)}</span>
      <span>${v.editado ? '✅' : '⏳'}</span>`;
    tarjeta.onclick = () => { avisar(''); abrirVideo(v); };
    return tarjeta;
  }));
  return videos;
}

// ---------- Detalle de un video ----------
function abrirVideo(v) {
  actual = v;
  const final = pestana === 'editados';
  $('titulo-video').textContent = nombreDe(v.archivo);
  $('vista').src = final ? v.final : v.original;
  $('vista').onloadedmetadata = () => {
  const total = Math.floor($('vista').duration);
  if (!total) return;
  $('segundos').max = total;
  $('segundos').value = Math.min(8, total);
  };
  $('edicion').hidden = final;
  $('rehacer').hidden = final;
  $('editar').textContent = v.editado ? 'Editar de nuevo' : 'Editar';
  if (!$('detalle').open) $('detalle').showModal();
}

$('editar').onclick = async () => {
  const v = actual;
  let terminado = false;
  $('barra').value = 0;
  $('porcentaje').textContent = '0 %';
  $('espera').showModal();

  const consulta = setInterval(async () => {
    try {
      const { porcentaje } = await pedir(`/eventos/${eventoActual}/videos/${v.archivo}/progreso`);
      if (terminado) return;
      $('barra').value = porcentaje;
      $('porcentaje').textContent = `${porcentaje} %`;
    } catch { /* se reintenta en la siguiente consulta */ }
  }, 700);

  try {
    const r = await pedir(`/eventos/${eventoActual}/videos/${v.archivo}/editar`,
      json({ marco: $('marco').value, musica: $('musica').value,
        segundos: $('segundos').value, calidad: $('calidad').value }));
    terminado = true;
    const videos = await cargarVideos();
    if (r.cancelado) {
      avisar('Edición cancelada');
    } else {
      if ($('detalle').open && actual === v) {
        abrirVideo(videos.find((x) => x.archivo === v.archivo));
      }
      avisar(`${nombreDe(v.archivo)} listo`);
    }
  } catch (error) {
    terminado = true;
    avisar(error.message);
  }
  clearInterval(consulta);
  $('espera').close();
};

$('cancelar-edicion').onclick = async () => {
  $('cancelar-edicion').disabled = true;
  try {
    await pedir(`/eventos/${eventoActual}/videos/${actual.archivo}/cancelar`, json({}));
  } catch (error) { avisar(error.message); }
  $('cancelar-edicion').disabled = false;
};
$('espera').oncancel = (e) => e.preventDefault();   // Esc no cierra la ventana

$('borrar').onclick = async () => {
  if (!confirm('¿Estás seguro de eliminar este video? No se puede recuperar.')) return;
  try {
    await pedir(`/eventos/${eventoActual}/videos/${actual.archivo}?tipo=${pestana === 'editados' ? 'editado' : 'original'}`, { method: 'DELETE' });
    $('detalle').close();
    await cargarVideos();
    avisar('Video eliminado');
  } catch (error) { avisar(error.message); }
};

$('rehacer').onclick = () => $('regrabar').click();
$('cerrar').onclick = () => $('detalle').close();
$('detalle').onclose = () => $('vista').pause();

// ---------- Grabar y subir ----------
async function guardar(input, reemplaza) {
  const video = input.files[0];
  if (!video) return;

  const datos = new FormData();
  datos.append('nombre', reemplaza
    ? reemplaza.replace(/-\d+-[0-9a-f]{16}\..+$/, '')
    : $('nombre').value);
  datos.append('video', video);   // el nombre va antes que el video

  avisar('Guardando...');
    try {
    await pedir(`/eventos/${eventoActual}/videos`, { method: 'POST', body: datos });
    if (reemplaza) {
      await pedir(`/eventos/${eventoActual}/videos/${reemplaza}`, { method: 'DELETE' });
      if (actual.editado) {
        await pedir(`/eventos/${eventoActual}/videos/${reemplaza}?tipo=editado`, { method: 'DELETE' });
      }
      $('detalle').close();
    }
    await cargarVideos();
    avisar('Video guardado');
  } catch (error) { avisar(error.message); }
  input.value = '';
}

$('grabar').onchange = (e) => guardar(e.target);
$('subir').onchange = (e) => guardar(e.target);
$('regrabar').onchange = (e) => guardar(e.target, actual.archivo);

$('crear').onclick = async () => {
  const texto = $('nuevo').value.trim();
  try {
    const { evento } = await pedir('/eventos', json({ nombre: texto }));
    $('nuevo').value = '';
    await abrirEvento(evento, texto || evento);
  } catch (error) { alert(error.message); }
};

$('mostrar-qr').onclick = async () => {
  const { link, qr } = await pedir(`/eventos/${eventoActual}/qr`);
  $('qr').src = qr;
  $('enlace').href = link;
  $('carpeta-qr').hidden = false;
};

function mostrarAcceso() {
  $('menu').hidden = true;
  $('vista-evento').hidden = true;
  $('salir').hidden = true;
  $('detalle').close();
  $('acceso').hidden = false;
  $('clave').focus();
}

$('entrar').onclick = async () => {
  try {
    await pedir('/entrar', json({ clave: $('clave').value }));
    $('clave').value = '';
    $('error-acceso').textContent = '';
    $('acceso').hidden = true;
    await iniciar();
  } catch (error) { $('error-acceso').textContent = error.message; }
};
$('clave').onkeydown = (e) => { if (e.key === 'Enter') $('entrar').click(); };
$('salir').onclick = async () => { await pedir('/salir', json({})); mostrarAcceso(); };
$('ojo').onclick = () => {
  const oculto = $('clave').type === 'password';
  $('clave').type = oculto ? 'text' : 'password';
  $('ojo').setAttribute('aria-label', oculto ? 'Ocultar clave' : 'Mostrar clave');
};

async function iniciar() {
  try {
    const datos = await pedir('/opciones');
    for (const [id, lista] of [['marco', datos.marcos], ['musica', datos.musica]]) {
      $(id).replaceChildren($(id).options[0], ...lista.map((n) => new Option(n, n)));
    }
    await mostrarMenu();
  } catch (error) { console.error(error); }   // sin clave, ya se muestra el acceso
}
iniciar();