const { Writable } = require('stream');
const { createLogger } = require('../../src/logger');

function memoryStream(lines) {
  return new Writable({ write(chunk, _enc, cb) { lines.push(chunk.toString()); cb(); } });
}

describe('createLogger', () => {
  test('usa nivel info por defecto', () => {
    expect(createLogger().level).toBe('info');
  });

  test('escribe JSON estructurado con nivel textual, servicio y versión', () => {
    const lines = [];
    const logger = createLogger({ level: 'info', appVersion: '1.2.3', destination: memoryStream(lines) });
    logger.info({ requestId: 'r1' }, 'hola');
    const log = JSON.parse(lines[0]);
    expect(log).toMatchObject({ level: 'info', service: 'tareas-api', version: '1.2.3', requestId: 'r1', msg: 'hola' });
    expect(new Date(log.time).toISOString()).toBe(log.time);
  });

  test('respeta el nivel configurado', () => {
    const lines = [];
    const logger = createLogger({ level: 'warn', destination: memoryStream(lines) });
    logger.info('no se escribe');
    logger.warn('sí se escribe');
    expect(lines).toHaveLength(1);
  });
});
