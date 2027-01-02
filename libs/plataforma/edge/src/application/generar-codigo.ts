import { crearCodigoActivacion, generarTextoCodigo } from '../domain/codigo-activacion.js';
import { SucursalInactivaError } from '../domain/errores.js';
import { ACCIONES_EDGE, actorEnSucursal, ENTIDAD_AUDITADA_CODIGO, type DependenciasEdge } from './dependencias-edge.js';
import { CodigoAbiertoALaVezError } from './ports/repositorio-codigos.js';

export interface CodigoGenerado {
  /** En claro: se muestra una vez y no se guarda. */
  codigo: string;
  venceEn: Date;
}

/** TR-RF-134: abre un código para la sucursal activa y anula el anterior sin usar. */
export class GenerarCodigo {
  constructor(private readonly dependencias: DependenciasEdge) {}

  async ejecutar(): Promise<CodigoGenerado> {
    try {
      return await this.abrirCodigo();
    } catch (error) {
      if (!(error instanceof CodigoAbiertoALaVezError)) throw error;
      // Otra petición ganó por milisegundos: al repetir, su código ya se ve y se anula.
      return this.abrirCodigo();
    }
  }

  private abrirCodigo(): Promise<CodigoGenerado> {
    const { unidadDeTrabajo, contexto, reloj, ids, codigos, sucursales, auditoria } = this.dependencias;
    const { tenantId, sucursalId, actor } = actorEnSucursal(contexto);
    return unidadDeTrabajo.run(async () => {
      const sucursal = await sucursales.buscar(sucursalId);
      if (!sucursal?.activa) throw new SucursalInactivaError();

      const ahora = reloj.now();
      const texto = generarTextoCodigo();
      const codigo = crearCodigoActivacion({ id: ids.next(), tenantId, sucursalId, texto, actor, ahora });
      await codigos.anularAbiertos(sucursalId, ahora);
      await codigos.insertar(codigo);
      await auditoria.registrar({
        accion: ACCIONES_EDGE.generarCodigo,
        entidadTipo: ENTIDAD_AUDITADA_CODIGO,
        entidadId: codigo.id,
        despues: { sucursal_id: sucursalId, vence_en: codigo.venceEn.toISOString() },
      });
      return { codigo: texto, venceEn: codigo.venceEn };
    });
  }
}
