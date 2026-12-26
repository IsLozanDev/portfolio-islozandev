import { Component } from '@angular/core';
import { TITULOS_ARCO } from '../../models/mensajes-arco';

@Component({
  selector: 'vit-arco-registro',
  templateUrl: './arco-registro.page.html',
})
export class ArcoRegistroPage {
  protected readonly titulo = TITULOS_ARCO.registro;
}
