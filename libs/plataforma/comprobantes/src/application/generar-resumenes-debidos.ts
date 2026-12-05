import type { Clock, IdGenerator, TenantContext, UnitOfWork } from '@vitrina/plataforma/kernel';
import { fechaEnLima, yaPasoLaHora } from '../domain/resumen/hora-resumen.js';
import { agruparEnLotes, ResumenDiario, type LoteResumen } from '../domain/resumen/resumen-diario.js';
import type { EmisorConResumenPendiente } from './ports/emisores-con-resumen-pendiente.js';
import type { HoraResumen } from './ports/hora-resumen.js';
import type { RepositorioBajas } from './ports/repositorio-bajas.js';
import type { RepositorioResumenes } from './ports/repositorio-resumenes.js';

export interface DependenciasGenerarResumenes {
  unidadDeTrabajo: UnitOfWork;
  contexto: TenantContext;
  reloj: Clock;
  ids: IdGenerator;
  horaResumen: HoraResumen;
  resumenes: Pick<RepositorioResumenes, 'bloquearEmisor' | 'candidatos' | 'siguienteCorrelativo' | 'insertar'>;
  bajas: Pick<RepositorioBajas, 'solicitudVivaDe' | 'actualizarSolicitud'>;
}

type EmisorDelResumen = Pick<EmisorConResumenPendiente, 'emisorId' | 'empresaId'>;

/**
 * TR-RF-057: con la hora de `plat.fe.resumen_hora` de la empresa ya pasada hoy (Lima), arma los resúmenes del emisor:
 * uno por fecha de emisión, partidos de a 500, con la fila del emisor bloqueada para que dos barridos o dos workers
 * no repitan comprobantes ni correlativos. Va dentro del contexto del tenant. Devuelve los ids creados.
 */
export class GenerarResumenesDebidos {
  constructor(private readonly dependencias: DependenciasGenerarResumenes) {}

  async generar(emisor: EmisorDelResumen): Promise<string[]> {
    const { horaResumen, reloj, unidadDeTrabajo } = this.dependencias;
    const hora = await horaResumen.de(emisor.empresaId);
    const ahora = reloj.now();
    if (!yaPasoLaHora(hora, ahora)) return [];
    return unidadDeTrabajo.run(() => this.crearResumenes(emisor, ahora));
  }

  private async crearResumenes(emisor: EmisorDelResumen, ahora: Date): Promise<string[]> {
    const { resumenes } = this.dependencias;
    const hoy = fechaEnLima(ahora);
    await resumenes.bloquearEmisor(emisor.emisorId);
    const candidatos = await resumenes.candidatos(emisor.emisorId, hoy);
    const creados: string[] = [];
    for (const lote of agruparEnLotes(candidatos)) creados.push(await this.crearResumen(emisor, lote, hoy, ahora));
    return creados;
  }

  private async crearResumen({ emisorId, empresaId }: EmisorDelResumen, lote: LoteResumen, hoy: string, ahora: Date): Promise<string> {
    const { resumenes, ids, contexto } = this.dependencias;
    const correlativo = await resumenes.siguienteCorrelativo(emisorId, hoy);
    const datos = { id: ids.next(), tenantId: contexto.current().tenantId, empresaId, emisorId, fechaEmision: lote.fechaEmision, fechaGeneracion: hoy, correlativo };
    const resumen = ResumenDiario.crear(datos, lote.items, ahora);
    await resumenes.insertar(resumen);
    await this.incluirBajas(resumen);
    return resumen.id;
  }

  /** Las bajas de boleta del lote quedan atadas al resumen que las lleva (ítem ANULAR). */
  private async incluirBajas(resumen: ResumenDiario): Promise<void> {
    const { bajas } = this.dependencias;
    for (const item of resumen.items.filter(({ accion }) => accion === 'ANULAR')) {
      const solicitud = await bajas.solicitudVivaDe(item.comprobanteId);
      if (!solicitud) continue;
      const versionLeida = solicitud.datos.version;
      solicitud.incluirEnResumen(resumen.id);
      await bajas.actualizarSolicitud(solicitud, versionLeida);
    }
  }
}
