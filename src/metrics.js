// Prometheus metrics with prom-client. Each app instance gets its own Registry
// so tests can create many apps without "metric already registered" errors.
const client = require('prom-client');

function createMetrics({ collectDefault = true } = {}) {
  const register = new client.Registry();
  if (collectDefault) {
    // process_resident_memory_bytes, nodejs_heap_size_used_bytes, event loop lag, etc.
    client.collectDefaultMetrics({ register });
  }

  const httpRequestsTotal = new client.Counter({
    name: 'http_requests_total',
    help: 'Total de peticiones HTTP por método, ruta y código de estado',
    labelNames: ['method', 'route', 'status_code'],
    registers: [register]
  });

  const httpRequestDuration = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'Latencia de las peticiones HTTP en segundos',
    labelNames: ['method', 'route', 'status_code'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [register]
  });

  const httpErrorsTotal = new client.Counter({
    name: 'http_errors_total',
    help: 'Total de respuestas HTTP con error (4xx y 5xx)',
    labelNames: ['method', 'route', 'status_code', 'class'],
    registers: [register]
  });

  const tareasGauge = new client.Gauge({
    name: 'tareas_total',
    help: 'Cantidad de tareas almacenadas por estado',
    labelNames: ['estado'],
    registers: [register]
  });

  const appInfo = new client.Gauge({
    name: 'app_info',
    help: 'Información de la versión desplegada',
    labelNames: ['version'],
    registers: [register]
  });

  return { register, httpRequestsTotal, httpRequestDuration, httpErrorsTotal, tareasGauge, appInfo };
}

/** Route label with low cardinality: uses the Express route pattern, never the raw URL. */
function routeLabel(req) {
  if (req.route && req.route.path) {
    // routeBase is saved when entering the router: Express resets baseUrl
    // when an error leaves the router, which would lose the "/api/tareas" prefix.
    const base = req.routeBase || req.baseUrl || '';
    // "/api/tareas" + "/" -> "/api/tareas" (no trailing slash)
    return base && req.route.path === '/' ? base : base + req.route.path;
  }
  return 'unmatched';
}

module.exports = { createMetrics, routeLabel };
