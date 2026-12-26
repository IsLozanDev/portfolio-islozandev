import type { AbstractControl } from '@angular/forms';
import type { MatDialogRef } from '@angular/material/dialog';
import type { WritableSignal } from '@angular/core';
import { aErrorIncidente, type CampoIncidente } from '../models/error-incidente';
import type { IncidenteDetalle } from '../models/incidente';
import { marcarErrorDeApi } from './formulario-incidente';

/** Lo que devuelve un panel: el detalle guardado, o que la página debe avisar y recargar (409) o ir a sin permiso (403). */
export type ResultadoPanelIncidente = { tipo: 'guardado'; incidente: IncidenteDetalle } | { tipo: 'conflicto' } | { tipo: 'prohibido' };

export interface DestinoDeErrores {
  referencia: MatDialogRef<unknown, ResultadoPanelIncidente>;
  /** Controles del panel a los que puede apuntar un 422. */
  controles: Partial<Record<CampoIncidente, AbstractControl>>;
  /** Franja arriba del formulario para lo que no es de un campo. */
  franja: WritableSignal<string | null>;
}

/** 409 y 403 cierran el panel; un 422 con campo lo marca; el resto va a la franja con el mensaje de la API. */
function tratarErrorDePanel(error: unknown, { referencia, controles, franja }: DestinoDeErrores): void {
  const errorIncidente = aErrorIncidente(error);
  if (errorIncidente.esConflicto) return referencia.close({ tipo: 'conflicto' });
  if (errorIncidente.esProhibido) return referencia.close({ tipo: 'prohibido' });
  const control = errorIncidente.campo ? controles[errorIncidente.campo] : undefined;
  if (control) return marcarErrorDeApi(control, errorIncidente.message);
  franja.set(errorIncidente.message);
}

/**
 * Envío común de los paneles: con errores locales solo los marca; si no, ejecuta la acción y cierra con el detalle
 * guardado, o reparte el error con `tratarErrorDePanel`.
 */
export async function guardarDesdePanel(
  formulario: AbstractControl,
  guardando: WritableSignal<boolean>,
  accion: () => Promise<IncidenteDetalle>,
  destino: DestinoDeErrores,
): Promise<void> {
  if (guardando()) return;
  if (formulario.invalid) {
    formulario.markAllAsTouched();
    return;
  }
  guardando.set(true);
  destino.franja.set(null);
  try {
    destino.referencia.close({ tipo: 'guardado', incidente: await accion() });
  } catch (error) {
    tratarErrorDePanel(error, destino);
  } finally {
    guardando.set(false);
  }
}
