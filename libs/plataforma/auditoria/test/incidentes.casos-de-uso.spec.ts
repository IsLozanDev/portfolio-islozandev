import type { TenantContext, TenantScope } from '@vitrina/plataforma/kernel';
import { AlertarPlazosIncidentes } from '../src/application/incidentes/alertar-plazos-incidentes.js';
import { CrearBorradorPorIntegridad, descripcionDeRotura } from '../src/application/incidentes/crear-borrador-por-integridad.js';
import { Incidente } from '../src/domain/incidente/incidente.js';
import { AuditoriaMemoria, ContadorMemoria, PublicadorMemoria, RepositorioIncidentesMemoria } from './support/incidentes-memoria.js';

const OPERADOR = '0193f3a0-0000-7000-8000-000000000001';
const SABORES = '0193f3a0-0000-7000-8000-000000000002';
const EVENTO_ROTURA = '0193f3a0-0000-7000-8000-00000000e001';
const HORA = 3_600_000;
const CONOCIDO = new Date('2026-10-10T14:00:00Z');
const ROTURA = { numero_roto: '137', motivo: 'HASH', modo: 'INCREMENTAL', desde_numero: '120' } as const;

type Registro = { mensaje: string; datos: Record<string, unknown> };

/** Contexto que recuerda en qué tenant corrió cada trabajo. */
class ContextoMemoria implements TenantContext {
  private alcance: TenantScope | null = null;
  readonly tenantsVistos: string[] = [];

  current(): TenantScope {
    if (!this.alcance) throw new Error('sin tenant');
    return this.alcance;
  }

  async run<T>(alcance: TenantScope, trabajo: () => Promise<T>): Promise<T> {
    const anterior = this.alcance;
    this.alcance = alcance;
    this.tenantsVistos.push(alcance.tenantId);
    try {
      return await trabajo();
    } finally {
      this.alcance = anterior;
    }
  }
}

describe('CrearBorradorPorIntegridad (spec 63)', () => {
  let repositorio: RepositorioIncidentesMemoria;
  let auditoria: AuditoriaMemoria;
  let contexto: ContextoMemoria;
  let caso: CrearBorradorPorIntegridad;

  beforeEach(() => {
    repositorio = new RepositorioIncidentesMemoria();
    auditoria = new AuditoriaMemoria();
    contexto = new ContextoMemoria();
    let siguiente = 1;
    caso = new CrearBorradorPorIntegridad({
      reloj: { now: () => CONOCIDO },
      ids: { next: () => `0193f3a0-0000-7000-8000-${String(siguiente++).padStart(12, '0')}` },
      auditoria,
      repositorio,
      contador: new ContadorMemoria(),
      tenantOperador: { id: async () => OPERADOR },
      enTenant: (tenantId, trabajo) => contexto.run({ tenantId }, trabajo),
    });
  });

  it('crea un BORRADOR en el tenant operador con el tenant roto como afectado, sin plazo ni evento, y lo audita', async () => {
    await caso.ejecutar({ eventId: EVENTO_ROTURA, tenantId: SABORES, payload: ROTURA });

    const [borrador] = repositorio.guardados.values();
    expect(contexto.tenantsVistos).toEqual([OPERADOR]);
    expect(borrador.datos).toMatchObject({
      tenantId: OPERADOR,
      codigo: 'INC-2026-0001',
      estado: 'BORRADOR',
      origen: 'INTEGRIDAD',
      eventoOrigenId: EVENTO_ROTURA,
      fechaConocimiento: null,
      tenantsAfectados: [SABORES],
      descripcion: descripcionDeRotura(ROTURA),
    });
    expect(borrador.datos.descripcion).toContain('HASH en el número 137');
    expect(auditoria.entradas.map((entrada) => entrada.accion)).toEqual(['aud.incidente.crear_borrador']);
  });

  it('el mismo event_id dos veces deja un solo borrador', async () => {
    await caso.ejecutar({ eventId: EVENTO_ROTURA, tenantId: SABORES, payload: ROTURA });
    await caso.ejecutar({ eventId: EVENTO_ROTURA, tenantId: SABORES, payload: ROTURA });

    expect(repositorio.guardados.size).toBe(1);
    expect(auditoria.entradas).toHaveLength(1);
  });
});

