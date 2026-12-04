const { errorHandler, notFound } = require('../../src/middleware/errors');

function fakeRes() {
  const res = { statusCode: 200, body: undefined };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}

describe('middleware de errores', () => {
  const logger = { error: jest.fn() };

  test('notFound responde 404', () => {
    const res = fakeRes();
    notFound({}, res);
    expect(res.statusCode).toBe(404);
  });

  test('errores 500 no filtran detalles internos y se registran', () => {
    const res = fakeRes();
    errorHandler(logger)(new Error('secreto interno'), { id: 'r1' }, res, () => {});
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Error interno del servidor' });
    expect(logger.error).toHaveBeenCalled();
  });

  test('errores 4xx conservan su mensaje', () => {
    const res = fakeRes();
    const err = Object.assign(new Error('Payload demasiado grande'), { status: 413 });
    errorHandler(logger)(err, {}, res, () => {});
    expect(res.statusCode).toBe(413);
    expect(res.body.error).toBe('Payload demasiado grande');
  });

  test('JSON mal formado devuelve 400', () => {
    const res = fakeRes();
    errorHandler(logger)({ type: 'entity.parse.failed' }, {}, res, () => {});
    expect(res.statusCode).toBe(400);
  });
});
