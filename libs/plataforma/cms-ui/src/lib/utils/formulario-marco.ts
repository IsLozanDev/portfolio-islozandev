import { FormArray, FormControl, FormGroup, Validators, type AbstractControl, type ValidationErrors, type ValidatorFn } from '@angular/forms';
import { ENLACES_LEGALES, REDES_SITIO, type EnlaceLegal, type EnlaceLegalSitio, type MarcoResuelto, type RedSitio } from '@vitrina/plataforma/cms-render';
import {
  estaPublicada,
  LIMITES_MARCO,
  type CargaCambiarMarco,
  type CargaEnlaceLegal,
  type CargaEnlaceNavegacion,
  type EnlaceLegalMarco,
  type MarcoSitio,
  type PaginaEnlazable,
} from '../models/marco';

export const ERRORES_MARCO = {
  whatsapp: 'whatsapp',
  red: 'red',
  https: 'https',
  servidor: 'servidor',
} as const;

/** En el selector de un enlace legal: sin enlace, el id de una página o una dirección externa. */
export const OPCION_SIN_ENLACE = '';
export const OPCION_OTRA_DIRECCION = 'url';
/** En el selector «Sección»: el enlace lleva a la página, sin ancla. */
export const TODA_LA_PAGINA = '';

const PROTOCOLO_SEGURO = 'https:';
const FORMATO_TELEFONO = /^[0-9 +()-]*$/;
const FORMATO_WHATSAPP = /^9\d{8}$/;
const ESPACIOS = /\s/g;
const DOMINIO_DE_RED: Readonly<Record<RedSitio, string>> = { facebook: 'facebook.com', instagram: 'instagram.com', tiktok: 'tiktok.com' };

export type GrupoFilaHorario = FormGroup<{ dias: FormControl<string>; horas: FormControl<string> }>;
export type GrupoEnlaceNavegacion = FormGroup<{ pagina_id: FormControl<string>; ancla: FormControl<string>; etiqueta: FormControl<string> }>;
export type GrupoEnlaceLegal = FormGroup<{ opcion: FormControl<string>; url: FormControl<string> }>;

/** Con los nombres de la API: el `campo` de un `MARCO_INVALIDO` señala el control con la misma ruta. */
export type GrupoMarco = FormGroup<{
  nombre: FormControl<string>;
  frase: FormControl<string>;
  contacto: FormGroup<{ direccion: FormControl<string>; telefono: FormControl<string>; whatsapp: FormControl<string>; correo: FormControl<string> }>;
  horario: FormArray<GrupoFilaHorario>;
  redes: FormGroup<Record<RedSitio, FormControl<string>>>;
  navegacion: FormArray<GrupoEnlaceNavegacion>;
  legales: FormGroup<Record<EnlaceLegal, GrupoEnlaceLegal>>;
  razon_social: FormControl<string>;
}>;

function texto(maximo: number, ...validadores: ValidatorFn[]): FormControl<string> {
  return new FormControl('', { nonNullable: true, validators: [Validators.maxLength(maximo), ...validadores] });
}

function esHttps(valor: string): boolean {
  return URL.canParse(valor) && new URL(valor).protocol === PROTOCOLO_SEGURO;
}

function validarWhatsapp(control: AbstractControl<string>): ValidationErrors | null {
  const celular = control.value.replace(ESPACIOS, '');
  return !celular || FORMATO_WHATSAPP.test(celular) ? null : { [ERRORES_MARCO.whatsapp]: true };
}

function validarRed(red: RedSitio): ValidatorFn {
  const dominio = DOMINIO_DE_RED[red];
  return (control: AbstractControl<string>) => {
    const valor = control.value.trim();
    if (!valor || (esHttps(valor) && esDelDominio(new URL(valor).hostname, dominio))) return null;
    return { [ERRORES_MARCO.red]: { dominio } };
  };
}

function esDelDominio(host: string, dominio: string): boolean {
  return host === dominio || host.endsWith(`.${dominio}`);
}

/** La URL solo se pide con «Otra dirección»: el selector vuelve a validarla al cambiar. */
function validarUrlLegal(control: AbstractControl<string>): ValidationErrors | null {
  if (control.parent?.get('opcion')?.value !== OPCION_OTRA_DIRECCION) return null;
  const valor = control.value.trim();
  if (!valor) return { required: true };
  return esHttps(valor) ? null : { [ERRORES_MARCO.https]: true };
}

/** El texto del enlace es obligatorio si se eligió una sección; la lista lo vuelve a validar al cambiarla. */
function validarEtiqueta(control: AbstractControl<string>): ValidationErrors | null {
  const ancla = control.parent?.get('ancla')?.value;
  return ancla && !control.value.trim() ? { required: true } : null;
}

