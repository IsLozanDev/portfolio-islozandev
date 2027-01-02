import { generateKeyPairSync } from 'node:crypto';
import { Agente } from '../src/domain/agente.js';
import { estadoDeAgente } from '../src/domain/estado-agente.js';
import { LlavePublica } from '../src/domain/llave-publica.js';

const AHORA = new Date('2027-01-02T15:00:00.000Z');
const llave = LlavePublica.crear(generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey.export({ format: 'jwk' }) as Record<string, unknown>);
const enrolar = () =>
  Agente.enrolar({
    id: 'agente',
    tenantId: 'tenant',
    sucursalId: 'sucursal',
    nombreEquipo: 'PC-DE-ROSA',
    sistemaOperativo: 'Windows 11',
    versionAgente: '0.1.0',
    llave,
    ahora: AHORA,
  });

describe('Agente', () => {
  it('al enrolarse guarda la llave con su huella y publica el evento sin el nombre del equipo', () => {
    const agente = enrolar();
    expect(agente.datos).toMatchObject({ huellaLlave: llave.huella, llavePublica: llave.jwk, enroladoEn: AHORA, ultimaConexionEn: null, revocadoEn: null });
    const eventos = agente.pullEvents();
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({
      eventType: 'edge.agente.enrolado',
      payload: { agente_id: 'agente', sucursal_id: 'sucursal', version_agente: '0.1.0' },
    });
    expect(JSON.stringify(eventos)).not.toContain('ROSA');
  });

  it('al revocarse anota quién y cuándo, sube la versión y publica el evento', () => {
    const agente = enrolar();
    agente.pullEvents();
    const versionAnterior = agente.version;
    agente.revocar('ana', AHORA);
    expect(agente.revocado).toBe(true);
    expect(agente.datos).toMatchObject({ revocadoEn: AHORA, revocadoPor: 'ana' });
    expect(agente.version).toBe(versionAnterior + 1);
    expect(agente.pullEvents()).toMatchObject([{ eventType: 'edge.agente.revocado', payload: { agente_id: 'agente', sucursal_id: 'sucursal' } }]);
  });
});

describe('Estado del agente', () => {
  const vigente = { id: 'agente', revocadoEn: null };
  const revocado = { id: 'agente', revocadoEn: AHORA };

  it.each([
    ['con presencia', vigente, new Set(['agente']), 'EN_LINEA'],
    ['sin presencia', vigente, new Set(['otro']), 'FUERA_DE_LINEA'],
    ['sin Redis', vigente, null, 'SIN_DATOS'],
    ['revocado con presencia', revocado, new Set(['agente']), 'REVOCADO'],
    ['revocado sin Redis', revocado, null, 'REVOCADO'],
  ])('%s', (_caso, agente, presentes, estado) => {
    expect(estadoDeAgente(agente, presentes)).toBe(estado);
  });
});
