// 404 for unknown API routes and a central error handler (never leaks stack traces).
function notFound(req, res) {
  res.status(404).json({ error: 'Recurso no encontrado' });
}

function errorHandler(logger) {
  // Express identifies error handlers by their 4 arguments.
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'JSON inválido' });
    }
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500) logger.error({ err, requestId: req.id }, 'unhandled error');
    res.status(status).json({ error: status >= 500 ? 'Error interno del servidor' : err.message });
  };
}

module.exports = { notFound, errorHandler };
