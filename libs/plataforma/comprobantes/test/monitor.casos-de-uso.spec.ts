import { AuditoriaNoDisponibleError, ExportacionDemasiadoGrandeError, SucursalFueraDeAlcanceError } from '@vitrina/plataforma/auditoria';
import { ConsultarComprobanteMonitor } from '../src/application/monitor/consultar-comprobante-monitor.js';
import { ContarComprobantesPorEstado } from '../src/application/monitor/contar-comprobantes-por-estado.js';
import { EVENTO_AUDITORIA_EXPORTACION_ERROR, ExportarComprobantes } from '../src/application/monitor/exportar-comprobantes.js';
import { ListarComprobantesMonitor } from '../src/application/monitor/listar-comprobantes-monitor.js';
import { ObtenerUrlArchivoCpe } from '../src/application/monitor/obtener-url-archivo-cpe.js';
import { ACCION_REENVIAR_COMPROBANTE, ReenviarComprobante } from '../src/application/monitor/reenviar-comprobante.js';
import type { EscritorMonitor } from '../src/application/ports/escritor-monitor.js';
import type { ComprobanteMonitor } from '../src/application/ports/lectura-monitor.js';
import {
  ArchivoCpeNoDisponibleError,
  ComprobanteNoEncontradoError,
  ComprobanteNoReenviableError,
  ComprobanteRechazadoNoReenviableError,
  RangoMonitorInvalidoError,
} from '../src/domain/errores.js';
import { monto } from '../src/domain/comprobante/dinero.js';
import { MAXIMO_FILAS_EXPORTACION, type FiltroMonitor } from '../src/domain/monitor/filtro-monitor.js';
import { PERMISOS_FE } from '../src/domain/permisos-fe.js';
import { ArchivosCpeMemoria } from './support/dobles-envio.js';
import { comprobanteMonitor, crearDoblesMonitor, SUCURSAL_NORTE, SUCURSAL_PRINCIPAL, type DoblesMonitor } from './support/dobles-monitor.js';
import { TENANT_A, TENANT_B } from './support/dobles.js';

const SEMANA: FiltroMonitor = { fechaDesde: '2026-11-24', fechaHasta: '2026-11-30' };
const id = (sufijo: number) => `0193f3a0-0000-7000-8000-0000000c${String(sufijo).padStart(4, '0')}`;

