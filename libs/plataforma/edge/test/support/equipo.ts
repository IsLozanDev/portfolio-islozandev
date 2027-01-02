import { generateKeyPairSync, randomUUID, type KeyObject } from 'node:crypto';
import { PROTOCOLO_CANAL_EDGE, RUTA_CANAL_EDGE, TOKEN_CANAL_EDGE, type LlavePublicaEdge, type RechazoCanal } from '@vitrina/shared/contracts';
import { SignJWT } from 'jose';
import { io, type Socket } from 'socket.io-client';

export interface OpcionesToken {
  audiencia?: string;
  jti?: string;
  /** Diferencia del reloj del equipo con el de la nube. */
  desfaseSegundos?: number;
  vigenciaSegundos?: number;
}

/** Un equipo de local con su par de llaves, sin el agente real. */
export class Equipo {
  readonly llavePublica: LlavePublicaEdge;
  private readonly llavePrivada: KeyObject;
  agenteId = '';

  constructor() {
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    this.llavePublica = publicKey.export({ format: 'jwk' }) as LlavePublicaEdge;
    this.llavePrivada = privateKey;
  }

  token({ audiencia = TOKEN_CANAL_EDGE.audiencia, jti = randomUUID(), desfaseSegundos = 0, vigenciaSegundos = TOKEN_CANAL_EDGE.vigenciaSegundos }: OpcionesToken = {}): Promise<string> {
    const emitidoEn = Math.floor(Date.now() / 1000) + desfaseSegundos;
    return new SignJWT({})
      .setProtectedHeader({ alg: TOKEN_CANAL_EDGE.algoritmo })
      .setSubject(this.agenteId)
      .setAudience(audiencia)
      .setJti(jti)
      .setIssuedAt(emitidoEn)
      .setExpirationTime(emitidoEn + vigenciaSegundos)
      .sign(this.llavePrivada);
  }
}

export interface IntentoConexion {
  socket: Socket;
  rechazo: RechazoCanal | null;
}

/** Abre el canal con ese token y espera a que la nube lo acepte o lo rechace. */
export function abrirCanal(url: string, token: string, autenticacion: Record<string, unknown> = {}): Promise<IntentoConexion> {
  const socket = io(url, {
    path: RUTA_CANAL_EDGE,
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
    auth: { token, protocolo: PROTOCOLO_CANAL_EDGE, version_agente: '0.2.0', sistema_operativo: 'Windows 11 de prueba', ...autenticacion },
  });
  return new Promise((resolver) => {
    socket.once('connect', () => resolver({ socket, rechazo: null }));
    socket.once('connect_error', (error: Error & { data?: RechazoCanal }) => {
      socket.close();
      resolver({ socket, rechazo: error.data ?? ({ codigo: error.message } as unknown as RechazoCanal) });
    });
  });
}

export function esperarCorte(socket: Socket): Promise<string> {
  return new Promise((resolver) => socket.once('disconnect', resolver));
}
