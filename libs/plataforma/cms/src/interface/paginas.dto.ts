import { ApiProperty } from '@nestjs/swagger';
import type { ResumenTipoBloque } from '../application/listar-tipos-bloque.js';
import type { SitioDePaginas } from '../application/listar-sitios-de-paginas.js';
import type { DetallePagina, ResumenPagina, VistaVersionPagina } from '../application/vista-pagina.js';
import { PATRON_ANCLA } from '../domain/bloques/ancla.js';
import type { Bloque } from '../domain/bloques/bloque.js';
import { FONDOS_MARCA, FORMATO_COLOR_PROPIO, type FondoBloque } from '../domain/bloques/fondo.js';
import { TIPOGRAFIAS_SITIO } from '../domain/marca.js';
import { ESTADOS_PAGINA, type EstadoPagina } from '../domain/pagina.js';
import { MarcoDto, marcoDto } from './marco.dto.js';

export class TipoBloqueDto {
  @ApiProperty({ example: 'hero' })
  codigo!: string;

  @ApiProperty({ example: 'Portada con imagen' })
  nombre!: string;

  @ApiProperty({ description: 'Dinámico: solo guarda su configuración; los datos se leen al renderizar (85)' })
  dinamico!: boolean;

  @ApiProperty({ type: Object, description: 'JSON Schema del contenido; en los dinámicos cada propiedad lleva `title`' })
  esquema!: object;
}

export class MarcaSitioDePaginasDto {
  @ApiProperty({ example: '#047857' })
  color_primario!: string;

  @ApiProperty({ example: '#065f46' })
  color_secundario!: string;

  @ApiProperty({ enum: TIPOGRAFIAS_SITIO })
  tipografia!: string;

  @ApiProperty({ type: String, nullable: true, description: 'URL firmada de 300 s' })
  logo_url!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  urls_expiran_en!: string | null;
}

export class SitioDePaginasDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'PSI' })
  producto_codigo!: string;

  @ApiProperty({ example: 'PsicoAgenda' })
  producto_nombre!: string;

  @ApiProperty({ example: 'consultorio.psicoagenda.pe', description: 'El dominio propio activo; sin él, el subdominio' })
  host!: string;

  @ApiProperty({ type: MarcaSitioDePaginasDto })
  marca!: MarcaSitioDePaginasDto;

  @ApiProperty({ type: MarcoDto, description: 'Cabecera y pie para la vista previa del editor (84d)' })
  marco!: MarcoDto;
}

export class BloqueDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'texto', description: 'Un código de GET /tipos-bloque' })
  tipo!: string;

  @ApiProperty({ type: Object, example: { cuerpo: 'Atendemos de lunes a sábado.' } })
  contenido!: object;

  @ApiProperty({
    required: false,
    example: 'carta',
    maxLength: 40,
    pattern: PATRON_ANCLA.source,
    description: 'El `id` de la sección en el sitio; único en la página (84d)',
  })
  ancla?: string;

  @ApiProperty({
    required: false,
    oneOf: [
      { type: 'string', enum: [...FONDOS_MARCA] },
      { type: 'string', pattern: FORMATO_COLOR_PROPIO.source, description: 'Color propio; se guarda en minúsculas' },
    ],
    example: 'suave',
    description: 'Sin él, el del tipo: hero suave, cinta primario, llamada_accion secundario y el resto ninguno (84e)',
  })
  fondo?: FondoBloque;
}

export class ResumenPaginaDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'especialistas' })
  slug!: string;

  @ApiProperty({ example: 'Nuestros especialistas', description: 'El de la versión de mayor número' })
  titulo!: string;

  @ApiProperty({ enum: ESTADOS_PAGINA })
  estado!: EstadoPagina;

  @ApiProperty()
  es_portada!: boolean;

  @ApiProperty({ type: Number, nullable: true })
  version_publicada!: number | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  publicada_en!: string | null;

  @ApiProperty()
  tiene_borrador!: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  actualizado_en!: string;

  @ApiProperty({ description: 'Para el bloqueo optimista de toda escritura' })
  version!: number;
}

export class VersionPaginaDto {
  @ApiProperty()
  numero!: number;

  @ApiProperty()
  titulo!: string;

  @ApiProperty({ type: [BloqueDto] })
  bloques!: BloqueDto[];
}

