async function cargar() {
  const codigo = new URLSearchParams(location.search).get('c');
  const res = await fetch(`/galeria/${codigo}`);
  const titulo = document.getElementById('titulo');
  if (!res.ok) return (titulo.textContent = 'Galería no encontrada');
  const { evento, videos } = await res.json();
  titulo.textContent = evento;
  document.getElementById('galeria').innerHTML = videos.map((url) => `
    <article>
      <video src="${url}#t=0.5" controls preload="metadata" playsinline></video>
      <a class="boton" href="${url}" download>Descargar</a>
    </article>`).join('');
}
cargar();