import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { FuentesGoogleService, urlFuentesSitio } from './fuentes-google.service';

describe('FuentesGoogleService', () => {
  afterEach(() => TestBed.inject(DOCUMENT).head.querySelectorAll('link[data-fuentes-sitio]').forEach((enlace) => enlace.remove()));

  it('la URL pide las seis tipografías en 400 y 600 con display=swap', () => {
    const url = urlFuentesSitio();
    expect(url).toContain('family=Roboto:wght@400;600');
    expect(url).toContain('family=Merriweather:wght@400;600');
    expect(url.match(/family=/g)).toHaveLength(6);
    expect(url).toMatch(/&display=swap$/);
  });

  it('inserta el <link> una sola vez', () => {
    const servicio = TestBed.inject(FuentesGoogleService);
    servicio.cargar();
    servicio.cargar();

    const enlaces = TestBed.inject(DOCUMENT).head.querySelectorAll('link[data-fuentes-sitio]');
    expect(enlaces).toHaveLength(1);
    expect((enlaces[0] as HTMLLinkElement).href).toBe(urlFuentesSitio());
  });
});
