import { ApiProperty } from '@nestjs/swagger';
import type { SitioResuelto } from '../application/resolver-sitio-por-host.js';

export class MarcaPublicaDto {
  @ApiProperty({ example: '#c0392b' })
  color_primario!: string;

  @ApiProperty({ example: '#2c3e50' })
  color_secundario!: string;

  @ApiProperty({ example: 'Inter' })
  tipografia!: string;

  @ApiProperty({ type: String, nullable: true, description: 'URL firmada de 300 s; null sin logo disponible' })
  logo_url!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'URL firmada de 300 s; null sin favicon disponible' })
  favicon_url!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Cuándo vence la primera de las dos URL' })
  urls_expiran_en!: string | null;
}

/** Sin `tenant_id`: el visitante no lo necesita. */
export class SitioPublicoDto {
  @ApiProperty({ format: 'uuid' })
  sitio_id!: string;

  @ApiProperty({ example: 'REST' })
  producto_codigo!: string;

  @ApiProperty({ example: 'donlucho.sazonpos.pe' })
  host!: string;

  @ApiProperty({ example: 'es-PE' })
  idioma!: string;

  @ApiProperty({ type: MarcaPublicaDto })
  marca!: MarcaPublicaDto;
}

export class ErrorCmsDto {
  @ApiProperty({ example: 'SITIO_NO_ENCONTRADO' })
  codigo!: string;

  @ApiProperty({ example: 'No existe ese sitio', required: false })
  mensaje?: string;
}

export function sitioPublicoDto(sitio: SitioResuelto): SitioPublicoDto {
  return {
    sitio_id: sitio.sitioId,
    producto_codigo: sitio.productoCodigo,
    host: sitio.host,
    idioma: sitio.idioma,
    marca: {
      color_primario: sitio.marca.colorPrimario,
      color_secundario: sitio.marca.colorSecundario,
      tipografia: sitio.marca.tipografia,
      logo_url: sitio.marca.logoUrl,
      favicon_url: sitio.marca.faviconUrl,
      urls_expiran_en: sitio.marca.urlsExpiranEn?.toISOString() ?? null,
    },
  };
}
