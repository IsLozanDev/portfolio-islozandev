import { AlertarPlazosArco } from '../src/application/arco/alertar-plazos-arco.js';
import { AportanteAccesosSensibles, MAXIMO_ACCESOS_APORTADOS } from '../src/application/arco/aportante-accesos-sensibles.js';
import type { DependenciasAtencionConCorreo } from '../src/application/arco/atender-solicitud-arco.js';
import { ConsultarCumplimientoArco } from '../src/application/arco/consultar-cumplimiento-arco.js';
import { ConsultarSolicitudArco } from '../src/application/arco/consultar-solicitud-arco.js';
import { DecidirSolicitudArco } from '../src/application/arco/decidir-solicitud-arco.js';
import { IniciarAtencionArco } from '../src/application/arco/iniciar-atencion-arco.js';
import { MarcarEjecucionArco } from '../src/application/arco/marcar-ejecucion-arco.js';
import { ProrrogarSolicitudArco } from '../src/application/arco/prorrogar-solicitud-arco.js';
import { EVENTO_LOG_APORTE_FALLIDO, RecolectarAportesArco } from '../src/application/arco/recolectar-aportes-arco.js';
import { RegistrarSolicitudArco } from '../src/application/arco/registrar-solicitud-arco.js';
import { ResponderSolicitudArco } from '../src/application/arco/responder-solicitud-arco.js';
import type { AportanteArco } from '../src/application/ports/aportes-arco.port.js';
import type { EventoAuditoriaCompleto, FiltroResuelto } from '../src/application/ports/lectura-auditoria.port.js';
import { BYTES_MAXIMOS_COMPILADO_ADJUNTO } from '../src/domain/arco/compilado-arco.js';
import type { DecisionArco } from '../src/domain/arco/decision-arco.js';
import {
  AportesConErrorError,
  AportesPendientesError,
  ConfirmacionRequeridaError,
  ConflictoVersionArcoError,
  EjecucionPendienteError,
  FundamentoInvalidoError,
  JustificacionProrrogaInvalidaError,
  ProrrogaYaUsadaError,
  SolicitudVencidaError,
  TransicionArcoInvalidaError,
} from '../src/domain/arco/errores-arco.js';
import type { PedidoArco } from '../src/domain/arco/solicitud-arco.js';
import {
  AlmacenCompiladoMemoria,
  AportanteMemoria,
  CalendarioMemoria,
  CorreoTitularMemoria,
  DocumentosMemoria,
  PlazosMemoria,
  PUNTO_DE_RETORNO_DIRECTO,
  RepositorioAportesMemoria,
  RepositorioCancelacionMemoria,
  RepositorioSolicitudesArcoMemoria,
  TitularesMemoria,
} from './support/arco-memoria.js';
import { AuditoriaMemoria, ContadorMemoria, PublicadorMemoria } from './support/incidentes-memoria.js';

const TENANT = '0193f3a0-0000-7000-8000-000000000001';
const ANA = '0193f3a0-0000-7000-8000-000000000901';
const JUANA = '0193f3a0-0000-7000-8000-000000000777';
const SOLICITUD = '0193f3a0-0000-7000-8000-00000000a001';
const OTRA_SOLICITUD = '0193f3a0-0000-7000-8000-00000000a002';
const TERCERA_SOLICITUD = '0193f3a0-0000-7000-8000-00000000a003';
const ARCHIVO = '0193f3a0-0000-7000-8000-00000000f001';
const COMPILADO = '0193f3a0-0000-7000-8000-00000000c001';
const FUNDAMENTO = 'Se verificó la identidad del titular y corresponde atender su pedido.';
const JUSTIFICACION = 'El producto de ventas todavía no entrega sus datos y hay que esperarlo.';
const DATOS_PER = { nombres: 'Juana', contactos: [{ tipo: 'CORREO', valor: 'juana@correo.pe' }] };
const DATOS_AUD = { accesos: [{ fecha: '2026-09-01T15:00:00.000Z', recurso_tipo: 'persona', recurso_id: JUANA, finalidad: 'Atención' }] };
// Lunes 12/10/2026 a las 10:00 de Lima.
const RECEPCION = new Date('2026-10-12T15:00:00Z');
/** Un instante a las 08:00 de Lima del día dado. */
const enLima = (fecha: string) => new Date(`${fecha}T13:00:00Z`);
// Con sábado hábil, el día hábil 8 de 20 de un ACCESO recibido el lunes 12/10.
const DIA_HABIL_8 = '2026-10-21';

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

