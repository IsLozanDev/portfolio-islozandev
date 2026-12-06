import { Component, input, output } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ArchivoCargaComponent, type ArchivoDisponible } from '@vitrina/plataforma/archivos-ui';
import { CampoArchivoMarcaComponent } from '../lib/components/campo-archivo-marca/campo-archivo-marca.component';

/** La zona real sube a Storage y sigue el análisis por SSE: aquí solo importa qué recibe y qué avisa. */
@Component({ selector: 'vit-archivo-carga', template: '' })
export class ArchivoCargaDoble {
  readonly categoria = input('');
  readonly entidadTipo = input('');
  readonly entidadId = input('');
  readonly etiqueta = input<string | undefined>(undefined);
  readonly deshabilitado = input(false);
  readonly disponible = output<ArchivoDisponible>();
}

/** Antes de crear el componente: el campo de logo y favicon usa el doble en vez de la zona real. */
export function usarArchivoCargaDoble(): void {
  TestBed.overrideComponent(CampoArchivoMarcaComponent, { remove: { imports: [ArchivoCargaComponent] }, add: { imports: [ArchivoCargaDoble] } });
}
