import type { ConsultaRegistroVentas, ConteoRegistroVentas, LecturaRegistroVentas } from '../../src/application/ports/lectura-registro-ventas.js';
import type { DependenciasRegistroVentas } from '../../src/application/registro-ventas/exportar-registro-ventas.js';
import { ESTADOS_INCLUIDOS, ESTADOS_PENDIENTES } from '../../src/domain/registro-ventas/estados-registro.js';
import type { ComprobanteDelRegistro } from '../../src/domain/registro-ventas/fila-registro-ventas.js';
import { emisorEn } from './dobles-emision.js';
import { AuditoriaMemoria, ContextoFijo, EmpresasMemoria, RepositorioEmisoresMemoria, TENANT_A, UnidadDeTrabajoMemoria, USUARIO } from './dobles.js';

/** CAT: los tres tipos de documento que usan las pruebas, con su código del cat. 06. */
const CODIGOS_SUNAT: Record<string, string> = { RUC: '6', DNI: '1', DOC_0: '0' };

let siguienteId = 0;

export function comprobanteDelRegistro(cambios: Partial<ComprobanteDelRegistro> = {}): ComprobanteDelRegistro {
  siguienteId += 1;
  return {
    id: `0193f3a0-0000-7000-8000-${String(siguienteId).padStart(12, '0')}`,
    tipo: '01',
    serie: 'F001',
    numero: 1,
    fechaEmision: '2026-11-05',
    estado: 'ACEPTADO',
    moneda: 'PEN',
    tipoCambio: null,
    adquirente: { tipoDocumento: 'RUC', numero: '20512345678', nombre: 'CLIENTE SAC' },
    totales: { gravado: '100.00', exonerado: '0.00', inafecto: '0.00', igv: '18.00', total: '118.00' },
    origen: null,
    ...cambios,
  };
}

/** Las filas del periodo ya filtradas como lo haría la consulta: por empresa, fechas y estado, en orden. */
export class LecturaRegistroVentasMemoria implements LecturaRegistroVentas {
  readonly comprobantes: (ComprobanteDelRegistro & { empresaId: string })[] = [];
  /** Para simular un mes grande sin crear las filas. */
  incluidosForzados: number | null = null;
  recorridos = 0;

  agregar(empresaId: string, ...comprobantes: ComprobanteDelRegistro[]): void {
    this.comprobantes.push(...comprobantes.map((comprobante) => ({ ...comprobante, empresaId })));
  }

  contar(consulta: ConsultaRegistroVentas): Promise<ConteoRegistroVentas> {
    const delPeriodo = this.delPeriodo(consulta);
    const cuantos = (estados: readonly string[]) => delPeriodo.filter((comprobante) => estados.includes(comprobante.estado)).length;
    return Promise.resolve({ incluidos: this.incluidosForzados ?? cuantos(ESTADOS_INCLUIDOS), pendientes: cuantos(ESTADOS_PENDIENTES) });
  }

  async recorrer(consulta: ConsultaRegistroVentas, alLote: (comprobantes: ComprobanteDelRegistro[]) => Promise<void>): Promise<void> {
    this.recorridos += 1;
    const incluidos = this.delPeriodo(consulta).filter((comprobante) => (ESTADOS_INCLUIDOS as readonly string[]).includes(comprobante.estado));
    if (incluidos.length > 0) await alLote(incluidos.map(({ empresaId: _empresaId, ...comprobante }) => comprobante));
  }

  private delPeriodo({ empresaId, periodo }: ConsultaRegistroVentas) {
    return this.comprobantes
      .filter((comprobante) => comprobante.empresaId === empresaId && comprobante.fechaEmision >= periodo.primerDia && comprobante.fechaEmision <= periodo.ultimoDia)
      .sort((uno, otro) => `${uno.fechaEmision}${uno.tipo}${uno.serie}${String(uno.numero).padStart(8, '0')}`.localeCompare(
        `${otro.fechaEmision}${otro.tipo}${otro.serie}${String(otro.numero).padStart(8, '0')}`,
      ));
  }
}

export interface DoblesRegistroVentas extends DependenciasRegistroVentas {
  unidadDeTrabajo: UnidadDeTrabajoMemoria;
  contexto: ContextoFijo;
  empresas: EmpresasMemoria;
  emisores: RepositorioEmisoresMemoria;
  lectura: LecturaRegistroVentasMemoria;
  auditoria: AuditoriaMemoria;
  avisos: { mensaje: string; datos: Record<string, unknown> }[];
}

/** La EMPRESA de TENANT_A tiene emisor; EMPRESA_INACTIVA no. */
export function crearDoblesRegistroVentas(): DoblesRegistroVentas {
  const unidadDeTrabajo = new UnidadDeTrabajoMemoria();
  const contexto = new ContextoFijo({ tenantId: TENANT_A, actorId: USUARIO });
  const emisores = new RepositorioEmisoresMemoria(contexto);
  emisores.filas.push(emisorEn('PRODUCCION'));
  const auditoria = new AuditoriaMemoria();
  unidadDeTrabajo.participar(auditoria);
  const avisos: DoblesRegistroVentas['avisos'] = [];
  return {
    unidadDeTrabajo,
    contexto,
    empresas: new EmpresasMemoria(contexto),
    emisores,
    catalogos: { codigoSunatTipoDocumento: (codigo) => Promise.resolve(CODIGOS_SUNAT[codigo] ?? null) },
    lectura: new LecturaRegistroVentasMemoria(),
    auditoria,
    avisos,
    avisar: (mensaje, datos) => avisos.push({ mensaje, datos }),
  };
}
