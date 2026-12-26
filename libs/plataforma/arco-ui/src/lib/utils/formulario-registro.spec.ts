import { crearGrupoRegistro, datosDeRegistro, fechaDesdeDia } from './formulario-registro';

const HOY = '2026-10-12';
const ID = '0193f3a0-0000-4000-8000-00000000a001';
const DOCUMENTO = '0193f3a0-0000-4000-8000-00000000f001';

function grupoCompleto() {
  const grupo = crearGrupoRegistro(() => HOY);
  grupo.patchValue({
    derecho: 'ACCESO',
    descripcion: 'Quiero saber qué datos míos guardan',
    titular: { numeroDocumento: '45678912', nombre: 'Juana Quispe' },
  });
  return grupo;
}

describe('formulario de registro ARCO (spec 67)', () => {
  it('arranca con canal presencial, DNI y la fecha de hoy en Perú', () => {
    const grupo = crearGrupoRegistro(() => HOY);
    expect([grupo.controls.canal.value, grupo.controls.titular.controls.tipoDocumento.value, grupo.controls.recibidaEn.value]).toEqual([
      'PRESENCIAL',
      'DNI',
      fechaDesdeDia(HOY),
    ]);
  });

  it('la fecha de recepción no puede ser futura', () => {
    const grupo = grupoCompleto();
    grupo.controls.recibidaEn.setValue(fechaDesdeDia('2026-10-13'));
    expect(grupo.controls.recibidaEn.hasError('fechaFutura')).toBe(true);
    grupo.controls.recibidaEn.setValue(fechaDesdeDia('2026-10-01'));
    expect(grupo.valid).toBe(true);
  });

  it('la descripción va de 10 a 2000 caracteres', () => {
    const descripcion = grupoCompleto().controls.descripcion;
    descripcion.setValue('corta');
    expect(descripcion.hasError('minlength')).toBe(true);
    descripcion.setValue('x'.repeat(2001));
    expect(descripcion.hasError('maxlength')).toBe(true);
  });

  it('en canal CORREO exige el correo; en presencial no', () => {
    const grupo = grupoCompleto();
    const correo = grupo.controls.titular.controls.correo;
    expect(grupo.valid).toBe(true);
    grupo.controls.canal.setValue('CORREO');
    expect([correo.hasError('correoRequerido'), grupo.valid]).toEqual([true, false]);
    correo.setValue('juana@correo.pe');
    expect(grupo.valid).toBe(true);
    correo.setValue('no-es-correo');
    expect(correo.hasError('email')).toBe(true);
  });

  it('arma los datos con la fecha como día y el correo vacío como null', () => {
    expect(datosDeRegistro(grupoCompleto(), ID, DOCUMENTO)).toEqual({
      id: ID,
      derecho: 'ACCESO',
      canal: 'PRESENCIAL',
      recibidaEn: HOY,
      descripcion: 'Quiero saber qué datos míos guardan',
      titular: { tipoDocumento: 'DNI', numeroDocumento: '45678912', nombre: 'Juana Quispe', correo: null },
      documentoArchivoId: DOCUMENTO,
    });
  });
});
