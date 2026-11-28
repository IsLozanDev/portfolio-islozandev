import { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';
import { BarrerReintentosEnvio, EVENTOS_LOG_BARRIDO, LIMITE_BARRIDO } from '../src/application/barrer-reintentos-envio.js';
import { EmitirComprobante } from '../src/application/emitir-comprobante.js';
import { EnviarComprobante, EVENTOS_LOG_ENVIO } from '../src/application/enviar-comprobante.js';
import { ORIGEN_CALENDARIO, type ColaEnviosFe, type TrabajoCalendarioFe } from '../src/application/ports/cola-envios-fe.js';
import type { EmitirComprobanteComando } from '../src/application/ports/comprobante.port.js';
import { EVENTOS_FE } from '../src/domain/eventos-fe.js';
import { registrarEsquemasFe } from '../src/infrastructure/event-schemas.js';
import { TOKEN_SIMULAR_ERROR } from '../src/infrastructure/pse/simulador/pse.simulador.js';
import { EMPRESA, TENANT_A } from './support/dobles.js';
import { SUCURSAL } from './support/dobles-emision.js';
import { crearDoblesEnvio, TOKEN_ACEPTA, type DoblesEnvio } from './support/dobles-envio.js';

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const AGOTADO = { numero: 3, esUltimo: true };
/** AHORA de los dobles es el 2026-11-22 en Lima: con 3 días de plazo, vence el 2026-11-25 a las 23:59:59.999 de Lima. */
const VENCE = new Date('2026-11-26T04:59:59.999Z');

/** `fe-envios` en memoria con el jobId de BullMQ: un trabajo vivo con el mismo id no se duplica. */
class ColaCalendarioMemoria implements Pick<ColaEnviosFe, 'encolarDelCalendario'> {
  vivos = new Map<string, TrabajoCalendarioFe>();
  encolados = 0;

  encolarDelCalendario(trabajo: TrabajoCalendarioFe): Promise<void> {
    const jobId = `${trabajo.comprobanteId}-r${trabajo.intentos}`;
    if (!this.vivos.has(jobId)) this.encolados += 1;
    this.vivos.set(jobId, trabajo);
    return Promise.resolve();
  }

  /** El worker toma los trabajos vivos, cada uno con un solo intento. */
  async procesar(envio: EnviarComprobante): Promise<void> {
    const trabajos = [...this.vivos.values()];
    this.vivos.clear();
    for (const { tenantId, comprobanteId } of trabajos) {
      await envio.ejecutar({ tenantId, comprobanteId, origen: ORIGEN_CALENDARIO }, { numero: 1, esUltimo: true });
    }
  }
}

function boleta(indice: number): EmitirComprobanteComando {
  return {
    tipo: 'BOLETA',
    empresaId: EMPRESA,
    sucursalId: SUCURSAL,
    moneda: 'PEN',
    formaPago: 'CONTADO',
    lineas: [{ descripcion: 'Menú', unidad: 'NIU', cantidad: '1', valorUnitario: '10.00', afectacionIgv: '10' }],
    claveIdempotencia: `0193f3a0-0000-7000-8000-${String(indice).padStart(12, '0')}`,
  };
}

describe('BarrerReintentosEnvio (spec 56, TR-RF-060)', () => {
  let dobles: DoblesEnvio;
  let envio: EnviarComprobante;
  let cola: ColaCalendarioMemoria;
  let barrido: BarrerReintentosEnvio;
  const validador = new InMemoryEventSchemaValidator();
  registrarEsquemasFe(validador);

  const avanzar = (milisegundos: number) => (dobles.reloj.instante = new Date(dobles.reloj.instante.getTime() + milisegundos));
  const alertas = (mensaje: string) => dobles.registros.filter((registro) => registro.nivel === 'alertar' && registro.mensaje === mensaje);
  const porVencer = () => dobles.publicador.eventos.filter((evento) => evento.eventType === EVENTOS_FE.envioPorVencer);

  /** Emite y deja el comprobante en el calendario tras agotar los 3 intentos del 52. */
  async function pendienteEnCalendario(indice = 1): Promise<string> {
    const { comprobanteId } = await new EmitirComprobante(dobles.emision).emitir(boleta(indice));
    await envio.ejecutar({ tenantId: TENANT_A, comprobanteId }, AGOTADO);
    return comprobanteId;
  }

  /** Un barrido y el worker procesando lo que encoló. */
  async function barrerYProcesar(): Promise<void> {
    await barrido.ejecutar();
    await cola.procesar(envio);
  }

  beforeEach(async () => {
    dobles = await crearDoblesEnvio();
    envio = new EnviarComprobante(dobles);
    cola = new ColaCalendarioMemoria();
    barrido = new BarrerReintentosEnvio({ ...dobles, cola });
    await dobles.configurarEmisor({ token: TOKEN_SIMULAR_ERROR });
  });

  it('TR-CA-153: 140 pendientes con el simulador en error técnico durante 2 h quedan ACEPTADOS y RESUELTOS al volver', async () => {
    const ids: string[] = [];
    for (let indice = 1; indice <= 140; indice++) ids.push(await pendienteEnCalendario(indice));
    expect(dobles.reintentos.filas.size).toBe(140);

    for (let minuto = 0; minuto < 120; minuto++) {
      avanzar(MINUTO);
      await barrerYProcesar();
    }
    expect([...dobles.reintentos.filas.values()].every((fila) => fila.estado === 'PENDIENTE')).toBe(true);

    await dobles.configurarEmisor({ token: TOKEN_ACEPTA });
    for (let minuto = 0; minuto < 60; minuto++) {
      avanzar(MINUTO);
      await barrerYProcesar();
    }

    for (const id of ids) {
      expect((await dobles.unidadDeTrabajo.run(() => dobles.comprobantes.porId(id)))?.datos.estado).toBe('ACEPTADO');
      expect(dobles.reintentos.de(id)?.estado).toBe('RESUELTO');
    }
    expect(dobles.publicador.tipos().filter((tipo) => tipo === EVENTOS_FE.comprobanteAceptado)).toHaveLength(140);
  });

  it('respeta el límite de 500 por barrido', async () => {
    expect(LIMITE_BARRIDO).toBe(500);
    const id = await pendienteEnCalendario();
    avanzar(MINUTO);

    expect(await barrido.ejecutar()).toEqual({ encolados: 1, alertados: 0 });
    expect([...cola.vivos.values()]).toEqual([{ comprobanteId: id, tenantId: TENANT_A, intentos: 1 }]);
  });

  it('no encola lo que todavía no es debido', async () => {
    await pendienteEnCalendario();

    expect(await barrido.ejecutar()).toEqual({ encolados: 0, alertados: 0 });
  });

  it('dos barridos seguidos encolan un solo trabajo y SUNAT recibe un solo envío', async () => {
    const id = await pendienteEnCalendario();
    const enviosAntes = dobles.pse.documentos.length;
    await dobles.configurarEmisor({ token: TOKEN_ACEPTA });
    avanzar(MINUTO);

    await barrido.ejecutar();
    await barrido.ejecutar();
    expect(cola.encolados).toBe(1);
    await cola.procesar(envio);

    expect(dobles.pse.documentos.length - enviosAntes).toBe(1);
    expect(dobles.reintentos.de(id)?.estado).toBe('RESUELTO');
  });

  it('un barrido más el trabajo original no envían dos veces: el segundo descarta lo que ya no está PENDIENTE_ENVIO', async () => {
    const id = await pendienteEnCalendario();
    await dobles.configurarEmisor({ token: TOKEN_ACEPTA });
    avanzar(MINUTO);
    await barrido.ejecutar();
    const enviosAntes = dobles.pse.documentos.length;

    await envio.ejecutar({ tenantId: TENANT_A, comprobanteId: id }, AGOTADO);
    await cola.procesar(envio);

    expect(dobles.pse.documentos.length - enviosAntes).toBe(1);
    expect(dobles.publicador.tipos().filter((tipo) => tipo === EVENTOS_FE.comprobanteAceptado)).toHaveLength(1);
  });

  it('TR-CA-154: a 24 h del plazo publica cpe.envio_por_vencer una sola vez, con esquema válido y el crítico a Sentry', async () => {
    const id = await pendienteEnCalendario();
    dobles.reloj.instante = new Date(VENCE.getTime() - 24 * HORA - MINUTO);
    expect((await barrido.ejecutar()).alertados).toBe(0);

    avanzar(MINUTO);
    expect((await barrido.ejecutar()).alertados).toBe(1);
    avanzar(HORA);
    expect((await barrido.ejecutar()).alertados).toBe(0);

    const [evento] = porVencer();
    expect(porVencer()).toHaveLength(1);
    expect(() => validador.validate(evento)).not.toThrow();
    expect(evento?.payload).toEqual({
      comprobante_id: id,
      tipo: '03',
      serie: 'B001',
      numero: expect.any(Number),
      fecha_emision: '2026-11-22',
      vence_envio_en: VENCE.toISOString(),
      intentos: 1,
      ultimo_resultado: 'ERROR_TECNICO',
    });
    expect(dobles.publicador.enTransaccion).toContain(true);
    expect(alertas(EVENTOS_LOG_BARRIDO.envioPorVencer)).toEqual([
      expect.objectContaining({ datos: expect.objectContaining({ tenant_id: TENANT_A, comprobante_id: id, comprobante: expect.stringMatching(/^B001-/) }) }),
    ]);
    expect(dobles.reintentos.de(id)?.alertadoEn).toEqual(new Date(VENCE.getTime() - 24 * HORA));
  });

  it('un comprobante resuelto antes de las 24 h no alerta', async () => {
    const id = await pendienteEnCalendario();
    await dobles.configurarEmisor({ token: TOKEN_ACEPTA });
    avanzar(MINUTO);
    await barrerYProcesar();

    dobles.reloj.instante = new Date(VENCE.getTime() - HORA);
    await barrido.ejecutar();

    expect(dobles.reintentos.de(id)?.estado).toBe('RESUELTO');
    expect(porVencer()).toEqual([]);
  });

  it('pasado el plazo el barrido sigue cada hora, la fila queda vencida y fe.envio.plazo_vencido sale una sola vez', async () => {
    const id = await pendienteEnCalendario();
    for (const espera of [1, 5, 15, 60]) {
      avanzar(espera * MINUTO);
      await barrerYProcesar();
    }

    dobles.reloj.instante = new Date(VENCE.getTime() + MINUTO);
    await barrerYProcesar();
    avanzar(HORA);
    await barrerYProcesar();
    avanzar(HORA);
    await barrerYProcesar();

    expect(dobles.reintentos.de(id)).toMatchObject({ estado: 'PENDIENTE', vencido: true, intentos: 8 });
    expect(alertas(EVENTOS_LOG_ENVIO.plazoVencido)).toHaveLength(1);
    expect(porVencer()).toHaveLength(1);
  });

  it('una alerta que falla no detiene las demás y sale en el barrido siguiente', async () => {
    const primero = await pendienteEnCalendario(1);
    const segundo = await pendienteEnCalendario(2);
    dobles.reloj.instante = new Date(VENCE.getTime() - HORA);
    const guardar = dobles.reintentos.guardar.bind(dobles.reintentos);
    let fallas = 1;
    dobles.reintentos.guardar = (reintento, version) => (fallas-- > 0 ? Promise.reject(new Error('base caída')) : guardar(reintento, version));

    expect((await barrido.ejecutar()).alertados).toBe(1);
    expect(dobles.registros).toContainEqual(expect.objectContaining({ nivel: 'avisar', mensaje: EVENTOS_LOG_BARRIDO.alertaFallida, datos: { comprobante_id: primero, error: 'Error' } }));
    expect((await barrido.ejecutar()).alertados).toBe(1);

    expect(porVencer().map((evento) => evento.aggregateId).sort()).toEqual([primero, segundo].sort());
  });

  it('TR-RNF-026: ni el evento ni los logs llevan datos del adquirente', async () => {
    await pendienteEnCalendario();
    dobles.reloj.instante = new Date(VENCE.getTime() - HORA);

    await barrido.ejecutar();

    const texto = JSON.stringify([porVencer(), dobles.registros]);
    expect(texto).not.toContain('adquirente');
    expect(texto).not.toContain('CLIENTES VARIOS');
  });
});
