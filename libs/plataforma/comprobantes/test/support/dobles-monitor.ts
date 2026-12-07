import type { AlcanceActor } from '@vitrina/plataforma/seguridad';
import type { DependenciasConsultaMonitor } from '../../src/application/monitor/consultar-comprobante-monitor.js';
import type { ColaEnviosFe, TrabajoCalendarioFe } from '../../src/application/ports/cola-envios-fe.js';
import type {
  AlcanceMonitor,
  CantidadPorEstado,
  ComprobanteMonitor,
  ComprobanteMonitorDetalle,
  FiltroMonitorResuelto,
  LecturaMonitor,
} from '../../src/application/ports/lectura-monitor.js';
import type { RepositorioComprobantes } from '../../src/application/ports/repositorio-comprobantes.js';
import type { EstadoComprobante } from '../../src/domain/comprobante/tipo-comprobante.js';
import type { NotaDelOrigen } from '../../src/domain/nota/saldo.js';
import type { PaginacionMonitor } from '../../src/domain/monitor/filtro-monitor.js';
import { AuditoriaMemoria, ContextoFijo, RelojFijo, TENANT_A, UnidadDeTrabajoMemoria, USUARIO } from './dobles.js';

export const SUCURSAL_PRINCIPAL = '0193f3a0-0000-7000-8000-0000000005a1';
export const SUCURSAL_NORTE = '0193f3a0-0000-7000-8000-0000000005a2';

/** Alcance TENANT por permiso: lo que diría seg.asignacion del actor. */
export class AlcanceActorMemoria implements AlcanceActor {
  readonly conAlcanceTenant = new Set<string>();
  readonly consultados: string[] = [];

  alcanzaTenant(_usuarioId: string, permiso: string): Promise<boolean> {
    this.consultados.push(permiso);
    return Promise.resolve(this.conAlcanceTenant.has(permiso));
  }

  cubre(): Promise<boolean> {
    return Promise.resolve(true);
  }
}

interface FilaMonitorMemoria {
  tenantId: string;
  detalle: ComprobanteMonitorDetalle;
}

/** La fila de la lista: lo del detalle no sale. */
function filaDeLista(detalle: ComprobanteMonitorDetalle): ComprobanteMonitor {
  const { id, tipo, serie, numero, fechaEmision, sucursalId, adquirente, total, moneda, estado, modoEnvio, codigoRespuesta, descripcionRespuesta, intentos, vencido } = detalle;
  return { id, tipo, serie, numero, fechaEmision, sucursalId, adquirente, total, moneda, estado, modoEnvio, codigoRespuesta, descripcionRespuesta, intentos, vencido };
}

/** fe.comprobante en memoria con los filtros del adaptador; guarda el último filtro para ver el alcance que llegó. */
export class LecturaMonitorMemoria implements LecturaMonitor {
  filas: FilaMonitorMemoria[] = [];
  readonly filtros: FiltroMonitorResuelto[] = [];
  readonly alcances: AlcanceMonitor[] = [];
  lotes: number[] = [];
  /** Tamaño del lote de `recorrer`. */
  tamanoLote = 2;

  constructor(private readonly contexto: { current(): { tenantId: string } }) {}

  agregar(detalle: ComprobanteMonitorDetalle, tenantId = TENANT_A): void {
    this.filas.push({ tenantId, detalle });
  }

  listar(filtro: FiltroMonitorResuelto, { pagina, tamano }: PaginacionMonitor): Promise<{ items: ComprobanteMonitor[]; total: number }> {
    const filtradas = this.filtradas(filtro);
    return Promise.resolve({ items: filtradas.slice((pagina - 1) * tamano, pagina * tamano), total: filtradas.length });
  }

  contarPorEstado(filtro: FiltroMonitorResuelto): Promise<CantidadPorEstado[]> {
    const porEstado = new Map<EstadoComprobante, number>();
    for (const { estado } of this.filtradas({ ...filtro, estado: undefined })) porEstado.set(estado, (porEstado.get(estado) ?? 0) + 1);
    return Promise.resolve([...porEstado].map(([estado, cantidad]) => ({ estado, cantidad })));
  }

  detalle(comprobanteId: string, alcance: AlcanceMonitor): Promise<ComprobanteMonitorDetalle | null> {
    this.alcances.push(alcance);
    const fila = this.delTenant().find(({ id, sucursalId }) => id === comprobanteId && (!alcance.sucursalForzada || sucursalId === alcance.sucursalForzada));
    return Promise.resolve(fila ?? null);
  }

  contar(filtro: FiltroMonitorResuelto): Promise<number> {
    return Promise.resolve(this.filtradas(filtro).length);
  }

  async recorrer(filtro: FiltroMonitorResuelto, alLote: (comprobantes: ComprobanteMonitor[]) => Promise<void>): Promise<void> {
    const filtradas = this.filtradas(filtro);
    for (let inicio = 0; inicio < filtradas.length; inicio += this.tamanoLote) {
      const lote = filtradas.slice(inicio, inicio + this.tamanoLote);
      this.lotes.push(lote.length);
      await alLote(lote);
    }
  }