describe('Monitor de comprobantes: lista, totales y detalle (spec 57)', () => {
  let dobles: DoblesMonitor;
  let listar: ListarComprobantesMonitor;

  beforeEach(() => {
    dobles = crearDoblesMonitor();
    listar = new ListarComprobantesMonitor(dobles);
    const rechazo = { estado: 'RECHAZADO' as const, codigoRespuesta: '2335', descripcionRespuesta: 'El documento electrónico ingresado ha sido alterado' };
    dobles.lectura.agregar(comprobanteMonitor({ id: id(1), numero: 1, fechaEmision: '2026-11-24', ...rechazo }));
    dobles.lectura.agregar(comprobanteMonitor({ id: id(2), numero: 2, fechaEmision: '2026-11-26', ...rechazo }));
    dobles.lectura.agregar(comprobanteMonitor({ id: id(3), numero: 3, fechaEmision: '2026-11-30', sucursalId: SUCURSAL_NORTE, ...rechazo }));
    dobles.lectura.agregar(comprobanteMonitor({ id: id(4), numero: 4, fechaEmision: '2026-11-27', estado: 'ACEPTADO', codigoRespuesta: '0' }));
    dobles.lectura.agregar(comprobanteMonitor({ id: id(5), numero: 5, fechaEmision: '2026-11-29', vencido: true, intentos: 9 }));
    dobles.lectura.agregar(comprobanteMonitor({ id: id(6), numero: 6, fechaEmision: '2026-11-20', estado: 'RECHAZADO' }));
    dobles.lectura.agregar(comprobanteMonitor({ id: id(7), numero: 7, fechaEmision: '2026-11-28', estado: 'RECHAZADO' }), TENANT_B);
  });

  it('TR-CA-159: con alcance TENANT, RECHAZADO en la semana lista los 3 con código y descripción de SUNAT, del más reciente al más antiguo', async () => {
    dobles.alcanceActor.conAlcanceTenant.add(PERMISOS_FE.monitorear);

    const { items, total } = await listar.ejecutar({ ...SEMANA, estado: 'RECHAZADO' }, {});

    expect(total).toBe(3);
    expect(items.map(({ id: comprobanteId, codigoRespuesta, descripcionRespuesta }) => [comprobanteId, codigoRespuesta, descripcionRespuesta])).toEqual([
      [id(3), '2335', 'El documento electrónico ingresado ha sido alterado'],
      [id(2), '2335', 'El documento electrónico ingresado ha sido alterado'],
      [id(1), '2335', 'El documento electrónico ingresado ha sido alterado'],
    ]);
    expect(dobles.alcanceActor.consultados).toEqual([PERMISOS_FE.monitorear]);
  });

  it('sin alcance TENANT queda forzado a la sucursal de X-Sucursal-Id; pedir otra es SUCURSAL_FUERA_DE_ALCANCE', async () => {
    const { items } = await listar.ejecutar({ ...SEMANA, estado: 'RECHAZADO' }, {});

    expect(items.map((comprobante) => comprobante.id)).toEqual([id(2), id(1)]);
    expect(dobles.lectura.filtros.at(-1)).toMatchObject({ sucursalForzada: SUCURSAL_PRINCIPAL });
    await expect(listar.ejecutar({ ...SEMANA, sucursalId: SUCURSAL_NORTE }, {})).rejects.toBeInstanceOf(SucursalFueraDeAlcanceError);
    await expect(listar.ejecutar({ ...SEMANA, sucursalId: SUCURSAL_PRINCIPAL }, {})).resolves.toMatchObject({ total: 4 });
  });

  it('sin X-Sucursal-Id ni alcance TENANT no ve nada: SUCURSAL_FUERA_DE_ALCANCE', async () => {
    dobles.contexto.alcance = { tenantId: TENANT_A, actorId: dobles.contexto.alcance.actorId };

    await expect(listar.ejecutar(SEMANA, {})).rejects.toBeInstanceOf(SucursalFueraDeAlcanceError);
  });

  it('con alcance TENANT filtra por cualquier sucursal, por vencido y pagina', async () => {
    dobles.alcanceActor.conAlcanceTenant.add(PERMISOS_FE.monitorear);

    expect((await listar.ejecutar({ ...SEMANA, sucursalId: SUCURSAL_NORTE }, {})).items.map((comprobante) => comprobante.id)).toEqual([id(3)]);
    expect((await listar.ejecutar({ ...SEMANA, vencido: true }, {})).items.map((comprobante) => comprobante.id)).toEqual([id(5)]);
    expect(await listar.ejecutar(SEMANA, { pagina: 2, tamano: 2 })).toMatchObject({ total: 5, items: [{ id: id(4) }, { id: id(2) }] });
  });

  it('un rango sin fechas o de más de 92 días es RANGO_INVALIDO antes de leer', async () => {
    await expect(listar.ejecutar({ fechaDesde: '', fechaHasta: '' }, {})).rejects.toBeInstanceOf(RangoMonitorInvalidoError);
    await expect(listar.ejecutar({ fechaDesde: '2026-08-01', fechaHasta: '2026-11-30' }, {})).rejects.toBeInstanceOf(RangoMonitorInvalidoError);
    expect(dobles.lectura.filtros).toEqual([]);
  });

  it('los totales traen los seis estados, ignoran el filtro de estado y suman lo mismo que la lista sin él', async () => {
    dobles.alcanceActor.conAlcanceTenant.add(PERMISOS_FE.monitorear);

    const totales = await new ContarComprobantesPorEstado(dobles).ejecutar({ ...SEMANA, estado: 'ACEPTADO' });
    const { total } = await listar.ejecutar(SEMANA, {});

    expect(totales).toEqual({ PENDIENTE_ENVIO: 1, ENVIADO: 0, ACEPTADO: 1, ACEPTADO_CON_OBSERVACIONES: 0, RECHAZADO: 3, ANULADO: 0 });
    expect(Object.values(totales).reduce((suma, cantidad) => suma + cantidad, 0)).toBe(total);
  });

  it('los totales también respetan el alcance de sucursal', async () => {
    const totales = await new ContarComprobantesPorEstado(dobles).ejecutar(SEMANA);

    expect(totales).toMatchObject({ PENDIENTE_ENVIO: 1, ACEPTADO: 1, RECHAZADO: 2 });
  });

  it('el detalle de otra sucursal fuera del alcance o de otro tenant es COMPROBANTE_NO_ENCONTRADO (404)', async () => {
    const consultar = new ConsultarComprobanteMonitor(dobles);

    expect((await consultar.ejecutar(id(5))).vencido).toBe(true);
    await expect(consultar.ejecutar(id(3))).rejects.toBeInstanceOf(ComprobanteNoEncontradoError);
    await expect(consultar.ejecutar(id(7))).rejects.toBeInstanceOf(ComprobanteNoEncontradoError);
    dobles.alcanceActor.conAlcanceTenant.add(PERMISOS_FE.monitorear);
    expect((await consultar.ejecutar(id(3))).sucursalId).toBe(SUCURSAL_NORTE);
  });

  it('spec 58b: el saldo de una factura descuenta su NC previa e ignora la rechazada; trae líneas y tasa', async () => {
    const linea = {
      orden: 1,
      codigo: null,
      descripcion: 'Pisco sour',
      unidad: 'NIU',
      cantidad: '8.0000',
      valorUnitario: '22.0000',
      afectacionIgv: '10',
      valorVenta: '176.00',
      igv: '31.68',
      precioUnitario: '25.9600',
    };
    dobles.lectura.agregar(comprobanteMonitor({ id: id(8), estado: 'ACEPTADO', total: '207.68', lineas: [linea] }));
    dobles.comprobantes.porOrigen.set(id(8), [
      { tipo: 'NOTA_CREDITO', total: monto('51.92', 'total'), estado: 'ACEPTADO' },
      { tipo: 'NOTA_CREDITO', total: monto('100.00', 'total'), estado: 'RECHAZADO' },
    ]);

    const detalle = await new ConsultarComprobanteMonitor(dobles).ejecutar(id(8));

    expect(detalle).toMatchObject({ saldo: '155.76', tasaIgv: '0.1800', lineas: [linea] });
  });

  it('spec 58b: una nota de crédito no tiene saldo', async () => {
    dobles.lectura.agregar(comprobanteMonitor({ id: id(9), tipo: '07', serie: 'FC01', estado: 'ACEPTADO' }));

    expect((await new ConsultarComprobanteMonitor(dobles).ejecutar(id(9))).saldo).toBeNull();
  });
});

