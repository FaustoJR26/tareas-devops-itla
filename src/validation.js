// Pure validation functions (unit tested without HTTP or database).
const TITULO_MAX = 120;
const DESCRIPCION_MAX = 1000;

function parseId(raw) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/**
 * Validates the body of a tarea.
 * @param {object} body request body
 * @param {{ partial?: boolean }} opts partial=true for PATCH (all fields optional)
 * @returns {{ value?: object, errors?: string[] }}
 */
function validateTarea(body, { partial = false } = {}) {
  const errors = [];
  const value = {};
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { errors: ['El cuerpo debe ser un objeto JSON'] };
  }

  if (body.titulo !== undefined || !partial) {
    if (typeof body.titulo !== 'string' || body.titulo.trim() === '') {
      errors.push('El título es obligatorio');
    } else if (body.titulo.trim().length > TITULO_MAX) {
      errors.push(`El título no puede superar ${TITULO_MAX} caracteres`);
    } else {
      value.titulo = body.titulo.trim();
    }
  }

  if (body.descripcion !== undefined) {
    if (typeof body.descripcion !== 'string') {
      errors.push('La descripción debe ser texto');
    } else if (body.descripcion.length > DESCRIPCION_MAX) {
      errors.push(`La descripción no puede superar ${DESCRIPCION_MAX} caracteres`);
    } else {
      value.descripcion = body.descripcion.trim();
    }
  }

  if (body.completada !== undefined) {
    if (typeof body.completada !== 'boolean') errors.push('"completada" debe ser booleano');
    else value.completada = body.completada;
  }

  if (partial && errors.length === 0 && Object.keys(value).length === 0) {
    errors.push('No se enviaron campos para actualizar');
  }

  return errors.length ? { errors } : { value };
}

module.exports = { validateTarea, parseId, TITULO_MAX, DESCRIPCION_MAX };
