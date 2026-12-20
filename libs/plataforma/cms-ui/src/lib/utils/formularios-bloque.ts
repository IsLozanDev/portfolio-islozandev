import { FormArray, FormControl, FormGroup, Validators, type AbstractControl, type ValidationErrors, type ValidatorFn } from '@angular/forms';
import { DISPOSICION_LATERAL, type Animacion, type DisposicionGaleria, type TipoEstatico } from '@vitrina/plataforma/cms-render';
import { LONGITUD_MAXIMA_ENLACE, validadorEnlace } from './validar-enlace';

/** Los mismos límites que los esquemas de `tipos-estaticos.ts` del 84. */
export const LIMITES_BLOQUE = {
  titulo: 120,
  subtitulo: 200,
  cuerpo: 10_000,
  alt: 160,
  leyenda: 160,
  textoAccion: 40,
  enlace: LONGITUD_MAXIMA_ENLACE,
  nombreServicio: 80,
  descripcionServicio: 300,
  precio: 40,
  autor: 80,
  cargo: 80,
  cita: 500,
  direccion: 200,
  textoLlamada: 300,
  itemsMaximos: 12,
  imagenesGaleria: 24,
  latitud: 90,
  longitud: 180,
  zoomMinimo: 1,
  zoomMaximo: 20,
  frase: 60,
  frasesMinimas: 2,
  frasesMaximas: 8,
  antetitulo: 60,
  tituloCapa: 60,
  textoCapa: 240,
  capasMinimas: 2,
  capasMaximas: 6,
  imagenesMinimasLateral: 3,
} as const;

/** Valores que equivalen a no tener el campo (84c): no se guardan, así un bloque sin tocar queda igual. */
export const ANIMACION_NINGUNA: Animacion = 'ninguna';
export const DISPOSICION_REJILLA: DisposicionGaleria = 'rejilla';
const VALORES_QUE_NO_SE_GUARDAN: Readonly<Record<string, string>> = { animacion: ANIMACION_NINGUNA, disposicion: DISPOSICION_REJILLA };

/** Como el `FORMATO_SIN_HTML` del 84: `<` seguido de letra, `/` o `!` abriría una etiqueta. `2 < 3` pasa. */
const INICIO_ETIQUETA_HTML = /<[A-Za-z/!]/;

export const validadorSinHtml: ValidatorFn = (control: AbstractControl<string>): ValidationErrors | null =>
  INICIO_ETIQUETA_HTML.test(control.value ?? '') ? { sinHtml: true } : null;

export const validadorEntero: ValidatorFn = (control: AbstractControl<number | null>): ValidationErrors | null =>
  control.value === null || Number.isInteger(control.value) ? null : { entero: true };

/** Obligatorio solo cuando el campo hermano tiene valor: el texto alternativo de una imagen opcional, la mitad de un botón. */
function requeridoSi(hermano: string): ValidatorFn {
  return (control: AbstractControl<string>): ValidationErrors | null => {
    const valorHermano = control.parent?.get(hermano)?.value;
    return valorHermano && !(control.value ?? '').trim() ? { required: true } : null;
  };
}

/**
 * El validador de `destino` mira a su hermano: se evalúa de nuevo ya dentro del grupo (al crearse no tenía padre)
 * y cada vez que el hermano cambia. Sin eventos, para que dos hermanos que se miran no se llamen sin fin: el grupo
 * recalcula su estado después, al propagar el cambio del hermano.
 */
function revalidarAlCambiar(origen: AbstractControl, destino: AbstractControl): void {
  destino.updateValueAndValidity({ emitEvent: false });
  origen.valueChanges.subscribe(() => destino.updateValueAndValidity({ emitEvent: false }));
}

type Contenido = Record<string, unknown>;

const textoDe = (valor: unknown): string => (typeof valor === 'string' ? valor : '');
const numeroDe = (valor: unknown): number | null => (typeof valor === 'number' ? valor : null);
const objetoDe = (valor: unknown): Contenido => (valor !== null && typeof valor === 'object' ? (valor as Contenido) : {});
const listaDe = (valor: unknown): Contenido[] => (Array.isArray(valor) ? (valor as Contenido[]) : []);

