import { ApiProperty } from '@nestjs/swagger';
import type { PaginaEnlazable } from '../application/consultar-paginas-enlazables.js';
import type { EnlaceLegalResuelto, MarcoResuelto } from '../application/resolver-marco.js';
import {
  CORREO_MAXIMO,
  DIRECCION_MAXIMA,
  ETIQUETA_ENLACE_MAXIMA,
  FILAS_HORARIO_MAXIMAS,
  FRASE_MAXIMA,
  NAVEGACION_MAXIMA,
  NOMBRE_SITIO_MAXIMO,
  RAZON_SOCIAL_MAXIMA,
  TELEFONO_MAXIMO,
  TEXTO_HORARIO_MAXIMO,
  URL_LEGAL_MAXIMA,
  URL_RED_MAXIMA,
} from '../domain/marco.js';
import { ESTADOS_PAGINA, type EstadoPagina } from '../domain/pagina.js';

export class ContactoSitioDto {
  @ApiProperty({ required: false, maxLength: DIRECCION_MAXIMA, example: 'Av. La Mar 1234, Miraflores' })
  direccion?: string;

  @ApiProperty({ required: false, maxLength: TELEFONO_MAXIMO, example: '01 555 0134', description: 'Dígitos, espacios, +, paréntesis y guion' })
  telefono?: string;

  @ApiProperty({ required: false, example: '955501340', description: 'Celular peruano de 9 dígitos que empieza en 9; se guarda sin espacios' })
  whatsapp?: string;

  @ApiProperty({ required: false, maxLength: CORREO_MAXIMO, example: 'hola@donlucho.pe' })
  correo?: string;
}

export class FilaHorarioDto {
  @ApiProperty({ maxLength: TEXTO_HORARIO_MAXIMO, example: 'Lunes a jueves' })
  dias!: string;

  @ApiProperty({ maxLength: TEXTO_HORARIO_MAXIMO, example: '12:00 a 23:00' })
  horas!: string;
}

export class RedesSitioDto {
  @ApiProperty({ required: false, maxLength: URL_RED_MAXIMA, example: 'https://facebook.com/donlucho' })
  facebook?: string;

  @ApiProperty({ required: false, maxLength: URL_RED_MAXIMA, example: 'https://instagram.com/donlucho' })
  instagram?: string;

  @ApiProperty({ required: false, maxLength: URL_RED_MAXIMA, example: 'https://www.tiktok.com/@donlucho' })
  tiktok?: string;
}

export class EnlaceNavegacionDto {
  @ApiProperty({ format: 'uuid', description: 'Una página del mismo sitio; puede estar en borrador' })
  pagina_id!: string;

  @ApiProperty({ required: false, example: 'carta', description: 'Un ancla del contenido actual de la página' })
  ancla?: string;

  @ApiProperty({ required: false, maxLength: ETIQUETA_ENLACE_MAXIMA, example: 'Carta', description: 'Obligatoria con ancla; sin ella, el título de la página' })
  etiqueta?: string;
}

export class EnlaceLegalDto {
  @ApiProperty({ required: false, format: 'uuid', description: 'Una página del sitio, o bien `url`' })
  pagina_id?: string;

  @ApiProperty({ required: false, maxLength: URL_LEGAL_MAXIMA, example: 'https://reclamos.donlucho.pe', description: 'https://, o bien `pagina_id`' })
  url?: string;
}

export class LegalesSitioDto {
  @ApiProperty({ type: EnlaceLegalDto, required: false })
  libro_reclamaciones?: EnlaceLegalDto;

  @ApiProperty({ type: EnlaceLegalDto, required: false })
  privacidad?: EnlaceLegalDto;

  @ApiProperty({ type: EnlaceLegalDto, required: false })
  terminos?: EnlaceLegalDto;
}

/** El cuerpo de `PUT /sitios/{id}/marco`: el marco completo y la versión. Sin HTML: todo se muestra como texto. */
export class CambiarMarcoDto {
  @ApiProperty({ minLength: 1, maxLength: NOMBRE_SITIO_MAXIMO, example: 'Pollería Don Lucho', description: 'Único obligatorio' })
  nombre!: string;

  @ApiProperty({ required: false, maxLength: FRASE_MAXIMA })
  frase?: string;

  @ApiProperty({ type: ContactoSitioDto, required: false })
  contacto?: ContactoSitioDto;

  @ApiProperty({ type: [FilaHorarioDto], required: false, maxItems: FILAS_HORARIO_MAXIMAS })
  horario?: FilaHorarioDto[];

  @ApiProperty({ type: RedesSitioDto, required: false })
  redes?: RedesSitioDto;

