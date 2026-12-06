import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { TIPOGRAFIAS_SITIO } from '../models/tipografias';

const URL_GOOGLE_FONTS = 'https://fonts.googleapis.com/css2';
const PESOS = 'wght@400;600';
const ATRIBUTO_MARCA = 'data-fuentes-sitio';

/** La URL de las seis tipografías del sitio, solo pesos 400 y 600 y `display=swap` (riesgo de peso del spec 83b). */
export function urlFuentesSitio(): string {
  const familias = TIPOGRAFIAS_SITIO.map((tipografia) => `family=${tipografia.replaceAll(' ', '+')}:${PESOS}`).join('&');
  return `${URL_GOOGLE_FONTS}?${familias}&display=swap`;
}

/** Inserta una sola vez el `<link>` de las tipografías del sitio; se llama al entrar al detalle. */
@Injectable({ providedIn: 'root' })
export class FuentesGoogleService {
  private readonly documento = inject(DOCUMENT);

  cargar(): void {
    if (this.documento.head.querySelector(`link[${ATRIBUTO_MARCA}]`)) return;
    const enlace = this.documento.createElement('link');
    enlace.rel = 'stylesheet';
    enlace.href = urlFuentesSitio();
    enlace.setAttribute(ATRIBUTO_MARCA, '');
    this.documento.head.appendChild(enlace);
  }
}
