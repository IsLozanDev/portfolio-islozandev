import { ApiProperty } from '@nestjs/swagger';
import { MOTIVOS_NO_DISPONIBLE, type Disponibilidad, type MotivoNoDisponible } from '../application/consultar-disponibilidad.js';
import type { ProductoConSitio } from '../application/productos-con-sitio.js';
import type { VistaDominio, VistaMarca, VistaSitio } from '../application/vista-sitio.js';
import { ESTADOS_DOMINIO, TIPOS_DOMINIO, type EstadoDominio, type TipoDominio } from '../domain/dominio.js';
import { TIPOGRAFIAS_SITIO, type AdvertenciaContraste } from '../domain/marca.js';
import { MarcoDto, marcoDto } from './marco.dto.js';

export class RegistroDnsDto {
  @ApiProperty({ enum: ['CNAME', 'TXT'] })
  tipo!: 'CNAME' | 'TXT';

  @ApiProperty({ example: 'www.polleriadonlucho.pe' })
  nombre!: string;

  @ApiProperty({ example: 'cname.sazonpos.pe' })
  valor!: string;
}

export class DominioDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'www.polleriadonlucho.pe' })
  host!: string;

  @ApiProperty({ enum: TIPOS_DOMINIO })
  tipo!: TipoDominio;

  @ApiProperty({ enum: ESTADOS_DOMINIO })
  estado!: EstadoDominio;

  @ApiProperty({ type: [RegistroDnsDto], description: 'Los que el cliente debe crear en su DNS; vacío en el subdominio' })
  registros_dns!: RegistroDnsDto[];

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Inicio del plazo de 72 h' })
  verificacion_desde!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  ultima_verificacion_en!: string | null;

  @ApiProperty({ type: String, nullable: true })
  ultimo_error!: string | null;

  @ApiProperty()
  version!: number;
}

export class MarcaDto {
  @ApiProperty({ example: '#047857' })
  color_primario!: string;

  @ApiProperty({ example: '#065f46' })
  color_secundario!: string;

  @ApiProperty({ enum: TIPOGRAFIAS_SITIO })
  tipografia!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  logo_archivo_id!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  favicon_archivo_id!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'URL firmada de 300 s' })
  logo_url!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'URL firmada de 300 s' })
  favicon_url!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  urls_expiran_en!: string | null;
}

export class SitioDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'REST' })
  producto_codigo!: string;

  @ApiProperty({ example: 'SazónPOS', description: 'De seg.producto; sin nombre registrado, el código' })
  producto_nombre!: string;

  @ApiProperty({ example: 'donlucho' })
  subdominio!: string;

  @ApiProperty({ example: 'es-PE' })
  idioma!: string;

  @ApiProperty()
  activo!: boolean;

  @ApiProperty({ description: 'Para el bloqueo optimista de la marca y del marco' })
  version!: number;

  @ApiProperty({ type: [DominioDto], description: 'Los vigentes: el subdominio primero' })
  dominios!: DominioDto[];

  @ApiProperty({ type: MarcaDto })
  marca!: MarcaDto;

  @ApiProperty({ type: MarcoDto, description: 'Cabecera y pie con los enlaces resueltos (84d)' })
  marco!: MarcoDto;
}

export class CrearSitioDto {
  @ApiProperty({ example: 'REST' })
  producto_codigo!: string;

  @ApiProperty({ example: 'donlucho', minLength: 3, maxLength: 40 })
  subdominio!: string;
}

export class CambiarMarcaDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  logo_archivo_id!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  favicon_archivo_id!: string | null;

  @ApiProperty({ example: '#c0392b', pattern: '^#[0-9a-fA-F]{6}$' })
  color_primario!: string;

  @ApiProperty({ example: '#2c3e50', pattern: '^#[0-9a-fA-F]{6}$' })
  color_secundario!: string;

  @ApiProperty({ enum: TIPOGRAFIAS_SITIO })
  tipografia!: string;

  @ApiProperty({ description: 'La versión del sitio que se leyó' })
  version!: number;
}

export class AdvertenciaDto {
  @ApiProperty({ example: 'CONTRASTE_INSUFICIENTE' })
  codigo!: string;

  @ApiProperty({ example: 'color_primario' })
  campo!: string;

  @ApiProperty({ example: '#f5a623' })
  color!: string;

  @ApiProperty({ example: 2.03, description: 'Contra blanco; el mínimo AA es 4,5' })
  contraste!: number;
}

export class MarcaCambiadaDto {
  @ApiProperty({ type: SitioDto })
  sitio!: SitioDto;

  @ApiProperty({ type: [AdvertenciaDto] })
  advertencias!: AdvertenciaDto[];
}

export class RegistrarDominioDto {
  @ApiProperty({ example: 'www.polleriadonlucho.pe', maxLength: 253 })
  host!: string;
}

export class DisponibilidadDto {
  @ApiProperty()
  disponible!: boolean;

  @ApiProperty({ enum: MOTIVOS_NO_DISPONIBLE, required: false })
  motivo?: MotivoNoDisponible;
}

export class ProductoConSitioDto {
  @ApiProperty({ example: 'REST' })
  producto_codigo!: string;

  @ApiProperty({ example: 'SazónPOS', description: 'De seg.producto; sin nombre registrado, el código' })
  producto_nombre!: string;

  @ApiProperty({ example: 'sazonpos.pe' })
  dominio_base!: string;
}

export function sitioDto(sitio: VistaSitio): SitioDto {
  return {
    id: sitio.id,
    producto_codigo: sitio.productoCodigo,
    producto_nombre: sitio.productoNombre,
    subdominio: sitio.subdominio,
    idioma: sitio.idioma,
    activo: sitio.activo,
    version: sitio.version,
    dominios: sitio.dominios.map(dominioDto),
    marca: marcaDto(sitio.marca),
    marco: marcoDto(sitio.marco),
  };
}

export function dominioDto(dominio: VistaDominio): DominioDto {
  return {
    id: dominio.id,
    host: dominio.host,
    tipo: dominio.tipo,
    estado: dominio.estado,
    registros_dns: dominio.registrosDns.map((registro) => ({ ...registro })),
    verificacion_desde: fechaIso(dominio.verificacionDesde),
    ultima_verificacion_en: fechaIso(dominio.ultimaVerificacionEn),
    ultimo_error: dominio.ultimoError,
    version: dominio.version,
  };
}

export function advertenciaDto(advertencia: AdvertenciaContraste): AdvertenciaDto {
  return { codigo: advertencia.codigo, campo: advertencia.campo, color: advertencia.color, contraste: advertencia.contraste };
}

export function disponibilidadDto(disponibilidad: Disponibilidad): DisponibilidadDto {
  return disponibilidad.motivo ? { disponible: disponibilidad.disponible, motivo: disponibilidad.motivo } : { disponible: disponibilidad.disponible };
}

export function productoConSitioDto(producto: ProductoConSitio): ProductoConSitioDto {
  return { producto_codigo: producto.productoCodigo, producto_nombre: producto.productoNombre, dominio_base: producto.dominioBase };
}

function marcaDto(marca: VistaMarca): MarcaDto {
  return {
    color_primario: marca.colorPrimario,
    color_secundario: marca.colorSecundario,
    tipografia: marca.tipografia,
    logo_archivo_id: marca.logoArchivoId,
    favicon_archivo_id: marca.faviconArchivoId,
    logo_url: marca.logoUrl,
    favicon_url: marca.faviconUrl,
    urls_expiran_en: fechaIso(marca.urlsExpiranEn),
  };
}

function fechaIso(fecha: Date | null): string | null {
  return fecha?.toISOString() ?? null;
}
