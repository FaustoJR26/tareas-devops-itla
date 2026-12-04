// Entry point: wires real dependencies and handles graceful shutdown.
const { loadConfig } = require('./config');
const { createLogger } = require('./logger');
const { openDatabase } = require('./db');
const { createMetrics } = require('./metrics');
const { createApp } = require('./app');

const config = loadConfig();
const logger = createLogger({ level: config.logLevel, appVersion: config.appVersion });
const db = openDatabase(config.dbPath);
const app = createApp({
  db,
  logger,
  metrics: createMetrics(),
  enableChaos: config.enableChaos,
  appVersion: config.appVersion
});

const server = app.listen(config.port, () => {
  logger.info({ port: config.port, dbPath: config.dbPath, env: config.nodeEnv }, 'server started');
});

function shutdown(signal) {
  logger.info({ signal }, 'shutting down');
  server.close(() => {
    db.close();
    logger.info('bye');
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