describe('Reenvío manual (spec 57)', () => {
  let dobles: DoblesMonitor;
  let reenviar: ReenviarComprobante;

  beforeEach(() => {
    dobles = crearDoblesMonitor();
    reenviar = new ReenviarComprobante(dobles);
  });

  it('un PENDIENTE_ENVIO individual vencido se encola con jobId por intento y queda auditado', async () => {
    dobles.lectura.agregar(comprobanteMonitor({ id: id(1), vencido: true, intentos: 4 }));

    expect(await reenviar.ejecutar(id(1))).toEqual({ comprobanteId: id(1), intentos: 4 });

    expect([...dobles.cola.trabajos]).toEqual([[`${id(1)}-m4`, { tenantId: TENANT_A, comprobanteId: id(1), intentos: 4 }]]);
    expect(dobles.auditoria.entradas).toEqual([
      { accion: ACCION_REENVIAR_COMPROBANTE, entidadTipo: 'comprobante_fe', entidadId: id(1), despues: { intentos: 4, vencido: true } },
    ]);
    expect(dobles.alcanceActor.consultados).toEqual([PERMISOS_FE.reenviar]);
  });

  it('dos reenvíos seguidos sin un intento nuevo en medio encolan un solo trabajo; tras un intento, otro', async () => {
    const pendiente = comprobanteMonitor({ id: id(1), intentos: 1 });
    dobles.lectura.agregar(pendiente);

    await reenviar.ejecutar(id(1));
    await reenviar.ejecutar(id(1));
    expect([...dobles.cola.trabajos.keys()]).toEqual([`${id(1)}-m1`]);

    pendiente.intentos = 2;
    await reenviar.ejecutar(id(1));
    expect([...dobles.cola.trabajos.keys()]).toEqual([`${id(1)}-m1`, `${id(1)}-m2`]);
  });

  it('TR-CA-160: un RECHAZADO no se reenvía, no encola ni audita', async () => {
    dobles.lectura.agregar(comprobanteMonitor({ id: id(1), estado: 'RECHAZADO' }));

    await expect(reenviar.ejecutar(id(1))).rejects.toThrow(new ComprobanteRechazadoNoReenviableError());
    expect(dobles.cola.trabajos.size).toBe(0);
    expect(dobles.auditoria.entradas).toEqual([]);
  });

  it('un PENDIENTE_ENVIO del resumen o un ACEPTADO es COMPROBANTE_NO_REENVIABLE', async () => {
    dobles.lectura.agregar(comprobanteMonitor({ id: id(1), modoEnvio: 'RESUMEN', tipo: '03', serie: 'B001' }));
    dobles.lectura.agregar(comprobanteMonitor({ id: id(2), estado: 'ACEPTADO' }));

    await expect(reenviar.ejecutar(id(1))).rejects.toBeInstanceOf(ComprobanteNoReenviableError);
    await expect(reenviar.ejecutar(id(2))).rejects.toBeInstanceOf(ComprobanteNoReenviableError);
    expect(dobles.cola.trabajos.size).toBe(0);
  });

  it('el de otra sucursal fuera del alcance es COMPROBANTE_NO_ENCONTRADO', async () => {
    dobles.lectura.agregar(comprobanteMonitor({ id: id(1), sucursalId: SUCURSAL_NORTE }));

    await expect(reenviar.ejecutar(id(1))).rejects.toBeInstanceOf(ComprobanteNoEncontradoError);
    expect(dobles.lectura.alcances).toEqual([{ sucursalForzada: SUCURSAL_PRINCIPAL }]);
  });

  it('si la cola no responde, el error sube y el trabajo no queda encolado', async () => {
    dobles.lectura.agregar(comprobanteMonitor({ id: id(1) }));
    dobles.cola.caida = true;

    await expect(reenviar.ejecutar(id(1))).rejects.toThrow('Redis no responde');
    expect(dobles.cola.trabajos.size).toBe(0);
  });
});

