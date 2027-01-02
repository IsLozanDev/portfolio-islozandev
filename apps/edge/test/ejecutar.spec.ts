import { createServer, type Server as ServidorHttp } from 'node:http';
import type { AddressInfo } from 'node:net';
import { RUTA_CANAL_EDGE, RUTA_ENROLAMIENTOS_EDGE, type RechazoCanal } from '@vitrina/shared/contracts';
import { importJWK, jwtVerify } from 'jose';
import { Server } from 'socket.io';
import { ejecutar } from '../src/cli/ejecutar.js';
import { abrirCanal } from '../src/conexion/abrir-canal.js';
import { canjearCodigo } from '../src/conexion/canjear-codigo.js';
import { crearParDeLlaves } from '../src/credencial/llaves.js';
import { crearRegistro } from '../src/registro.js';
import { crearAlmacen } from './support/almacen.js';

const pausa = (milisegundos: number) => new Promise((resolver) => setTimeout(resolver, milisegundos));
const ESPERA_MAXIMA_MS = 8_000;

async function hastaQue(condicion: () => boolean): Promise<void> {
  const limite = Date.now() + ESPERA_MAXIMA_MS;
  while (!condicion()) {
    if (Date.now() > limite) throw new Error('No se cumplió a tiempo');
    await pausa(20);
  }
}

describe('ejecutar contra un servidor Socket.IO', () => {
  const llaves = crearParDeLlaves();
  let http: ServidorHttp;
  let canal: Server;
  let url: string;
  let rechazo: RechazoCanal | null;
  let respuestaCanje: { estado: number; cuerpo: object };
  let entorno: Awaited<ReturnType<typeof crearAlmacen>>;
  let cierre: AbortController;
  let lineas: string[];
  const tokens: string[] = [];
  const eventos = () => lineas.map((linea) => JSON.parse(linea).evento as string);
  const correr = () => ejecutar(entorno.almacen, crearRegistro((linea) => void lineas.push(linea)), cierre.signal);

  beforeAll(async () => {
    http = createServer((_solicitud, respuesta) => {
      respuesta.writeHead(respuestaCanje.estado, { 'content-type': 'application/json' }).end(JSON.stringify(respuestaCanje.cuerpo));
    });
    canal = new Server(http, { path: RUTA_CANAL_EDGE, transports: ['websocket'] });
    canal.use((socket, siguiente) => {
      tokens.push(socket.handshake.auth['token'] as string);
      siguiente(rechazo ? Object.assign(new Error(rechazo.codigo), { data: rechazo }) : undefined);
    });
    await new Promise<void>((resolver) => http.listen(0, '127.0.0.1', resolver));
    url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  });
  afterAll(() => canal.close());

  beforeEach(async () => {
    rechazo = null;
    tokens.length = 0;
    lineas = [];
    cierre = new AbortController();
    entorno = await crearAlmacen();
    await entorno.almacen.guardar({ agenteId: 'agente-1', sucursalNombre: 'Surco', url, llavePrivada: llaves.privada });
  });
  afterEach(() => entorno.borrar());

  it('se conecta con un token firmado, vuelve tras un corte con otro y termina al cerrar', async () => {
    const fin = correr();
    await hastaQue(() => eventos().includes('agente.conectado'));
    canal.disconnectSockets(true);
    await hastaQue(() => eventos().filter((evento) => evento === 'agente.conectado').length === 2);
    cierre.abort();
    await fin;
    expect(eventos().at(-1)).toBe('agente.detenido');

    const verificados = await Promise.all(tokens.map(async (token) => jwtVerify(token, await importJWK({ ...llaves.publica }, 'ES256'), { audience: 'plataforma-edge' })));
    expect(verificados.map(({ payload }) => [payload.sub, (payload.exp ?? 0) - (payload.iat ?? 0)])).toEqual(Array(2).fill(['agente-1', 60]));
    expect(new Set(verificados.map(({ payload }) => payload.jti)).size).toBe(2);
    for (const token of tokens) expect(lineas.join('')).not.toContain(token);
    expect(lineas.join('')).not.toContain(String(llaves.privada.d));
  });

  it('revocado deja de intentar y el proceso sigue en pie hasta que se cierra', async () => {
    rechazo = { codigo: 'AGENTE_REVOCADO' };
    let termino = false;
    const fin = correr().then(() => void (termino = true));
    await hastaQue(() => eventos().includes('agente.revocado'));
    await pausa(1_500);
    expect(termino).toBe(false);
    expect(tokens).toHaveLength(1);
    cierre.abort();
    await fin;
    expect(termino).toBe(true);
  });

  it('cerrar mientras espera para reintentar termina en el acto', async () => {
    rechazo = { codigo: 'AGENTE_SUSPENDIDO' };
    const fin = correr();
    await hastaQue(() => eventos().includes('agente.reintento'));
    cierre.abort();
    await fin;
    expect(tokens).toHaveLength(1);
  });

  it('un cierre que llega antes de abrir el canal no deja una conexión abierta', async () => {
    cierre.abort();
    const autenticacion = { protocolo: 1, token: 'sin-uso', version_agente: '0.1.0', sistema_operativo: 'Windows' } as const;
    const fin = await abrirCanal({ url, autenticacion, alConectar: () => undefined, cierre: cierre.signal });
    expect(fin.tipo).toBe('SIN_CONEXION');
    expect(tokens).toHaveLength(0);
  });

  it('sin credencial explica que falta enrolar', async () => {
    await entorno.borrar();
    await expect(correr()).rejects.toThrow('no está enrolado');
  });

  describe('canje', () => {
    const solicitud = { codigo: 'K7M2Q9XP', nombre_equipo: 'CAJA', sistema_operativo: 'Windows', version_agente: '0.1.0', llave_publica: llaves.publica };

    it('devuelve el agente o el mensaje de la API', async () => {
      const cuerpo = { agente_id: 'a', sucursal_nombre: 'Surco', hora_servidor: '2027-01-02T15:00:00.000Z' };
      respuestaCanje = { estado: 201, cuerpo };
      expect(await canjearCodigo(url, solicitud)).toEqual(cuerpo);
      respuestaCanje = { estado: 422, cuerpo: { codigo: 'CODIGO_INVALIDO', mensaje: 'Código inválido o usado' } };
      await expect(canjearCodigo(url, solicitud)).rejects.toThrow('Código inválido o usado');
      respuestaCanje = { estado: 422, cuerpo: { codigo: 'LLAVE_INVALIDA' } };
      await expect(canjearCodigo(url, solicitud)).rejects.toThrow('no aceptó la llave');
      respuestaCanje = { estado: 429, cuerpo: {} };
      await expect(canjearCodigo(url, solicitud)).rejects.toThrow('Espera un minuto');
    });

    it('sin red dice que el código sigue sirviendo', async () => {
      await expect(canjearCodigo('http://127.0.0.1:1', solicitud)).rejects.toThrow('el código sigue sirviendo');
      expect(RUTA_ENROLAMIENTOS_EDGE).toBe('/v1/edge/enrolamientos');
    });
  });
});
