import { DOCUMENT, inject, Injectable } from '@angular/core';

/** Sale de esta app hacia otra URL, ya validada por quien llama. */
@Injectable({ providedIn: 'root' })
export class NavegacionExternaService {
  private readonly documento = inject(DOCUMENT);

  ir(url: string): void {
    this.documento.location.assign(url);
  }
}
