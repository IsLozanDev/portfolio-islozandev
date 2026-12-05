import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import type { ColaResumenesFe, TrabajoResumenFe } from '../../application/ports/cola-resumenes-fe.js';

export const NOMBRE_COLA_RESUMENES_FE = 'fe-resumenes';
export const EVENTO_ERROR_COLA_RESUMENES_FE = 'fe.resumenes.cola_error';
export const TRABAJOS_RESUMENES_FE = { enviar: 'enviar', consultar: 'consultar', barrer: 'barrer' } as const;
/** Spec 55: el ticket se consulta una vez a un minuto del envío; si sigue en proceso, lo retoma el barrido. */
export const ESPERA_CONSULTA_TICKET_MS = 60_000;
/** Un error técnico no se reintenta en la cola: el barrido reenvía el mismo identificador. */
const INTENTOS_TRABAJO = 1;
const OPCIONES_TRABAJO = { attempts: INTENTOS_TRABAJO, removeOnComplete: true, removeOnFail: true } as const;

/** Lo único que usa de la cola de BullMQ; las pruebas lo doblan. */
export interface ColaBullmqResumenes {
  add(nombre: string, trabajo: TrabajoResumenFe, opciones: object): Promise<unknown>;
}

/** jobId por documento: un evento reentregado no encola otro trabajo vivo. Los terminados se borran al acabar. */
export class ColaResumenesFeBullmq implements ColaResumenesFe {
  constructor(private readonly cola: ColaBullmqResumenes) {}

  async encolarEnvio(trabajo: TrabajoResumenFe): Promise<void> {
    await this.cola.add(TRABAJOS_RESUMENES_FE.enviar, trabajo, { ...OPCIONES_TRABAJO, jobId: `enviar-${trabajo.documentoId}` });
  }

  async encolarConsulta(trabajo: TrabajoResumenFe): Promise<void> {
    await this.cola.add(TRABAJOS_RESUMENES_FE.consultar, trabajo, {
      ...OPCIONES_TRABAJO,
      jobId: `ticket-${trabajo.documentoId}`,
      delay: ESPERA_CONSULTA_TICKET_MS,
    });
  }
}

export interface ColaResumenesFeAbierta {
  cola: ColaResumenesFe;
  cerrar(): Promise<void>;
}

/** Conecta al crearse y reconecta sola. Un fallo de Redis hace fallar la entrega del evento, que el relay reintenta. */
export function abrirColaResumenesFe(redisUrl: string, alFallar: (error: Error) => void): ColaResumenesFeAbierta {
  const conexion = new Redis(redisUrl, { maxRetriesPerRequest: 1 });
  conexion.on('error', alFallar);
  const cola = new Queue<TrabajoResumenFe>(NOMBRE_COLA_RESUMENES_FE, { connection: conexion });
  cola.on('error', alFallar);
  return {
    cola: new ColaResumenesFeBullmq(cola),
    cerrar: async () => {
      await cola.close();
      conexion.disconnect();
    },
  };
}
