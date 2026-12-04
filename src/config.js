// Centralized configuration read from environment variables (12-factor style).
const path = require('path');

function loadConfig(env = process.env) {
  const port = Number.parseInt(env.PORT || '3000', 10);
  if (Number.isNaN(port) || port <= 0 || port > 65535) {
    throw new Error(`PORT inválido: ${env.PORT}`);
  }
  return {
    port,
    nodeEnv: env.NODE_ENV || 'development',
    dbPath: env.DB_PATH || path.join(process.cwd(), 'data', 'tareas.db'),
    logLevel: env.LOG_LEVEL || (env.NODE_ENV === 'test' ? 'silent' : 'info'),
    // Exposes /api/debug/* endpoints used ONLY to demo the alerts. Off by default.
    enableChaos: env.ENABLE_CHAOS === 'true',
    appVersion: env.APP_VERSION || require('../package.json').version
  };
}

module.exports = { loadConfig };
