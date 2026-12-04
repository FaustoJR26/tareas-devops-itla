// Structured JSON logger (pino). Logs go to stdout so Docker/Alloy can ship them to Loki.
const pino = require('pino');

function createLogger({ level = 'info', appVersion = 'dev', destination } = {}) {
  const options = {
    level,
    base: { service: 'tareas-api', version: appVersion },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      // "level":"info" instead of the numeric level: easier to filter in Grafana/Loki.
      level: (label) => ({ level: label })
    }
  };
  return destination ? pino(options, destination) : pino(options);
}

module.exports = { createLogger };
