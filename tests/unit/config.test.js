const path = require('path');
const { loadConfig } = require('../../src/config');

describe('loadConfig', () => {
  test('usa valores por defecto razonables', () => {
    const c = loadConfig({});
    expect(c.port).toBe(3000);
    expect(c.nodeEnv).toBe('development');
    expect(c.logLevel).toBe('info');
    expect(c.enableChaos).toBe(false);
    expect(c.dbPath).toBe(path.join(process.cwd(), 'data', 'tareas.db'));
  });

  test('lee variables de entorno', () => {
    const c = loadConfig({ PORT: '8080', NODE_ENV: 'production', DB_PATH: '/data/x.db', LOG_LEVEL: 'debug', ENABLE_CHAOS: 'true', APP_VERSION: 'abc' });
    expect(c).toMatchObject({ port: 8080, nodeEnv: 'production', dbPath: '/data/x.db', logLevel: 'debug', enableChaos: true, appVersion: 'abc' });
  });

  test('en entorno de pruebas el log es silencioso', () => {
    expect(loadConfig({ NODE_ENV: 'test' }).logLevel).toBe('silent');
  });

  test.each(['abc', '0', '70000'])('PORT=%s lanza error', (port) => {
    expect(() => loadConfig({ PORT: port })).toThrow(/PORT inválido/);
  });
});
