import type { TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import type { ConsultarTicket } from './consultar-ticket.js';
import type { EnviarDocumentoAsincrono } from './enviar-documento-asincrono.js';
import type { GenerarResumenesDebidos } from './generar-resumenes-debidos.js';
import type { ClaseEnvioAsincrono, TrabajoResumenFe } from './ports/cola-resumenes-fe.js';
import type { EmisorConResumenPendiente, EmisoresConResumenPendiente } from './ports/emisores-con-resumen-pendiente.js';
import type { RepositorioBajas } from './ports/repositorio-bajas.js';
import type { RepositorioResumenes } from './ports/repositorio-resumenes.js';

type Registrar = (mensaje: string, datos: Record<string, unknown>) => void;

export const EVENTO_LOG_BARRIDO_FALLIDO = 'fe.resumen.barrido_fallido';

export interface DependenciasBarrerResumenes {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  emisores: EmisoresConResumenPendiente;
  resumenes: Pick<RepositorioResumenes, 'idsEnEstado'>;
  bajas: Pick<RepositorioBajas, 'idsComunicacionesEnEstado'>;
  generar: Pick<GenerarResumenesDebidos, 'generar'>;
  enviar: Pick<EnviarDocumentoAsincrono, 'procesar'>;
  consultar: Pick<ConsultarTicket, 'procesar'>;
  avisar: Registrar;
}

export interface ResultadoBarridoResumenes {
  emisores: number;
  fallidos: number;
}

interface DocumentosEnCurso {
  pendientes: TrabajoResumenFe[];
  enviados: TrabajoResumenFe[];
}

/** Solo el nombre: el mensaje puede traer la URL de la base, de Redis o de SUNAT (TR-RNF-026). */
function nombreDe(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

/**
 * Spec 55: por cada emisor con algo pendiente (fe.emisores_con_resumen_pendiente, entre tenants), en el contexto de su
 * tenant: genera los resúmenes debidos, envía los RC y RA PENDIENTE (con un ERROR_TECNICO anterior, el mismo
 * identificador) y consulta los ENVIADO que ya estaban antes del barrido (los recién enviados los consulta la cola a un
 * minuto). Un fallo en un emisor no detiene los demás.
 */
export class BarrerResumenes {
  constructor(private readonly dependencias: DependenciasBarrerResumenes) {}

  async ejecutar(): Promise<ResultadoBarridoResumenes> {
    const emisores = await this.dependencias.emisores.listar();
    let fallidos = 0;
    for (const emisor of emisores) {
      if (!(await this.barrerSinDetener(emisor))) fallidos += 1;
    }
    return { emisores: emisores.length, fallidos };
  }

  private async barrerSinDetener(emisor: EmisorConResumenPendiente): Promise<boolean> {
    try {
      await this.dependencias.contexto.run({ tenantId: emisor.tenantId }, () => this.barrer(emisor));
      return true;
    } catch (error) {
      this.dependencias.avisar(EVENTO_LOG_BARRIDO_FALLIDO, { emisor_id: emisor.emisorId, error: nombreDe(error) });
      return false;
    }
  }

  private async barrer(emisor: EmisorConResumenPendiente): Promise<void> {
    const { generar, enviar, consultar } = this.dependencias;
    const enviadosAntes = (await this.enCurso(emisor)).enviados;
    await generar.generar(emisor);
    for (const trabajo of (await this.enCurso(emisor)).pendientes) await enviar.procesar(trabajo);
    for (const trabajo of enviadosAntes) await consultar.procesar(trabajo);
  }

  private enCurso({ tenantId, emisorId }: EmisorConResumenPendiente): Promise<DocumentosEnCurso> {
    const { unidadDeTrabajo, resumenes, bajas } = this.dependencias;
    const trabajos = (clase: ClaseEnvioAsincrono, ids: string[]) => ids.map((documentoId) => ({ tenantId, clase, documentoId }));
    return unidadDeTrabajo.run(async () => ({
      pendientes: [
        ...trabajos('RESUMEN', await resumenes.idsEnEstado(emisorId, 'PENDIENTE')),
        ...trabajos('BAJA', await bajas.idsComunicacionesEnEstado(emisorId, 'PENDIENTE')),
      ],
      enviados: [
        ...trabajos('RESUMEN', await resumenes.idsEnEstado(emisorId, 'ENVIADO')),
        ...trabajos('BAJA', await bajas.idsComunicacionesEnEstado(emisorId, 'ENVIADO')),
      ],
    }));
  }
}
