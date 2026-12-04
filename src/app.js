// Express application factory: REST API + static frontend + /health + /metrics.
const express = require('express');
const helmet = require('helmet');
const path = require('path');
const { openDatabase, isHealthy } = require('./db');
const { createTareasRepository } = require('./repositories/tareasRepository');
const { createMetrics } = require('./metrics');
const { createLogger } = require('./logger');
const { observability } = require('./middleware/observability');
const { notFound, errorHandler } = require('./middleware/errors');
const { tareasRouter } = require('./routes/tareas');

function createApp(options = {}) {
  const {
    db = openDatabase(':memory:'),
    logger = createLogger({ level: 'silent' }),
    metrics = createMetrics({ collectDefault: false }),
    enableChaos = false,
    appVersion = 'dev'
  } = options;

  const repo = createTareasRepository(db);
  const app = express();
  app.disable('x-powered-by');
  app.locals.db = db;

  const refreshTareasGauge = () => {
    const s = repo.stats();
    metrics.tareasGauge.set({ estado: 'completada' }, s.completadas);
    metrics.tareasGauge.set({ estado: 'pendiente' }, s.pendientes);
  };
  refreshTareasGauge();
  metrics.appInfo.set({ version: appVersion }, 1);

  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  app.use(observability({ logger, metrics }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // Liveness + readiness: also checks that SQLite answers.
  app.get('/health', (req, res) => {
    const dbOk = isHealthy(db);
    res.status(dbOk ? 200 : 503).json({
      estado: dbOk ? 'ok' : 'degradado',
      baseDeDatos: dbOk ? 'ok' : 'error',
      version: appVersion,
      uptimeSegundos: Math.round(process.uptime())
    });
  });

  app.get('/metrics', async (req, res, next) => {
    try {
      res.set('Content-Type', metrics.register.contentType);
      res.end(await metrics.register.metrics());
    } catch (err) {
      next(err);
    }
  });

  const rememberBase = (req, _res, next) => { req.routeBase = req.baseUrl; next(); };
  app.use('/api/tareas', rememberBase, tareasRouter({ repo, onChange: refreshTareasGauge }));

  if (enableChaos) {
    // Demo-only endpoints to trigger the Prometheus alerts in front of the class.
    app.get('/api/debug/error', (req, res) => res.status(500).json({ error: 'Error simulado para la demo' }));
    app.get('/api/debug/lento', (req, res) => {
      const ms = Math.min(Number(req.query.ms) || 1500, 5000);
      setTimeout(() => res.json({ esperaMs: ms }), ms);
    });
  }

  app.use('/api', notFound);
  app.use(errorHandler(logger));
  return app;
}

module.exports = { createApp };