describe('AlertarPlazosIncidentes (spec 63, TR-CA-224)', () => {
  let repositorio: RepositorioIncidentesMemoria;
  let eventos: PublicadorMemoria;
  let contexto: ContextoMemoria;
  let ahora: Date;
  let registros: { informar: Registro[]; avisar: Registro[]; alertar: Registro[] };
  let caso: AlertarPlazosIncidentes;

  const abierto = async (id: string, conocido = CONOCIDO): Promise<Incidente> => {
    const incidente = Incidente.registrar({
      id,
      tenantId: OPERADOR,
      codigo: `INC-2026-${id.slice(-4)}`,
      fechaConocimiento: conocido,
      descripcion: 'Acceso indebido',
      tenantsAfectados: [SABORES],
      categoriasDatos: [],
      titularesEstimados: null,
      medidas: null,
      registradoPor: null,
      ahora: conocido,
    });
    incidente.pullEvents();
    await repositorio.agregar(incidente);
    return incidente;
  };

  beforeEach(() => {
    repositorio = new RepositorioIncidentesMemoria();
    eventos = new PublicadorMemoria();
    contexto = new ContextoMemoria();
    registros = { informar: [], avisar: [], alertar: [] };
    const registrar = (destino: Registro[]) => (mensaje: string, datos: Record<string, unknown>) => destino.push({ mensaje, datos });
    caso = new AlertarPlazosIncidentes({
      unidadDeTrabajo: { run: (trabajo) => trabajo() },
      contexto,
      reloj: { now: () => ahora },
      eventos,
      repositorio,
      umbrales: { listar: (instante, limite) => repositorio.umbrales(OPERADOR).listar(instante, limite) },
      informar: registrar(registros.informar),
      avisar: registrar(registros.avisar),
      alertar: registrar(registros.alertar),
    });
  });

  it('a las 24 h sale una alerta informativa; a las 40 h, una crítica; dos corridas no las repiten', async () => {
    const incidente = await abierto('0193f3a0-0000-7000-8000-00000000c001');

    ahora = new Date(CONOCIDO.getTime() + 24 * HORA);
    expect(await caso.ejecutar()).toBe(1);
    ahora = new Date(CONOCIDO.getTime() + 40 * HORA);
    expect(await caso.ejecutar()).toBe(1);
    expect(await caso.ejecutar()).toBe(0);

    expect(eventos.eventos.map((evento) => (evento.payload as { umbral_horas: number }).umbral_horas)).toEqual([24, 40]);
    expect(registros.informar).toEqual([{ mensaje: 'aud.incidente.por_vencer', datos: { tenant_id: OPERADOR, incidente_id: incidente.id, codigo: 'INC-2026-c001', umbral_horas: 24 } }]);
    expect(registros.alertar).toEqual([{ mensaje: 'aud.incidente.por_vencer', datos: { tenant_id: OPERADOR, incidente_id: incidente.id, codigo: 'INC-2026-c001', umbral_horas: 40 } }]);
    expect(contexto.tenantsVistos.every((tenantId) => tenantId === OPERADOR)).toBe(true);
  });

  it('una alerta que falla no detiene las demás y se avisa solo con el nombre del error', async () => {
    const primero = await abierto('0193f3a0-0000-7000-8000-00000000c001');
    await abierto('0193f3a0-0000-7000-8000-00000000c002');
    ahora = new Date(CONOCIDO.getTime() + 25 * HORA);
    const actualizar = repositorio.actualizar.bind(repositorio);
    repositorio.actualizar = async (incidente, versionLeida) => {
      if (incidente.id === primero.id) throw new RangeError('detalle con datos');
      return actualizar(incidente, versionLeida);
    };

    expect(await caso.ejecutar()).toBe(1);
    expect(registros.avisar).toEqual([{ mensaje: 'aud.incidente.alerta_fallida', datos: { incidente_id: primero.id, error: 'RangeError' } }]);
  });

  it('un incidente que ya no existe o ya no tiene el umbral pendiente no alerta', async () => {
    ahora = new Date(CONOCIDO.getTime() + 25 * HORA);
    const conFantasma = new AlertarPlazosIncidentes({
      unidadDeTrabajo: { run: (trabajo) => trabajo() },
      contexto,
      reloj: { now: () => ahora },
      eventos,
      repositorio,
      umbrales: { listar: async () => [{ tenantId: OPERADOR, incidenteId: '0193f3a0-0000-7000-8000-00000000c999', umbralHoras: 24 }, { tenantId: OPERADOR, incidenteId: 'x', umbralHoras: 12 }] },
      informar: () => undefined,
      avisar: () => undefined,
      alertar: () => undefined,
    });
    expect(await conFantasma.ejecutar()).toBe(0);
    expect(eventos.eventos).toEqual([]);
  });
});
