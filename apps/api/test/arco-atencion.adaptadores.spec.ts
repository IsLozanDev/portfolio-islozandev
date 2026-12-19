import { PersonaNoEncontradaError, type ConsentimientoVigente, type Finalidad, type PersonaDetalle } from '@vitrina/plataforma/personas';
import { AlmacenCompiladoArchivos } from '../src/auditoria/almacen-compilado.archivos.js';
import { AportantePersonas } from '../src/auditoria/aportante-personas.personas.js';
import { CorreoTitularNotificaciones } from '../src/auditoria/correo-titular.notificaciones.js';

const SOLICITUD = '0193f3a0-0000-7000-8000-00000000a001';
const JUANA = '0193f3a0-0000-7000-8000-000000000777';
const JUANA_ABSORBIDA = '0193f3a0-0000-7000-8000-000000000778';
const COMPILADO = '0193f3a0-0000-7000-8000-00000000c001';
const CLAVE = '0193f3a0-0000-7000-8000-00000000e001';

const persona = (): PersonaDetalle => ({
  id: JUANA,
  tipoPersona: 'NATURAL',
  tipoDocumento: 'DNI',
  numeroDocumento: '45678912',
  nombres: 'Juana',
  apellidoPaterno: 'Quispe',
  apellidoMaterno: null,
  razonSocial: null,
  activo: true,
  version: 3,
  resueltaDesde: null,
  alias: [JUANA_ABSORBIDA],
  roles: [{ productoCodigo: 'REST', rol: 'CLIENTE', desde: '2026-01-10', hasta: null }] as PersonaDetalle['roles'],
  contactos: [{ id: 'c1', tipo: 'CORREO', valor: 'juana@correo.pe', principal: true }] as PersonaDetalle['contactos'],
  direcciones: [
    { id: 'd1', direccion: 'Av. Arequipa 123', referencia: null, ubigeo: '150101', distrito: 'Lima', provincia: 'Lima', departamento: 'Lima', principal: true },
  ],
});

describe('adaptadores de per, arc y not para la atención de solicitudes ARCO (spec 65)', () => {
  it('PER aporta identidad, roles, contactos, direcciones y los consentimientos vigentes, sin ids internos', async () => {
    const consultados: [string, Finalidad][] = [];
    const vigente: ConsentimientoVigente = { finalidad: 'PROMOCIONES', versionTexto: '2026-01', canal: 'WEB', otorgadoEn: new Date('2026-02-01T15:00:00Z') } as ConsentimientoVigente;
    const aportante = new AportantePersonas(
      { obtener: async () => persona() },
      { vigente: async (personaId, finalidad) => (consultados.push([personaId, finalidad]), finalidad === 'PROMOCIONES' ? vigente : null) },
    );

    const aporte = await aportante.aportar({ personaTitularId: JUANA_ABSORBIDA });

    expect(aportante.codigo).toBe('PER');
    expect(aporte).toEqual({
      estado: 'APORTADO',
      datos: {
        tipo_persona: 'NATURAL',
        tipo_documento: 'DNI',
        numero_documento: '45678912',
        nombres: 'Juana',
        apellido_paterno: 'Quispe',
        apellido_materno: null,
        razon_social: null,
        activo: true,
        roles: [{ producto: 'REST', rol: 'CLIENTE', desde: '2026-01-10', hasta: null }],
        contactos: [{ tipo: 'CORREO', valor: 'juana@correo.pe', principal: true }],
        direcciones: [{ direccion: 'Av. Arequipa 123', referencia: null, ubigeo: '150101', distrito: 'Lima', provincia: 'Lima', departamento: 'Lima', principal: true }],
        consentimientos: [{ finalidad: 'PROMOCIONES', version_texto: '2026-01', canal: 'WEB', otorgado_en: '2026-02-01T15:00:00.000Z' }],
      },
    });
    // Los consentimientos se piden con el id de la persona conservada que devolvió PER.
    expect(new Set(consultados.map(([personaId]) => personaId))).toEqual(new Set([JUANA]));
    expect(consultados.map(([, finalidad]) => finalidad)).toContain('PRESTACION');
  });

  it('PER sin persona enlazada responde SIN_DATOS sin consultar; un error de PER se propaga para que el aporte quede en ERROR', async () => {
    let consultas = 0;
    const sinPersona = new AportantePersonas({ obtener: async () => ((consultas += 1), persona()) }, { vigente: async () => null });
    const caido = new AportantePersonas({ obtener: async () => Promise.reject(new PersonaNoEncontradaError()) }, { vigente: async () => null });

    expect([await sinPersona.aportar({ personaTitularId: null }), consultas]).toEqual([{ estado: 'SIN_DATOS' }, 0]);
    await expect(caido.aportar({ personaTitularId: JUANA })).rejects.toBeInstanceOf(PersonaNoEncontradaError);
  });

  it('el compilado se guarda en ARC como COMPILADO_ARCO de la solicitud y devuelve el id del archivo', async () => {
    const guardados: unknown[] = [];
    const contenido = new TextEncoder().encode('{}');
    const almacen = new AlmacenCompiladoArchivos({ guardar: async (comando) => (guardados.push(comando), { archivoId: COMPILADO, hashSha256: 'a'.repeat(64), bytes: contenido.byteLength }) });

    expect(await almacen.guardar({ solicitudId: SOLICITUD, nombre: 'ARCO-2026-00001.json', contenido })).toBe(COMPILADO);
    expect(guardados).toEqual([
      { categoria: 'COMPILADO_ARCO', nombreOriginal: 'ARCO-2026-00001.json', mime: 'application/json', bytes: contenido, entidadTipo: 'aud.solicitud_arco', entidadId: SOLICITUD },
    ]);
  });

  it('la respuesta va por TR-NOT como transaccional con el compilado adjunto', async () => {
    const enviados: unknown[] = [];
    const correo = new CorreoTitularNotificaciones({ enviar: async (comando) => (enviados.push(comando), { id: 'm1' }) as never });
    const variables = { numero: 'ARCO-2026-00001', derecho: 'acceso', resultado: 'procede', fundamento: 'Se verificó tu identidad.', detalle: 'Adjuntamos el compilado.' };
    const adjuntos = [{ archivoId: COMPILADO, nombre: 'ARCO-2026-00001.json', mime: 'application/json' }];

    await correo.enviar({ plantilla: 'ARCO_RESPUESTA', correo: 'juana@correo.pe', variables, claveIdempotencia: CLAVE, adjuntos });

    expect(enviados).toEqual([
      { plantilla: 'ARCO_RESPUESTA', destinatario: { correo: 'juana@correo.pe' }, variables, finalidad: 'TRANSACCIONAL', claveIdempotencia: CLAVE, adjuntos },
    ]);
  });
});
