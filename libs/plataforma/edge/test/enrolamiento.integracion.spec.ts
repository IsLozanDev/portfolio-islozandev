import { generateKeyPairSync } from 'node:crypto';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { crearEntornoEdge, ANA, type EntornoEdge, type Instancia, type Sesion } from './support/entorno.js';
import { Equipo } from './support/equipo.js';
import { describeConDb } from './support/temp-db.js';

const INVALIDO = { codigo: 'CODIGO_INVALIDO', mensaje: 'Código inválido o usado' };
const CANJES_POR_MINUTO = 10;
const UUID_AJENO = '13200000-0000-7000-8000-0000000000ff';

describeConDb('Enrolamiento (spec 132, PostgreSQL 16)', () => {
  let entorno: EntornoEdge;
  let api: Instancia;
  let siguienteTenant = 0;
  let sesion: Sesion;
  let huancayo: Sesion;

  const nuevoCodigo = async (deSesion = sesion): Promise<string> => (await api.generarCodigo(deSesion).expect(201)).body.codigo;
  const contar = async (tabla: string): Promise<number> =>
    (await entorno.dataSource.query(`SELECT count(*)::int AS total FROM edge.${tabla} WHERE tenant_id = $1`, [sesion.tenantId]))[0].total;

  beforeAll(async () => {
    entorno = await crearEntornoEdge();
    api = await entorno.instancia();
  });

  afterAll(() => entorno?.cerrar());

  beforeEach(async () => {
    siguienteTenant += 1;
    const { tenantId, surco, huancayo: otra } = await entorno.tenant(String(siguienteTenant));
    sesion = { tenantId, sucursalId: surco };
    huancayo = { tenantId, sucursalId: otra };
    entorno.auditados.length = 0;
    entorno.logs.length = 0;
    entorno.sucursalesConPermiso.clear();
  });

  it('TR-CA-326: un código recién generado enrola el equipo en su sucursal y queda usado', async () => {
    const generado = await api.generarCodigo(sesion).expect(201);
    expect(generado.body).toEqual({ codigo: expect.stringMatching(/^[2-9A-HJKMNP-Z]{8}$/), vence_en: expect.any(String) });

    const canje = await api.canjear(generado.body.codigo, new Equipo()).expect(201);
    expect(canje.body).toEqual({ agente_id: expect.any(String), sucursal_nombre: 'Surco', hora_servidor: expect.any(String) });
    expect((await api.listar(sesion).expect(200)).body).toEqual([
      expect.objectContaining({ id: canje.body.agente_id, nombre_equipo: 'CAJA-PC', estado: 'FUERA_DE_LINEA', ultima_conexion_en: null, revocado_en: null }),
    ]);
    const [codigo] = await entorno.dataSource.query('SELECT usado_en, agente_id FROM edge.codigo_activacion WHERE tenant_id = $1', [sesion.tenantId]);
    expect(codigo).toEqual({ usado_en: expect.any(Date), agente_id: canje.body.agente_id });
  });

  it('TR-CA-327: el mismo código en otro equipo responde 422 y no crea un agente', async () => {
    const codigo = await nuevoCodigo();
    await api.canjear(codigo, new Equipo()).expect(201);
    const segundo = await api.canjear(codigo, new Equipo()).expect(422);
    expect(segundo.body).toEqual(INVALIDO);
    expect(await contar('agente')).toBe(1);
  });

  it('a los 29 minutos funciona y a los 31 no', async () => {
    const aTiempo = await nuevoCodigo();
    entorno.avanzarMinutos(29);
    await api.canjear(aTiempo, new Equipo()).expect(201);
    const tarde = await nuevoCodigo();
    entorno.avanzarMinutos(31);
    expect((await api.canjear(tarde, new Equipo()).expect(422)).body).toEqual(INVALIDO);
    entorno.avanzarMinutos(-60);
  });

  it('generar otro código anula el anterior de esa sucursal y no el de otra', async () => {
    const anterior = await nuevoCodigo();
    const deHuancayo = await nuevoCodigo(huancayo);
    const vigente = await nuevoCodigo();
    expect((await api.canjear(anterior, new Equipo()).expect(422)).body).toEqual(INVALIDO);
    await api.canjear(vigente, new Equipo()).expect(201);
    expect((await api.canjear(deHuancayo, new Equipo()).expect(201)).body.sucursal_nombre).toBe('Huancayo');
  });

  it('dos códigos pedidos a la vez responden 201 y solo queda uno abierto', async () => {
    const respuestas = await Promise.all([api.generarCodigo(sesion), api.generarCodigo(sesion)]);
    expect(respuestas.map((respuesta) => respuesta.status)).toEqual([201, 201]);
    const canjes = await Promise.all(respuestas.map((respuesta) => api.canjear(respuesta.body.codigo, new Equipo())));
    expect(canjes.map((canje) => canje.status).sort()).toEqual([201, 422]);
  });

  it('dos canjes simultáneos del mismo código con llaves distintas crean un solo agente', async () => {
    const codigo = await nuevoCodigo();
    const canjes = await Promise.all([new Equipo(), new Equipo(), new Equipo()].map((equipo) => api.canjear(codigo, equipo)));
    expect(canjes.map((canje) => canje.status).sort()).toEqual([201, 422, 422]);
    expect(await contar('agente')).toBe(1);
  });

  it('repetir el canje con la misma llave devuelve el mismo agente, sin otro evento, también si llegan a la vez', async () => {
    const codigo = await nuevoCodigo();
    const equipo = new Equipo();
    const canjes = await Promise.all([api.canjear(codigo, equipo), api.canjear(codigo, equipo)]);
    const tercero = await api.canjear(codigo, equipo).expect(201);
    expect(canjes.map((canje) => [canje.status, canje.body.agente_id])).toEqual(Array(2).fill([201, tercero.body.agente_id]));
    expect(await contar('agente')).toBe(1);
    expect((await entorno.outbox(sesion.tenantId)).map((evento) => evento.event_type)).toEqual(['edge.agente.enrolado']);
  });

  it('acepta el código en minúsculas y con guion', async () => {
    const codigo = await nuevoCodigo();
    await api.canjear(`${codigo.slice(0, 4)}-${codigo.slice(4)}`.toLowerCase(), new Equipo()).expect(201);
  });

  it('una llave de otra curva o con la parte privada da LLAVE_INVALIDA y el código sigue sirviendo', async () => {
    const codigo = await nuevoCodigo();
    const deOtraCurva = generateKeyPairSync('ec', { namedCurve: 'P-384' }).publicKey.export({ format: 'jwk' });
    const privada = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
    for (const llave of [deOtraCurva, privada]) {
      const respuesta = await api.canjear(codigo, new Equipo(), { llave_publica: llave }).expect(422);
      expect(respuesta.body.codigo).toBe('LLAVE_INVALIDA');
    }
    await api.canjear(codigo, new Equipo()).expect(201);
  });

  it('la llave de otro agente no enrola un segundo y su código sigue sirviendo', async () => {
    const equipo = new Equipo();
    await api.enrolar(sesion, equipo);
    const codigo = await nuevoCodigo();
    expect((await api.canjear(codigo, equipo).expect(422)).body.codigo).toBe('LLAVE_INVALIDA');
    await api.canjear(codigo, new Equipo()).expect(201);
  });

  it('con la sucursal desactivada no se generan ni se canjean códigos; con el tenant suspendido tampoco se canjea', async () => {
    const codigo = await nuevoCodigo();
    await entorno.dataSource.query(`UPDATE org.tenant SET estado = 'SUSPENDIDO' WHERE id = $1`, [sesion.tenantId]);
    expect((await api.canjear(codigo, new Equipo()).expect(422)).body).toEqual(INVALIDO);
    await entorno.dataSource.query(`UPDATE org.tenant SET estado = 'ACTIVO' WHERE id = $1`, [sesion.tenantId]);
    await entorno.dataSource.query('UPDATE org.sucursal SET activo = false WHERE id = $1', [sesion.sucursalId]);
    expect((await api.canjear(codigo, new Equipo()).expect(422)).body).toEqual(INVALIDO);
    expect((await api.generarCodigo(sesion).expect(422)).body.codigo).toBe('SUCURSAL_INACTIVA');
  });

  it('el undécimo canje en un minuto desde la misma IP responde 429', async () => {
    const estados: number[] = [];
    for (let canje = 0; canje <= CANJES_POR_MINUTO; canje += 1) estados.push((await api.canjear('NOEXISTE', new Equipo(), {}, '192.0.2.7')).status);
    expect(estados).toEqual([...Array(CANJES_POR_MINUTO).fill(422), 429]);
  });

  it('un cuerpo mal formado responde 400 con los campos', async () => {
    const respuesta = await api.canjear('', new Equipo(), { nombre_equipo: 'x'.repeat(61), version_agente: '0.1\u0000' }).expect(400);
    expect(respuesta.body).toEqual({ codigo: 'SOLICITUD_INVALIDA', errores: ['codigo', 'nombre_equipo', 'version_agente'] });
  });

  it('ni la base ni los logs, eventos o auditoría tienen el código; el nombre del equipo no sale en logs ni eventos', async () => {
    const codigo = await nuevoCodigo();
    await api.canjear(codigo, new Equipo(), { nombre_equipo: 'PC-DE-ROSA' }).expect(201);
    await api.canjear(codigo, new Equipo(), { nombre_equipo: 'PC-DE-ROSA' }).expect(422);
    const filas = JSON.stringify(await entorno.dataSource.query('SELECT * FROM edge.codigo_activacion WHERE tenant_id = $1', [sesion.tenantId]));
    const salidas = JSON.stringify([entorno.logs, await entorno.outbox(sesion.tenantId), entorno.auditados]);
    expect(filas + salidas).not.toContain(codigo);
    expect(salidas).not.toContain('ROSA');
  });

  it('generar, enrolar y revocar quedan en auditoría; en el canje responde quien generó el código', async () => {
    const agenteId = await api.enrolar(sesion, new Equipo());
    await api.revocar(sesion, agenteId).expect(204);
    expect(entorno.auditados.map(({ accion, actorId }) => [accion, actorId])).toEqual([
      ['edge.codigo.generar', ANA],
      ['edge.agente.enrolar', ANA],
      ['edge.agente.revocar', ANA],
    ]);
  });

  it('si el evento no se puede escribir, no queda el agente ni el código usado', async () => {
    const codigo = await nuevoCodigo();
    await entorno.dataSource.query('ALTER TABLE sync.outbox RENAME TO outbox_caido');
    await api.canjear(codigo, new Equipo()).expect(500);
    await entorno.dataSource.query('ALTER TABLE sync.outbox_caido RENAME TO outbox');
    expect(await contar('agente')).toBe(0);
    await api.canjear(codigo, new Equipo()).expect(201);
  });

  it('revocar es definitivo y repetirlo no cambia nada; los revocados van al final', async () => {
    const primero = await api.enrolar(sesion, new Equipo());
    const segundo = await api.enrolar(sesion, new Equipo());
    await api.revocar(sesion, segundo).expect(204);
    const { revocado_en: revocadoEn } = (await api.agente(sesion, segundo)) ?? {};
    await api.revocar(sesion, segundo).expect(204);

    const lista = (await api.listar(sesion).expect(200)).body;
    expect(lista.map((agente: { id: string; estado: string }) => [agente.id, agente.estado])).toEqual([
      [primero, 'FUERA_DE_LINEA'],
      [segundo, 'REVOCADO'],
    ]);
    expect(lista[1].revocado_en).toBe(revocadoEn);
    expect((await entorno.outbox(sesion.tenantId)).filter((evento) => evento.event_type === 'edge.agente.revocado')).toEqual([
      { event_type: 'edge.agente.revocado', payload: { agente_id: segundo, sucursal_id: sesion.sucursalId } },
    ]);
  });

  describe('permisos y aislamiento', () => {
    const rutas = (deSesion: Sesion) => [api.generarCodigo(deSesion), api.listar(deSesion), api.revocar(deSesion, UUID_AJENO)];

    it('sin plat.edge.enrolar las tres rutas dan 403; sin segundo factor, 401 MFA_REQUERIDA', async () => {
      const sinFactor = await Promise.all(rutas({ ...sesion, aal: 'aal1' }));
      expect(sinFactor.map((respuesta) => [respuesta.status, respuesta.body.codigo])).toEqual(Array(3).fill([401, 'MFA_REQUERIDA']));
      entorno.sucursalesConPermiso.add(UUID_AJENO);
      const sinPermiso = await Promise.all(rutas(sesion));
      expect(sinPermiso.map((respuesta) => [respuesta.status, respuesta.body.codigo])).toEqual(Array(3).fill([403, 'SIN_PERMISO']));
    });

    it('un encargado de Surco no ve, revoca ni genera códigos de Huancayo', async () => {
      const deHuancayo = await api.enrolar(huancayo, new Equipo());
      entorno.sucursalesConPermiso.add(sesion.sucursalId);
      expect((await api.listar(sesion).expect(200)).body).toEqual([]);
      expect((await api.revocar(sesion, deHuancayo).expect(404)).body.codigo).toBe('AGENTE_NO_ENCONTRADO');
      await Promise.all(rutas(huancayo).map((peticion) => peticion.expect(403)));
    });

    it('un agente de otro tenant responde 404', async () => {
      const ajeno = await api.enrolar(sesion, new Equipo());
      const { tenantId, surco } = await entorno.tenant('9999');
      await api.revocar({ tenantId, sucursalId: surco }, ajeno).expect(404);
      await api.revocar(sesion, 'no-es-uuid').expect(400);
      expect((await api.agente(sesion, ajeno))?.estado).toBe('FUERA_DE_LINEA');
    });
  });

  it('todas las rutas HTTP tienen OpenAPI con resumen y respuestas', () => {
    const { paths } = SwaggerModule.createDocument(api.app, new DocumentBuilder().build());
    expect(Object.keys(paths).sort()).toEqual(['/v1/edge/agentes', '/v1/edge/agentes/{id}/revocar', '/v1/edge/codigos-activacion', '/v1/edge/enrolamientos']);
    for (const ruta of Object.values(paths)) {
      const operacion = ruta.get ?? ruta.post;
      expect(operacion?.summary).toBeTruthy();
      expect(Object.keys(operacion?.responses ?? {}).length).toBeGreaterThan(1);
    }
  });
});
