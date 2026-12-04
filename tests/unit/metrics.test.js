const { createMetrics, routeLabel } = require('../../src/metrics');

describe('routeLabel', () => {
  test('usa el patrón de la ruta (baja cardinalidad)', () => {
    expect(routeLabel({ baseUrl: '/api/tareas', route: { path: '/:id' } })).toBe('/api/tareas/:id');
    expect(routeLabel({ route: { path: '/health' } })).toBe('/health');
    expect(routeLabel({ baseUrl: '/api/tareas', route: { path: '/' } })).toBe('/api/tareas');
    expect(routeLabel({ baseUrl: '', routeBase: '/api/tareas', route: { path: '/:id' } })).toBe('/api/tareas/:id');
  });

  test('rutas sin coincidencia se agrupan como "unmatched"', () => {
    expect(routeLabel({ originalUrl: '/x/123' })).toBe('unmatched');
  });
});

describe('createMetrics', () => {
  test('cada instancia tiene su propio registro', async () => {
    const a = createMetrics({ collectDefault: false });
    const b = createMetrics({ collectDefault: false });
    a.httpRequestsTotal.inc({ method: 'GET', route: '/health', status_code: '200' });
    expect(await a.register.metrics()).toMatch(/http_requests_total\{method="GET",route="\/health",status_code="200"\} 1/);
    expect(await b.register.metrics()).not.toMatch(/route="\/health"/);
  });

  test('incluye métricas por defecto de proceso (memoria)', async () => {
    const m = createMetrics();
    expect(await m.register.metrics()).toMatch(/process_resident_memory_bytes/);
  });
});