const texto = (valor: unknown, maximo: number, ...validadores: ValidatorFn[]) =>
  new FormControl(textoDe(valor), { nonNullable: true, validators: [Validators.maxLength(maximo), ...validadores] });
const textoRequerido = (valor: unknown, maximo: number, ...validadores: ValidatorFn[]) => texto(valor, maximo, Validators.required, ...validadores);

/** La galería lateral necesita imágenes para recorrer: la misma regla que `validarBloques` del 84c. */
export const validadorGaleriaLateral: ValidatorFn = (grupo: AbstractControl): ValidationErrors | null => {
  const disposicion = grupo.get('disposicion')?.value;
  const cantidad = (grupo.get('imagenes') as FormArray | null)?.length ?? 0;
  return disposicion === DISPOSICION_LATERAL && cantidad < LIMITES_BLOQUE.imagenesMinimasLateral ? { imagenesLateral: true } : null;
};

export type GrupoImagen = FormGroup<{ archivo_id: FormControl<string>; alt: FormControl<string> }>;
export type GrupoImagenGaleria = FormGroup<{ archivo_id: FormControl<string>; alt: FormControl<string>; leyenda: FormControl<string> }>;
export type GrupoAccion = FormGroup<{ texto: FormControl<string>; enlace: FormControl<string> }>;
export type GrupoServicio = FormGroup<{ nombre: FormControl<string>; descripcion: FormControl<string>; precio: FormControl<string> }>;
export type GrupoTestimonio = FormGroup<{ autor: FormControl<string>; cargo: FormControl<string>; cita: FormControl<string>; foto: GrupoImagen }>;
export type GrupoCapa = FormGroup<{ imagen: GrupoImagen; titulo: FormControl<string>; texto: FormControl<string> }>;

/** Con `requerida`, la imagen no puede faltar (galería); si no, el texto alternativo solo se pide con imagen. */
export function grupoImagen(imagen: unknown = {}, requerida = false): GrupoImagen {
  const datos = objetoDe(imagen);
  const archivoId = new FormControl(textoDe(datos['archivo_id']), { nonNullable: true, validators: requerida ? [Validators.required] : [] });
  const alt = texto(datos['alt'], LIMITES_BLOQUE.alt, requeridoSi('archivo_id'));
  const grupo = new FormGroup({ archivo_id: archivoId, alt });
  revalidarAlCambiar(archivoId, alt);
  return grupo;
}

export function grupoImagenGaleria(imagen: unknown = {}): GrupoImagenGaleria {
  const base = grupoImagen(imagen, true);
  return new FormGroup({ ...base.controls, leyenda: texto(objetoDe(imagen)['leyenda'], LIMITES_BLOQUE.leyenda) });
}

/** Con `requerida`, texto y enlace son obligatorios; si no, cada uno se pide cuando el otro tiene valor. */
export function grupoAccion(accion: unknown = {}, requerida = false): GrupoAccion {
  const datos = objetoDe(accion);
  const textoAccion = texto(datos['texto'], LIMITES_BLOQUE.textoAccion, requerida ? Validators.required : requeridoSi('enlace'));
  const enlace = texto(datos['enlace'], LIMITES_BLOQUE.enlace, validadorEnlace, requerida ? Validators.required : requeridoSi('texto'));
  const grupo = new FormGroup({ texto: textoAccion, enlace });
  if (!requerida) {
    revalidarAlCambiar(textoAccion, enlace);
    revalidarAlCambiar(enlace, textoAccion);
  }
  return grupo;
}

export function grupoServicio(servicio: unknown = {}): GrupoServicio {
  const datos = objetoDe(servicio);
  return new FormGroup({
    nombre: textoRequerido(datos['nombre'], LIMITES_BLOQUE.nombreServicio),
    descripcion: texto(datos['descripcion'], LIMITES_BLOQUE.descripcionServicio),
    precio: texto(datos['precio'], LIMITES_BLOQUE.precio),
  });
}

export function grupoTestimonio(testimonio: unknown = {}): GrupoTestimonio {
  const datos = objetoDe(testimonio);
  return new FormGroup({
    autor: textoRequerido(datos['autor'], LIMITES_BLOQUE.autor),
    cargo: texto(datos['cargo'], LIMITES_BLOQUE.cargo),
    cita: textoRequerido(datos['cita'], LIMITES_BLOQUE.cita),
    foto: grupoImagen(datos['foto']),
  });
}

