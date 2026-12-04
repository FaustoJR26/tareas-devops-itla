const request = require('supertest');
const { buildTestApp } = require('./helpers');

describe('API REST /api/tareas (Express + SQLite real)', () => {
  let ctx;
  beforeEach(() => { ctx = buildTestApp(); });
  afterEach(() => ctx.cleanup());

  const crear = (body) => request(ctx.app).post('/api/tareas').send(body);

  test('flujo CRUD completo', async () => {
    const creada = await crear({ titulo: 'Configurar pipeline', descripcion: 'GitHub Actions' });
    expect(creada.status).toBe(201);
    expect(creada.headers.location).toBe(`/api/tareas/${creada.body.id}`);
    expect(creada.body).toMatchObject({ titulo: 'Configurar pipeline', descripcion: 'GitHub Actions', completada: false });

    const id = creada.body.id;
    expect((await request(ctx.app).get(`/api/tareas/${id}`)).body.titulo).toBe('Configurar pipeline');

    const patch = await request(ctx.app).patch(`/api/tareas/${id}`).send({ completada: true });
    expect(patch.status).toBe(200);
    expect(patch.body).toMatchObject({ completada: true, descripcion: 'GitHub Actions' });

    const put = await request(ctx.app).put(`/api/tareas/${id}`).send({ titulo: 'Pipeline listo' });
    expect(put.body).toMatchObject({ titulo: 'Pipeline listo', descripcion: '', completada: false });

    expect((await request(ctx.app).delete(`/api/tareas/${id}`)).status).toBe(204);
    expect((await request(ctx.app).get(`/api/tareas/${id}`)).status).toBe(404);
  });

  test('los datos quedan persistidos en el archivo SQLite', async () => {
    await crear({ titulo: 'Persistente' });
    const fila = ctx.db.prepare('SELECT titulo, completada FROM tareas').get();
    expect(fila).toEqual({ titulo: 'Persistente', completada: 0 });
  });

  test('lista y filtra por estado', async () => {
    await crear({ titulo: 'A' });
    await crear({ titulo: 'B', completada: true });
    expect((await request(ctx.app).get('/api/tareas')).body).toHaveLength(2);
    const hechas = await request(ctx.app).get('/api/tareas?completada=true');
    expect(hechas.body.map((t) => t.titulo)).toEqual(['B']);
    expect((await request(ctx.app).get('/api/tareas?completada=quizas')).status).toBe(400);
  });

  test('valida entradas y devuelve 400', async () => {
    const r = await crear({});
    expect(r.status).toBe(400);
    expect(r.body.detalles).toContain('El título es obligatorio');
    expect((await crear({ titulo: 'x'.repeat(121) })).status).toBe(400);
    expect((await request(ctx.app).patch('/api/tareas/1').send({})).status).toBe(400);
    expect((await request(ctx.app).get('/api/tareas/abc')).status).toBe(400);
    expect((await request(ctx.app).put('/api/tareas/0').send({ titulo: 'x' })).status).toBe(400);
    expect((await request(ctx.app).delete('/api/tareas/-1')).status).toBe(400);
  });

  test('devuelve 404 para tareas inexistentes', async () => {
    expect((await request(ctx.app).get('/api/tareas/99')).status).toBe(404);
    expect((await request(ctx.app).patch('/api/tareas/99').send({ completada: true })).status).toBe(404);
    expect((await request(ctx.app).delete('/api/tareas/99')).status).toBe(404);
  });

  test('JSON mal formado devuelve 400 y rutas API desconocidas 404', async () => {
    const r = await request(ctx.app).post('/api/tareas').set('Content-Type', 'application/json').send('{"titulo":');
    expect(r.status).toBe(400);
    expect(r.body.error).toBe('JSON inválido');
    expect((await request(ctx.app).get('/api/no-existe')).status).toBe(404);
  });

  test('sirve el frontend estático con cabeceras de seguridad', async () => {
    const r = await request(ctx.app).get('/');
    expect(r.status).toBe(200);
    expect(r.text).toMatch(/Gestor de tareas/);
    expect(r.headers['content-security-policy']).toBeDefined();
    expect(r.headers['x-powered-by']).toBeUndefined();
  });

  test('la app por defecto funciona con SQLite en memoria', async () => {
    const { createApp } = require('../../src/app');
    const r = await request(createApp()).post('/api/tareas').send({ titulo: 'memoria' });
    expect(r.status).toBe(201);
  });
});
