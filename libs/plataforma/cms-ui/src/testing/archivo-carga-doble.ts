import { Component, input, output, type Type } from '@angular/core';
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

/** Antes de crear el componente: el campo que sube archivos (logo y favicon, imagen de bloque) usa el doble. */
export function usarArchivoCargaDoble(campo: Type<unknown> = CampoArchivoMarcaComponent): void {
  TestBed.overrideComponent(campo, { remove: { imports: [ArchivoCargaComponent] }, add: { imports: [ArchivoCargaDoble] } });
}
