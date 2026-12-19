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
async function mostrarMenu() {
  avisar('');
  $('vista-evento').hidden = true;
  $('menu').hidden = false;
  const eventos = await pedir('/eventos');
  $('eventos').replaceChildren(...eventos.map((nombre) => {
    const boton = document.createElement('button');
    boton.textContent = `📁 ${nombre}`;
    boton.onclick = () => abrirEvento(nombre);
    return boton;
  }));
}

async function abrirEvento(nombre) {
  eventoActual = nombre;
  avisar('');
  $('menu').hidden = true;
  $('vista-evento').hidden = false;
  $('titulo-evento').textContent = nombre;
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
  $('editar').disabled = true;
  $('barra').value = 0;
  $('barra').hidden = false;
  avisar('Editando, espera...');

  const consulta = setInterval(async () => {
    try {
      const { porcentaje } = await pedir(`/eventos/${eventoActual}/videos/${v.archivo}/progreso`);
      if (terminado) return;
      $('barra').value = porcentaje;
      avisar(`Editando... ${porcentaje}%`);
    } catch { /* se reintenta en la siguiente consulta */ }
  }, 700);

  try {
    await pedir(`/eventos/${eventoActual}/videos/${v.archivo}/editar`,
      json({ marco: $('marco').value, musica: $('musica').value,
      segundos: $('segundos').value, calidad: $('calidad').value }));
    const videos = await cargarVideos();
    if ($('detalle').open && actual === v) {
      abrirVideo(videos.find((x) => x.archivo === v.archivo));
    }
    terminado = true;
    avisar(`${nombreDe(v.archivo)} listo`);
  } catch (error) {
    terminado = true;
    avisar(error.message);
  }
  clearInterval(consulta);
  $('barra').hidden = true;
  $('editar').disabled = false;
};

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
  try {
    const { evento } = await pedir('/eventos', json({ nombre: $('nuevo').value }));
    $('nuevo').value = '';
    await abrirEvento(evento);
  } catch (error) { alert(error.message); }
};
$('volver').onclick = mostrarMenu;

$('mostrar-qr').onclick = async () => {
  const { link, qr } = await pedir(`/eventos/${eventoActual}/qr`);
  $('qr').src = qr;
  $('enlace').href = link;
  $('carpeta-qr').hidden = false;
};

function mostrarAcceso() {
  $('menu').hidden = true;
  $('vista-evento').hidden = true;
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