export function grupoFilaHorario(): GrupoFilaHorario {
  return new FormGroup({
    dias: texto(LIMITES_MARCO.textoHorario, Validators.required),
    horas: texto(LIMITES_MARCO.textoHorario, Validators.required),
  });
}

export function grupoEnlaceNavegacion(): GrupoEnlaceNavegacion {
  return new FormGroup({
    pagina_id: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    ancla: new FormControl(TODA_LA_PAGINA, { nonNullable: true }),
    etiqueta: texto(LIMITES_MARCO.etiqueta, validarEtiqueta),
  });
}

function grupoEnlaceLegal(): GrupoEnlaceLegal {
  return new FormGroup({
    opcion: new FormControl(OPCION_SIN_ENLACE, { nonNullable: true }),
    url: texto(LIMITES_MARCO.urlLegal, validarUrlLegal),
  });
}

export function crearGrupoMarco(): GrupoMarco {
  return new FormGroup({
    nombre: texto(LIMITES_MARCO.nombre, Validators.required),
    frase: texto(LIMITES_MARCO.frase),
    contacto: new FormGroup({
      direccion: texto(LIMITES_MARCO.direccion),
      telefono: texto(LIMITES_MARCO.telefono, Validators.pattern(FORMATO_TELEFONO)),
      whatsapp: texto(LIMITES_MARCO.telefono, validarWhatsapp),
      correo: texto(LIMITES_MARCO.correo, Validators.email),
    }),
    horario: new FormArray<GrupoFilaHorario>([]),
    redes: new FormGroup({
      facebook: texto(LIMITES_MARCO.urlRed, validarRed('facebook')),
      instagram: texto(LIMITES_MARCO.urlRed, validarRed('instagram')),
      tiktok: texto(LIMITES_MARCO.urlRed, validarRed('tiktok')),
    }),
    navegacion: new FormArray<GrupoEnlaceNavegacion>([]),
    legales: new FormGroup({
      libro_reclamaciones: grupoEnlaceLegal(),
      privacidad: grupoEnlaceLegal(),
      terminos: grupoEnlaceLegal(),
    }),
    razon_social: texto(LIMITES_MARCO.razonSocial),
  });
}

function rellenar<Control extends AbstractControl>(lista: FormArray<Control>, cantidad: number, crear: () => Control): void {
  lista.clear({ emitEvent: false });
  for (let indice = 0; indice < cantidad; indice++) lista.push(crear(), { emitEvent: false });
}

function opcionLegal(enlace: EnlaceLegalMarco | undefined): { opcion: string; url: string } {
  if (enlace?.url) return { opcion: OPCION_OTRA_DIRECCION, url: enlace.url };
  return { opcion: enlace?.pagina_id ?? OPCION_SIN_ENLACE, url: '' };
}

/** Lo guardado del sitio; deja el formulario sin cambios pendientes. */
export function cargarMarco(grupo: GrupoMarco, marco: MarcoSitio): void {
  const horario = marco.horario ?? [];
  rellenar(grupo.controls.horario, horario.length, grupoFilaHorario);
  rellenar(grupo.controls.navegacion, marco.navegacion.length, grupoEnlaceNavegacion);
  grupo.reset({
    nombre: marco.nombre ?? '',
    frase: marco.frase ?? '',
    contacto: {
      direccion: marco.contacto?.direccion ?? '',
      telefono: marco.contacto?.telefono ?? '',
      whatsapp: marco.contacto?.whatsapp ?? '',
      correo: marco.contacto?.correo ?? '',
    },
    horario: horario.map((fila) => ({ ...fila })),
    redes: Object.fromEntries(REDES_SITIO.map((red) => [red, marco.redes?.[red] ?? ''])) as Record<RedSitio, string>,
    navegacion: marco.navegacion.map((enlace) => ({ pagina_id: enlace.pagina_id, ancla: enlace.ancla ?? TODA_LA_PAGINA, etiqueta: enlace.etiqueta })),
    legales: Object.fromEntries(ENLACES_LEGALES.map((tipo) => [tipo, opcionLegal(marco.legales[tipo])])) as Record<EnlaceLegal, { opcion: string; url: string }>,
    razon_social: marco.razon_social ?? '',
  });
}

function recortado(valor: string): string | undefined {
  return valor.trim() || undefined;
}

/** Sin las claves vacías; un grupo que queda sin claves no se envía. */
function sinVacios<T extends object>(objeto: T): T | undefined {
  const limpio = Object.fromEntries(Object.entries(objeto).filter(([, valor]) => valor !== undefined));
  return Object.keys(limpio).length ? (limpio as T) : undefined;
}

function noVacia<T>(lista: T[]): T[] | undefined {
  return lista.length ? lista : undefined;
}

