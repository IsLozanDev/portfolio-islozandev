import { TestBed } from '@angular/core/testing';
import type { LugarEncontrado } from '../lib/models/ubicacion';
import { UbicacionesCliente } from '../lib/services/ubicaciones.cliente';

/** Responde lo que la prueba deja en `respuesta` y guarda las direcciones buscadas. */
export class UbicacionesClienteDoble {
  readonly direcciones: string[] = [];
  respuesta: () => Promise<LugarEncontrado[]> = async () => [];

  buscar(direccion: string): Promise<LugarEncontrado[]> {
    this.direcciones.push(direccion);
    return this.respuesta();
  }
}

export function usarUbicacionesDoble(doble = new UbicacionesClienteDoble()): UbicacionesClienteDoble {
  TestBed.overrideProvider(UbicacionesCliente, { useValue: doble });
  return doble;
}
