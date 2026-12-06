import { ErrorTecnicoPseError } from '../src/application/ejecutar-prueba-emisor.js';
import { EmitirComprobante } from '../src/application/emitir-comprobante.js';
import { EnviarComprobante } from '../src/application/enviar-comprobante.js';
import { ReenviarComprobante } from '../src/application/monitor/reenviar-comprobante.js';
import { ORIGEN_CALENDARIO } from '../src/application/ports/cola-envios-fe.js';
import type { LecturaMonitor } from '../src/application/ports/lectura-monitor.js';
import { formatearNumero } from '../src/domain/comprobante/tipo-comprobante.js';
import { TOKEN_SIMULAR_ERROR } from '../src/infrastructure/pse/simulador/pse.simulador.js';
import { AuditoriaMemoria, EMPRESA, TENANT_A, USUARIO } from './support/dobles.js';
import { SUCURSAL } from './support/dobles-emision.js';
import { crearDoblesEnvio, TOKEN_ACEPTA, type DoblesEnvio } from './support/dobles-envio.js';
import { AlcanceActorMemoria, ColaEnviosMemoria, comprobanteMonitor } from './support/dobles-monitor.js';

const CLAVE = '0193f3a0-0000-7000-8000-00000000e571';
const ULTIMO_INTENTO_DE_BULLMQ = { numero: 3, esUltimo: true };
/** El trabajo del reenvío lleva un solo intento: si falla, sigue el calendario. */
const UNICO_INTENTO = { numero: 1, esUltimo: true };

/** El monitor leyendo el mismo almacén que el envío: estado, número y los intentos registrados. */
function lecturaSobre(dobles: DoblesEnvio): LecturaMonitor {
  const sinUso = () => Promise.reject(new Error('el reenvío solo lee el detalle'));
  return {
    listar: sinUso,
    contarPorEstado: sinUso,
    contar: sinUso,
    recorrer: sinUso,
    detalle: async (comprobanteId) => {
      const comprobante = await dobles.comprobantes.porId(comprobanteId);
      if (!comprobante) return null;
      const { id, serie, numero, sucursalId, estado, modoEnvio } = comprobante.datos;
      return comprobanteMonitor({ id, serie, numero, sucursalId, estado, modoEnvio, intentos: dobles.envios.de(id).length });
    },
  };
}

describe('Reenvío manual de punta a punta (spec 57)', () => {
  it('un PENDIENTE_ENVIO tras agotar los intentos se reenvía y queda ACEPTADO con el mismo serie-número', async () => {
    const dobles = await crearDoblesEnvio();
    await dobles.configurarEmisor({ token: TOKEN_SIMULAR_ERROR });
    const { comprobanteId } = await new EmitirComprobante(dobles.emision).emitir({
      tipo: 'BOLETA',
      empresaId: EMPRESA,
      sucursalId: SUCURSAL,
      moneda: 'PEN',
      formaPago: 'CONTADO',
      lineas: [{ descripcion: 'Menú', unidad: 'NIU', cantidad: '1', valorUnitario: '10.00', afectacionIgv: '10' }],
      claveIdempotencia: CLAVE,
    });
    const envio = new EnviarComprobante(dobles);
    const leer = () => dobles.unidadDeTrabajo.run(() => dobles.comprobantes.porId(comprobanteId));
    await expect(envio.ejecutar({ tenantId: TENANT_A, comprobanteId }, { numero: 1, esUltimo: false })).rejects.toBeInstanceOf(ErrorTecnicoPseError);
    await envio.ejecutar({ tenantId: TENANT_A, comprobanteId }, ULTIMO_INTENTO_DE_BULLMQ);
    const pendiente = (await leer())?.datos;
    expect(pendiente?.estado).toBe('PENDIENTE_ENVIO');

    await dobles.configurarEmisor({ token: TOKEN_ACEPTA });
    dobles.contexto.alcance = { tenantId: TENANT_A, actorId: USUARIO, branchId: SUCURSAL };
    const cola = new ColaEnviosMemoria();
    const auditoria = new AuditoriaMemoria();
    const reenvio = new ReenviarComprobante({
      unidadDeTrabajo: dobles.unidadDeTrabajo,
      contexto: dobles.contexto,
      reloj: dobles.reloj,
      alcanceActor: new AlcanceActorMemoria(),
      lectura: lecturaSobre(dobles),
      auditoria,
      cola,
    });

    expect(await reenvio.ejecutar(comprobanteId)).toEqual({ comprobanteId, intentos: 2 });
    for (const trabajo of cola.tomar()) {
      await envio.ejecutar({ tenantId: trabajo.tenantId, comprobanteId: trabajo.comprobanteId, origen: ORIGEN_CALENDARIO }, UNICO_INTENTO);
    }

    const aceptado = (await leer())?.datos;
    expect(aceptado?.estado).toBe('ACEPTADO');
    expect(formatearNumero(aceptado?.serie ?? '', aceptado?.numero ?? 0)).toBe(formatearNumero(pendiente?.serie ?? '', pendiente?.numero ?? 0));
    expect(dobles.envios.de(comprobanteId).map((intento) => intento.resultado)).toEqual(['ERROR_TECNICO', 'ERROR_TECNICO', 'ACEPTADO']);
    expect(auditoria.entradas).toEqual([expect.objectContaining({ entidadId: comprobanteId, despues: { intentos: 2, vencido: false } })]);
  });
});
