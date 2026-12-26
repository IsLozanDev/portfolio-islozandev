import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { OMITIR_AVISO_ERROR } from '@vitrina/shared/auth';
import { ErrorArco } from '../models/error-arco';
import { cumplimientoDePrueba, MESES_CON_SOLICITUDES } from '../../testing/cumplimiento-de-prueba';
import { API_URL, prepararHttpDePrueba } from '../../testing/http-de-prueba';
import {
  DATOS_APORTE_PER,
  cancelacionConErrorDePrueba,
  detalleDePrueba,
  filaDePrueba,
  ID_DOCUMENTO,
  ID_SOLICITUD,
  aporteDePrueba,
} from '../../testing/solicitudes-de-prueba';
import { ArcoCliente } from './arco.cliente';

const URL_ARCO = `${API_URL}/aud/arco`;
const URL_SOLICITUD = `${URL_ARCO}/${ID_SOLICITUD}`;

describe('ArcoCliente (spec 67)', () => {
  let http: HttpTestingController;
  let cliente: ArcoCliente;

  beforeEach(() => {
    http = prepararHttpDePrueba();
    cliente = TestBed.inject(ArcoCliente);
  });

  afterEach(() => http.verify());

  it('lista las abiertas por vencimiento cuando no hay estado elegido; con estado, sin abiertas', async () => {
    const abiertas = cliente.listar({ soloAbiertas: true, soloVencidas: true, derecho: 'ACCESO', pagina: 2, tamano: 20 });
    http.expectOne(`${URL_ARCO}?pagina=2&tamano=20&derecho=ACCESO&vencidas=true&abiertas=true`).flush({ items: [filaDePrueba()], total: 21 });
    expect(await abiertas).toMatchObject({ total: 21, items: [{ numero: 'ARCO-2026-00001', titular: { nombre: 'Juana Quispe' }, diasHabilesRestantes: 20 }] });

    const respondidas = cliente.listar({ estado: 'RESPONDIDA', soloAbiertas: true, soloVencidas: false, pagina: 1, tamano: 20 });
    http.expectOne(`${URL_ARCO}?pagina=1&tamano=20&estado=RESPONDIDA`).flush({ items: [], total: 0 });
    expect(await respondidas).toEqual({ items: [], total: 0 });
  });

  it('el detalle trae los datos de cada aporte y las fechas como Date', async () => {
    const detalle = cliente.consultar(ID_SOLICITUD);
    http.expectOne(URL_SOLICITUD).flush(detalleDePrueba({ estado: 'EN_ATENCION', aportes: [aporteDePrueba()] }));
    const leido = await detalle;
    expect(leido.aportes).toEqual([{ aportante: 'PER', estado: 'APORTADO', aportadoEn: new Date('2026-10-13T15:00:00Z'), intentos: 1, datos: DATOS_APORTE_PER }]);
    expect(leido.titular).toEqual({ tipoDocumento: 'DNI', numeroDocumento: '45678912', nombre: 'Juana Quispe', correo: 'juana@correo.pe' });
    expect(leido.cancelacion).toEqual([]);
  });

  it('el detalle trae el resultado de cada ejecutor de la cancelación (spec 68b)', async () => {
    const detalle = cliente.consultar(ID_SOLICITUD);
    http.expectOne(URL_SOLICITUD).flush(cancelacionConErrorDePrueba());
    const [per, not] = (await detalle).cancelacion;
    expect(per).toEqual({
      ejecutor: 'PER',
      resultado: 'ANONIMIZADO',
      detalle: { contactos: 2, direcciones: 1, consentimientos_revocados: 3 },
      ejecutadoEn: new Date('2026-10-20T15:00:00Z'),
      intentos: 1,
    });
    expect(not).toEqual({ ejecutor: 'NOT', resultado: 'ERROR', detalle: null, ejecutadoEn: null, intentos: 2 });
  });

  it('el cumplimiento pide el año y trae los doce meses en camelCase (spec 67b)', async () => {
    const cumplimiento = cliente.cumplimiento(2025);
    http.expectOne(`${URL_ARCO}/cumplimiento?anio=2025`).flush(cumplimientoDePrueba(MESES_CON_SOLICITUDES, 2025));
    const leido = await cumplimiento;
    expect(leido.anio).toBe(2025);
    expect(leido.meses).toHaveLength(12);
    expect(leido.meses[9]).toEqual({ mes: 10, total: 2, enPlazo: 1, fueraDePlazo: 1, enCurso: 0, porcentajeEnPlazo: 50 });
    expect(leido.meses[0].porcentajeEnPlazo).toBeNull();
  });

  it('registra sin el aviso global, con el correo vacío como null y los textos recortados', async () => {
    const registro = cliente.registrar({
      id: ID_SOLICITUD,
      derecho: 'ACCESO',
      canal: 'PRESENCIAL',
      recibidaEn: '2026-10-12',
      descripcion: '  Quiero saber qué datos míos guardan ',
      titular: { tipoDocumento: 'DNI', numeroDocumento: ' 45678912 ', nombre: 'Juana Quispe', correo: '  ' },
      documentoArchivoId: ID_DOCUMENTO,
    });
    const peticion = http.expectOne(URL_ARCO);
    expect(peticion.request.context.get(OMITIR_AVISO_ERROR)).toBe(true);
    expect(peticion.request.body).toEqual({
      id: ID_SOLICITUD,
      derecho: 'ACCESO',
      canal: 'PRESENCIAL',
      recibida_en: '2026-10-12',
      descripcion: 'Quiero saber qué datos míos guardan',
      titular: { tipo_documento: 'DNI', numero_documento: '45678912', nombre: 'Juana Quispe', correo: null },
      documento_archivo_id: ID_DOCUMENTO,
    });
    const { id, numero, derecho, canal, estado, recibida_en, plazo_dias_habiles, vence_en, alerta_50_en, alerta_80_en, creado_en } = filaDePrueba();
    peticion.flush({ id, numero, derecho, canal, estado, recibida_en, plazo_dias_habiles, vence_en, alerta_50_en, alerta_80_en, creado_en });
    expect(await registro).toMatchObject({ numero: 'ARCO-2026-00001', venceEn: '2026-11-04' });
  });

  it('cada paso manda la versión a su ruta; la decisión y la cancelación van confirmadas', async () => {
    const pasos: [Promise<unknown>, string, Record<string, unknown>][] = [
      [cliente.iniciarAtencion(ID_SOLICITUD, 1), 'atencion', { version: 1 }],
      [cliente.decidir(ID_SOLICITUD, { decision: 'IMPROCEDENTE', fundamento: ' No acreditó su identidad ante la empresa. ', version: 2 }), 'decision', {
        decision: 'IMPROCEDENTE',
        fundamento: 'No acreditó su identidad ante la empresa.',
        confirmado: true,
        version: 2,
      }],
      [cliente.marcarEjecutada(ID_SOLICITUD, 3), 'ejecucion', { version: 3 }],
      [cliente.prorrogar(ID_SOLICITUD, 'Falta el aporte de ventas, que llega la próxima semana.', 4), 'prorroga', {
        justificacion: 'Falta el aporte de ventas, que llega la próxima semana.',
        version: 4,
      }],
      [cliente.responder(ID_SOLICITUD, 5), 'respuesta', { version: 5 }],
      [cliente.ejecutarCancelacion(ID_SOLICITUD, 6), 'cancelacion', { version: 6, confirmado: true }],
    ];
    for (const [, ruta, cuerpo] of pasos) {
      const peticion = http.expectOne(`${URL_SOLICITUD}/${ruta}`);
      expect([peticion.request.method, peticion.request.body, peticion.request.context.get(OMITIR_AVISO_ERROR)]).toEqual(['POST', cuerpo, true]);
      peticion.flush(detalleDePrueba());
    }
    await Promise.all(pasos.map(([promesa]) => promesa));
  });

  it('un 409 de versión es «solicitud cambiada»; un 422 de fundamento marca el campo', async () => {
    const conflicto = cliente.iniciarAtencion(ID_SOLICITUD, 1);
    http.expectOne(`${URL_SOLICITUD}/atencion`).flush({ codigo: 'CONFLICTO_VERSION', mensaje: 'La solicitud ARCO cambió' }, { status: 409, statusText: 'Conflict' });
    const errorConflicto = await conflicto.catch((error: unknown) => error);
    expect(errorConflicto).toBeInstanceOf(ErrorArco);
    expect([(errorConflicto as ErrorArco).esSolicitudCambiada, (errorConflicto as ErrorArco).message]).toEqual([true, 'La solicitud ARCO cambió']);

    const invalida = cliente.decidir(ID_SOLICITUD, { decision: 'PROCEDE', fundamento: 'corto', version: 2 });
    http.expectOne(`${URL_SOLICITUD}/decision`).flush({ codigo: 'FUNDAMENTO_INVALIDO', mensaje: 'Fundamento corto' }, { status: 422, statusText: 'Unprocessable' });
    const errorInvalido = (await invalida.catch((error: unknown) => error)) as ErrorArco;
    expect([errorInvalido.campo, errorInvalido.esSolicitudCambiada]).toEqual(['fundamento', false]);
  });
});
