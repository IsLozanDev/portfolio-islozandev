import { Inject } from '@nestjs/common';
import { WebSocketGateway, type OnGatewayConnection, type OnGatewayDisconnect, type OnGatewayInit } from '@nestjs/websockets';
import { RUTA_CANAL_EDGE, type RechazoCanal } from '@vitrina/shared/contracts';
import type { DefaultEventsMap, ExtendedError, Server, Socket } from 'socket.io';
import { z } from 'zod';
import { AutenticarConexion, ConexionRechazadaError, type ConexionAutenticada, type SolicitudConexion } from '../application/autenticar-conexion.js';
import { RegistrarConexion } from '../application/registrar-conexion.js';
import { CanalAgentesSocketIo, salaDeAgente } from '../infrastructure/socket-io/canal-agentes.socket-io.js';
import { EsquemaSistemaOperativo, EsquemaVersionAgente } from './textos-agente.js';

export interface IntervalosCanal {
  /** Cada cuánto se renueva la presencia. Menos que su vigencia en Redis (90 s). */
  renovacionMs: number;
  /** Cada cuánto se comprueba que el agente, su tenant y su sucursal siguen operando. */
  revalidacionMs: number;
}
export const INTERVALOS_CANAL = Symbol('INTERVALOS_CANAL');
export const INTERVALOS_CANAL_POR_DEFECTO: IntervalosCanal = { renovacionMs: 30_000, revalidacionMs: 300_000 };

const ESPERA_AUTENTICACION_MS = 10_000;
const LONGITUD_MAXIMA_TOKEN = 2_000;
const PROTOCOLO_ILEGIBLE = 0;

/** Lo que no tiene esta forma no habla nuestro protocolo: se rechaza como PROTOCOLO_NO_SOPORTADO. */
const EsquemaAutenticacion = z
  .object({
    token: z.string().max(LONGITUD_MAXIMA_TOKEN),
    protocolo: z.number(),
    version_agente: EsquemaVersionAgente,
    sistema_operativo: EsquemaSistemaOperativo,
  })
  .catch({ token: '', protocolo: PROTOCOLO_ILEGIBLE, version_agente: '', sistema_operativo: '' });

type SocketAgente = Socket<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, { conexion: ConexionAutenticada }>;

interface ConexionViva {
  apertura: Promise<void>;
  temporizadores: NodeJS.Timeout[];
}

/** Canal entre la nube y los agentes locales (spec 132). Solo WebSocket: con sondeo HTTP cada petición podría caer en otra réplica. */
@WebSocketGateway({ path: RUTA_CANAL_EDGE, transports: ['websocket'], serveClient: false, connectTimeout: ESPERA_AUTENTICACION_MS })
export class CanalGateway implements OnGatewayInit<Server>, OnGatewayConnection<SocketAgente>, OnGatewayDisconnect<SocketAgente> {
  private readonly vivas = new Map<string, ConexionViva>();

  constructor(
    private readonly autenticarConexion: AutenticarConexion,
    private readonly registrarConexion: RegistrarConexion,
    private readonly canal: CanalAgentesSocketIo,
    @Inject(INTERVALOS_CANAL) private readonly intervalos: IntervalosCanal,
  ) {}

  /** NestJS no espera a `handleConnection`: la barrera va en un middleware, antes de aceptar la conexión. */
  afterInit(servidor: Server): void {
    this.canal.usarServidor(servidor);
    servidor.use((socket: SocketAgente, siguiente) => {
      this.autenticarConexion.ejecutar(solicitudDe(socket)).then(
        (conexion) => {
          socket.data.conexion = conexion;
          siguiente();
        },
        (error: unknown) => siguiente(errorDeConexion(error)),
      );
    });
  }

  handleConnection(socket: SocketAgente): void {
    const { conexion } = socket.data;
    void socket.join(salaDeAgente(conexion.agenteId));
    this.vivas.set(socket.id, {
      apertura: this.registrarConexion.abrir(conexion, socket.id),
      temporizadores: [
        setInterval(() => void this.registrarConexion.renovar(conexion, socket.id), this.intervalos.renovacionMs),
        setInterval(() => void this.registrarConexion.revalidar(conexion, socket.id), this.intervalos.revalidacionMs),
      ],
    });
  }

  async handleDisconnect(socket: SocketAgente): Promise<void> {
    const viva = this.vivas.get(socket.id);
    if (!viva) return;
    this.vivas.delete(socket.id);
    viva.temporizadores.forEach(clearInterval);
    // Si se cerró mientras se anotaba, primero termina de anotarse: así la presencia no queda puesta.
    await viva.apertura;
    await this.registrarConexion.cerrar(socket.data.conexion, socket.id);
  }
}

function solicitudDe(socket: SocketAgente): SolicitudConexion {
  const { token, protocolo, version_agente: versionAgente, sistema_operativo: sistemaOperativo } = EsquemaAutenticacion.parse(socket.handshake.auth);
  return { token, protocolo, versionAgente, sistemaOperativo };
}

/** Socket.IO envía `message` y `data` al cliente en `connect_error`. */
function errorDeConexion(error: unknown): ExtendedError {
  const rechazo: RechazoCanal = error instanceof ConexionRechazadaError ? error.rechazo : { codigo: 'NO_DISPONIBLE' };
  return Object.assign(new Error(rechazo.codigo), { data: rechazo });
}
