// Data access for "tareas". Keeps SQL out of the HTTP layer.
function toTarea(row) {
  if (!row) return null;
  return {
    id: row.id,
    titulo: row.titulo,
    descripcion: row.descripcion,
    completada: row.completada === 1,
    creadaEn: row.creada_en,
    actualizadaEn: row.actualizada_en
  };
}

function createTareasRepository(db) {
  const stmts = {
    list: db.prepare('SELECT * FROM tareas ORDER BY id'),
    listByEstado: db.prepare('SELECT * FROM tareas WHERE completada = ? ORDER BY id'),
    get: db.prepare('SELECT * FROM tareas WHERE id = ?'),
    insert: db.prepare('INSERT INTO tareas (titulo, descripcion, completada) VALUES (@titulo, @descripcion, @completada)'),
    update: db.prepare(`UPDATE tareas
                           SET titulo = @titulo, descripcion = @descripcion, completada = @completada,
                               actualizada_en = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                         WHERE id = @id`),
    remove: db.prepare('DELETE FROM tareas WHERE id = ?'),
    count: db.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(completada), 0) AS completadas FROM tareas')
  };

  return {
    list({ completada } = {}) {
      const rows = completada === undefined ? stmts.list.all() : stmts.listByEstado.all(completada ? 1 : 0);
      return rows.map(toTarea);
    },
    get(id) {
      return toTarea(stmts.get.get(id));
    },
    create({ titulo, descripcion = '', completada = false }) {
      const info = stmts.insert.run({ titulo, descripcion, completada: completada ? 1 : 0 });
      return this.get(info.lastInsertRowid);
    },
    update(id, cambios) {
      const actual = this.get(id);
      if (!actual) return null;
      const nueva = { ...actual, ...cambios };
      stmts.update.run({ id, titulo: nueva.titulo, descripcion: nueva.descripcion, completada: nueva.completada ? 1 : 0 });
      return this.get(id);
    },
    remove(id) {
      return stmts.remove.run(id).changes > 0;
    },
    stats() {
      const { total, completadas } = stmts.count.get();
      return { total, completadas, pendientes: total - completadas };
    }
  };
}

module.exports = { createTareasRepository, toTarea };
