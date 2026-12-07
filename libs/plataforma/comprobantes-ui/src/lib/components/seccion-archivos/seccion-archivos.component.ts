import { Component, computed, DOCUMENT, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AvisosService } from '@vitrina/shared/ui';
import type { DetalleMonitor, UrlFirmada } from '../../models/comprobante-monitor';
import { aErrorFe } from '../../models/error-fe';
import { MENSAJES_ACCIONES_MONITOR, MENSAJES_DETALLE_MONITOR } from '../../models/mensajes-monitor';
import { AccionesComprobanteCliente } from '../../services/acciones-comprobante.cliente';
import { MonitorCliente, type ArchivoCpe } from '../../services/monitor.cliente';
import { abrirEnPestanaNueva } from '../../utils/pestana-nueva';

type ArchivoDetalle = ArchivoCpe | 'pdf';

interface BotonArchivo {
  archivo: ArchivoDetalle;
  etiqueta: string;
  icono: string;
  disponible: boolean;
}

/** XML firmado, CDR y PDF A4: cada uno abre su URL firmada en una pestaña nueva. */
@Component({
  selector: 'vit-seccion-archivos',
  imports: [MatButtonModule, MatIconModule],
  templateUrl: './seccion-archivos.component.html',
})
export class SeccionArchivosComponent {
  private readonly monitor = inject(MonitorCliente);
  private readonly acciones = inject(AccionesComprobanteCliente);
  private readonly avisos = inject(AvisosService);
  private readonly ventana = inject(DOCUMENT).defaultView;

  readonly detalle = input.required<DetalleMonitor>();
  readonly conPdf = input(false);

  protected readonly mensajes = MENSAJES_DETALLE_MONITOR;
  protected readonly abriendo = signal<ArchivoDetalle | null>(null);
  protected readonly botones = computed<BotonArchivo[]>(() => {
    const { tieneXml, tieneCdr } = this.detalle();
    const botones: BotonArchivo[] = [
      { archivo: 'xml', etiqueta: tieneXml ? this.mensajes.xml : this.mensajes.xmlNoDisponible, icono: 'code', disponible: tieneXml },
      { archivo: 'cdr', etiqueta: tieneCdr ? this.mensajes.cdr : this.mensajes.cdrNoDisponible, icono: 'verified', disponible: tieneCdr },
    ];
    return this.conPdf() ? [...botones, { archivo: 'pdf', etiqueta: this.mensajes.pdf, icono: 'picture_as_pdf', disponible: true }] : botones;
  });

  protected async abrir(archivo: ArchivoDetalle): Promise<void> {
    if (!this.ventana || this.abriendo()) return;
    this.abriendo.set(archivo);
    try {
      await abrirEnPestanaNueva(this.ventana, async () => (await this.urlFirmada(archivo)).url);
    } catch (error) {
      await this.avisos.error(MENSAJES_ACCIONES_MONITOR.noSePudoAbrir, aErrorFe(error).message);
    } finally {
      this.abriendo.set(null);
    }
  }

  private urlFirmada(archivo: ArchivoDetalle): Promise<UrlFirmada> {
    const comprobanteId = this.detalle().id;
    return archivo === 'pdf' ? this.acciones.urlRepresentacion(comprobanteId) : this.monitor.urlArchivo(comprobanteId, archivo);
  }
}
