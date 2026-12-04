// REST CRUD for /api/tareas.
const express = require('express');
const { validateTarea, parseId } = require('../validation');

function tareasRouter({ repo, onChange = () => {} }) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const { completada } = req.query;
    if (completada !== undefined && completada !== 'true' && completada !== 'false') {
      return res.status(400).json({ error: 'El filtro "completada" debe ser true o false' });
    }
    res.json(repo.list({ completada: completada === undefined ? undefined : completada === 'true' }));
  });

  router.get('/:id', (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Id inválido' });
    const tarea = repo.get(id);
    if (!tarea) return res.status(404).json({ error: 'Tarea no encontrada' });
    res.json(tarea);
  });

  router.post('/', (req, res) => {
    const { value, errors } = validateTarea(req.body);
    if (errors) return res.status(400).json({ error: errors.join('. '), detalles: errors });
    const tarea = repo.create(value);
    onChange();
    res.status(201).location(`/api/tareas/${tarea.id}`).json(tarea);
  });

  // PUT replaces the editable fields; PATCH updates only the fields that are sent.
  const actualizar = (partial) => (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Id inválido' });
    const { value, errors } = validateTarea(req.body, { partial });
    if (errors) return res.status(400).json({ error: errors.join('. '), detalles: errors });
    const cambios = partial ? value : { descripcion: '', completada: false, ...value };
    const tarea = repo.update(id, cambios);
    if (!tarea) return res.status(404).json({ error: 'Tarea no encontrada' });
    onChange();
    res.json(tarea);
  };
  router.put('/:id', actualizar(false));
  router.patch('/:id', actualizar(true));

  router.delete('/:id', (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Id inválido' });
    if (!repo.remove(id)) return res.status(404).json({ error: 'Tarea no encontrada' });
    onChange();
    res.status(204).end();
  });

  return router;
}

module.exports = { tareasRouter };