export function controlFrase(frase: unknown = ''): FormControl<string> {
  return textoRequerido(frase, LIMITES_BLOQUE.frase);
}

export function grupoCapa(capa: unknown = {}): GrupoCapa {
  const datos = objetoDe(capa);
  return new FormGroup({
    imagen: grupoImagen(datos['imagen'], true),
    titulo: textoRequerido(datos['titulo'], LIMITES_BLOQUE.tituloCapa),
    texto: texto(datos['texto'], LIMITES_BLOQUE.textoCapa),
  });
}

const animacion = (contenido: Contenido) =>
  new FormControl<Animacion>((contenido['animacion'] as Animacion | undefined) ?? ANIMACION_NINGUNA, { nonNullable: true });
const disposicion = (contenido: Contenido) =>
  new FormControl<DisposicionGaleria>((contenido['disposicion'] as DisposicionGaleria | undefined) ?? DISPOSICION_REJILLA, { nonNullable: true });
const listaEntre = <Grupo extends AbstractControl>(grupos: Grupo[], minimo: number, maximo: number) =>
  new FormArray(grupos, [Validators.required, Validators.minLength(minimo), Validators.maxLength(maximo)]);

const tituloOpcional = (contenido: Contenido) => texto(contenido['titulo'], LIMITES_BLOQUE.titulo);
const tituloRequerido = (contenido: Contenido) => textoRequerido(contenido['titulo'], LIMITES_BLOQUE.titulo);
const listaRequerida = <Grupo extends AbstractControl>(grupos: Grupo[], maximo: number) => listaEntre(grupos, 1, maximo);
const coordenada = (valor: unknown, limite: number) =>
  new FormControl<number | null>(numeroDe(valor), [Validators.required, Validators.min(-limite), Validators.max(limite)]);

export function formularioHero(contenido: Contenido) {
  return new FormGroup({
    titulo: tituloRequerido(contenido),
    subtitulo: texto(contenido['subtitulo'], LIMITES_BLOQUE.subtitulo),
    imagen: grupoImagen(contenido['imagen']),
    accion: grupoAccion(contenido['accion']),
    animacion: animacion(contenido),
  });
}

export function formularioTexto(contenido: Contenido) {
  return new FormGroup({
    titulo: tituloOpcional(contenido),
    cuerpo: textoRequerido(contenido['cuerpo'], LIMITES_BLOQUE.cuerpo, validadorSinHtml),
    animacion: animacion(contenido),
  });
}

export function formularioGaleria(contenido: Contenido) {
  return new FormGroup({
    titulo: tituloOpcional(contenido),
    imagenes: listaRequerida(listaDe(contenido['imagenes']).map((imagen) => grupoImagenGaleria(imagen)), LIMITES_BLOQUE.imagenesGaleria),
    disposicion: disposicion(contenido),
    animacion: animacion(contenido),
  }, { validators: validadorGaleriaLateral });
}

export function formularioServicios(contenido: Contenido) {
  return new FormGroup({
    titulo: tituloOpcional(contenido),
    items: listaRequerida(listaDe(contenido['items']).map((servicio) => grupoServicio(servicio)), LIMITES_BLOQUE.itemsMaximos),
    animacion: animacion(contenido),
  });
}

export function formularioTestimonios(contenido: Contenido) {
  return new FormGroup({
    titulo: tituloOpcional(contenido),
    items: listaRequerida(listaDe(contenido['items']).map((testimonio) => grupoTestimonio(testimonio)), LIMITES_BLOQUE.itemsMaximos),
    animacion: animacion(contenido),
  });
}

export function formularioMapa(contenido: Contenido) {
  return new FormGroup({
    titulo: tituloOpcional(contenido),
    direccion: textoRequerido(contenido['direccion'], LIMITES_BLOQUE.direccion),
    latitud: coordenada(contenido['latitud'], LIMITES_BLOQUE.latitud),
    longitud: coordenada(contenido['longitud'], LIMITES_BLOQUE.longitud),
    zoom: new FormControl<number | null>(numeroDe(contenido['zoom']), [
      Validators.required,
      Validators.min(LIMITES_BLOQUE.zoomMinimo),
      Validators.max(LIMITES_BLOQUE.zoomMaximo),
      validadorEntero,
    ]),
    animacion: animacion(contenido),
  });
}