  @ApiProperty({ type: [EnlaceNavegacionDto], required: false, maxItems: NAVEGACION_MAXIMA, description: 'En el orden de la cabecera; sin repetir página y ancla' })
  navegacion?: EnlaceNavegacionDto[];

  @ApiProperty({ type: LegalesSitioDto, required: false })
  legales?: LegalesSitioDto;

  @ApiProperty({ required: false, maxLength: RAZON_SOCIAL_MAXIMA, example: 'Inversiones Don Lucho S.A.C. · RUC 20512345678' })
  razon_social?: string;

  @ApiProperty({ description: 'La versión del sitio que se leyó' })
  version!: number;
}

export class EnlaceNavegacionResueltoDto {
  @ApiProperty({ format: 'uuid' })
  pagina_id!: string;

  @ApiProperty({ type: String, nullable: true, example: 'carta' })
  ancla!: string | null;

  @ApiProperty({ example: 'Carta', description: 'La elegida o, sin ella, el título de la página' })
  etiqueta!: string;

  @ApiProperty({ example: '/', description: 'La portada en /; las demás en /<slug>' })
  ruta!: string;

  @ApiProperty({ example: '/#carta', description: 'ruta o ruta#ancla' })
  href!: string;

  @ApiProperty({ description: 'Falso si la página no está publicada o su versión publicada no tiene el ancla: no se muestra' })
  publicada!: boolean;
}

export class EnlaceLegalResueltoDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  pagina_id!: string | null;

  @ApiProperty({ type: String, nullable: true })
  url!: string | null;

  @ApiProperty({ example: '/libro-de-reclamaciones' })
  href!: string;

  @ApiProperty({ description: 'Una dirección externa siempre; una página, solo publicada' })
  publicada!: boolean;
}

export class LegalesResueltosDto {
  @ApiProperty({ type: EnlaceLegalResueltoDto, required: false })
  libro_reclamaciones?: EnlaceLegalResueltoDto;

  @ApiProperty({ type: EnlaceLegalResueltoDto, required: false })
  privacidad?: EnlaceLegalResueltoDto;

  @ApiProperty({ type: EnlaceLegalResueltoDto, required: false })
  terminos?: EnlaceLegalResueltoDto;
}

/** El marco con sus enlaces resueltos. Un sitio sin configurar trae solo `navegacion: []` y `legales: {}`. */
export class MarcoDto {
  @ApiProperty({ required: false, example: 'Pollería Don Lucho' })
  nombre?: string;

  @ApiProperty({ required: false })
  frase?: string;

  @ApiProperty({ type: ContactoSitioDto, required: false })
  contacto?: ContactoSitioDto;

  @ApiProperty({ type: [FilaHorarioDto], required: false })
  horario?: FilaHorarioDto[];

  @ApiProperty({ type: RedesSitioDto, required: false })
  redes?: RedesSitioDto;

  @ApiProperty({ type: [EnlaceNavegacionResueltoDto] })
  navegacion!: EnlaceNavegacionResueltoDto[];

  @ApiProperty({ type: LegalesResueltosDto })
  legales!: LegalesResueltosDto;

  @ApiProperty({ required: false })
  razon_social?: string;
}

export class AnclaEnlazableDto {
  @ApiProperty({ example: 'carta' })
  ancla!: string;

  @ApiProperty({ example: 'texto' })
  tipo!: string;

  @ApiProperty({ type: String, nullable: true, example: 'Nuestra carta', description: 'El título del bloque si lo tiene' })
  titulo!: string | null;
}

export class PaginaEnlazableDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Inicio', description: 'El de la versión de mayor número' })
  titulo!: string;

  @ApiProperty({ example: 'inicio' })
  slug!: string;

  @ApiProperty({ enum: ESTADOS_PAGINA })
  estado!: EstadoPagina;

  @ApiProperty({ type: [AnclaEnlazableDto], description: 'Del contenido actual: el borrador si lo hay' })
  anclas!: AnclaEnlazableDto[];
}

export function marcoDto(marco: MarcoResuelto): MarcoDto {
  const { navegacion, legales, ...datos } = marco;
  return {
    ...structuredClone(datos),
    navegacion: navegacion.map((enlace): EnlaceNavegacionResueltoDto => ({ ...enlace })),
    legales: Object.fromEntries(Object.entries(legales).map(([tipo, enlace]): [string, EnlaceLegalResuelto] => [tipo, { ...enlace }])),
  };
}

export function paginaEnlazableDto(pagina: PaginaEnlazable): PaginaEnlazableDto {
  return { ...pagina, anclas: pagina.anclas.map((ancla): AnclaEnlazableDto => ({ ...ancla })) };
}
