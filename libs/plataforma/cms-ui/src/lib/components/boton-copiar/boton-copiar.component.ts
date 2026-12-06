import { Component, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AvisosService } from '@vitrina/shared/ui';
import { MENSAJES_DIRECCIONES } from '../../models/mensajes-sitio';
import { copiarAlPortapapeles } from '../../utils/portapapeles';

/** Botón de ícono que copia un host o un valor DNS y lo confirma con un toast. */
@Component({
  selector: 'vit-boton-copiar',
  imports: [MatButtonModule, MatIconModule],
  templateUrl: './boton-copiar.component.html',
})
export class BotonCopiarComponent {
  private readonly avisos = inject(AvisosService);

  readonly texto = input.required<string>();
  /** Lo que se nombra en la etiqueta accesible; por defecto, el texto. */
  readonly descripcion = input<string>();

  protected etiqueta(): string {
    return MENSAJES_DIRECCIONES.copiar(this.descripcion() ?? this.texto());
  }

  protected async copiar(): Promise<void> {
    const copiado = await copiarAlPortapapeles(this.texto());
    if (copiado) {
      this.avisos.toast('exito', MENSAJES_DIRECCIONES.copiado);
      return;
    }
    this.avisos.toast('error', MENSAJES_DIRECCIONES.noSeCopio);
  }
}
