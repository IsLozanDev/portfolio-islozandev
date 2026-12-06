import { Component, input } from '@angular/core';
import { MENSAJES_DIRECCIONES } from '../../models/mensajes-sitio';
import type { RegistroDns } from '../../models/sitio';
import { BotonCopiarComponent } from '../boton-copiar/boton-copiar.component';

/** Registros que el cliente crea en su proveedor de DNS, cada valor con su botón de copiar. */
@Component({
  selector: 'vit-registros-dns',
  imports: [BotonCopiarComponent],
  templateUrl: './registros-dns.component.html',
})
export class RegistrosDnsComponent {
  readonly registros = input.required<readonly RegistroDns[]>();

  protected readonly mensajes = MENSAJES_DIRECCIONES;
}
