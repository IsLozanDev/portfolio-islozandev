import { AlertarPlazosArco } from '../src/application/arco/alertar-plazos-arco.js';
import { ConsultarSolicitudArco } from '../src/application/arco/consultar-solicitud-arco.js';
import type { DependenciasArco } from '../src/application/arco/dependencias-arco.js';
import { EnviarConstanciaArco } from '../src/application/arco/enviar-constancia-arco.js';
import { ListarSolicitudesArco } from '../src/application/arco/listar-solicitudes-arco.js';
import { RegistrarSolicitudArco } from '../src/application/arco/registrar-solicitud-arco.js';
import { DocumentoIdentidadInvalidoError, SolicitudArcoDistintaError, SolicitudArcoNoEncontradaError } from '../src/domain/arco/errores-arco.js';
import { PARAMETROS_PLAZO_ARCO } from '../src/domain/arco/plazo-arco.js';
import type { PedidoArco } from '../src/domain/arco/solicitud-arco.js';
import { AuditoriaMemoria, ContadorMemoria, PublicadorMemoria } from './support/incidentes-memoria.js';
import {
  CalendarioMemoria,
  CorreoTitularMemoria,
  DocumentosMemoria,
  PlazosMemoria,
  RepositorioAportesMemoria,
  RepositorioCancelacionMemoria,
  RepositorioSolicitudesArcoMemoria,
  TitularesMemoria,
} from './support/arco-memoria.js';

const TENANT = '0193f3a0-0000-7000-8000-000000000001';
const ANA = '0193f3a0-0000-7000-8000-000000000901';
const JUANA = '0193f3a0-0000-7000-8000-000000000777';
const SOLICITUD = '0193f3a0-0000-7000-8000-00000000a001';
const OTRA_SOLICITUD = '0193f3a0-0000-7000-8000-00000000a002';
const ARCHIVO = '0193f3a0-0000-7000-8000-00000000f001';
const OTRO_ARCHIVO = '0193f3a0-0000-7000-8000-00000000f002';
const EVENTO = '0193f3a0-0000-7000-8000-00000000e001';
// Lunes 12/10/2026 a las 10:00 de Lima.
const RECEPCION = new Date('2026-10-12T15:00:00Z');
/** Un instante a las 08:00 de Lima del día dado: la tarea corre a las 07:00. */
const enLima = (fecha: string) => new Date(`${fecha}T13:00:00Z`);

const pedido = (cambios: Partial<PedidoArco> = {}): PedidoArco => ({
  id: SOLICITUD,
  derecho: 'ACCESO',
  descripcion: 'Quiero saber qué datos míos guardan',
  canal: 'CORREO',
  recibidaEn: '2026-10-12',
  titular: { tipoDocumento: 'DNI', numeroDocumento: '45678912', nombre: 'Juana Quispe', correo: 'juana@correo.pe' },
  documentoArchivoId: ARCHIVO,
  ...cambios,
});