export class ImagenPaginaDto {
  @ApiProperty({ format: 'uuid' })
  archivo_id!: string;

  @ApiProperty({ description: 'URL firmada de 300 s' })
  url!: string;
}

export class DetallePaginaDto extends ResumenPaginaDto {
  @ApiProperty({ type: VersionPaginaDto, nullable: true })
  borrador!: VersionPaginaDto | null;

  @ApiProperty({ type: VersionPaginaDto, nullable: true })
  publicada!: VersionPaginaDto | null;

  @ApiProperty({ type: [ImagenPaginaDto] })
  imagenes!: ImagenPaginaDto[];

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  urls_expiran_en!: string | null;
}

export class CrearPaginaDto {
  @ApiProperty({ example: 'Nuestros especialistas', minLength: 3, maxLength: 120 })
  titulo!: string;

  @ApiProperty({ example: 'especialistas', maxLength: 80, pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$' })
  slug!: string;
}

export class GuardarBorradorDto extends CrearPaginaDto {
  @ApiProperty({ type: [BloqueDto], maxItems: 30, description: 'En orden; 256 KB como máximo' })
  bloques!: BloqueDto[];

  @ApiProperty({ description: 'La versión de la página que se leyó' })
  version!: number;
}

export class VersionLeidaDto {
  @ApiProperty({ description: 'La versión de la página que se leyó' })
  version!: number;
}

export class ErrorBloqueDto {
  @ApiProperty({ example: 'BLOQUE_INVALIDO' })
  codigo!: string;

  @ApiProperty({ example: 'Bloque 2, contenido/titulo: es obligatorio' })
  mensaje!: string;

  @ApiProperty({ required: false, description: 'Desde 0; solo en BLOQUE_INVALIDO' })
  indice?: number;

  @ApiProperty({ required: false, example: 'contenido/titulo', description: 'Solo en BLOQUE_INVALIDO' })
  campo?: string;
}

export function tipoBloqueDto(tipo: ResumenTipoBloque): TipoBloqueDto {
  return { codigo: tipo.codigo, nombre: tipo.nombre, dinamico: tipo.dinamico, esquema: tipo.esquema };
}

export function sitioDePaginasDto(sitio: SitioDePaginas): SitioDePaginasDto {
  return {
    id: sitio.id,
    producto_codigo: sitio.productoCodigo,
    producto_nombre: sitio.productoNombre,
    host: sitio.host,
    marca: {
      color_primario: sitio.marca.colorPrimario,
      color_secundario: sitio.marca.colorSecundario,
      tipografia: sitio.marca.tipografia,
      logo_url: sitio.marca.logoUrl,
      urls_expiran_en: fechaIso(sitio.marca.urlsExpiranEn),
    },
    marco: marcoDto(sitio.marco),
  };
}

export function resumenPaginaDto(pagina: ResumenPagina): ResumenPaginaDto {
  return {
    id: pagina.id,
    slug: pagina.slug,
    titulo: pagina.titulo,
    estado: pagina.estado,
    es_portada: pagina.esPortada,
    version_publicada: pagina.versionPublicada,
    publicada_en: fechaIso(pagina.publicadaEn),
    tiene_borrador: pagina.tieneBorrador,
    actualizado_en: pagina.actualizadoEn.toISOString(),
    version: pagina.version,
  };
}

export function detallePaginaDto(pagina: DetallePagina): DetallePaginaDto {
  return {
    ...resumenPaginaDto(pagina),
    borrador: versionDto(pagina.borrador),
    publicada: versionDto(pagina.publicada),
    imagenes: pagina.imagenes.map(({ archivoId, url }) => ({ archivo_id: archivoId, url })),
    urls_expiran_en: fechaIso(pagina.urlsExpiranEn),
  };
}

function versionDto(version: VistaVersionPagina | null): VersionPaginaDto | null {
  return version ? { numero: version.numero, titulo: version.titulo, bloques: version.bloques.map(bloqueDto) } : null;
}

function bloqueDto(bloque: Bloque): BloqueDto {
  const { id, tipo, contenido, ancla, fondo } = bloque;
  return { id, tipo, contenido, ...(ancla === undefined ? {} : { ancla }), ...(fondo === undefined ? {} : { fondo }) };
}

function fechaIso(fecha: Date | null): string | null {
  return fecha?.toISOString() ?? null;
}