describe('Descarga de XML y CDR (spec 57)', () => {
  let dobles: DoblesMonitor;
  let obtener: ObtenerUrlArchivoCpe;

  beforeEach(() => {
    dobles = crearDoblesMonitor();
    obtener = new ObtenerUrlArchivoCpe({ ...dobles, archivos: new ArchivosCpeMemoria() });
    dobles.lectura.agregar(comprobanteMonitor({ id: id(1), estado: 'ACEPTADO', xmlArchivoId: 'archivo-xml', cdrArchivoId: null }));
    dobles.lectura.agregar(comprobanteMonitor({ id: id(2), estado: 'ACEPTADO', sucursalId: SUCURSAL_NORTE, xmlArchivoId: 'archivo-norte' }));
  });

  it('el XML sale con una URL firmada que vence a los 900 s', async () => {
    const antes = Date.now();

    const { url, expiraEn } = await obtener.ejecutar(id(1), 'XML');

    expect(url).toBe('https://storage.invalid/archivo-xml?token=firmado');
    expect(expiraEn.getTime() - antes).toBeLessThanOrEqual(900_000 + 1000);
  });

  it('sin CDR es ARCHIVO_CPE_NO_DISPONIBLE; de otra sucursal, COMPROBANTE_NO_ENCONTRADO', async () => {
    await expect(obtener.ejecutar(id(1), 'CDR')).rejects.toBeInstanceOf(ArchivoCpeNoDisponibleError);
    await expect(obtener.ejecutar(id(2), 'XML')).rejects.toBeInstanceOf(ComprobanteNoEncontradoError);
    expect(dobles.alcanceActor.consultados).toEqual([PERMISOS_FE.monitorear, PERMISOS_FE.monitorear]);
  });
});

