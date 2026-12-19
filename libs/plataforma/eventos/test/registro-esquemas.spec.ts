import type { DeclaracionEvento } from '@vitrina/plataforma/kernel';
import { REGLAS_COMPATIBILIDAD } from '../src/domain/compatibilidad-esquemas.js';
import { decidirRegistro, DECISIONES_REGISTRO, describirRechazo, esRechazo, mismaDeclaracion, planificarRegistro } from '../src/domain/registro-esquemas.js';

const texto = { type: 'string' };
const TIPO = 'cita.creada';

const objeto = (properties: Record<string, object>, required: string[] = Object.keys(properties)) => ({ type: 'object', properties, required, additionalProperties: false });

function cita(version: number, esquema: object, cambios: Partial<DeclaracionEvento> = {}): DeclaracionEvento {
  return { tipo: TIPO, version, esquema, productor: 'PSI', publico: false, ...cambios };
}

const v1 = cita(1, objeto({ fecha_hora: texto, profesional_id: texto }));
/** TR-CA-231: suma el opcional `modalidad`. */
const v2 = cita(2, objeto({ fecha_hora: texto, profesional_id: texto, modalidad: texto }, ['fecha_hora', 'profesional_id']));

describe('decidirRegistro (TR-RF-094)', () => {
  it('la primera versión de un tipo entra sin comparar, aunque use una palabra no verificable', () => {
    const conAnyOf = cita(1, objeto({ profesional_id: { anyOf: [texto, { type: 'null' }] } }));
    expect(decidirRegistro(conAnyOf, [])).toEqual({ declaracion: conAnyOf, decision: DECISIONES_REGISTRO.nueva, rupturas: [] });
  });

  it('TR-CA-231: v2 con el campo opcional modalidad queda aceptada', () => {
    expect(decidirRegistro(v2, [v1]).decision).toBe(DECISIONES_REGISTRO.nueva);
  });

  it('TR-CA-232: v3 que elimina el obligatorio profesional_id se rechaza con el campo y la regla', () => {
    const v3 = cita(3, objeto({ fecha_hora: texto, modalidad: texto }, ['fecha_hora']));
    const resultado = decidirRegistro(v3, [v1, v2]);
    expect(resultado.decision).toBe(DECISIONES_REGISTRO.incompatible);
    expect(resultado.rupturas).toEqual([
      { ruta: 'profesional_id', regla: REGLAS_COMPATIBILIDAD.campoObligatorioEliminado, contraVersion: 1 },
      { ruta: 'profesional_id', regla: REGLAS_COMPATIBILIDAD.campoObligatorioEliminado, contraVersion: 2 },
    ]);
    expect(describirRechazo(resultado)).toBe(
      'cita.creada@3 INCOMPATIBLE: profesional_id CAMPO_OBLIGATORIO_ELIMINADO (contra v1), profesional_id CAMPO_OBLIGATORIO_ELIMINADO (contra v2)',
    );
  });

  it('una v4 se compara con v3 y v2, no con v1', () => {
    // v1 exige `sede_id`, que v2 y v3 ya no traen (v1 quedó fuera de la ventana al registrar v3).
    const v1ConSede = cita(1, objeto({ fecha_hora: texto, profesional_id: texto, sede_id: texto }));
    const v3 = cita(3, v2.esquema);
    const v4 = cita(4, v2.esquema);
    expect(decidirRegistro(v4, [v1ConSede, v2, v3]).decision).toBe(DECISIONES_REGISTRO.nueva);

    const v4SinProfesional = cita(4, objeto({ fecha_hora: texto }));
    expect(decidirRegistro(v4SinProfesional, [v1ConSede, v2, v3]).rupturas.map((ruptura) => ruptura.contraVersion)).toEqual([2, 3]);
  });

  it('una versión registrada con el mismo contenido no cambia nada, aunque el jsonb devuelva otro orden de claves', () => {
    const desdeLaBase = cita(1, { additionalProperties: false, required: ['fecha_hora', 'profesional_id'], properties: { profesional_id: texto, fecha_hora: texto }, type: 'object' });
    expect(decidirRegistro(v1, [desdeLaBase]).decision).toBe(DECISIONES_REGISTRO.sinCambio);
  });

  it('una versión registrada con otro esquema, productor o marca de público difiere', () => {
    expect(decidirRegistro(cita(1, objeto({ fecha_hora: texto })), [v1]).decision).toBe(DECISIONES_REGISTRO.difiere);
    expect(decidirRegistro(cita(1, v1.esquema, { productor: 'REST' }), [v1]).decision).toBe(DECISIONES_REGISTRO.difiere);
    expect(decidirRegistro(cita(1, v1.esquema, { publico: true }), [v1]).decision).toBe(DECISIONES_REGISTRO.difiere);
  });

  it('rechaza un hueco de versión: v3 con solo v1, o un tipo nuevo que no empieza en 1', () => {
    expect(decidirRegistro(cita(3, v1.esquema), [v1]).decision).toBe(DECISIONES_REGISTRO.huecoDeVersion);
    expect(decidirRegistro(cita(2, v1.esquema), []).decision).toBe(DECISIONES_REGISTRO.huecoDeVersion);
    expect(decidirRegistro(cita(0, v1.esquema), []).decision).toBe(DECISIONES_REGISTRO.huecoDeVersion);
  });
});

describe('planificarRegistro', () => {
  it('ordena por tipo y versión, y cada versión aceptada cuenta para las siguientes del lote', () => {
    const otro: DeclaracionEvento = { tipo: 'cita.cancelada', version: 1, esquema: objeto({ motivo: texto }), productor: 'PSI', publico: false };
    const plan = planificarRegistro([v2, otro, v1], []);
    expect(plan.map(({ declaracion, decision }) => `${declaracion.tipo}@${declaracion.version} ${decision}`)).toEqual([
      'cita.cancelada@1 NUEVA',
      'cita.creada@1 NUEVA',
      'cita.creada@2 NUEVA',
    ]);
    expect(plan.some(esRechazo)).toBe(false);
  });

  it('una versión rechazada no cuenta como registrada: la siguiente queda con hueco', () => {
    const v2Incompatible = cita(2, objeto({ fecha_hora: texto }));
    const v3 = cita(3, v1.esquema);
    const plan = planificarRegistro([v3, v2Incompatible], [v1]);
    expect(plan.map(({ decision }) => decision)).toEqual([DECISIONES_REGISTRO.incompatible, DECISIONES_REGISTRO.huecoDeVersion]);
    expect(plan.every(esRechazo)).toBe(true);
    expect(describirRechazo(plan[1])).toBe('cita.creada@3 HUECO_DE_VERSION');
  });

  it('no mezcla las versiones de tipos distintos', () => {
    const otroTipo: DeclaracionEvento = { ...v1, tipo: 'cita.cancelada' };
    expect(planificarRegistro([v1], [otroTipo])[0].decision).toBe(DECISIONES_REGISTRO.nueva);
  });
});

describe('mismaDeclaracion', () => {
  it('compara tipo, versión, productor, público y el esquema en forma canónica', () => {
    expect(mismaDeclaracion(v1, { ...v1, esquema: structuredClone(v1.esquema) })).toBe(true);
    expect(mismaDeclaracion(v1, { ...v1, tipo: 'cita.cancelada' })).toBe(false);
    expect(mismaDeclaracion(v1, { ...v1, version: 2 })).toBe(false);
  });
});