describe('solicitudes ARCO: casos de uso (spec 64)', () => {
  let ahora: Date;
  let repositorio: RepositorioSolicitudesArcoMemoria;
  let auditoria: AuditoriaMemoria;
  let eventos: PublicadorMemoria;
  let calendario: CalendarioMemoria;
  let plazos: PlazosMemoria;
  let documentos: DocumentosMemoria;
  let titulares: TitularesMemoria;
  let registrar: RegistrarSolicitudArco;

  const dependencias = (): DependenciasArco => ({
    unidadDeTrabajo: { run: (trabajo) => trabajo() },
    contexto: { current: () => ({ tenantId: TENANT, actorId: ANA }), run: (_alcance, trabajo) => trabajo() },
    reloj: { now: () => ahora },
    eventos,
    auditoria,
    repositorio,
  });

  beforeEach(() => {
    ahora = RECEPCION;
    repositorio = new RepositorioSolicitudesArcoMemoria();
    auditoria = new AuditoriaMemoria();
    eventos = new PublicadorMemoria();
    calendario = new CalendarioMemoria();
    plazos = new PlazosMemoria();
    documentos = new DocumentosMemoria();
    titulares = new TitularesMemoria();
    documentos.disponible(ARCHIVO, SOLICITUD);
    registrar = new RegistrarSolicitudArco({ ...dependencias(), contador: new ContadorMemoria(), documentos, titulares, plazos, calendario });
  });

  describe('RegistrarSolicitudArco', () => {
    it('TR-CA-217: ACCESO de Juana por correo el 12/10/2026 queda REGISTRADA a 20 días hábiles, con evento y auditoría sin datos del titular', async () => {
      const solicitud = await registrar.ejecutar(pedido());

      expect(solicitud.datos).toMatchObject({
        numero: 'ARCO-2026-00001',
        estado: 'REGISTRADA',
        personaTitularId: null,
        registradaPor: ANA,
        // Sábado hábil: del 13/10 al 04/11 hay 20 días sin domingos.
        plazo: { diasHabiles: 20, venceEn: '2026-11-04', alerta50En: '2026-10-23', alerta80En: '2026-10-30' },
      });
      expect(eventos.eventos.map((evento) => [evento.eventType, evento.payload])).toEqual([
        ['arco.solicitado', { solicitud_id: SOLICITUD, numero: 'ARCO-2026-00001', derecho: 'ACCESO', vence_en: '2026-11-04' }],
      ]);
      const [entrada] = auditoria.entradas;
      expect(entrada).toMatchObject({ accion: 'aud.arco.registrar', entidadTipo: 'solicitud_arco', entidadId: SOLICITUD });
      expect(entrada.enmascarar).toEqual(['descripcion', 'titular_numero_documento', 'titular_nombre', 'titular_correo', 'fundamento', 'prorroga_justificacion']);
    });

    it('el vencimiento salta domingos, sábados si no son hábiles y feriados', async () => {
      calendario.sabadoHabil = false;
      calendario.feriados.add('2026-10-13');
      const solicitud = await registrar.ejecutar(pedido());

      expect(solicitud.datos.plazo).toEqual({ diasHabiles: 20, venceEn: '2026-11-10', alerta50En: '2026-10-27', alerta80En: '2026-11-04' });
    });

    it('RECTIFICACION lee plat.arco.dias_otros; cambiar el parámetro después no mueve la solicitud registrada', async () => {
      documentos.disponible(OTRO_ARCHIVO, OTRA_SOLICITUD);
      await registrar.ejecutar(pedido({ derecho: 'RECTIFICACION' }));
      plazos.dias.set(PARAMETROS_PLAZO_ARCO.otros, 15);
      await registrar.ejecutar(pedido({ id: OTRA_SOLICITUD, derecho: 'RECTIFICACION', documentoArchivoId: OTRO_ARCHIVO }));

      const primera = await repositorio.porId(SOLICITUD);
      const segunda = await repositorio.porId(OTRA_SOLICITUD);
      expect([primera?.datos.plazo.diasHabiles, primera?.datos.plazo.venceEn]).toEqual([10, '2026-10-23']);
      expect([segunda?.datos.plazo.diasHabiles, segunda?.datos.numero]).toEqual([15, 'ARCO-2026-00002']);
    });

    it('si la persona existe en PER queda enlazada', async () => {
      titulares.personas.set('DNI:45678912', JUANA);
      expect((await registrar.ejecutar(pedido())).datos.personaTitularId).toBe(JUANA);
    });

    it.each([
      ['sin documento', { documentoArchivoId: null }, 'FALTANTE'],
      ['archivo inexistente', { documentoArchivoId: OTRO_ARCHIVO }, 'NO_ENCONTRADO'],
    ] as const)('TR-CA-218: %s responde 422 y no registra nada', async (_caso, cambios, motivo) => {
      await expect(registrar.ejecutar(pedido(cambios))).rejects.toMatchObject({ motivo });
      expect([repositorio.guardadas.size, eventos.eventos.length, auditoria.entradas.length]).toEqual([0, 0, 0]);
    });

    it.each([
      ['de otra categoría', { categoria: 'DOCUMENTO' }, 'CATEGORIA'],
      ['de otra solicitud', { entidadId: OTRA_SOLICITUD }, 'OTRA_ENTIDAD'],
      ['de otra entidad', { entidadTipo: 'org.empresa' }, 'OTRA_ENTIDAD'],
      ['todavía en análisis', { estado: 'EN_ANALISIS' }, 'NO_DISPONIBLE'],
    ] as const)('TR-CA-218: un documento %s responde 422 y no registra nada', async (_caso, cambios, motivo) => {
      documentos.disponible(ARCHIVO, SOLICITUD, cambios);
      const error = await registrar.ejecutar(pedido()).catch((capturado: unknown) => capturado);
      expect(error).toBeInstanceOf(DocumentoIdentidadInvalidoError);
      expect(error).toMatchObject({ motivo });
      expect(repositorio.guardadas.size).toBe(0);
    });

    it('el mismo id con el mismo pedido devuelve la misma solicitud sin otro evento; con otros datos, 409', async () => {
      const primera = await registrar.ejecutar(pedido({ descripcion: '  Quiero saber qué datos míos guardan ' }));
      const repetida = await registrar.ejecutar(pedido());

      expect(repetida.datos.numero).toBe(primera.datos.numero);
      expect(eventos.eventos).toHaveLength(1);
      await expect(registrar.ejecutar(pedido({ derecho: 'OPOSICION' }))).rejects.toBeInstanceOf(SolicitudArcoDistintaError);
    });
  });

  describe('consulta', () => {
    it('lista con los días hábiles que quedan; una vencida queda en 0 y una cerrada sin plazo', async () => {
      documentos.disponible(OTRO_ARCHIVO, OTRA_SOLICITUD);
      await registrar.ejecutar(pedido({ derecho: 'RECTIFICACION' }));
      await registrar.ejecutar(pedido({ id: OTRA_SOLICITUD, documentoArchivoId: OTRO_ARCHIVO }));
      const listar = new ListarSolicitudesArco({ ...dependencias(), calendario });

      // Miércoles 21/10: a la RECTIFICACION (vence el 23) le quedan el 22 y el 23.
      ahora = enLima('2026-10-21');
      const listado = await listar.ejecutar({ pagina: 1, tamano: 20 });
      expect(listado.items.map(({ solicitud, diasHabilesRestantes, vencida }) => [solicitud.datos.derecho, diasHabilesRestantes, vencida])).toEqual([
        ['RECTIFICACION', 2, false],
        ['ACCESO', 12, false],
      ]);

      ahora = enLima('2026-10-26');
      expect((await listar.ejecutar({ vencidas: true, pagina: 1, tamano: 20 })).items.map(({ solicitud, diasHabilesRestantes }) => [solicitud.id, diasHabilesRestantes])).toEqual([
        [SOLICITUD, 0],
      ]);

      repositorio.cambiarEstado(SOLICITUD, 'CERRADA');
      expect(await new ConsultarSolicitudArco({ ...dependencias(), calendario, aportes: new RepositorioAportesMemoria(), cancelaciones: new RepositorioCancelacionMemoria() }).ejecutar(SOLICITUD)).toMatchObject({ diasHabilesRestantes: null, vencida: false });
    });

    it('cada fecha se consulta una vez al calendario aunque varias solicitudes la compartan', async () => {
      documentos.disponible(OTRO_ARCHIVO, OTRA_SOLICITUD);
      await registrar.ejecutar(pedido());
      await registrar.ejecutar(pedido({ id: OTRA_SOLICITUD, documentoArchivoId: OTRO_ARCHIVO }));
      calendario.consultas = 0;

      await new ListarSolicitudesArco({ ...dependencias(), calendario }).ejecutar({ pagina: 1, tamano: 20 });
      // Del 13/10 al 04/11: 23 fechas, una consulta cada una.
      expect(calendario.consultas).toBe(23);
    });

    it('una solicitud que no está en el tenant responde 404', async () => {
      await expect(new ConsultarSolicitudArco({ ...dependencias(), calendario, aportes: new RepositorioAportesMemoria(), cancelaciones: new RepositorioCancelacionMemoria() }).ejecutar(SOLICITUD)).rejects.toBeInstanceOf(SolicitudArcoNoEncontradaError);
    });
  });

  describe('AlertarPlazosArco', () => {
    let registros: { mensaje: string; datos: Record<string, unknown> }[];
    const alertar = () =>
      new AlertarPlazosArco({
        ...dependencias(),
        umbrales: repositorio.umbrales(TENANT),
        informar: (mensaje, datos) => registros.push({ mensaje, datos }),
        avisar: (mensaje, datos) => registros.push({ mensaje, datos }),
      }).ejecutar();

    beforeEach(async () => {
      registros = [];
      // Vence el viernes 23/10; 50 % el sábado 17 (día 5) y 80 % el miércoles 21 (día 8).
      await registrar.ejecutar(pedido({ derecho: 'RECTIFICACION' }));
      eventos.eventos.length = 0;
      auditoria.entradas.length = 0;
    });

    it('TR-CA-220: en su día hábil 8 de 10 sale una sola alerta «por vencer en 2 días hábiles», auditada', async () => {
      ahora = enLima('2026-10-17');
      expect(await alertar()).toBe(1);
      ahora = enLima('2026-10-21');
      expect(await alertar()).toBe(1);
      expect(await alertar()).toBe(0);

      expect(eventos.eventos.map((evento) => evento.payload)).toEqual([
        { solicitud_id: SOLICITUD, numero: 'ARCO-2026-00001', umbral: 50, dias_restantes: 5, vence_en: '2026-10-23' },
        { solicitud_id: SOLICITUD, numero: 'ARCO-2026-00001', umbral: 80, dias_restantes: 2, vence_en: '2026-10-23' },
      ]);
      expect(auditoria.entradas.map((entrada) => entrada.accion)).toEqual(['aud.arco.alertar', 'aud.arco.alertar']);
      expect(registros.map(({ datos }) => Object.keys(datos).sort())).toEqual([
        ['numero', 'solicitud_id', 'tenant_id', 'umbral'],
        ['numero', 'solicitud_id', 'tenant_id', 'umbral'],
      ]);
    });

    it('si la tarea no corrió el día 5, el día 8 salen las dos alertas, una vez cada una', async () => {
      ahora = enLima('2026-10-21');
      expect(await alertar()).toBe(2);
      expect(await alertar()).toBe(0);
      expect((await repositorio.porId(SOLICITUD))?.datos.alertas.map((alerta) => alerta.umbral)).toEqual([50, 80]);
    });

    it('una solicitud fuera de los estados abiertos no alerta', async () => {
      repositorio.cambiarEstado(SOLICITUD, 'RESPONDIDA');
      ahora = enLima('2026-10-22');
      expect(await alertar()).toBe(0);
      expect(eventos.eventos).toEqual([]);
    });

    it('una alerta que falla no detiene las demás y se registra con el nombre del error', async () => {
      auditoria.fallo = new Error('auditoría caída');
      ahora = enLima('2026-10-17');
      expect(await alertar()).toBe(0);
      expect(registros).toEqual([{ mensaje: 'aud.arco.alerta_fallida', datos: { solicitud_id: SOLICITUD, error: 'Error' } }]);
    });
  });

  describe('EnviarConstanciaArco', () => {
    let correo: CorreoTitularMemoria;
    let registros: string[];
    const constancia = () =>
      new EnviarConstanciaArco({ unidadDeTrabajo: { run: (trabajo) => trabajo() }, repositorio, correo, informar: (mensaje) => registros.push(mensaje) });

    beforeEach(() => {
      correo = new CorreoTitularMemoria();
      registros = [];
    });

    it('TR-CA-217: Juana recibe la constancia; el mismo event_id dos veces deja un solo correo', async () => {
      await registrar.ejecutar(pedido());
      await constancia().ejecutar({ eventId: EVENTO, solicitudId: SOLICITUD });
      await constancia().ejecutar({ eventId: EVENTO, solicitudId: SOLICITUD });

      expect([...correo.enviados.values()]).toEqual([
        {
          plantilla: 'ARCO_CONSTANCIA',
          correo: 'juana@correo.pe',
          variables: { numero: 'ARCO-2026-00001', derecho: 'acceso', recibida_en: '12/10/2026', vence_en: '04/11/2026' },
          claveIdempotencia: EVENTO,
        },
      ]);
    });

    it('sin correo del titular no manda nada', async () => {
      await registrar.ejecutar(pedido({ canal: 'PRESENCIAL', titular: { ...pedido().titular, correo: null } }));
      await constancia().ejecutar({ eventId: EVENTO, solicitudId: SOLICITUD });

      expect(correo.enviados.size).toBe(0);
      expect(registros).toEqual(['aud.arco.constancia_sin_correo']);
    });
  });
});
