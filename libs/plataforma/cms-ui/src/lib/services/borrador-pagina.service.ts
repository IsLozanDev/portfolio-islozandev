import { computed, Injectable, signal } from '@angular/core';
import { fondoDelTipo, type BloquePagina, type FondoBloque } from '@vitrina/plataforma/cms-render';
import { versionEditable, type CargaGuardarBorrador, type PaginaDetalle } from '../models/pagina';

/** El mismo tope que la API (spec 84). */
export const BLOQUES_MAXIMOS = 30;

interface ContenidoEditable {
  titulo: string;
  slug: string;
  bloques: readonly BloquePagina[];
}

/** El bloque que la API rechazó al guardar; se identifica por `id` para seguirlo si se mueve. */
export interface ErrorDeBloque {
  bloqueId: string;
  mensaje: string;
}

/** Lo del bloque que no es su contenido: el ancla (84d) y el fondo (84e). */
export interface AparienciaBloque {
  ancla?: string;
  fondo?: FondoBloque;
}

const SIN_CONTENIDO: ContenidoEditable = { titulo: '', slug: '', bloques: [] };

/** Estado del editor de una página (spec 84b): lo que se edita y lo último guardado. Se provee en el editor. */
@Injectable()
export class BorradorPaginaService {
  readonly pagina = signal<PaginaDetalle | null>(null);
  readonly titulo = signal('');
  readonly slug = signal('');
  readonly bloques = signal<readonly BloquePagina[]>([]);
  readonly errorDeBloque = signal<ErrorDeBloque | null>(null);
  private readonly guardado = signal<ContenidoEditable>(SIN_CONTENIDO);

  readonly hayCambios = computed(() => !mismoContenido({ titulo: this.titulo(), slug: this.slug(), bloques: this.bloques() }, this.guardado()));
  readonly completo = computed(() => this.bloques().length >= BLOQUES_MAXIMOS);

  /** Parte del borrador si existe; si no, de la publicada. El título de la página manda si no hay ninguna. */
  cargar(pagina: PaginaDetalle): void {
    const version = versionEditable(pagina);
    const guardado: ContenidoEditable = { titulo: version?.titulo ?? pagina.titulo, slug: pagina.slug, bloques: version?.bloques ?? [] };
    this.pagina.set(pagina);
    this.guardado.set(guardado);
    this.restaurar(guardado);
  }

  descartarCambios(): void {
    this.restaurar(this.guardado());
  }

  cambiarDatos(titulo: string, slug: string): void {
    this.titulo.set(titulo);
    this.slug.set(slug);
  }

  agregar(tipo: string, contenido: Record<string, unknown>, apariencia: AparienciaBloque = {}): void {
    if (this.completo()) return;
    this.bloques.update((bloques) => [...bloques, conApariencia({ id: crypto.randomUUID(), tipo, contenido }, apariencia)]);
  }

  cambiar(indice: number, contenido: Record<string, unknown>, apariencia: AparienciaBloque = {}): void {
    const bloque = this.bloques()[indice];
    if (!bloque) return;
    this.bloques.update((bloques) =>
      bloques.map((actual, posicion) => (posicion === indice ? conApariencia({ id: actual.id, tipo: actual.tipo, contenido }, apariencia) : actual)),
    );
    this.limpiarErrorDe(bloque.id);
  }

  /** Las anclas de los demás bloques: el panel no deja repetirlas (84d). */
  anclasSalvo(indice: number | null): string[] {
    return this.bloques().flatMap((bloque, posicion) => (posicion !== indice && bloque.ancla ? [bloque.ancla] : []));
  }

  quitar(indice: number): void {
    const bloque = this.bloques()[indice];
    if (!bloque) return;
    this.bloques.update((bloques) => bloques.filter((_, posicion) => posicion !== indice));
    this.limpiarErrorDe(bloque.id);
  }

  mover(desde: number, hasta: number): void {
    const bloques = [...this.bloques()];
    if (desde === hasta || !bloques[desde] || !bloques[hasta]) return;
    const [movido] = bloques.splice(desde, 1);
    bloques.splice(hasta, 0, movido);
    this.bloques.set(bloques);
  }

  /** El índice es el del cuerpo enviado, que es el orden actual. */
  marcarError(indice: number, mensaje: string): void {
    const bloque = this.bloques()[indice];
    this.errorDeBloque.set(bloque ? { bloqueId: bloque.id, mensaje } : null);
  }

  cargaGuardar(): CargaGuardarBorrador {
    return { titulo: this.titulo().trim(), slug: this.slug(), bloques: [...this.bloques()], version: this.pagina()?.version ?? 0 };
  }

  private restaurar(contenido: ContenidoEditable): void {
    this.titulo.set(contenido.titulo);
    this.slug.set(contenido.slug);
    this.bloques.set(contenido.bloques);
    this.errorDeBloque.set(null);
  }

  private limpiarErrorDe(bloqueId: string): void {
    if (this.errorDeBloque()?.bloqueId === bloqueId) this.errorDeBloque.set(null);
  }
}

/**
 * Sin ancla, o con el fondo de su tipo, el bloque no lleva la clave: así un bloque sin cambios compara igual que el
 * guardado, y si un día cambia el fondo de un tipo, lo siguen los bloques que no eligieron otro.
 */
function conApariencia(bloque: BloquePagina, { ancla, fondo }: AparienciaBloque): BloquePagina {
  const fondoPropio = fondo !== undefined && fondo !== fondoDelTipo(bloque.tipo);
  return { ...bloque, ...(ancla ? { ancla } : {}), ...(fondoPropio ? { fondo } : {}) };
}

/** Los bloques salen de formularios con claves en orden estable: alcanza con comparar su JSON. */
function mismoContenido(uno: ContenidoEditable, otro: ContenidoEditable): boolean {
  return uno.titulo === otro.titulo && uno.slug === otro.slug && JSON.stringify(uno.bloques) === JSON.stringify(otro.bloques);
}