  private delTenant(): ComprobanteMonitorDetalle[] {
    const { tenantId } = this.contexto.current();
    return this.filas.filter((fila) => fila.tenantId === tenantId).map((fila) => fila.detalle);
  }

  private filtradas(filtro: FiltroMonitorResuelto): ComprobanteMonitor[] {
    this.filtros.push(filtro);
    return this.delTenant()
      .filter((fila) => fila.fechaEmision >= filtro.fechaDesde && fila.fechaEmision <= filtro.fechaHasta)
      .filter((fila) => !filtro.sucursalForzada || fila.sucursalId === filtro.sucursalForzada)
      .filter((fila) => !filtro.sucursalId || fila.sucursalId === filtro.sucursalId)
      .filter((fila) => !filtro.tipo || fila.tipo === filtro.tipo)
      .filter((fila) => !filtro.estado || fila.estado === filtro.estado)
      .filter((fila) => filtro.vencido === undefined || fila.vencido === filtro.vencido)
      .sort((una, otra) => otra.fechaEmision.localeCompare(una.fechaEmision) || otra.id.localeCompare(una.id))
      .map(filaDeLista);
  }
}

/** Spec 58b: las notas ya emitidas sobre cada origen, para el saldo del detalle. */
export class NotasDelOrigenMemoria implements Pick<RepositorioComprobantes, 'notasDe'> {
  readonly porOrigen = new Map<string, NotaDelOrigen[]>();

  notasDe(comprobanteOrigenId: string): Promise<NotaDelOrigen[]> {
    return Promise.resolve(this.porOrigen.get(comprobanteOrigenId) ?? []);
  }
}

/** `fe-envios` con la deduplicación de BullMQ: un jobId que ya está en la cola no agrega otro trabajo. */
export class ColaEnviosMemoria implements Pick<ColaEnviosFe, 'encolarReenvio'> {
  readonly trabajos = new Map<string, TrabajoCalendarioFe>();
  caida = false;

  encolarReenvio(trabajo: TrabajoCalendarioFe): Promise<void> {
    if (this.caida) return Promise.reject(new Error('Redis no responde'));
    const jobId = `${trabajo.comprobanteId}-m${trabajo.intentos}`;
    if (!this.trabajos.has(jobId)) this.trabajos.set(jobId, trabajo);
    return Promise.resolve();
  }

  /** Lo que haría el worker: saca el trabajo de la cola. */
  tomar(): TrabajoCalendarioFe[] {
    const tomados = [...this.trabajos.values()];
    this.trabajos.clear();
    return tomados;
  }
}

/** Un comprobante del monitor con sus valores por defecto: una factura PENDIENTE_ENVIO individual de la principal. */
export function comprobanteMonitor(cambios: Partial<ComprobanteMonitorDetalle> = {}): ComprobanteMonitorDetalle {
  return {
    id: '0193f3a0-0000-7000-8000-0000000c0001',
    tipo: '01',
    serie: 'F001',
    numero: 1,
    fechaEmision: '2026-11-28',
    sucursalId: SUCURSAL_PRINCIPAL,
    adquirente: { tipoDocumento: 'RUC', numero: '20512345671', nombre: 'CLIENTE EJEMPLO SAC' },
    total: '118.00',
    moneda: 'PEN',
    estado: 'PENDIENTE_ENVIO',
    modoEnvio: 'INDIVIDUAL',
    codigoRespuesta: null,
    descripcionRespuesta: null,
    intentos: 0,
    vencido: false,
    observaciones: [],
    respondidoEn: null,
    xmlArchivoId: null,
    cdrArchivoId: null,
    intentosEnvio: [],
    proximoIntentoEn: null,
    venceEnvioEn: null,
    lineas: [],
    tasaIgv: '0.1800',
    ...cambios,
  };
}

export interface DoblesMonitor extends DependenciasConsultaMonitor {
  unidadDeTrabajo: UnidadDeTrabajoMemoria;
  contexto: ContextoFijo;
  reloj: RelojFijo;
  alcanceActor: AlcanceActorMemoria;
  lectura: LecturaMonitorMemoria;
  auditoria: AuditoriaMemoria;
  cola: ColaEnviosMemoria;
  comprobantes: NotasDelOrigenMemoria;
}

/** Un usuario de la sucursal principal (X-Sucursal-Id) sin alcance TENANT, salvo que la prueba se lo dé. */
export function crearDoblesMonitor(): DoblesMonitor {
  const unidadDeTrabajo = new UnidadDeTrabajoMemoria();
  const contexto = new ContextoFijo({ tenantId: TENANT_A, actorId: USUARIO, branchId: SUCURSAL_PRINCIPAL });
  const auditoria = new AuditoriaMemoria();
  unidadDeTrabajo.participar(auditoria);
  return {
    unidadDeTrabajo,
    contexto,
    reloj: new RelojFijo(),
    alcanceActor: new AlcanceActorMemoria(),
    lectura: new LecturaMonitorMemoria(contexto),
    auditoria,
    cola: new ColaEnviosMemoria(),
    comprobantes: new NotasDelOrigenMemoria(),
  };
}
