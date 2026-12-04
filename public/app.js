// Frontend: consumes the REST API with fetch (no frameworks).
(function () {
  'use strict';
  const lista = document.getElementById('lista');
  const mensaje = document.getElementById('mensaje');
  const resumen = document.getElementById('resumen');
  const estado = document.getElementById('estado');
  const form = document.getElementById('form-tarea');
  let filtro = '';

  async function api(url, options = {}) {
    const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...options });
    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Error HTTP ${res.status}`);
    return data;
  }

  function boton(texto, clase, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = texto;
    b.className = clase;
    b.addEventListener('click', onClick);
    return b;
  }

  function render(tareas) {
    lista.replaceChildren();
    tareas.forEach((t) => {
      const li = document.createElement('li');
      if (t.completada) li.classList.add('hecha');

      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = t.completada;
      check.setAttribute('aria-label', 'Marcar como completada');
      check.addEventListener('change', () => accion(() => api(`/api/tareas/${t.id}`, {
        method: 'PATCH', body: JSON.stringify({ completada: check.checked })
      })));

      const texto = document.createElement('div');
      texto.className = 'texto';
      const titulo = document.createElement('span');
      titulo.className = 'titulo';
      titulo.textContent = t.titulo;
      texto.appendChild(titulo);
      if (t.descripcion) {
        const d = document.createElement('small');
        d.textContent = t.descripcion;
        texto.appendChild(d);
      }

      const editar = boton('Editar', 'secundario', () => {
        const nuevo = window.prompt('Nuevo título', t.titulo);
        if (nuevo !== null) {
          accion(() => api(`/api/tareas/${t.id}`, { method: 'PATCH', body: JSON.stringify({ titulo: nuevo }) }));
        }
      });
      const borrar = boton('Eliminar', 'peligro', () => {
        if (window.confirm(`¿Eliminar "${t.titulo}"?`)) accion(() => api(`/api/tareas/${t.id}`, { method: 'DELETE' }));
      });

      li.append(check, texto, editar, borrar);
      lista.appendChild(li);
    });
  }

  async function cargar() {
    const qs = filtro === '' ? '' : `?completada=${filtro}`;
    const [tareas, todas] = await Promise.all([api(`/api/tareas${qs}`), api('/api/tareas')]);
    render(tareas);
    const hechas = todas.filter((t) => t.completada).length;
    resumen.textContent = `${todas.length} tareas · ${hechas} completadas · ${todas.length - hechas} pendientes`;
  }

  async function accion(fn) {
    mensaje.textContent = '';
    try {
      await fn();
      await cargar();
    } catch (e) {
      mensaje.textContent = e.message;
    }
  }

  async function verificarSalud() {
    try {
      const h = await api('/health');
      const v = /^\d/.test(h.version) ? `v${h.version}` : h.version;
      estado.textContent = `API ${h.estado} · ${v.slice(0, 12)}`;
      estado.className = 'badge ok';
    } catch {
      estado.textContent = 'API no disponible';
      estado.className = 'badge error';
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const body = { titulo: form.titulo.value, descripcion: form.descripcion.value };
    accion(async () => {
      await api('/api/tareas', { method: 'POST', body: JSON.stringify(body) });
      form.reset();
    });
  });

  document.querySelectorAll('.filtros button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.filtros button').forEach((x) => x.classList.remove('activo'));
    b.classList.add('activo');
    filtro = b.dataset.filtro;
    accion(async () => {});
  }));

  verificarSalud();
  accion(async () => {});
}());
