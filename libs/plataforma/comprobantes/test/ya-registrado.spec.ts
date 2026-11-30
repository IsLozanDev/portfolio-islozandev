import { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';
import { EmitirComprobante } from '../src/application/emitir-comprobante.js';
import { EnviarComprobante, EVENTOS_LOG_ENVIO } from '../src/application/enviar-comprobante.js';
import type { ComprobanteSinCdr, ComprobantesSinCdr } from '../src/application/ports/comprobantes-sin-cdr.js';
import { ESPERA_CDR_FALTANTE_MIN, EVENTOS_LOG_CDR, LIMITE_CDR_FALTANTE, RecuperarCdrFaltante } from '../src/application/recuperar-cdr-faltante.js';
import type { EmitirComprobanteComando } from '../src/application/ports/comprobante.port.js';
import { Comprobante } from '../src/domain/comprobante/comprobante.js';
import { esEstadoFinal } from '../src/domain/comprobante/tipo-comprobante.js';
import { CdrNoCorrespondeError } from '../src/domain/errores.js';
import { EVENTOS_FE } from '../src/domain/eventos-fe.js';
import { registrarEsquemasFe } from '../src/infrastructure/event-schemas.js';
import { TOKEN_SIMULAR_NO_EXISTE, TOKEN_SIMULAR_YA_REGISTRADO } from '../src/infrastructure/pse/simulador/pse.simulador.js';
import { EMPRESA, TENANT_A, TENANT_B } from './support/dobles.js';
import { SUCURSAL } from './support/dobles-emision.js';
import { crearDoblesEnvio, TOKEN_ACEPTA, type DoblesEnvio } from './support/dobles-envio.js';

const CLAVE = '0193f3a0-0000-7000-8000-00000000e56b';
const PRIMER_INTENTO = { numero: 1, esUltimo: false };
const MINUTO = 60_000;

const BOLETA: EmitirComprobanteComando = {
  tipo: 'BOLETA',
  empresaId: EMPRESA,
  sucursalId: SUCURSAL,
  moneda: 'PEN',
  formaPago: 'CONTADO',
  lineas: [{ descripcion: 'Menú', unidad: 'NIU', cantidad: '1', valorUnitario: '10.00', afectacionIgv: '10' }],
  claveIdempotencia: CLAVE,
};

/** fe.comprobantes_sin_cdr sobre los comprobantes en memoria, de todos los tenants. */
class SinCdrMemoria implements ComprobantesSinCdr {
  limites: number[] = [];

  constructor(private readonly dobles: DoblesEnvio) {}

  pendientes(antes: Date, limite: number): Promise<ComprobanteSinCdr[]> {
    this.limites.push(limite);
    const filas = this.dobles.emision.comprobantes.filas
      .filter(({ datos }) => esEstadoFinal(datos.estado) && datos.respuesta?.cdrArchivoId === null && datos.respuesta.respondidoEn <= antes)
      .map(({ datos }) => ({ comprobanteId: datos.id, tenantId: datos.tenantId }));
    return Promise.resolve(filas.slice(0, limite));
  }
}

describe('YA_REGISTRADO y CDR faltante (spec 56b)', () => {
  let dobles: DoblesEnvio;
  let envio: EnviarComprobante;
  const validador = new InMemoryEventSchemaValidator();
  registrarEsquemasFe(validador);

  async function emitir(): Promise<string> {
    const emitido = await new EmitirComprobante(dobles.emision).emitir(BOLETA);
    dobles.publicador.eventos.length = 0;
    dobles.publicador.enTransaccion.length = 0;
    return emitido.comprobanteId;
  }

  const enviar = (comprobanteId: string) => envio.ejecutar({ tenantId: TENANT_A, comprobanteId }, PRIMER_INTENTO);
  const leer = (comprobanteId: string) => dobles.unidadDeTrabajo.run(() => dobles.comprobantes.porId(comprobanteId));
  const avanzar = (milisegundos: number) => (dobles.reloj.instante = new Date(dobles.reloj.instante.getTime() + milisegundos));

  beforeEach(async () => {
    dobles = await crearDoblesEnvio();
    envio = new EnviarComprobante(dobles);
  });

  describe('EnviarComprobante con 1033', () => {
    it('consulta el CDR y, con ACEPTADO, queda ACEPTADO con el CDR en ARC y cpe.aceptado una sola vez', async () => {
      await dobles.configurarEmisor({ token: TOKEN_SIMULAR_YA_REGISTRADO });
      const id = await emitir();

      await enviar(id);
      await enviar(id);

      const comprobante = await leer(id);
      const [xml, cdr] = dobles.archivos.guardados;
      expect(comprobante?.datos).toMatchObject({
        estado: 'ACEPTADO',
        respuesta: { codigo: '0', xmlArchivoId: xml?.archivoId, cdrArchivoId: cdr?.archivoId, hash: expect.any(String) },
      });
      expect(dobles.archivos.guardados.map((archivo) => archivo.tipo)).toEqual(['XML', 'CDR']);
      expect(dobles.envios.de(id).map((intento) => [intento.intento, intento.resultado, intento.codigo])).toEqual([
        [1, 'YA_REGISTRADO', '1033'],
        [2, 'ACEPTADO', '0'],
      ]);
      expect(dobles.pse.consultas).toEqual([{ ruc: expect.any(String), tipo: '03', serie: comprobante?.datos.serie, numero: comprobante?.datos.numero }]);
      expect(dobles.publicador.tipos()).toEqual([EVENTOS_FE.comprobanteAceptado]);
      expect(() => validador.validate(dobles.publicador.eventos[0])).not.toThrow();
    });

    it('un 1033 desde el calendario que se acepta en la consulta resuelve el reintento', async () => {
      await dobles.configurarEmisor({ token: TOKEN_SIMULAR_NO_EXISTE });
      const id = await emitir();
      await enviar(id);
      await dobles.configurarEmisor({ token: TOKEN_SIMULAR_YA_REGISTRADO });

      await enviar(id);

      expect((await leer(id))?.datos.estado).toBe('ACEPTADO');
      expect(dobles.reintentos.de(id)).toMatchObject({ estado: 'RESUELTO' });
    });

    it('con NO_EXISTE vuelve al calendario como ERROR_TECNICO, a 1 min, sin evento', async () => {
      await dobles.configurarEmisor({ token: TOKEN_SIMULAR_NO_EXISTE });
      const id = await emitir();

      await enviar(id);

      expect((await leer(id))?.datos.estado).toBe('PENDIENTE_ENVIO');
      expect(dobles.envios.de(id).map((intento) => [intento.resultado, intento.codigo])).toEqual([
        ['YA_REGISTRADO', '1033'],
        ['CONSULTA_CDR', '0011'],
      ]);
      expect(dobles.reintentos.de(id)).toMatchObject({ estado: 'PENDIENTE', intentos: 1, ultimoResultado: 'ERROR_TECNICO' });
      expect(((dobles.reintentos.de(id)?.proximoIntentoEn.getTime() ?? 0) - dobles.reloj.now().getTime()) / MINUTO).toBe(1);
      expect(dobles.publicador.tipos()).toEqual([]);
    });

    it('un emisor en beta (CONSULTA_NO_DISPONIBLE) sigue en el calendario como YA_REGISTRADO cada hora', async () => {
      await dobles.configurarEmisor({ token: TOKEN_SIMULAR_YA_REGISTRADO });
      dobles.pse.respuestaConsulta = { resultado: 'CONSULTA_NO_DISPONIBLE', codigo: 'CONSULTA_SOLO_PROD', descripcion: null, observaciones: [] };
      const id = await emitir();

      await enviar(id);

      expect((await leer(id))?.datos.estado).toBe('PENDIENTE_ENVIO');
      expect(dobles.envios.de(id).map((intento) => intento.resultado)).toEqual(['YA_REGISTRADO', 'CONSULTA_CDR']);
      expect(dobles.reintentos.de(id)).toMatchObject({ estado: 'PENDIENTE', ultimoResultado: 'YA_REGISTRADO' });
      expect(((dobles.reintentos.de(id)?.proximoIntentoEn.getTime() ?? 0) - dobles.reloj.now().getTime()) / MINUTO).toBe(60);
    });

    it('con la consulta en ERROR_TECNICO no relanza con BullMQ: sigue en el calendario como YA_REGISTRADO', async () => {
      await dobles.configurarEmisor({ token: TOKEN_SIMULAR_YA_REGISTRADO });
      dobles.pse.respuestaConsulta = { resultado: 'ERROR_TECNICO', codigo: 'RED', descripcion: null, observaciones: [] };
      const id = await emitir();

      await expect(enviar(id)).resolves.toBeUndefined();
      expect(dobles.reintentos.de(id)).toMatchObject({ ultimoResultado: 'YA_REGISTRADO' });
    });

    it('TR-RNF-026: el log de la consulta no lleva el token ni datos del adquirente', async () => {
      await dobles.configurarEmisor({ token: TOKEN_SIMULAR_YA_REGISTRADO });
      const id = await emitir();

      await enviar(id);

      const consulta = dobles.registros.find((registro) => registro.mensaje === EVENTOS_LOG_ENVIO.consultaCdr);
      expect(consulta?.datos).toEqual({ comprobante_id: id, emisor_id: expect.any(String), comprobante: expect.any(String), proveedor: 'SIMULADO', resultado: 'ACEPTADO', codigo: '0', duracion_ms: 0 });
      expect(JSON.stringify(dobles.registros)).not.toContain(TOKEN_SIMULAR_YA_REGISTRADO);
    });
  });

  describe('RecuperarCdrFaltante', () => {
    let sinCdr: SinCdrMemoria;
    let recuperar: RecuperarCdrFaltante;

    /** Aceptado con ARC caído: el estado se registró, el CDR no. */
    async function aceptadoSinCdr(): Promise<string> {
      const id = await emitir();
      dobles.archivos.caido = true;
      await enviar(id);
      dobles.archivos.caido = false;
      dobles.publicador.eventos.length = 0;
      return id;
    }

    beforeEach(() => {
      sinCdr = new SinCdrMemoria(dobles);
      recuperar = new RecuperarCdrFaltante({ ...dobles, sinCdr });
    });

    it('un aceptado sin CDR recibe su CDR: un solo cambio, sin eventos, con la consulta como intento', async () => {
      const id = await aceptadoSinCdr();
      const antes = await leer(id);
      avanzar((ESPERA_CDR_FALTANTE_MIN + 1) * MINUTO);

      expect(await recuperar.ejecutar()).toEqual({ consultados: 1, recuperados: 1 });

      const despues = await leer(id);
      const [cdr] = dobles.archivos.guardados;
      expect(cdr).toMatchObject({ comprobanteId: id, tipo: 'CDR' });
      expect(despues?.datos).toMatchObject({ estado: 'ACEPTADO', version: (antes?.datos.version ?? 0) + 1, respuesta: { cdrArchivoId: cdr?.archivoId, xmlArchivoId: null } });
      expect(despues?.datos.respuesta?.hash).toBe(antes?.datos.respuesta?.hash);
      expect(dobles.envios.de(id).map((intento) => intento.resultado)).toEqual(['ACEPTADO', 'CONSULTA_CDR']);
      expect(dobles.publicador.tipos()).toEqual([]);
      expect(sinCdr.limites).toEqual([LIMITE_CDR_FALTANTE]);
      expect(dobles.registros).toContainEqual(expect.objectContaining({ nivel: 'informar', mensaje: EVENTOS_LOG_CDR.recuperado }));

      expect(await recuperar.ejecutar()).toEqual({ consultados: 0, recuperados: 0 });
    });

    it('respondido hace menos de 10 min no se toca todavía', async () => {
      await aceptadoSinCdr();
      avanzar((ESPERA_CDR_FALTANTE_MIN - 1) * MINUTO);

      expect(await recuperar.ejecutar()).toEqual({ consultados: 0, recuperados: 0 });
    });

    it('sin CDR en la consulta deja una advertencia y el siguiente barrido lo reintenta', async () => {
      const id = await aceptadoSinCdr();
      avanzar((ESPERA_CDR_FALTANTE_MIN + 1) * MINUTO);
      await dobles.configurarEmisor({ token: TOKEN_SIMULAR_NO_EXISTE });

      expect(await recuperar.ejecutar()).toEqual({ consultados: 1, recuperados: 0 });
      expect((await leer(id))?.datos.respuesta?.cdrArchivoId).toBeNull();
      expect(dobles.registros).toContainEqual(expect.objectContaining({ nivel: 'avisar', mensaje: EVENTOS_LOG_CDR.sigueFaltando, datos: expect.objectContaining({ resultado: 'NO_EXISTE' }) }));

      await dobles.configurarEmisor({ token: TOKEN_ACEPTA });
      avanzar(60 * MINUTO);
      expect(await recuperar.ejecutar()).toEqual({ consultados: 1, recuperados: 1 });
    });

    it('con ARC caído otra vez no adjunta nada y lo deja para el siguiente barrido', async () => {
      const id = await aceptadoSinCdr();
      avanzar((ESPERA_CDR_FALTANTE_MIN + 1) * MINUTO);
      dobles.archivos.caido = true;

      expect(await recuperar.ejecutar()).toEqual({ consultados: 1, recuperados: 0 });
      expect((await leer(id))?.datos.respuesta?.cdrArchivoId).toBeNull();
    });

    it('una recuperación que falla no detiene las demás', async () => {
      const id = await aceptadoSinCdr();
      avanzar((ESPERA_CDR_FALTANTE_MIN + 1) * MINUTO);
      const pendientes = sinCdr.pendientes.bind(sinCdr);
      sinCdr.pendientes = async (antes, limite) => [{ comprobanteId: id, tenantId: TENANT_B }, ...(await pendientes(antes, limite))];
      const consultar = dobles.pse.consultarCdr.bind(dobles.pse);
      let llamadas = 0;
      dobles.pse.consultarCdr = (credenciales, consulta) => {
        llamadas += 1;
        if (llamadas === 1) return Promise.reject(new Error('caída'));
        return consultar(credenciales, consulta);
      };
      // El de TENANT_B no se ve con la RLS: no hace nada. El primero del tenant A falla y el segundo se recupera.
      sinCdr.pendientes = async (antes, limite) => {
        const propios = await pendientes(antes, limite);
        return [{ comprobanteId: id, tenantId: TENANT_B }, ...propios, ...propios];
      };

      expect(await recuperar.ejecutar()).toEqual({ consultados: 3, recuperados: 1 });
      expect(dobles.registros).toContainEqual(expect.objectContaining({ nivel: 'avisar', mensaje: EVENTOS_LOG_CDR.recuperacionFallida, datos: { comprobante_id: id, error: 'Error' } }));
    });
  });

  describe('Comprobante.adjuntarCdrRecuperado', () => {
    it('solo en estado final y sin CDR', async () => {
      const id = await emitir();
      const pendiente = await leer(id);
      expect(() => pendiente?.adjuntarCdrRecuperado('cdr', dobles.reloj.now())).toThrow(CdrNoCorrespondeError);

      await enviar(id);
      const aceptado = await leer(id);
      if (!aceptado) throw new Error('debía existir');
      const conCdr = Comprobante.reconstituir({ ...aceptado.datos });
      expect(() => conCdr.adjuntarCdrRecuperado('otro-cdr', dobles.reloj.now())).toThrow(CdrNoCorrespondeError);
      expect(conCdr.extraerEventos()).toEqual([]);
    });
  });
});
