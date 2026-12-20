import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { ArchivosCliente } from '@vitrina/plataforma/archivos-ui';
import type { ImagenesPagina } from '@vitrina/plataforma/cms-render';
import type { PaginaDetalle } from '../models/pagina';
import { PaginasCliente } from './paginas.cliente';

/** Se renueva un poco antes del vencimiento, para no pintar una URL que ya no sirve. */
export const ANTICIPO_RENOVACION_MS = 30_000;

/**
 * Mapa `archivo_id` → URL firmada de las imágenes de una página (spec 84b). Parte del detalle, suma cada archivo recién
 * subido y vuelve a pedir el detalle cuando vencen las URL (300 s). Se provee en el editor.
 */
@Injectable()
export class ImagenesPaginaService {
  private readonly paginas = inject(PaginasCliente);
  private readonly archivos = inject(ArchivosCliente);
  private temporizador: ReturnType<typeof setTimeout> | null = null;

  readonly urls = signal<ImagenesPagina>({});

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancelarRenovacion());
  }

  /** Conserva las URL de lo subido y aún no guardado. */
  cargar(pagina: PaginaDetalle): void {
    this.urls.update((actuales) => ({ ...actuales, ...pagina.imagenes }));
    this.programarRenovacion(pagina.id, pagina.urlsExpiranEn);
  }

  /** Sin permiso de descarga o si ARC aún no lo entrega, sin URL: la vista previa muestra el recuadro con el `alt`. */
  async registrar(archivoId: string): Promise<void> {
    try {
      const { url } = await this.archivos.urlDescarga(archivoId);
      this.urls.update((actuales) => ({ ...actuales, [archivoId]: url }));
    } catch {
      return;
    }
  }

  private programarRenovacion(paginaId: string, expiranEn: string | null): void {
    this.cancelarRenovacion();
    if (!expiranEn) return;
    const espera = Math.max(0, Date.parse(expiranEn) - Date.now() - ANTICIPO_RENOVACION_MS);
    this.temporizador = setTimeout(() => void this.renovar(paginaId), espera);
  }

  private async renovar(paginaId: string): Promise<void> {
    try {
      this.cargar(await this.paginas.obtener(paginaId));
    } catch {
      return;
    }
  }

  private cancelarRenovacion(): void {
    if (this.temporizador !== null) clearTimeout(this.temporizador);
    this.temporizador = null;
  }
}
