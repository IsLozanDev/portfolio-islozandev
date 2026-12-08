import { DOCUMENT, inject, Injectable } from '@angular/core';
import type { ComponentType } from '@angular/cdk/portal';
import { MatDialog, type MatDialogRef } from '@angular/material/dialog';
import { NavigationStart, Router } from '@angular/router';
import { filter, take, takeUntil } from 'rxjs';
import {
  ALTO_PANEL_LATERAL,
  ANCHO_PANEL_LATERAL,
  CLASE_FONDO_PANEL_LATERAL,
  CLASE_PANEL_LATERAL,
  CONSULTA_MOVIMIENTO_REDUCIDO,
  DURACION_PANEL_ENTRADA_MS,
  DURACION_PANEL_REDUCIDA_MS,
  DURACION_PANEL_SALIDA_MS,
  SELECTOR_PRIMER_CAMPO,
  type OpcionesPanelLateral,
} from '../models/panel-lateral';

/**
 * Formularios en un panel que entra desde la derecha. Un clic en el fondo no lo cierra (`disableClose`);
 * Esc, la X y «Cancelar» sí, desde `vit-panel-lateral` o el contenido. Las confirmaciones van con `AvisosService`.
 * Se cierra también al salir de la página: `closeOnNavigation` de Material solo atiende atrás y adelante del
 * navegador, y el panel quedaba encima de la verificación MFA a la que lleva un 401 `MFA_REQUERIDA`.
 */
@Injectable({ providedIn: 'root' })
export class PanelLateralService {
  private readonly dialogo = inject(MatDialog);
  private readonly documento = inject(DOCUMENT);
  private readonly router = inject(Router);

  abrir<Componente, Datos, Resultado>(componente: ComponentType<Componente>, opciones: OpcionesPanelLateral<Datos>): MatDialogRef<Componente, Resultado> {
    const referencia = this.abrirDialogo<Componente, Datos, Resultado>(componente, opciones);
    this.cerrarAlSalirDeLaPagina(referencia);
    return referencia;
  }

  private abrirDialogo<Componente, Datos, Resultado>(componente: ComponentType<Componente>, opciones: OpcionesPanelLateral<Datos>): MatDialogRef<Componente, Resultado> {
    const reducido = this.movimientoReducido();
    return this.dialogo.open<Componente, Datos, Resultado>(componente, {
      data: opciones.datos,
      position: { right: '0' },
      height: ALTO_PANEL_LATERAL,
      maxHeight: ALTO_PANEL_LATERAL,
      width: ANCHO_PANEL_LATERAL,
      maxWidth: '100vw',
      panelClass: CLASE_PANEL_LATERAL,
      backdropClass: CLASE_FONDO_PANEL_LATERAL,
      disableClose: true,
      autoFocus: SELECTOR_PRIMER_CAMPO,
      restoreFocus: true,
      enterAnimationDuration: reducido ? DURACION_PANEL_REDUCIDA_MS : DURACION_PANEL_ENTRADA_MS,
      exitAnimationDuration: reducido ? DURACION_PANEL_REDUCIDA_MS : DURACION_PANEL_SALIDA_MS,
    });
  }

  /** Un cambio de filtros en la URL (misma ruta, otra consulta) no lo cierra. */
  private cerrarAlSalirDeLaPagina<Componente, Resultado>(referencia: MatDialogRef<Componente, Resultado>): void {
    const rutaAlAbrir = rutaSinConsulta(this.router.url);
    this.router.events
      .pipe(
        filter((evento) => evento instanceof NavigationStart && rutaSinConsulta(evento.url) !== rutaAlAbrir),
        take(1),
        takeUntil(referencia.afterClosed()),
      )
      .subscribe(() => referencia.close());
  }

  private movimientoReducido(): boolean {
    return this.documento.defaultView?.matchMedia?.(CONSULTA_MOVIMIENTO_REDUCIDO).matches ?? false;
  }
}

const INICIO_CONSULTA_O_FRAGMENTO = /[?#]/;

function rutaSinConsulta(url: string): string {
  return url.split(INICIO_CONSULTA_O_FRAGMENTO)[0];
}