describe('atención de solicitudes ARCO: casos de uso (spec 65)', () => {
  let ahora: Date;
  let siguienteId: number;
  let repositorio: RepositorioSolicitudesArcoMemoria;
  let aportes: RepositorioAportesMemoria;
  let auditoria: AuditoriaMemoria;
  let eventos: PublicadorMemoria;
  let calendario: CalendarioMemoria;
  let documentos: DocumentosMemoria;
  let titulares: TitularesMemoria;
  let correo: CorreoTitularMemoria;
  let almacen: AlmacenCompiladoMemoria;
  let per: AportanteMemoria;
  let aud: AportanteMemoria;
  let aportantes: AportanteArco[];
  let avisos: { mensaje: string; datos: Record<string, unknown> }[];

  const dependencias = (): DependenciasAtencionConCorreo => ({
    unidadDeTrabajo: { run: (trabajo) => trabajo() },
    contexto: { current: () => ({ tenantId: TENANT, actorId: ANA }), run: (_alcance, trabajo) => trabajo() },
    reloj: { now: () => ahora },
    eventos,
    auditoria,
    repositorio,
    correo,
    ids: { next: () => `clave-${(siguienteId += 1)}` },
  });
  const guardada = (id = SOLICITUD) => {
    const solicitud = repositorio.guardadas.get(id);
    if (!solicitud) throw new Error(`sin solicitud ${id}`);
    return solicitud;
  };
  const enVersion = (id = SOLICITUD) => ({ id, version: guardada(id).version });
  const registrar = (cambios: Partial<PedidoArco> = {}) => {
    documentos.disponible(ARCHIVO, cambios.id ?? SOLICITUD);
    return new RegistrarSolicitudArco({ ...dependencias(), contador: new ContadorMemoria(), documentos, titulares, plazos: new PlazosMemoria(), calendario }).ejecutar(
      pedido(cambios),
    );
  };
  const iniciar = (id = SOLICITUD) =>
    new IniciarAtencionArco({
      ...dependencias(),
      recolector: new RecolectarAportesArco({ aportantes, aportes, puntoDeRetorno: PUNTO_DE_RETORNO_DIRECTO, avisar: (mensaje, datos) => avisos.push({ mensaje, datos }) }),
    }).ejecutar(enVersion(id));
  const decidir = (decision: DecisionArco, cambios: { fundamento?: string; confirmado?: boolean; id?: string } = {}) =>
    new DecidirSolicitudArco(dependencias()).ejecutar({
      ...enVersion(cambios.id),
      decision,
      fundamento: cambios.fundamento ?? FUNDAMENTO,
      confirmado: cambios.confirmado ?? true,
    });
  const ejecutar = () => new MarcarEjecucionArco(dependencias()).ejecutar(enVersion());
  const prorrogar = (justificacion = JUSTIFICACION) => new ProrrogarSolicitudArco({ ...dependencias(), calendario }).ejecutar({ ...enVersion(), justificacion });
  const responder = (id = SOLICITUD) => new ResponderSolicitudArco({ ...dependencias(), aportes, almacen, cancelaciones: new RepositorioCancelacionMemoria() }).ejecutar(enVersion(id));
  const alertar = () =>
    new AlertarPlazosArco({ ...dependencias(), umbrales: repositorio.umbrales(TENANT), informar: () => undefined, avisar: () => undefined }).ejecutar();
  const tiposDeEvento = () => eventos.eventos.map((evento) => evento.eventType);
  const estadosDeAportes = () => [...aportes.guardados.values()].map(({ aportante, estado, intentos }) => [aportante, estado, intentos]);
  const compiladoGuardado = () => JSON.parse(new TextDecoder().decode(almacen.guardados[0].contenido));

  beforeEach(() => {
    ahora = RECEPCION;
    siguienteId = 0;
    repositorio = new RepositorioSolicitudesArcoMemoria();
    aportes = new RepositorioAportesMemoria();
    auditoria = new AuditoriaMemoria();
    eventos = new PublicadorMemoria();
    calendario = new CalendarioMemoria();
    documentos = new DocumentosMemoria();
    titulares = new TitularesMemoria();
    titulares.personas.set('DNI:45678912', JUANA);
    correo = new CorreoTitularMemoria();
    almacen = new AlmacenCompiladoMemoria([COMPILADO]);
    per = new AportanteMemoria('PER', { estado: 'APORTADO', datos: DATOS_PER });
    aud = new AportanteMemoria('AUD', { estado: 'APORTADO', datos: DATOS_AUD });
    aportantes = [per, aud];
    avisos = [];
  });

  describe('ACCESO', () => {
    it('TR-CA-219: en su día hábil 8 de 20, con aportes de PER y AUD, PROCEDE deja RESPONDIDA en plazo y el titular recibe el compilado adjunto', async () => {
      await registrar();
      ahora = enLima(DIA_HABIL_8);
      await iniciar();
      await decidir('PROCEDE');
      expect(guardada().datos.estado).toBe('EN_ATENCION');
      const respondida = await responder();

      expect(respondida.datos).toMatchObject({
        estado: 'RESPONDIDA',
        atencion: { iniciadaEn: ahora, decision: { decision: 'PROCEDE', decididaPor: ANA }, respondidaEn: DIA_HABIL_8, compiladoArchivoId: COMPILADO },
      });
      expect([per.consultas, aud.consultas]).toEqual([[{ personaTitularId: JUANA }], [{ personaTitularId: JUANA }]]);
      expect(almacen.guardados.map(({ solicitudId, nombre }) => [solicitudId, nombre])).toEqual([[SOLICITUD, 'ARCO-2026-00001.json']]);
      expect(compiladoGuardado()).toEqual({
        numero: 'ARCO-2026-00001',
        derecho: 'ACCESO',
        generado_en: ahora.toISOString(),
        decision: 'PROCEDE',
        secciones: [
          { aportante: 'AUD', estado: 'APORTADO', datos: DATOS_AUD },
          { aportante: 'PER', estado: 'APORTADO', datos: DATOS_PER },
        ],
      });
      expect([...correo.enviados.values()]).toEqual([
        {
          plantilla: 'ARCO_RESPUESTA',
          correo: 'juana@correo.pe',
          variables: {
            numero: 'ARCO-2026-00001',
            derecho: 'acceso',
            resultado: 'procede',
            fundamento: FUNDAMENTO,
            detalle: 'Adjuntamos a este correo el compilado con los datos personales que tenemos registrados sobre ti.',
          },
          claveIdempotencia: 'clave-1',
          adjuntos: [{ archivoId: COMPILADO, nombre: 'ARCO-2026-00001.json', mime: 'application/json' }],
        },
      ]);
      expect(eventos.eventos.map((evento) => [evento.eventType, evento.payload])).toEqual([
        ['arco.solicitado', { solicitud_id: SOLICITUD, numero: 'ARCO-2026-00001', derecho: 'ACCESO', vence_en: '2026-11-04' }],
        ['arco.respondida', { solicitud_id: SOLICITUD, numero: 'ARCO-2026-00001', derecho: 'ACCESO', decision: 'PROCEDE', en_plazo: true }],
      ]);
    });

    it('cada paso queda en la auditoría con el fundamento enmascarado y sin los datos de los aportes (TR-RNF-026)', async () => {
      await registrar();
      await iniciar();
      await decidir('PROCEDE');
      await responder();

      expect(auditoria.entradas.map((entrada) => entrada.accion)).toEqual(['aud.arco.registrar', 'aud.arco.iniciar_atencion', 'aud.arco.decidir', 'aud.arco.responder']);
      const [, inicio, decision] = auditoria.entradas;
      expect(inicio.despues).toMatchObject({
        estado: 'EN_ATENCION',
        aportes: [
          { aportante: 'PER', estado: 'APORTADO', intentos: 1 },
          { aportante: 'AUD', estado: 'APORTADO', intentos: 1 },
        ],
      });
      expect(decision.enmascarar).toEqual(expect.arrayContaining(['fundamento', 'prorroga_justificacion', 'titular_correo']));
      const textoPublico = JSON.stringify([eventos.eventos.map((evento) => evento.payload), (inicio.despues as { aportes: unknown }).aportes]);
      for (const reservado of [FUNDAMENTO, 'Juana', 'juana@correo.pe', '45678912']) expect(textoPublico).not.toContain(reservado);
    });

    it('repetir el inicio solo vuelve a consultar a los aportantes en ERROR; el log del fallo lleva solo ids', async () => {
      await registrar();
      aud.fallo = new RangeError('la lectura de Juana Quispe falló');
      await iniciar();
      expect(estadosDeAportes()).toEqual([
        ['PER', 'APORTADO', 1],
        ['AUD', 'ERROR', 1],
      ]);
      expect(avisos).toEqual([{ mensaje: EVENTO_LOG_APORTE_FALLIDO, datos: { solicitud_id: SOLICITUD, aportante: 'AUD', error: 'RangeError' } }]);

      aud.fallo = null;
      await iniciar();
      expect(estadosDeAportes()).toEqual([
        ['PER', 'APORTADO', 1],
        ['AUD', 'APORTADO', 2],
      ]);
      expect([per.consultas.length, aud.consultas.length, guardada().datos.estado]).toEqual([1, 2, 'EN_ATENCION']);
    });

    it('con un aporte PENDIENTE no se responde; con uno en ERROR, solo con PROCEDE_PARCIAL', async () => {
      await registrar();
      aud.fallo = new Error('caído');
      await iniciar();
      await decidir('PROCEDE');
      await expect(responder()).rejects.toBeInstanceOf(AportesConErrorError);

      await aportes.guardar({ solicitudId: SOLICITUD, aportante: 'VENTAS', estado: 'PENDIENTE', datos: null, aportadoEn: null, intentos: 0 });
      await expect(responder()).rejects.toBeInstanceOf(AportesPendientesError);
      aportes.guardados.delete(`${SOLICITUD}:VENTAS`);
      expect([guardada().datos.estado, almacen.guardados, correo.enviados.size]).toEqual(['EN_ATENCION', [], 0]);

      await decidir('PROCEDE_PARCIAL');
      await responder();
      expect(guardada().datos.estado).toBe('RESPONDIDA');
      expect(compiladoGuardado().secciones).toEqual([
        { aportante: 'AUD', estado: 'ERROR', datos: null },
        { aportante: 'PER', estado: 'APORTADO', datos: DATOS_PER },
      ]);
      expect([...correo.enviados.values()][0].variables.resultado).toBe('procede parcialmente');
    });

    it('sin persona enlazada los aportantes quedan SIN_DATOS y la solicitud se responde igual', async () => {
      titulares.personas.clear();
      per.resultado = { estado: 'SIN_DATOS' };
      const lecturas: FiltroResuelto[] = [];
      aportantes = [per, new AportanteAccesosSensibles({ recorrer: async (filtro) => void lecturas.push(filtro) }, { now: () => ahora })];
      await registrar();
      await iniciar();
      await decidir('PROCEDE');
      await responder();

      expect(estadosDeAportes()).toEqual([
        ['PER', 'SIN_DATOS', 1],
        ['AUD', 'SIN_DATOS', 1],
      ]);
      expect([per.consultas, lecturas, guardada().datos.estado]).toEqual([[{ personaTitularId: null }], [], 'RESPONDIDA']);
      expect(compiladoGuardado().secciones.map((seccion: { datos: unknown }) => seccion.datos)).toEqual([null, null]);
    });

    it('sin correo del titular no envía nada y deja compilado_archivo_id para la descarga', async () => {
      await registrar({ canal: 'PRESENCIAL', titular: { tipoDocumento: 'DNI', numeroDocumento: '45678912', nombre: 'Juana Quispe', correo: null } });
      await iniciar();
      await decidir('PROCEDE');
      await responder();

      expect([correo.enviados.size, guardada().datos.atencion.compiladoArchivoId, tiposDeEvento().at(-1)]).toEqual([0, COMPILADO, 'arco.respondida']);
    });

    it('un compilado que no cabe en el correo se guarda igual y el correo sale sin adjunto', async () => {
      per.resultado = { estado: 'APORTADO', datos: { relleno: 'x'.repeat(BYTES_MAXIMOS_COMPILADO_ADJUNTO) } };
      await registrar();
      await iniciar();
      await decidir('PROCEDE');
      await responder();

      const [enviado] = [...correo.enviados.values()];
      expect([almacen.guardados.length, enviado.adjuntos, guardada().datos.atencion.compiladoArchivoId]).toEqual([1, [], COMPILADO]);
      expect(enviado.variables.detalle).toContain('nuestro responsable de datos personales te lo entregará');
    });
  });

  describe('aportante AUD', () => {
    const acceso = (minuto: number) => ({ ocurridoEn: new Date(Date.UTC(2026, 8, 1, 15, minuto)), entidadTipo: 'persona', entidadId: JUANA, finalidad: 'Atención' }) as unknown as EventoAuditoriaCompleto;

    it('aporta los accesos sensibles de los últimos 12 meses sobre el titular, sin quién accedió', async () => {
      const filtros: FiltroResuelto[] = [];
      const aportante = new AportanteAccesosSensibles(
        { recorrer: async (filtro, alLote) => (filtros.push(filtro), alLote([{ ...acceso(0), usuarioId: ANA }])) },
        { now: () => enLima(DIA_HABIL_8) },
      );

      expect(await aportante.aportar({ personaTitularId: JUANA })).toEqual({
        estado: 'APORTADO',
        datos: {
          desde: '2025-10-21',
          hasta: DIA_HABIL_8,
          accesos: [{ fecha: '2026-09-01T15:00:00.000Z', recurso_tipo: 'persona', recurso_id: JUANA, finalidad: 'Atención' }],
          truncado: false,
        },
      });
      expect(filtros).toEqual([{ desde: '2025-10-21', hasta: DIA_HABIL_8, tipo: 'ACCESO_SENSIBLE', personaTitularId: JUANA }]);
    });

    it('sin accesos responde SIN_DATOS; por encima del tope corta y lo dice', async () => {
      const lotes = [Array.from({ length: MAXIMO_ACCESOS_APORTADOS }, (_, indice) => acceso(indice % 60)), [acceso(1)]];
      const reloj = { now: () => enLima(DIA_HABIL_8) };
      const vacio = new AportanteAccesosSensibles({ recorrer: async () => undefined }, reloj);
      const lleno = new AportanteAccesosSensibles(
        {
          recorrer: async (_filtro, alLote) => {
            for (const lote of lotes) await alLote(lote);
          },
        },
        reloj,
      );

      expect(await vacio.aportar({ personaTitularId: JUANA })).toEqual({ estado: 'SIN_DATOS' });
      const resultado = await lleno.aportar({ personaTitularId: JUANA });
      expect(resultado).toMatchObject({ estado: 'APORTADO', datos: { truncado: true } });
      expect(resultado.estado === 'APORTADO' && (resultado.datos.accesos as unknown[]).length).toBe(MAXIMO_ACCESOS_APORTADOS);
    });
  });

  describe('decisión', () => {
    it('IMPROCEDENTE sin confirmar o con fundamento corto responde 422; con fundamento válido cierra y le escribe el fundamento al titular', async () => {
      await registrar();
      await iniciar();
      await expect(decidir('IMPROCEDENTE', { confirmado: false })).rejects.toBeInstanceOf(ConfirmacionRequeridaError);
      await expect(decidir('IMPROCEDENTE', { fundamento: '   No corresponde   ' })).rejects.toBeInstanceOf(FundamentoInvalidoError);
      expect([guardada().datos.estado, correo.enviados.size]).toEqual(['EN_ATENCION', 0]);

      ahora = enLima(DIA_HABIL_8);
      await decidir('IMPROCEDENTE', { fundamento: `  ${FUNDAMENTO}  ` });

      expect(guardada().datos).toMatchObject({ estado: 'IMPROCEDENTE', atencion: { decision: { decision: 'IMPROCEDENTE', fundamento: FUNDAMENTO }, respondidaEn: DIA_HABIL_8, compiladoArchivoId: null } });
      expect([...correo.enviados.values()]).toEqual([
        { plantilla: 'ARCO_IMPROCEDENTE', correo: 'juana@correo.pe', variables: { numero: 'ARCO-2026-00001', derecho: 'acceso', fundamento: FUNDAMENTO }, claveIdempotencia: 'clave-1', adjuntos: [] },
      ]);
      expect(eventos.eventos.at(-1)?.payload).toEqual({ solicitud_id: SOLICITUD, numero: 'ARCO-2026-00001', derecho: 'ACCESO', decision: 'IMPROCEDENTE', en_plazo: true });
    });

    it('una solicitud RESPONDIDA o IMPROCEDENTE deja de alertar y no admite más pasos (409)', async () => {
      await registrar();
      await registrar({ id: OTRA_SOLICITUD });
      for (const id of [SOLICITUD, OTRA_SOLICITUD]) await iniciar(id);
      await decidir('IMPROCEDENTE');
      await decidir('PROCEDE', { id: OTRA_SOLICITUD });
      await responder(OTRA_SOLICITUD);

      for (const paso of [() => iniciar(), () => decidir('PROCEDE'), ejecutar, () => prorrogar(), () => responder(), () => iniciar(OTRA_SOLICITUD), () => responder(OTRA_SOLICITUD)]) {
        await expect(paso()).rejects.toBeInstanceOf(TransicionArcoInvalidaError);
      }
      ahora = enLima('2026-10-30');
      expect(await alertar()).toBe(0);
    });

    it('no se decide una solicitud REGISTRADA ni se responde sin decisión', async () => {
      await registrar();
      await expect(decidir('PROCEDE')).rejects.toBeInstanceOf(TransicionArcoInvalidaError);
      await iniciar();
      await expect(responder()).rejects.toBeInstanceOf(TransicionArcoInvalidaError);
    });

    it.each([
      ['RECTIFICACION', ['arco.solicitado', 'arco.rectificacion_aprobada']],
      ['OPOSICION', ['arco.solicitado', 'arco.oposicion_aprobada']],
      ['CANCELACION', ['arco.solicitado']],
    ] as const)('PROCEDE en %s deja EN_EJECUCION y publica %j', async (derecho, tipos) => {
      await registrar({ derecho });
      await iniciar();
      await decidir('PROCEDE');

      expect([guardada().datos.estado, tiposDeEvento()]).toEqual(['EN_EJECUCION', tipos]);
      expect(eventos.eventos.slice(1).map((evento) => evento.payload)).toEqual(tipos.slice(1).map(() => ({ solicitud_id: SOLICITUD, numero: 'ARCO-2026-00001', persona_titular_id: JUANA })));
    });

    it('EN_EJECUCION no se responde sin marcar la ejecución; marcada, responde sin compilado', async () => {
      await registrar({ derecho: 'RECTIFICACION' });
      await iniciar();
      await decidir('PROCEDE');
      await expect(responder()).rejects.toBeInstanceOf(EjecucionPendienteError);

      await ejecutar();
      await expect(ejecutar()).rejects.toBeInstanceOf(TransicionArcoInvalidaError);
      await responder();

      expect(guardada().datos).toMatchObject({ estado: 'RESPONDIDA', atencion: { ejecutadaEn: ahora, compiladoArchivoId: null } });
      expect(almacen.guardados).toEqual([]);
      expect([...correo.enviados.values()]).toMatchObject([{ plantilla: 'ARCO_RESPUESTA', adjuntos: [], variables: { derecho: 'rectificación', detalle: 'Lo aprobado ya se aplicó en nuestros sistemas.' } }]);
      expect(auditoria.entradas.map((entrada) => entrada.accion).slice(-2)).toEqual(['aud.arco.ejecutar', 'aud.arco.responder']);
    });

    it('una CANCELACION no se marca ejecutada a mano (409): la ejecutan los ejecutores de plataforma (spec 68)', async () => {
      await registrar({ derecho: 'CANCELACION' });
      await iniciar();
      await decidir('PROCEDE');

      await expect(ejecutar()).rejects.toBeInstanceOf(TransicionArcoInvalidaError);
      expect(guardada().datos.atencion.ejecutadaEn).toBeNull();
    });

    it('un pedido con una versión que ya no es la guardada responde 409 y no cambia nada', async () => {
      await registrar();
      const vista = enVersion();
      await iniciar();
      const iniciada = guardada().version;

      await expect(new DecidirSolicitudArco(dependencias()).ejecutar({ ...vista, decision: 'PROCEDE', fundamento: FUNDAMENTO, confirmado: true })).rejects.toBeInstanceOf(ConflictoVersionArcoError);
      expect([guardada().version, guardada().datos.atencion.decision]).toEqual([iniciada, null]);
    });
  });

  describe('prórroga', () => {
    it('suma el plazo original desde el vencimiento, guarda el vencimiento original y las alertas vuelven a salir sobre el tramo nuevo', async () => {
      await registrar();
      ahora = enLima('2026-10-30');
      expect(await alertar()).toBe(2);
      await prorrogar(`  ${JUSTIFICACION}  `);

      // Del 05/11 al 27/11 con sábado hábil hay 20 días; el 10 es el 16/11 y el 16, el 23/11.
      expect(guardada().datos).toMatchObject({
        estado: 'REGISTRADA',
        plazo: { diasHabiles: 20, venceEn: '2026-11-27', alerta50En: '2026-11-16', alerta80En: '2026-11-23' },
        alertas: [],
        atencion: { prorroga: { justificacion: JUSTIFICACION, prorrogadaEn: ahora, venceOriginalEn: '2026-11-04' } },
      });
      expect([...correo.enviados.values()]).toEqual([
        {
          plantilla: 'ARCO_PRORROGA',
          correo: 'juana@correo.pe',
          variables: { numero: 'ARCO-2026-00001', derecho: 'acceso', vence_original_en: '04/11/2026', vence_en: '27/11/2026' },
          claveIdempotencia: 'clave-1',
          adjuntos: [],
        },
      ]);
      expect(await alertar()).toBe(0);
      ahora = enLima('2026-11-16');
      expect(await alertar()).toBe(1);
      ahora = enLima('2026-11-23');
      expect([await alertar(), await alertar()]).toEqual([1, 0]);
      expect(auditoria.entradas.map((entrada) => entrada.accion)).toContain('aud.arco.prorrogar');
    });

    it('una segunda prórroga responde 409; una justificación corta, 422; una solicitud ya vencida, 409', async () => {
      await registrar();
      await expect(prorrogar('Falta tiempo')).rejects.toBeInstanceOf(JustificacionProrrogaInvalidaError);
      await prorrogar();
      await expect(prorrogar()).rejects.toBeInstanceOf(ProrrogaYaUsadaError);

      await registrar({ id: OTRA_SOLICITUD });
      ahora = enLima('2026-11-05');
      await expect(new ProrrogarSolicitudArco({ ...dependencias(), calendario }).ejecutar({ ...enVersion(OTRA_SOLICITUD), justificacion: JUSTIFICACION })).rejects.toBeInstanceOf(
        SolicitudVencidaError,
      );
      expect(correo.enviados.size).toBe(1);
    });
  });

  describe('consultas', () => {
    it('el detalle trae lo que dejó la atención y los aportes de la solicitud', async () => {
      await registrar();
      await iniciar();
      const detalle = await new ConsultarSolicitudArco({ ...dependencias(), calendario, aportes, cancelaciones: new RepositorioCancelacionMemoria() }).ejecutar(SOLICITUD);

      expect(detalle.solicitud.datos.estado).toBe('EN_ATENCION');
      expect(detalle.aportes.map(({ aportante, estado }) => [aportante, estado])).toEqual([
        ['AUD', 'APORTADO'],
        ['PER', 'APORTADO'],
      ]);
    });

    it('TR-RNF-116: por mes de recepción cuenta en plazo, fuera de plazo y en curso; una abierta vencida ya es fuera de plazo', async () => {
      await registrar();
      await registrar({ id: OTRA_SOLICITUD });
      ahora = enLima(DIA_HABIL_8);
      await iniciar();
      await decidir('IMPROCEDENTE');
      // Recibida y todavía abierta en noviembre.
      ahora = enLima('2026-11-10');
      await registrar({ id: TERCERA_SOLICITUD, recibidaEn: '2026-11-10' });
      const cumplimiento = await new ConsultarCumplimientoArco(dependencias()).ejecutar(2026);

      expect(cumplimiento).toHaveLength(12);
      expect(cumplimiento.slice(9, 11)).toEqual([
        { mes: 10, total: 2, enPlazo: 1, fueraDePlazo: 1, enCurso: 0, porcentajeEnPlazo: 50 },
        { mes: 11, total: 1, enPlazo: 0, fueraDePlazo: 0, enCurso: 1, porcentajeEnPlazo: null },
      ]);
      expect(cumplimiento[0]).toEqual({ mes: 1, total: 0, enPlazo: 0, fueraDePlazo: 0, enCurso: 0, porcentajeEnPlazo: null });
      expect(await new ConsultarCumplimientoArco(dependencias()).ejecutar(2025)).toEqual(cumplimiento.map(({ mes }) => ({ mes, total: 0, enPlazo: 0, fueraDePlazo: 0, enCurso: 0, porcentajeEnPlazo: null })));
    });
  });
});