describe('Exportación XLSX del monitor (spec 57)', () => {
  let dobles: DoblesMonitor;
  let pasos: string[];
  let escritas: ComprobanteMonitor[];
  let avisos: { mensaje: string; datos: Record<string, unknown> }[];
  let exportar: ExportarComprobantes;
  let escritor: EscritorMonitor;

  beforeEach(() => {
    dobles = crearDoblesMonitor();
    pasos = [];
    escritas = [];
    avisos = [];
    for (const numero of [1, 2, 3]) dobles.lectura.agregar(comprobanteMonitor({ id: id(numero), numero, fechaEmision: `2026-11-2${numero + 4}` }));
    const registrar = dobles.auditoria.registrar.bind(dobles.auditoria);
    dobles.auditoria.registrar = (entrada) => {
      pasos.push('auditar');
      return registrar(entrada);
    };
    escritor = {
      abrir: () => {
        pasos.push('abrir');
      },
      escribir: async (comprobantes) => {
        pasos.push('escribir');
        escritas.push(...comprobantes);
      },
      terminar: async () => {
        pasos.push('terminar');
      },
    };
    exportar = new ExportarComprobantes({ ...dobles, avisar: (mensaje, datos) => avisos.push({ mensaje, datos }) });
  });

  it('audita plat.fe.exportar con los filtros y las filas antes del primer byte y escribe por lotes', async () => {
    await exportar.ejecutar({ ...SEMANA, estado: 'PENDIENTE_ENVIO' }, escritor);

    expect(pasos).toEqual(['auditar', 'abrir', 'escribir', 'escribir', 'terminar']);
    expect(escritas.map((comprobante) => comprobante.id)).toEqual([id(3), id(2), id(1)]);
    expect(dobles.auditoria.entradas).toEqual([
      {
        accion: PERMISOS_FE.exportar,
        entidadTipo: 'comprobante_fe',
        entidadId: 'exportacion',
        despues: { filtros: { fechaDesde: SEMANA.fechaDesde, fechaHasta: SEMANA.fechaHasta, estado: 'PENDIENTE_ENVIO' }, filas: 3 },
      },
    ]);
    expect(dobles.alcanceActor.consultados).toEqual([PERMISOS_FE.exportar]);
    expect(dobles.lectura.filtros.at(-1)).toMatchObject({ sucursalForzada: SUCURSAL_PRINCIPAL });
  });

  it(`con más de ${MAXIMO_FILAS_EXPORTACION} filas es EXPORTACION_DEMASIADO_GRANDE, sin auditar ni abrir el archivo`, async () => {
    dobles.lectura.contar = () => Promise.resolve(MAXIMO_FILAS_EXPORTACION + 1);

    await expect(exportar.ejecutar(SEMANA, escritor)).rejects.toBeInstanceOf(ExportacionDemasiadoGrandeError);
    expect(pasos).toEqual([]);
  });

  it('si la auditoría no responde es AUDITORIA_NO_DISPONIBLE, sin archivo y con solo el nombre del error en el log', async () => {
    dobles.auditoria.registrar = () => Promise.reject(new TypeError('aud caída con 20512345671'));

    await expect(exportar.ejecutar(SEMANA, escritor)).rejects.toBeInstanceOf(AuditoriaNoDisponibleError);
    expect(pasos).toEqual([]);
    expect(avisos).toEqual([{ mensaje: EVENTO_AUDITORIA_EXPORTACION_ERROR, datos: { error: 'TypeError' } }]);
  });

  it('pedir otra sucursal sin alcance TENANT es SUCURSAL_FUERA_DE_ALCANCE', async () => {
    await expect(exportar.ejecutar({ ...SEMANA, sucursalId: SUCURSAL_NORTE }, escritor)).rejects.toBeInstanceOf(SucursalFueraDeAlcanceError);
    expect(pasos).toEqual([]);
  });
});
