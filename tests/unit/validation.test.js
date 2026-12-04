const { validateTarea, parseId, TITULO_MAX, DESCRIPCION_MAX } = require('../../src/validation');

describe('validateTarea (creación)', () => {
  test('acepta un título válido y lo recorta', () => {
    expect(validateTarea({ titulo: '  Configurar CI  ' })).toEqual({ value: { titulo: 'Configurar CI' } });
  });

  test('rechaza título vacío o ausente', () => {
    expect(validateTarea({}).errors).toContain('El título es obligatorio');
    expect(validateTarea({ titulo: '   ' }).errors).toContain('El título es obligatorio');
    expect(validateTarea({ titulo: 42 }).errors).toContain('El título es obligatorio');
  });

  test('rechaza título demasiado largo', () => {
    const r = validateTarea({ titulo: 'x'.repeat(TITULO_MAX + 1) });
    expect(r.errors[0]).toMatch(/no puede superar/);
  });

  test('valida descripción y completada', () => {
    expect(validateTarea({ titulo: 'a', descripcion: 5 }).errors).toContain('La descripción debe ser texto');
    expect(validateTarea({ titulo: 'a', descripcion: 'x'.repeat(DESCRIPCION_MAX + 1) }).errors[0]).toMatch(/descripción no puede/);
    expect(validateTarea({ titulo: 'a', completada: 'si' }).errors).toContain('"completada" debe ser booleano');
    expect(validateTarea({ titulo: 'a', descripcion: ' d ', completada: true }).value)
      .toEqual({ titulo: 'a', descripcion: 'd', completada: true });
  });

  test('rechaza cuerpos que no son objetos', () => {
    expect(validateTarea(null).errors).toEqual(['El cuerpo debe ser un objeto JSON']);
    expect(validateTarea([1, 2]).errors).toEqual(['El cuerpo debe ser un objeto JSON']);
  });
});

describe('validateTarea (parcial / PATCH)', () => {
  test('permite enviar solo completada', () => {
    expect(validateTarea({ completada: true }, { partial: true })).toEqual({ value: { completada: true } });
  });

  test('exige al menos un campo', () => {
    expect(validateTarea({}, { partial: true }).errors).toEqual(['No se enviaron campos para actualizar']);
  });

  test('si se envía título vacío en PATCH también es error', () => {
    expect(validateTarea({ titulo: '' }, { partial: true }).errors).toContain('El título es obligatorio');
  });
});

describe('parseId', () => {
  test.each([['1', 1], ['25', 25]])('"%s" -> %d', (raw, id) => expect(parseId(raw)).toBe(id));
  test.each(['0', '-3', 'abc', '1.5', ''])('"%s" es inválido', (raw) => expect(parseId(raw)).toBeNull());
});