export function formularioLlamadaAccion(contenido: Contenido) {
  return new FormGroup({
    titulo: tituloRequerido(contenido),
    texto: texto(contenido['texto'], LIMITES_BLOQUE.textoLlamada),
    accion: grupoAccion(contenido['accion'], true),
    animacion: animacion(contenido),
  });
}

export function formularioCinta(contenido: Contenido) {
  return new FormGroup({
    frases: listaEntre(listaDe(contenido['frases']).map((frase) => controlFrase(frase)), LIMITES_BLOQUE.frasesMinimas, LIMITES_BLOQUE.frasesMaximas),
  });
}

export function formularioSecuencia(contenido: Contenido) {
  return new FormGroup({
    antetitulo: texto(contenido['antetitulo'], LIMITES_BLOQUE.antetitulo),
    titulo: tituloRequerido(contenido),
    base: grupoImagen(contenido['base'], true),
    capas: listaEntre(listaDe(contenido['capas']).map((capa) => grupoCapa(capa)), LIMITES_BLOQUE.capasMinimas, LIMITES_BLOQUE.capasMaximas),
  });
}

export type FormularioHero = ReturnType<typeof formularioHero>;
export type FormularioTexto = ReturnType<typeof formularioTexto>;
export type FormularioGaleria = ReturnType<typeof formularioGaleria>;
export type FormularioServicios = ReturnType<typeof formularioServicios>;
export type FormularioTestimonios = ReturnType<typeof formularioTestimonios>;
export type FormularioMapa = ReturnType<typeof formularioMapa>;
export type FormularioLlamadaAccion = ReturnType<typeof formularioLlamadaAccion>;
export type FormularioCinta = ReturnType<typeof formularioCinta>;
export type FormularioSecuencia = ReturnType<typeof formularioSecuencia>;

const FORMULARIOS: Readonly<Record<TipoEstatico, (contenido: Contenido) => FormGroup>> = {
  hero: formularioHero,
  texto: formularioTexto,
  galeria: formularioGaleria,
  servicios: formularioServicios,
  testimonios: formularioTestimonios,
  mapa: formularioMapa,
  llamada_accion: formularioLlamadaAccion,
  secuencia: formularioSecuencia,
  cinta: formularioCinta,
};

export function crearFormularioBloque(tipo: TipoEstatico, contenido: Contenido): FormGroup {
  return FORMULARIOS[tipo](contenido);
}

/**
 * El contenido del bloque desde su formulario: textos recortados, sin opcionales vacíos y sin imágenes sin archivo,
 * como lo espera el esquema del 84 (`additionalProperties: false`, sin cadenas vacías en opcionales).
 * Sin `animacion: ninguna` ni `disposicion: rejilla`, que equivalen a no tenerlos.
 */
export function contenidoDeFormulario(grupo: FormGroup): Contenido {
  return limpiarObjeto(grupo.getRawValue() as Contenido);
}

/** Para «Subir» y «Bajar» en las listas internas. */
export function moverEnLista(lista: FormArray, desde: number, hasta: number): void {
  if (hasta < 0 || hasta >= lista.length || desde === hasta) return;
  const control = lista.at(desde);
  lista.removeAt(desde, { emitEvent: false });
  lista.insert(hasta, control);
}

function limpiarObjeto(objeto: Contenido): Contenido {
  const limpio: Contenido = {};
  for (const [clave, valor] of Object.entries(objeto)) {
    if (VALORES_QUE_NO_SE_GUARDAN[clave] === valor) continue;
    const valorLimpio = limpiarValor(valor);
    if (valorLimpio !== undefined) limpio[clave] = valorLimpio;
  }
  return limpio;
}

function limpiarValor(valor: unknown): unknown {
  if (typeof valor === 'string') return valor.trim() || undefined;
  if (valor === null || valor === undefined) return undefined;
  if (Array.isArray(valor)) return valor.map(limpiarValor);
  if (typeof valor !== 'object') return valor;
  const objeto = valor as Contenido;
  if ('archivo_id' in objeto && !objeto['archivo_id']) return undefined;
  const limpio = limpiarObjeto(objeto);
  return Object.keys(limpio).length > 0 ? limpio : undefined;
}
