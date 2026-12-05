import { EjecutarReporte } from '../src/application/ejecutar-reporte.js';
import { ListarReportes } from '../src/application/listar-reportes.js';
import type { EntradaDefinicionesReporte } from '../src/application/registrar-definiciones-reporte.js';
import { ReporteDemasiadoGrandeError, SucursalFueraDeAlcanceError, VistaSinAislamientoError } from '../src/domain/errores.js';
import { crearEntornoReportes, type EntornoReportes, type Sucursal } from './support/entorno.js';
import { COMPROBANTES_EMITIDOS, MANIFIESTO_PLAT, PERMISOS_PLAT } from './support/definiciones.js';
import { describeConDb } from './support/temp-db.js';

const CODIGO = 'plat.comprobantes_emitidos';
const PERMISO_REPORTE = 'plat.reporte.comprobantes_emitidos';
const SEPTIEMBRE = { fecha_emision: { desde: '2026-09-01', hasta: '2026-09-30' }, moneda: 'PEN' };
const AGOSTO = { fecha_emision: { desde: '2026-08-01', hasta: '2026-08-31' }, moneda: 'PEN' };
const HASTA_EL_10_DE_AGOSTO = { fecha_emision: { desde: '2026-08-01', hasta: '2026-08-10' }, moneda: 'PEN' };
const FACTURAS_DE_SURCO = 1_200;
const FACTURAS_DE_MIRAFLORES = 5;
const FACTURAS_DEL_OTRO_TENANT = 3;

/** Mismo reporte, filtrable por serie (TEXTO) y con datos personales, para las pruebas de parámetros y auditoría. */
const POR_SERIE = {
  ...COMPROBANTES_EMITIDOS,
  codigo: 'plat.comprobantes_por_serie',
  datos_personales: true,
  filtros: [{ nombre: 'serie', etiqueta: 'Serie', tipo: 'TEXTO', obligatorio: true }],
};

const manifiesto = (reportes: unknown[]): EntradaDefinicionesReporte => ({
  productoCodigo: 'PLAT',
  version: MANIFIESTO_PLAT.version,
  permisosDeclarados: PERMISOS_PLAT,
  reportes,
});

