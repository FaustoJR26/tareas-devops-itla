const request = require('supertest');
const { buildTestApp } = require('./helpers');

describe('/health, /metrics y logs', () => {
  let ctx;
  afterEach(() => ctx.cleanup());

  test('/health responde ok y verifica la base de datos', async () => {
    ctx = buildTestApp();
    const r = await request(ctx.app).get('/health');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ estado: 'ok', baseDeDatos: 'ok', version: 'test' });
  });

  test('/health devuelve 503 si la base de datos no responde', async () => {
    ctx = buildTestApp();
    ctx.db.close();
    const r = await request(ctx.app).get('/health');
    expect(r.status).toBe(503);
    expect(r.body.estado).toBe('degradado');
  });

  test('/metrics expone métricas en formato Prometheus', async () => {
    ctx = buildTestApp();
    await request(ctx.app).post('/api/tareas').send({ titulo: 'Medir' });
    await request(ctx.app).get('/api/tareas/999');
    const r = await request(ctx.app).get('/metrics');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toMatch(/text\/plain/);
    expect(r.text).toMatch(/http_requests_total\{method="POST",route="\/api\/tareas",status_code="201"\} 1/);
    expect(r.text).toMatch(/http_request_duration_seconds_bucket/);
    expect(r.text).toMatch(/http_errors_total\{method="GET",route="\/api\/tareas\/:id",status_code="404",class="4xx"\} 1/);
    expect(r.text).toMatch(/tareas_total\{estado="pendiente"\} 1/);
    expect(r.text).toMatch(/app_info\{version="test"\} 1/);
  });

  test('/metrics devuelve 500 si el registro falla', async () => {
    ctx = buildTestApp();
    const { createMetrics } = require('../../src/metrics');
    const metrics = createMetrics({ collectDefault: false });
    metrics.register.metrics = () => Promise.reject(new Error('boom'));
    const { createApp } = require('../../src/app');
    const r = await request(createApp({ metrics })).get('/metrics');
    expect(r.status).toBe(500);
  });

  test('escribe un log JSON por petición con requestId', async () => {
    ctx = buildTestApp();
    const r = await request(ctx.app).get('/api/tareas').set('x-request-id', 'abc-123');
    expect(r.headers['x-request-id']).toBe('abc-123');
    const log = ctx.logs.find((l) => l.msg === 'request completed');
    expect(log).toMatchObject({ level: 'info', method: 'GET', statusCode: 200, requestId: 'abc-123', service: 'tareas-api' });
    expect(typeof log.durationMs).toBe('number');
  });

  test('no registra en logs los scrapes de /metrics ni /health', async () => {
    ctx = buildTestApp();
    await request(ctx.app).get('/health');
    await request(ctx.app).get('/metrics');
    expect(ctx.logs.filter((l) => l.msg === 'request completed')).toHaveLength(0);
  });

  test('endpoints de demo (chaos) generan 500 y latencia cuando están activos', async () => {
    ctx = buildTestApp({ enableChaos: true });
    const e = await request(ctx.app).get('/api/debug/error');
    expect(e.status).toBe(500);
    expect(ctx.logs.find((l) => l.statusCode === 500).level).toBe('error');
    const s = await request(ctx.app).get('/api/debug/lento?ms=20');
    expect(s.body.esperaMs).toBe(20);
    const m = await request(ctx.app).get('/metrics');
    expect(m.text).toMatch(/http_errors_total\{method="GET",route="\/api\/debug\/error",status_code="500",class="5xx"\} 1/);
  });

  test('un error de base de datos devuelve 500 sin filtrar detalles y conserva la ruta en métricas', async () => {
    ctx = buildTestApp();
    ctx.db.close();
    const r = await request(ctx.app).post('/api/tareas').send({ titulo: 'x' });
    expect(r.status).toBe(500);
    expect(r.body).toEqual({ error: 'Error interno del servidor' });
    expect(ctx.logs.find((l) => l.msg === 'unhandled error')).toBeDefined();
    const m = await request(ctx.app).get('/metrics');
    expect(m.text).toMatch(/http_errors_total\{method="POST",route="\/api\/tareas",status_code="500",class="5xx"\} 1/);
  });

  test('endpoints de demo NO existen por defecto', async () => {
    ctx = buildTestApp();
    expect((await request(ctx.app).get('/api/debug/error')).status).toBe(404);
  });
});
