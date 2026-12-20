import { Component, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CmsMapaComponent, type CoordenadasMapa } from '@vitrina/plataforma/cms-render';
import { CampoUbicacionComponent } from '../lib/components/campo-ubicacion/campo-ubicacion.component';
import { UbicacionNavegadorService } from '../lib/services/ubicacion-navegador.service';
import { UbicacionesClienteDoble, usarUbicacionesDoble } from './ubicaciones-doble';

/** jsdom no tiene WebGL: aquí solo importa qué recibe el mapa y qué avisa. */
// eslint-disable-next-line @angular-eslint/component-selector -- reemplaza a `cms-mapa` de cms-render: lleva su selector.
@Component({ selector: 'cms-mapa', template: '' })
export class CmsMapaDoble {
  readonly centro = input.required<CoordenadasMapa>();
  readonly zoom = input.required<number>();
  readonly marcador = input<CoordenadasMapa | null>(null);
  readonly interactivo = input(true);
  readonly editable = input(false);
  readonly colorMarcador = input.required<string>();
  readonly etiqueta = input.required<string>();
  readonly marcadorCambiado = output<CoordenadasMapa>();
  readonly zoomCambiado = output<number>();
}

/** La ubicación que «da» el navegador: `null` es permiso negado, falla o espera vencida. */
export class UbicacionNavegadorDoble {
  ubicacion: CoordenadasMapa | null = null;

  obtener(): Promise<CoordenadasMapa | null> {
    return Promise.resolve(this.ubicacion);
  }
}

/** Antes de crear el componente: el selector usa el mapa doble, la ubicación doble y la búsqueda de direcciones doble (84h). */
export function usarMapaDoble(ubicacion = new UbicacionNavegadorDoble(), busquedas = new UbicacionesClienteDoble()): UbicacionNavegadorDoble {
  TestBed.overrideComponent(CampoUbicacionComponent, { remove: { imports: [CmsMapaComponent] }, add: { imports: [CmsMapaDoble] } });
  TestBed.overrideProvider(UbicacionNavegadorService, { useValue: ubicacion });
  usarUbicacionesDoble(busquedas);
  return ubicacion;
}
