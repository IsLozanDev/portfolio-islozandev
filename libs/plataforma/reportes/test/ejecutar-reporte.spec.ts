import type { AuditoriaPort, EntradaAuditoria } from '@vitrina/plataforma/auditoria';
import type { TenantScope } from '@vitrina/plataforma/kernel';
import { ConsultarReporte } from '../src/application/consultar-reporte.js';
import type { DependenciasReportes } from '../src/application/dependencias-reportes.js';
import { EjecutarReporte } from '../src/application/ejecutar-reporte.js';
import { ListarReportes } from '../src/application/listar-reportes.js';
import type { ConsultaReporte, MotorReportes } from '../src/application/ports/motor-reportes.js';
import type { DefinicionReporte } from '../src/domain/definicion-reporte.js';
import { ReporteDemasiadoGrandeError, ReporteNoEncontradoError, SucursalFueraDeAlcanceError } from '../src/domain/errores.js';
import { definicionPlat } from './support/definiciones.js';

const TENANT = '0193f3a0-0000-7000-8000-000000000001';
const SURCO = '0193f3a0-0000-7000-8000-000000000102';
const MIRAFLORES = '0193f3a0-0000-7000-8000-000000000103';
const ANA = '0193f3a0-0000-7000-8000-000000000901';
const PERMISO_REPORTE = 'plat.reporte.comprobantes_emitidos';
const SEPTIEMBRE = { fecha_emision: { desde: '2026-09-01', hasta: '2026-09-30' }, moneda: 'PEN' };
const PRIMERA_PAGINA = { pagina: 1, tamano: 50 };

describe('Listar, consultar y ejecutar reportes (TR-RF-097 síncrono)', () => {
  let definiciones: DefinicionReporte[];
  let permisosDelActor: Set<string>;
  let alcanzaTenant: boolean;
  let filasDelFiltro: number;
  let consultas: ConsultaReporte[];
  let auditados: EntradaAuditoria[];
  let dependencias: DependenciasReportes;

  beforeEach(() => {
    definiciones = [definicionPlat()];
    permisosDelActor = new Set([PERMISO_REPORTE]);
    alcanzaTenant = false;
    filasDelFiltro = 1_200;
    consultas = [];
    auditados = [];
    const alcance: TenantScope = { tenantId: TENANT, branchId: SURCO, actorId: ANA };
    const motor: MotorReportes = {
      contar: async (consulta) => {
        consultas.push(consulta);
        return filasDelFiltro;
      },
      pagina: async () => [{ serie: 'F001', numero: '1', total: '118.00' }],
      totales: async () => ({ total_gravado: '101694.92', igv: '18305.08', total: '120000.00' }),
    };
    const auditoria: AuditoriaPort = {
      registrar: async (entrada) => {
        auditados.push(entrada);
      },
      registrarAccesoSensible: async () => undefined,
    };
    dependencias = {
      unidadDeTrabajo: { run: (trabajo) => trabajo() },
      contexto: { current: () => alcance, run: (_alcance, trabajo) => trabajo() },
      reloj: { now: () => new Date('2026-10-05T12:00:00Z') },
      lectura: {
        activas: async () => definiciones,
        activa: async (codigo) => definiciones.find((definicion) => definicion.codigo === codigo) ?? null,
      },
      permisos: { tiene: async (permiso) => permisosDelActor.has(permiso) },
      alcanceActor: { cubre: async () => true, alcanzaTenant: async () => alcanzaTenant },
      motor,
      auditoria,
    };
  });

  const ejecutar = (filtros: Record<string, unknown> = SEPTIEMBRE) =>
    new EjecutarReporte(dependencias).ejecutar('plat.comprobantes_emitidos', { filtros, ...PRIMERA_PAGINA });

  it('TR-CA-235: el reporte aparece para quien tiene su permiso y no para quien no lo tiene', async () => {
    expect((await new ListarReportes(dependencias).ejecutar()).map((definicion) => definicion.codigo)).toEqual(['plat.comprobantes_emitidos']);
    permisosDelActor.clear();
    expect(await new ListarReportes(dependencias).ejecutar()).toEqual([]);
  });

  it('un reporte inexistente, inactivo o sin su permiso responde 404 al consultarlo y al ejecutarlo', async () => {
    await expect(new ConsultarReporte(dependencias).ejecutar('plat.inexistente')).rejects.toThrow(ReporteNoEncontradoError);
    permisosDelActor.clear();
    await expect(new ConsultarReporte(dependencias).ejecutar('plat.comprobantes_emitidos')).rejects.toThrow(ReporteNoEncontradoError);
    await expect(ejecutar()).rejects.toThrow(ReporteNoEncontradoError);
    expect(consultas).toEqual([]);
  });

  it('TR-CA-237: devuelve la página, el total de filas y los totales del filtro, con el tenant y la sucursal activa', async () => {
    const resultado = await ejecutar();

    expect(resultado).toMatchObject({ totalFilas: 1_200, pagina: 1, tamano: 50, totales: { total: '120000.00' } });
    expect(resultado.columnas.map((columna) => columna.nombre)).toContain('total');
    expect(consultas[0]).toMatchObject({ tenantId: TENANT, sucursalId: SURCO });
    expect(consultas[0].condiciones).toHaveLength(2);
  });

  it('con 10 000 filas se ejecuta; con 10 001 responde REPORTE_DEMASIADO_GRANDE', async () => {
    filasDelFiltro = 10_000;
    await expect(ejecutar()).resolves.toMatchObject({ totalFilas: 10_000 });
    filasDelFiltro = 10_001;
    await expect(ejecutar()).rejects.toThrow(new ReporteDemasiadoGrandeError(10_001, 10_000));
  });

  it('un actor de sucursal que pide otra sucursal recibe 403; uno que alcanza el tenant ve todas o filtra por una', async () => {
    await expect(ejecutar({ ...SEPTIEMBRE, sucursal_id: MIRAFLORES })).rejects.toThrow(SucursalFueraDeAlcanceError);
    alcanzaTenant = true;
    await ejecutar();
    await ejecutar({ ...SEPTIEMBRE, sucursal_id: MIRAFLORES });
    expect(consultas.map((consulta) => consulta.sucursalId)).toEqual([null, MIRAFLORES]);
  });

  it('con datos personales audita rep.reporte.ejecutar con el código, los filtros y las filas; sin ellos no audita', async () => {
    await ejecutar();
    expect(auditados).toEqual([]);

    definiciones = [definicionPlat({ datos_personales: true })];
    await ejecutar();
    expect(auditados).toEqual([
      { accion: 'rep.reporte.ejecutar', entidadTipo: 'reporte', entidadId: 'plat.comprobantes_emitidos', despues: { filtros: SEPTIEMBRE, filas: 1_200 } },
    ]);
  });
});
