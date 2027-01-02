import { setTimeout as esperar } from 'node:timers/promises';
import { PROTOCOLO_CANAL_EDGE } from '@vitrina/shared/contracts';
import { abrirCanal } from '../conexion/abrir-canal.js';
import { firmarToken } from '../conexion/firmar-token.js';
import { mantenerConexion } from '../conexion/mantener-conexion.js';
import type { AlmacenCredencial } from '../credencial/almacen-credencial.js';
import { sistemaOperativo, VERSION_AGENTE } from '../equipo.js';
import { ErrorAgente } from '../errores.js';
import type { Registro } from '../registro.js';

const EVENTOS = { iniciado: 'agente.iniciado', conectado: 'agente.conectado', detenido: 'agente.detenido' } as const;
const LATIDO_MS = 3_600_000;

/** Lo que corre el servicio. Con el agente revocado sigue en pie sin conectarse: si terminara, Windows lo reiniciaría en bucle. */
export async function ejecutar(almacen: AlmacenCredencial, registro: Registro, cierre: AbortSignal): Promise<void> {
  const credencial = await almacen.credencial();
  if (!credencial) throw new ErrorAgente('Este equipo no está enrolado. Usa primero el comando enrolar.');
  const { agenteId, url, llavePrivada } = credencial;
  registro.info(EVENTOS.iniciado, { agente_id: agenteId, url, version: VERSION_AGENTE });

  await mantenerConexion({
    intentar: async (ahoraMs) =>
      abrirCanal({
        url,
        autenticacion: {
          token: await firmarToken(agenteId, llavePrivada, ahoraMs),
          protocolo: PROTOCOLO_CANAL_EDGE,
          version_agente: VERSION_AGENTE,
          sistema_operativo: sistemaOperativo(),
        },
        alConectar: () => registro.info(EVENTOS.conectado, { agente_id: agenteId }),
        cierre,
      }),
    esperar: (milisegundos) => esperar(milisegundos, undefined, { signal: cierre }).catch(() => undefined),
    ahora: Date.now,
    registro,
    cierre,
  });
  await hastaCerrar(cierre);
  registro.info(EVENTOS.detenido, { agente_id: agenteId });
}

function hastaCerrar(cierre: AbortSignal): Promise<void> {
  if (cierre.aborted) return Promise.resolve();
  return new Promise((resolver) => {
    // Un temporizador activo es lo que mantiene vivo el proceso.
    const enPie = setInterval(() => undefined, LATIDO_MS);
    cierre.addEventListener('abort', () => {
      clearInterval(enPie);
      resolver();
    });
  });
}
