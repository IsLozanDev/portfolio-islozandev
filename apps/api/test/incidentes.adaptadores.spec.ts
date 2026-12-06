import type { TenantScope } from '@vitrina/plataforma/kernel';
import { DatosTenantsAfectadosOrg } from '../src/auditoria/datos-tenants-afectados.org.js';
import { VerificadorOperadorIncidentes } from '../src/auditoria/verificador-operador.js';
import type { TenantDetalleLeido } from '../src/org/consulta-tenants.js';
import { ExigirOperador, OperadorRequeridoError } from '../src/org/operador.js';

const OPERADOR = '0193f3a0-0000-7000-8000-000000000001';
const CLIENTE = '0193f3a0-0000-7000-8000-000000000002';
const SIN_EMPRESA = '0193f3a0-0000-7000-8000-000000000003';
const INEXISTENTE = '0193f3a0-0000-7000-8000-000000000999';
const CODIGOS: Record<string, string> = { [OPERADOR]: 'plataforma', [CLIENTE]: 'sabor-arequipeno' };

function verificadorPara(tenantDelToken: string): VerificadorOperadorIncidentes {
  let alcance: TenantScope = { tenantId: tenantDelToken };
  const contexto = {
    current: () => alcance,
    run: async <T>(nuevo: TenantScope, trabajo: () => Promise<T>) => {
      const anterior = alcance;
      alcance = nuevo;
      try {
        return await trabajo();
      } finally {
        alcance = anterior;
      }
    },
  };
  const exigirOperador = new ExigirOperador({
    unidadDeTrabajo: { run: (trabajo) => trabajo() },
    contexto,
    tenants: { buscar: async (id) => ({ codigo: CODIGOS[id] }) as never },
    tenantOperador: 'plataforma',
  });
  return new VerificadorOperadorIncidentes(exigirOperador, contexto);
}

describe('adaptadores de org para los incidentes de seguridad de datos (spec 63)', () => {
  it('el tenant operador pasa; un cliente recibe OPERADOR_REQUERIDO con el mensaje de incidentes', async () => {
    await expect(verificadorPara(OPERADOR).exigir()).resolves.toBeUndefined();
    const error = await verificadorPara(CLIENTE)
      .exigir()
      .catch((capturado: unknown) => capturado);
    expect(error).toBeInstanceOf(OperadorRequeridoError);
    expect(error).toMatchObject({ code: 'OPERADOR_REQUERIDO', message: 'Solo el tenant operador puede gestionar incidentes de seguridad de datos' });
  });

  it('da razón social y RUC de la empresa principal, null si no tiene, y omite los que no existen', async () => {
    const detalles: Record<string, Partial<TenantDetalleLeido>> = {
      [CLIENTE]: { id: CLIENTE, nombre: 'Sabor Arequipeño', empresaPrincipal: { id: 'e1', ruc: '20123456789', razonSocial: 'Sabor Arequipeño S.A.C.', logoArchivoId: null } },
      [SIN_EMPRESA]: { id: SIN_EMPRESA, nombre: 'Recién creado', empresaPrincipal: null },
    };
    const datos = new DatosTenantsAfectadosOrg({ detalle: async (tenantId) => (detalles[tenantId] as TenantDetalleLeido) ?? null });

    expect(await datos.buscar([CLIENTE, INEXISTENTE, SIN_EMPRESA])).toEqual([
      { id: CLIENTE, nombre: 'Sabor Arequipeño', razonSocial: 'Sabor Arequipeño S.A.C.', ruc: '20123456789' },
      { id: SIN_EMPRESA, nombre: 'Recién creado', razonSocial: null, ruc: null },
    ]);
  });
});
