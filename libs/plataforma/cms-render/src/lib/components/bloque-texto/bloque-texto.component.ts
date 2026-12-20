import { Component, input } from '@angular/core';
import type { ContenidoTexto } from '../../models/bloque';
import { MarkdownPipe } from '../../pipes/markdown.pipe';

@Component({
  selector: 'cms-bloque-texto',
  imports: [MarkdownPipe],
  templateUrl: './bloque-texto.component.html',
  styleUrl: './bloque-texto.component.css',
})
export class BloqueTextoComponent {
  readonly contenido = input.required({ transform: (valor: Record<string, unknown>) => valor as unknown as ContenidoTexto });
}