describeConDb('TR-REP sobre PostgreSQL 16 (spec 80)', () => {
  let entorno: EntornoReportes;
  let surco: Sucursal;
  let miraflores: Sucursal;
  let otroTenant: Sucursal;

  const ejecutar = (sucursal: Sucursal, filtros: Record<string, unknown>, codigo = CODIGO, pagina = 1) =>
    entorno.en(sucursal.tenantId, sucursal.sucursalId, () => new EjecutarReporte(entorno.dependencias).ejecutar(codigo, { filtros, pagina, tamano: 50 }));

  beforeAll(async () => {
    entorno = await crearEntornoReportes();
    surco = await entorno.sucursal('101');
    miraflores = await entorno.sucursal('102', surco.tenantId);
    otroTenant = await entorno.sucursal('201');
    await entorno.comprobantes(surco, { cantidad: FACTURAS_DE_SURCO, fecha: '2026-09-15' });
    await entorno.comprobantes(miraflores, { cantidad: FACTURAS_DE_MIRAFLORES, desde: 5_001, fecha: '2026-09-16', total: '236.00' });
    await entorno.comprobantes(otroTenant, { cantidad: FACTURAS_DEL_OTRO_TENANT, fecha: '2026-09-15' });
    // 10 000 facturas hasta el 10 de agosto y una más el 20: el límite síncrono justo y uno por encima.
    await entorno.comprobantes(surco, { cantidad: 10_000, fecha: '2026-08-10', serie: 'F002' });
    await entorno.comprobantes(surco, { cantidad: 1, fecha: '2026-08-20', serie: 'F003' });
  }, 120_000);

  afterAll(() => entorno?.cerrar());

  beforeEach(() => {
    entorno.actor.permisos = new Set([PERMISO_REPORTE]);
    entorno.actor.alcanzaTenant = false;
    entorno.auditados.length = 0;
  });

  describe('registro desde el manifiesto (TR-RF-096)', () => {
    it('TR-CA-235: el manifiesto PLAT registra el reporte; aplicarlo otra vez da 0 cambios', async () => {
      expect(await entorno.registrar.ejecutar(manifiesto(MANIFIESTO_PLAT.reportes))).toMatchObject({ creados: 1 });
      expect(await entorno.registrar.ejecutar(manifiesto(MANIFIESTO_PLAT.reportes))).toEqual({ creados: 0, actualizados: 0, desactivados: 0, sinCambios: 1 });
      const [fila] = await entorno.dataSource.query('SELECT activo, version_manifiesto, vista FROM rep.definicion WHERE codigo = $1', [CODIGO]);
      expect(fila).toEqual({ activo: true, version_manifiesto: MANIFIESTO_PLAT.version, vista: 'rep_plat.comprobantes_emitidos' });
      const visibles = await entorno.en(surco.tenantId, surco.sucursalId, () => new ListarReportes(entorno.dependencias).ejecutar());
      expect(visibles.map((definicion) => definicion.codigo)).toEqual([CODIGO]);
    });

    it('TR-CA-236: una vista sin tenant_id o sin security_invoker se rechaza y no se registra ninguna del manifiesto', async () => {
      await entorno.dataSource.query('CREATE VIEW rep_plat.sin_tenant WITH (security_invoker = true) AS SELECT sucursal_id, fecha_emision, moneda, total FROM fe.comprobante');
      await entorno.dataSource.query('CREATE VIEW rep_plat.sin_invoker AS SELECT * FROM rep_plat.comprobantes_emitidos');
      const sobre = (vista: string) => ({ ...COMPROBANTES_EMITIDOS, codigo: `plat.${vista}`, vista: `rep_plat.${vista}` });

      await expect(entorno.registrar.ejecutar(manifiesto([COMPROBANTES_EMITIDOS, POR_SERIE, sobre('sin_tenant')]))).rejects.toThrow(VistaSinAislamientoError);
      await expect(entorno.registrar.ejecutar(manifiesto([COMPROBANTES_EMITIDOS, sobre('sin_invoker')]))).rejects.toThrow(/security_invoker = true/);
      expect(await entorno.dataSource.query('SELECT codigo FROM rep.definicion ORDER BY codigo')).toEqual([{ codigo: CODIGO }]);
    });
  });

  describe('ejecución síncrona (TR-RF-097)', () => {
    beforeAll(async () => {
      await entorno.registrar.ejecutar(manifiesto([COMPROBANTES_EMITIDOS, POR_SERIE]));
    });

    it('TR-CA-237: 1 200 facturas de la sucursal activa, la primera página de 50 en orden y los totales de todo el filtro', async () => {
      const resultado = await ejecutar(surco, SEPTIEMBRE);

      expect(resultado.totalFilas).toBe(FACTURAS_DE_SURCO);
      expect(resultado.filas).toHaveLength(50);
      expect(resultado.filas[0]).toEqual({
        fecha_emision: '2026-09-15',
        tipo: '01',
        serie: 'F001',
        numero: '1',
        moneda: 'PEN',
        estado: 'PENDIENTE_ENVIO',
        total_gravado: '100.00',
        igv: '18.00',
        total: '118.00',
      });
      expect(resultado.totales).toEqual({ total_gravado: '120000.00', igv: '21600.00', total: '141600.00' });
      const ultimaPagina = await ejecutar(surco, SEPTIEMBRE, CODIGO, 24);
      expect(ultimaPagina.filas.map((fila) => fila.numero).at(-1)).toBe('1200');
    });

    it('un filtro sin filas da 0 y totales en 0', async () => {
      const resultado = await ejecutar(surco, { ...SEPTIEMBRE, moneda: 'USD' });
      expect(resultado).toMatchObject({ totalFilas: 0, filas: [], totales: { total_gravado: '0', igv: '0', total: '0' } });
    });

    it('un actor de sucursal no ve otra; quien alcanza el tenant ve todas o filtra por una; otro tenant ve solo lo suyo', async () => {
      await expect(ejecutar(surco, { ...SEPTIEMBRE, sucursal_id: miraflores.sucursalId })).rejects.toThrow(SucursalFueraDeAlcanceError);

      entorno.actor.alcanzaTenant = true;
      expect((await ejecutar(surco, SEPTIEMBRE)).totalFilas).toBe(FACTURAS_DE_SURCO + FACTURAS_DE_MIRAFLORES);
      const soloMiraflores = await ejecutar(surco, { ...SEPTIEMBRE, sucursal_id: miraflores.sucursalId });
      expect(soloMiraflores).toMatchObject({ totalFilas: FACTURAS_DE_MIRAFLORES, totales: { total: '1180.00' } });
      expect((await ejecutar(otroTenant, SEPTIEMBRE)).totalFilas).toBe(FACTURAS_DEL_OTRO_TENANT);
    });

    it('con 10 000 filas se ejecuta; con 10 001 responde REPORTE_DEMASIADO_GRANDE', async () => {
      expect((await ejecutar(surco, HASTA_EL_10_DE_AGOSTO)).totalFilas).toBe(10_000);
      await expect(ejecutar(surco, AGOSTO)).rejects.toThrow(new ReporteDemasiadoGrandeError(10_001, 10_000));
    });

    it('un valor con comillas o punto y coma viaja como parámetro: no encuentra nada y no rompe nada', async () => {
      const resultado = await ejecutar(surco, { serie: "F001'; DROP TABLE fe.comprobante; --" }, POR_SERIE.codigo);
      expect(resultado.totalFilas).toBe(0);
      expect((await ejecutar(surco, { serie: 'F001' }, POR_SERIE.codigo)).totalFilas).toBe(FACTURAS_DE_SURCO);
    });

    it('un reporte con datos personales audita rep.reporte.ejecutar; uno sin ellos no', async () => {
      await ejecutar(surco, SEPTIEMBRE);
      expect(entorno.auditados).toEqual([]);

      await ejecutar(surco, { serie: 'F003' }, POR_SERIE.codigo);
      expect(entorno.auditados).toEqual([
        { accion: 'rep.reporte.ejecutar', entidadTipo: 'reporte', entidadId: POR_SERIE.codigo, despues: { filtros: { serie: 'F003' }, filas: 1 } },
      ]);
    });
  });
});
