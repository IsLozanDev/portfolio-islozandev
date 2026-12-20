import { Component } from '@angular/core';
import type { ConCambiosSinGuardar } from '@vitrina/shared/ui';

/** Editor de bloques con vista previa (spec 84b). Se completa en el paso 7. */
@Component({
  selector: 'vit-pagina-editor',
  templateUrl: './pagina-editor.page.html',
})
export class PaginaEditorPage implements ConCambiosSinGuardar {
  tieneCambiosSinGuardar(): boolean {
    return false;
  }
}