/** Sin sección, el texto que coincide con el título de la página no se guarda: así sigue al título si cambia. */
function etiquetaAGuardar(enlace: GrupoEnlaceNavegacion['value'], paginas: readonly PaginaEnlazable[]): string | undefined {
  const etiqueta = recortado(enlace.etiqueta ?? '');
  if (enlace.ancla) return etiqueta;
  const titulo = paginaPorId(paginas, enlace.pagina_id ?? '')?.titulo;
  return etiqueta === titulo ? undefined : etiqueta;
}

function cargaEnlaceNavegacion(enlace: GrupoEnlaceNavegacion['value'], paginas: readonly PaginaEnlazable[]): CargaEnlaceNavegacion {
  const ancla = enlace.ancla || undefined;
  const etiqueta = etiquetaAGuardar(enlace, paginas);
  return { pagina_id: enlace.pagina_id ?? '', ...(ancla ? { ancla } : {}), ...(etiqueta ? { etiqueta } : {}) };
}

function cargaLegal(opcion: string, url: string): CargaEnlaceLegal | undefined {
  if (opcion === OPCION_SIN_ENLACE) return undefined;
  return opcion === OPCION_OTRA_DIRECCION ? { url: url.trim() } : { pagina_id: opcion };
}

/** Cuerpo del `PUT` con la versión del sitio que se leyó. */
export function aCargaMarco(grupo: GrupoMarco, paginas: readonly PaginaEnlazable[], version: number): CargaCambiarMarco {
  const valor = grupo.getRawValue();
  const carga: CargaCambiarMarco = {
    nombre: valor.nombre.trim(),
    frase: recortado(valor.frase),
    contacto: sinVacios({
      direccion: recortado(valor.contacto.direccion),
      telefono: recortado(valor.contacto.telefono),
      whatsapp: recortado(valor.contacto.whatsapp.replace(ESPACIOS, '')),
      correo: recortado(valor.contacto.correo),
    }),
    horario: noVacia(valor.horario.map((fila) => ({ dias: fila.dias.trim(), horas: fila.horas.trim() }))),
    redes: sinVacios(Object.fromEntries(REDES_SITIO.map((red) => [red, recortado(valor.redes[red])]))),
    navegacion: noVacia(valor.navegacion.map((enlace) => cargaEnlaceNavegacion(enlace, paginas))),
    legales: sinVacios(Object.fromEntries(ENLACES_LEGALES.map((tipo) => [tipo, cargaLegal(valor.legales[tipo].opcion, valor.legales[tipo].url)]))),
    razon_social: recortado(valor.razon_social),
    version,
  };
  return sinVacios(carga) as CargaCambiarMarco;
}

function paginaPorId(paginas: readonly PaginaEnlazable[], paginaId: string): PaginaEnlazable | undefined {
  return paginas.find((pagina) => pagina.id === paginaId);
}

function rutaDe(pagina: PaginaEnlazable): string {
  return `/${pagina.slug}`;
}

function legalDePrevia(opcion: string, url: string, paginas: readonly PaginaEnlazable[]): EnlaceLegalSitio | undefined {
  if (opcion === OPCION_SIN_ENLACE) return undefined;
  if (opcion === OPCION_OTRA_DIRECCION) return { href: url, publicada: true };
  const pagina = paginaPorId(paginas, opcion);
  return pagina ? { href: rutaDe(pagina), publicada: estaPublicada(pagina) } : undefined;
}

/**
 * El marco que se está editando, para la vista previa: aproximado, porque las anclas son las del contenido actual
 * y no las publicadas. Los enlaces de la vista previa no navegan.
 */
export function marcoDePrevia(grupo: GrupoMarco, paginas: readonly PaginaEnlazable[]): MarcoResuelto {
  const carga = aCargaMarco(grupo, paginas, 0);
  const valor = grupo.getRawValue();
  return {
    ...carga,
    navegacion: (carga.navegacion ?? []).flatMap((enlace) => {
      const pagina = paginaPorId(paginas, enlace.pagina_id);
      if (!pagina) return [];
      const ruta = rutaDe(pagina);
      const href = enlace.ancla ? `${ruta}#${enlace.ancla}` : ruta;
      return [{ etiqueta: enlace.etiqueta ?? pagina.titulo, ruta, href, ancla: enlace.ancla ?? null, publicada: estaPublicada(pagina) }];
    }),
    legales: sinVacios(
      Object.fromEntries(ENLACES_LEGALES.map((tipo) => [tipo, legalDePrevia(valor.legales[tipo].opcion, valor.legales[tipo].url, paginas)])),
    ) ?? {},
  };
}

/** `navegacion/0/ancla` o `legales/privacidad/pagina_id` → su control; un enlace legal se elige con `opcion`. */
export function controlDeCampo(grupo: GrupoMarco, campo: string): AbstractControl | null {
  const ruta = campo.split('/');
  if (ruta[0] === 'legales' && ruta.at(-1) === 'pagina_id') ruta[ruta.length - 1] = 'opcion';
  return grupo.get(ruta);
}
