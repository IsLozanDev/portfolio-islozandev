import { Component } from '@angular/core';
import { TITULOS_ARCO } from '../../models/mensajes-arco';

@Component({
  selector: 'vit-arco-detalle',
  templateUrl: './arco-detalle.page.html',
})
export class ArcoDetallePage {
  protected readonly titulo = TITULOS_ARCO.detalle;
}
