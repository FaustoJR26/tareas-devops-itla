// Records a JSON log line and Prometheus metrics for every request.
const { randomUUID } = require('crypto');
const { routeLabel } = require('../metrics');

function observability({ logger, metrics }) {
  return (req, res, next) => {
    const start = process.hrtime.bigint();
    req.id = req.get('x-request-id') || randomUUID();
    res.set('x-request-id', req.id);

    res.on('finish', () => {
      const seconds = Number(process.hrtime.bigint() - start) / 1e9;
      const labels = { method: req.method, route: routeLabel(req), status_code: String(res.statusCode) };
      metrics.httpRequestsTotal.inc(labels);
      metrics.httpRequestDuration.observe(labels, seconds);
      if (res.statusCode >= 400) {
        metrics.httpErrorsTotal.inc({ ...labels, class: res.statusCode >= 500 ? '5xx' : '4xx' });
      }
      // Do not flood the logs with Prometheus scrapes / healthchecks.
      if (req.path === '/metrics' || req.path === '/health') return;
      const log = res.statusCode >= 500 ? logger.error : res.statusCode >= 400 ? logger.warn : logger.info;
      log.call(logger, {
        requestId: req.id,
        method: req.method,
        route: labels.route,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Math.round(seconds * 1000 * 100) / 100
      }, 'request completed');
    });
    next();
  };
}

module.exports = { observability };
