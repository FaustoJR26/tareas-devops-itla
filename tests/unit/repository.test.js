const { openDatabase, isHealthy } = require('../../src/db');
const { createTareasRepository, toTarea } = require('../../src/repositories/tareasRepository');

describe('tareasRepository (SQLite en memoria)', () => {
  let db;
  let repo;
  beforeEach(() => {
    db = openDatabase(':memory:');
    repo = createTareasRepository(db);
  });
  afterEach(() => db.close());

  test('crea, obtiene y lista tareas', () => {
    const t = repo.create({ titulo: 'A' });
    expect(t).toMatchObject({ id: 1, titulo: 'A', descripcion: '', completada: false });
    expect(typeof t.creadaEn).toBe('string');
    repo.create({ titulo: 'B', completada: true });
    expect(repo.list()).toHaveLength(2);
    expect(repo.list({ completada: true }).map((x) => x.titulo)).toEqual(['B']);
    expect(repo.list({ completada: false }).map((x) => x.titulo)).toEqual(['A']);
  });

  test('actualiza parcialmente y devuelve null si no existe', () => {
    const t = repo.create({ titulo: 'A', descripcion: 'd' });
    expect(repo.update(t.id, { completada: true })).toMatchObject({ titulo: 'A', descripcion: 'd', completada: true });
    expect(repo.update(999, { titulo: 'x' })).toBeNull();
  });

  test('elimina y calcula estadísticas', () => {
    const a = repo.create({ titulo: 'A', completada: true });
    repo.create({ titulo: 'B' });
    expect(repo.stats()).toEqual({ total: 2, completadas: 1, pendientes: 1 });
    expect(repo.remove(a.id)).toBe(true);
    expect(repo.remove(a.id)).toBe(false);
    expect(repo.stats()).toEqual({ total: 1, completadas: 0, pendientes: 1 });
  });

  test('isHealthy detecta una conexión cerrada', () => {
    expect(isHealthy(db)).toBe(true);
    const otra = openDatabase(':memory:');
    otra.close();
    expect(isHealthy(otra)).toBe(false);
  });

  test('toTarea(null) devuelve null', () => {
    expect(toTarea(undefined)).toBeNull();
  });
});
