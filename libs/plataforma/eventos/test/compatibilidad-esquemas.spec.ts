import { REGLAS_COMPATIBILIDAD, textoCanonico, verificarCompatibilidad, VERSIONES_ANTERIORES_COMPARADAS } from '../src/domain/compatibilidad-esquemas.js';

const texto = { type: 'string' };
const numero = { type: 'number' };

const objeto = (properties: Record<string, object>, required: string[] = Object.keys(properties)) => ({ type: 'object', properties, required, additionalProperties: false });

/** `cita.creada` v1 de TR-CA-231. */
const citaCreada = objeto({ fecha_hora: texto, profesional_id: texto });

describe('verificarCompatibilidad (TR-RF-094, TR-RNF-117)', () => {
  it('compara con las 2 versiones anteriores', () => {
    expect(VERSIONES_ANTERIORES_COMPARADAS).toBe(2);
  });

  it('un esquema igual al anterior no rompe nada, aunque sus claves vengan en otro orden', () => {
    const reordenado = { required: ['profesional_id', 'fecha_hora'].reverse(), additionalProperties: false, properties: { profesional_id: texto, fecha_hora: texto }, type: 'object' };
    expect(verificarCompatibilidad(citaCreada, reordenado)).toEqual([]);
  });

  describe('cambios permitidos', () => {
    it('TR-CA-231: agregar el campo opcional modalidad', () => {
      const conModalidad = objeto({ fecha_hora: texto, profesional_id: texto, modalidad: texto }, ['fecha_hora', 'profesional_id']);
      expect(verificarCompatibilidad(citaCreada, conModalidad)).toEqual([]);
    });

    it('quitar un campo opcional', () => {
      const conOpcional = objeto({ fecha_hora: texto, modalidad: texto }, ['fecha_hora']);
      expect(verificarCompatibilidad(conOpcional, objeto({ fecha_hora: texto }))).toEqual([]);
    });

    it('ampliar un enum', () => {
      const anterior = objeto({ modalidad: { enum: ['PRESENCIAL', 'VIRTUAL'] } });
      const nueva = objeto({ modalidad: { enum: ['PRESENCIAL', 'VIRTUAL', 'DOMICILIO'] } });
      expect(verificarCompatibilidad(anterior, nueva)).toEqual([]);
    });
  });

  describe('cambios rechazados', () => {
    it('TR-CA-232: quitar el obligatorio profesional_id nombra el campo y la regla', () => {
      expect(verificarCompatibilidad(citaCreada, objeto({ fecha_hora: texto }))).toEqual([
        { ruta: 'profesional_id', regla: REGLAS_COMPATIBILIDAD.campoObligatorioEliminado },
      ]);
    });

    it('volver opcional un campo obligatorio', () => {
      expect(verificarCompatibilidad(citaCreada, objeto({ fecha_hora: texto, profesional_id: texto }, ['fecha_hora']))).toEqual([
        { ruta: 'profesional_id', regla: REGLAS_COMPATIBILIDAD.campoObligatorioVueltoOpcional },
      ]);
    });

    it('cambiar string por number', () => {
      expect(verificarCompatibilidad(citaCreada, objeto({ fecha_hora: texto, profesional_id: numero }))).toEqual([
        { ruta: 'profesional_id', regla: REGLAS_COMPATIBILIDAD.tipoCambiado },
      ]);
    });

    it('volver obligatorio un campo que existía como opcional', () => {
      const conOpcional = objeto({ fecha_hora: texto, modalidad: texto }, ['fecha_hora']);
      expect(verificarCompatibilidad(conOpcional, objeto({ fecha_hora: texto, modalidad: texto }))).toEqual([
        { ruta: 'modalidad', regla: REGLAS_COMPATIBILIDAD.campoVueltoObligatorio },
      ]);
    });

    it('agregar un campo obligatorio nuevo', () => {
      expect(verificarCompatibilidad(citaCreada, objeto({ fecha_hora: texto, profesional_id: texto, sede_id: texto }))).toEqual([
        { ruta: 'sede_id', regla: REGLAS_COMPATIBILIDAD.campoObligatorioNuevo },
      ]);
    });

    it('reducir un enum', () => {
      const anterior = objeto({ modalidad: { enum: ['PRESENCIAL', 'VIRTUAL'] } });
      expect(verificarCompatibilidad(anterior, objeto({ modalidad: { enum: ['PRESENCIAL'] } }))).toEqual([
        { ruta: 'modalidad', regla: REGLAS_COMPATIBILIDAD.enumReducido },
      ]);
    });

    it('cambiar entre enum y type, en los dos sentidos', () => {
      const conEnum = objeto({ modalidad: { enum: ['PRESENCIAL'] } });
      const conTipo = objeto({ modalidad: texto });
      const ruptura = [{ ruta: 'modalidad', regla: REGLAS_COMPATIBILIDAD.cambioEntreEnumYTipo }];
      expect(verificarCompatibilidad(conEnum, conTipo)).toEqual(ruptura);
      expect(verificarCompatibilidad(conTipo, conEnum)).toEqual(ruptura);
    });

    it('cambiar el tipo de la raíz se informa en $ y no sigue hacia adentro', () => {
      expect(verificarCompatibilidad(citaCreada, { type: 'array', items: texto })).toEqual([{ ruta: '$', regla: REGLAS_COMPATIBILIDAD.tipoCambiado }]);
    });

    it('junta todas las rupturas de una versión', () => {
      const nueva = objeto({ fecha_hora: numero, sede_id: texto });
      expect(verificarCompatibilidad(citaCreada, nueva)).toEqual([
        { ruta: 'fecha_hora', regla: REGLAS_COMPATIBILIDAD.tipoCambiado },
        { ruta: 'profesional_id', regla: REGLAS_COMPATIBILIDAD.campoObligatorioEliminado },
        { ruta: 'sede_id', regla: REGLAS_COMPATIBILIDAD.campoObligatorioNuevo },
      ]);
    });
  });

  describe('objetos anidados y arreglos', () => {
    const conTitular = (titular: object) => objeto({ titular });

    it('recorre objetos anidados y arma la ruta con puntos', () => {
      const anterior = conTitular(objeto({ documento: texto, nombre: texto }));
      expect(verificarCompatibilidad(anterior, conTitular(objeto({ documento: numero })))).toEqual([
        { ruta: 'titular.documento', regla: REGLAS_COMPATIBILIDAD.tipoCambiado },
        { ruta: 'titular.nombre', regla: REGLAS_COMPATIBILIDAD.campoObligatorioEliminado },
      ]);
    });

    it('recorre los items de un arreglo', () => {
      const conLineas = (linea: object) => objeto({ lineas: { type: 'array', items: linea } });
      const anterior = conLineas(objeto({ codigo: texto }));
      expect(verificarCompatibilidad(anterior, conLineas(objeto({ codigo: texto, cantidad: numero })))).toEqual([
        { ruta: 'lineas[].cantidad', regla: REGLAS_COMPATIBILIDAD.campoObligatorioNuevo },
      ]);
      expect(verificarCompatibilidad(anterior, objeto({ lineas: { type: 'array', items: numero } }))).toEqual([
        { ruta: 'lineas[]', regla: REGLAS_COMPATIBILIDAD.tipoCambiado },
      ]);
    });

    it('un campo obligatorio sin entrada en properties también cuenta', () => {
      const anterior = { type: 'object', required: ['fecha_hora'] };
      expect(verificarCompatibilidad(anterior, { type: 'object' })).toEqual([{ ruta: 'fecha_hora', regla: REGLAS_COMPATIBILIDAD.campoObligatorioEliminado }]);
    });
  });

  describe('esquemas no verificables', () => {
    const noVerificable = [{ ruta: 'profesional_id', regla: REGLAS_COMPATIBILIDAD.esquemaNoVerificable }];

    it.each(['oneOf', 'anyOf', 'allOf'])('rechaza %s en la versión nueva', (palabra) => {
      const nueva = objeto({ fecha_hora: texto, profesional_id: { [palabra]: [texto, { type: 'null' }] } });
      expect(verificarCompatibilidad(citaCreada, nueva)).toEqual(noVerificable);
    });

    it('rechaza $ref', () => {
      expect(verificarCompatibilidad(citaCreada, objeto({ fecha_hora: texto, profesional_id: { $ref: '#/definitions/uuid' } }))).toEqual(noVerificable);
    });

    it('también si la palabra está en la versión anterior, en la raíz, en un arreglo o en additionalProperties', () => {
      const anterior = objeto({ fecha_hora: texto, profesional_id: { anyOf: [texto, { type: 'null' }] } });
      expect(verificarCompatibilidad(anterior, citaCreada)).toEqual(noVerificable);
      expect(verificarCompatibilidad(citaCreada, { oneOf: [citaCreada] })).toEqual([{ ruta: '$', regla: REGLAS_COMPATIBILIDAD.esquemaNoVerificable }]);
      expect(verificarCompatibilidad(citaCreada, objeto({ lineas: { type: 'array', items: { allOf: [texto] } } }, []))).toEqual([
        { ruta: 'lineas[]', regla: REGLAS_COMPATIBILIDAD.esquemaNoVerificable },
      ]);
      expect(verificarCompatibilidad(citaCreada, { ...citaCreada, additionalProperties: { $ref: '#/x' } })).toEqual([
        { ruta: '$', regla: REGLAS_COMPATIBILIDAD.esquemaNoVerificable },
      ]);
    });

    it('un campo que se llama como la palabra no es la palabra', () => {
      const conCampo = objeto({ fecha_hora: texto, profesional_id: texto, anyOf: texto }, ['fecha_hora', 'profesional_id']);
      expect(verificarCompatibilidad(citaCreada, conCampo)).toEqual([]);
    });

    it('no repite la misma ruptura cuando la palabra está en las dos versiones', () => {
      const conAnyOf = objeto({ fecha_hora: texto, profesional_id: { anyOf: [texto] } });
      const conOtroAnyOf = objeto({ fecha_hora: texto, profesional_id: { anyOf: [texto, { type: 'null' }] } });
      expect(verificarCompatibilidad(conAnyOf, conOtroAnyOf)).toEqual(noVerificable);
    });

    it('SP-13: un campo idéntico en las dos versiones es compatible aunque use la palabra, y los demás se siguen comparando', () => {
      const profesional_id = { anyOf: [texto, { type: 'null' }] };
      const conTipos = (...tipos: string[]) => objeto({ profesional_id, tipo: { enum: tipos } });
      expect(verificarCompatibilidad(conTipos('BOLETA'), conTipos('BOLETA', 'PEDIDO'))).toEqual([]);
      expect(verificarCompatibilidad(conTipos('BOLETA', 'PEDIDO'), conTipos('BOLETA'))).toEqual([{ ruta: 'tipo', regla: REGLAS_COMPATIBILIDAD.enumReducido }]);
    });
  });
});

describe('textoCanonico', () => {
  it('ordena las claves en todos los niveles y conserva el orden de los arreglos', () => {
    expect(textoCanonico({ b: 1, a: { d: [2, 1], c: null } })).toBe('{"a":{"c":null,"d":[2,1]},"b":1}');
    expect(textoCanonico(undefined)).toBe('');
  });
});
