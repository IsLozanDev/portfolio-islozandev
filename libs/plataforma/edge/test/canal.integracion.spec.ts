import { randomUUID } from 'node:crypto';
import { clavePresencia } from '../src/infrastructure/redis/presencia-agentes.redis.js';
import { crearEntornoEdge, type EntornoEdge, type Instancia, type Sesion } from './support/entorno.js';
import { abrirCanal, Equipo, esperarCorte, type OpcionesToken } from './support/equipo.js';
import { describeConDb } from './support/temp-db.js';

const REVALIDACION_MS = 400;
const DOS_HORAS_S = 7_200;
const REDIS_APAGADO = 'redis://127.0.0.1:1';
const ESPERA_MAXIMA_MS = 5_000;
const PAUSA_MS = 25;

const pausa = (milisegundos: number) => new Promise((resolver) => setTimeout(resolver, milisegundos));

async function hastaQue(condicion: () => Promise<boolean>): Promise<void> {
  const limite = Date.now() + ESPERA_MAXIMA_MS;
  while (!(await condicion())) {
    if (Date.now() > limite) throw new Error('No se cumplió a tiempo');
    await pausa(PAUSA_MS);
  }
}

describeConDb('Canal de los agentes con dos réplicas (spec 132, PostgreSQL 16 y Redis 7)', () => {
  let entorno: EntornoEdge;
  let replicaA: Instancia;
  let replicaB: Instancia;
  let siguienteTenant = 0;
  let sesion: Sesion;
  let equipo: Equipo;

  const conectar = async (replica = replicaA, opciones: OpcionesToken = {}) => abrirCanal(replica.url, await equipo.token(opciones));
  const estado = async (replica = replicaB) => (await replica.agente(sesion, equipo.agenteId))?.estado;
  const estadoSea = (esperado: string) => hastaQue(async () => (await estado()) === esperado);

  beforeAll(async () => {
    entorno = await crearEntornoEdge();
    const intervalos = { renovacionMs: 150, revalidacionMs: REVALIDACION_MS };
    replicaA = await entorno.instancia({ intervalos });
    replicaB = await entorno.instancia({ intervalos });
  });

  afterAll(() => entorno?.cerrar());

  beforeEach(async () => {
    siguienteTenant += 1;
    const { tenantId, surco } = await entorno.tenant(String(siguienteTenant));
    sesion = { tenantId, sucursalId: surco };
    equipo = new Equipo();
    await replicaA.enrolar(sesion, equipo);
  });

  it('conectado a la réplica A, la lista de la B lo muestra EN_LINEA con su versión; al cerrar, FUERA_DE_LINEA', async () => {
    const { socket, rechazo } = await conectar();
    expect(rechazo).toBeNull();
    await estadoSea('EN_LINEA');
    await hastaQue(async () => (await replicaB.agente(sesion, equipo.agenteId))?.ultima_conexion_en !== null);
    expect(await replicaB.agente(sesion, equipo.agenteId)).toMatchObject({ version_agente: '0.2.0', sistema_operativo: 'Windows 11 de prueba' });
    socket.close();
    await estadoSea('FUERA_DE_LINEA');
  });

  it('revocar desde la réplica B corta la conexión de la A y el agente no vuelve a entrar', async () => {
    const { socket } = await conectar();
    await estadoSea('EN_LINEA');
    const corte = esperarCorte(socket);
    const inicio = Date.now();
    await replicaB.revocar(sesion, equipo.agenteId).expect(204);
    expect(await corte).toBe('io server disconnect');
    expect(Date.now() - inicio).toBeLessThan(REVALIDACION_MS);
    expect((await conectar()).rechazo).toEqual({ codigo: 'AGENTE_REVOCADO' });
    expect(await estado()).toBe('REVOCADO');
  });

  it.each<[string, () => Promise<string>]>([
    ['vencido', () => equipo.token({ desfaseSegundos: -200 })],
    ['para otro destinatario', () => equipo.token({ audiencia: 'otra-api' })],
    ['de larga vida', () => equipo.token({ desfaseSegundos: -200, vigenciaSegundos: DOS_HORAS_S })],
    ['firmado con otra llave', () => Object.assign(new Equipo(), { agenteId: equipo.agenteId }).token()],
    ['de un agente que no existe', () => Object.assign(new Equipo(), { agenteId: randomUUID() }).token()],
    ['con un jti que no es uuid', () => equipo.token({ jti: 'x' })],
    ['ilegible', async () => 'no-es-un-token'],
  ])('rechaza un token %s', async (_caso, crearToken) => {
    const { rechazo } = await abrirCanal(replicaA.url, await crearToken());
    expect(rechazo).toEqual({ codigo: 'TOKEN_INVALIDO', hora_servidor: expect.any(String) });
  });

  it('un token sirve una sola vez, también contra la otra réplica', async () => {
    const token = await equipo.token();
    const { socket, rechazo } = await abrirCanal(replicaA.url, token);
    expect(rechazo).toBeNull();
    expect((await abrirCanal(replicaB.url, token)).rechazo?.codigo).toBe('TOKEN_INVALIDO');
    socket.close();
  });

  it('un equipo con el reloj dos horas atrasado entra al corregirlo con hora_servidor', async () => {
    const { rechazo } = await conectar(replicaA, { desfaseSegundos: -DOS_HORAS_S });
    const relojDelEquipo = Date.now() - DOS_HORAS_S * 1000;
    const correccion = Math.round((Date.parse(rechazo?.hora_servidor ?? '') - relojDelEquipo) / 1000);
    const { socket, rechazo: segundoRechazo } = await conectar(replicaA, { desfaseSegundos: correccion - DOS_HORAS_S });
    expect(segundoRechazo).toBeNull();
    socket.close();
  });

  it('otro protocolo o una autenticación sin forma se rechazan', async () => {
    expect((await abrirCanal(replicaA.url, await equipo.token(), { protocolo: 2 })).rechazo).toEqual({ codigo: 'PROTOCOLO_NO_SOPORTADO' });
    expect((await abrirCanal(replicaA.url, await equipo.token(), { version_agente: 7 })).rechazo).toEqual({ codigo: 'PROTOCOLO_NO_SOPORTADO' });
  });

  it.each([
    ['el tenant suspendido', `UPDATE org.tenant SET estado = 'SUSPENDIDO' WHERE id = $1`, `UPDATE org.tenant SET estado = 'ACTIVO' WHERE id = $1`, 'tenantId' as const],
    ['la sucursal desactivada', 'UPDATE org.sucursal SET activo = false WHERE id = $1', 'UPDATE org.sucursal SET activo = true WHERE id = $1', 'sucursalId' as const],
  ])('con %s se corta en la siguiente revalidación y al reactivar vuelve sin enrolarse', async (_caso, suspender, reactivar, quien) => {
    const { socket } = await conectar();
    await estadoSea('EN_LINEA');
    const corte = esperarCorte(socket);
    await entorno.dataSource.query(suspender, [sesion[quien]]);
    expect(await corte).toBe('io server disconnect');
    expect((await conectar()).rechazo).toEqual({ codigo: 'AGENTE_SUSPENDIDO' });

    await entorno.dataSource.query(reactivar, [sesion[quien]]);
    const { socket: deNuevo, rechazo } = await conectar();
    expect(rechazo).toBeNull();
    deNuevo.close();
  });

  it('una segunda conexión, en la otra réplica, cierra la primera y el estado sigue EN_LINEA', async () => {
    const { socket: primera } = await conectar(replicaA);
    await estadoSea('EN_LINEA');
    const corte = esperarCorte(primera);
    const { socket: segunda } = await conectar(replicaB);
    expect(await corte).toBe('io server disconnect');
    await pausa(REVALIDACION_MS);
    expect(await estado()).toBe('EN_LINEA');
    expect(segunda.connected).toBe(true);
    segunda.close();
  });

  it('la presencia vence a los 90 s y se renueva mientras dura la conexión; si vence, FUERA_DE_LINEA', async () => {
    const { socket } = await conectar();
    await estadoSea('EN_LINEA');
    const clave = clavePresencia(equipo.agenteId);
    await entorno.redis.expire(clave, 5);
    await hastaQue(async () => (await entorno.redis.ttl(clave)) > 80);
    expect(await entorno.redis.ttl(clave)).toBeLessThanOrEqual(90);
    // Redis reiniciado: la siguiente renovación la repone.
    await entorno.redis.del(clave);
    await estadoSea('EN_LINEA');
    socket.close();
    await estadoSea('FUERA_DE_LINEA');

    await entorno.redis.set(clave, 'equipo-apagado-de-golpe', 'PX', 200);
    expect(await estado()).toBe('EN_LINEA');
    await estadoSea('FUERA_DE_LINEA');
  });

  it('con Redis detenido la lista responde 200 con SIN_DATOS y el canal, NO_DISPONIBLE', async () => {
    const sinRedis = await entorno.instancia({ redisUrl: REDIS_APAGADO });
    expect(await estado(sinRedis)).toBe('SIN_DATOS');
    expect((await conectar(sinRedis)).rechazo).toEqual({ codigo: 'NO_DISPONIBLE' });
    await sinRedis.revocar(sesion, equipo.agenteId).expect(204);
    expect(await estado(sinRedis)).toBe('REVOCADO');
  });

  it('los logs no llevan el token ni el nombre del equipo', async () => {
    const token = await equipo.token();
    const { socket } = await abrirCanal(replicaA.url, token);
    await estadoSea('EN_LINEA');
    socket.close();
    await estadoSea('FUERA_DE_LINEA');
    const logs = entorno.logs.join('\n');
    expect(logs).toContain('edge.agente.conectado');
    expect(logs).not.toContain(token);
    expect(logs).not.toContain('CAJA-PC');
  });
});
