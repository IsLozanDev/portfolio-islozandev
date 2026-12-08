import { ArchivoNoEncontradoError } from '@vitrina/plataforma/archivos';
import type { TenantScope } from '@vitrina/plataforma/kernel';
import { CalendarioArcoCatalogos } from '../src/auditoria/calendario-arco.catalogos.js';
import { DocumentoIdentidadArchivos } from '../src/auditoria/documento-identidad.archivos.js';
import { PlazosArcoParametros } from '../src/auditoria/plazos-arco.parametros.js';
import { TitularPersonaPersonas } from '../src/auditoria/titular-persona.personas.js';

const TENANT = '0193f3a0-0000-7000-8000-000000000001';
const SEDE = '0193f3a0-0000-7000-8000-000000000102';
const SOLICITUD = '0193f3a0-0000-7000-8000-00000000a001';
const JUANA = '0193f3a0-0000-7000-8000-000000000777';

describe('adaptadores de arc, per, cfg y cat para las solicitudes ARCO (spec 64)', () => {
  it('describe el documento con lo que da ARC; uno que ARC no encuentra es null y otros errores se propagan', async () => {
    const estado = { categoria: 'DOCUMENTO_IDENTIDAD', entidadTipo: 'aud.solicitud_arco', entidadId: SOLICITUD, estado: 'DISPONIBLE', tamanoBytes: 10 };
    const documentos = new DocumentoIdentidadArchivos({
      estado: async (archivoId: string) => {
        if (archivoId === 'falta') throw new ArchivoNoEncontradoError();
        if (archivoId === 'roto') throw new Error('ARC caído');
        return estado as never;
      },
    });

    expect(await documentos.describir('ok')).toEqual({ categoria: 'DOCUMENTO_IDENTIDAD', entidadTipo: 'aud.solicitud_arco', entidadId: SOLICITUD, estado: 'DISPONIBLE' });
    expect(await documentos.describir('falta')).toBeNull();
    await expect(documentos.describir('roto')).rejects.toThrow('ARC caído');
  });

  it('enlaza la persona de PER por tipo y número de documento, o null', async () => {
    const titulares = new TitularPersonaPersonas({ buscarPorDocumento: async (tipo, numero) => (tipo === 'DNI' && numero === '45678912' ? ({ id: JUANA } as never) : null) });
    expect([await titulares.personaId('DNI', '45678912'), await titulares.personaId('CE', '000123456')]).toEqual([JUANA, null]);
  });

  it('lee el plazo como parámetro del tenant, sin sucursal ni empresa', async () => {
    const pedidos: unknown[][] = [];
    const plazos = new PlazosArcoParametros({ valor: async (...argumentos: unknown[]) => (pedidos.push(argumentos), { valor: 20 }) as never });
    expect(await plazos.diasHabiles('plat.arco.dias_acceso')).toBe(20);
    expect(pedidos).toEqual([['plat.arco.dias_acceso', {}]]);
  });

  it('consulta el calendario en el tenant sin la sucursal del contexto', async () => {
    let alcance: TenantScope = { tenantId: TENANT, branchId: SEDE };
    const vistos: TenantScope[] = [];
    const contexto = { current: () => alcance, run: async <T>(_nuevo: TenantScope, trabajo: () => Promise<T>) => trabajo() };
    const unidadDeTrabajo = {
      runEnTenant: async <T>(tenantId: string, trabajo: () => Promise<T>) => {
        const anterior = alcance;
        alcance = { tenantId };
        try {
          return await trabajo();
        } finally {
          alcance = anterior;
        }
      },
    };
    const calendario = new CalendarioArcoCatalogos(
      { sumarDiasHabiles: async () => (vistos.push(alcance), '2026-11-04'), esDiaHabil: async () => (vistos.push(alcance), true) },
      unidadDeTrabajo,
      contexto,
    );

    expect([await calendario.sumarDiasHabiles('2026-10-12', 20), await calendario.esDiaHabil('2026-10-13')]).toEqual(['2026-11-04', true]);
    expect(vistos).toEqual([{ tenantId: TENANT }, { tenantId: TENANT }]);
    expect(alcance).toEqual({ tenantId: TENANT, branchId: SEDE });
  });
});
