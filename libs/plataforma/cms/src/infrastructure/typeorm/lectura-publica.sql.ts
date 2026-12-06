import type { DataSource } from 'typeorm';
import type { DominioPorVerificar, LecturaPublica, SitioPublico } from '../../application/ports/lectura-publica.js';

interface FilaSitioPublico {
  tenant_id: string;
  sitio_id: string;
  producto_codigo: string;
  host: string;
  idioma: string;
  color_primario: string;
  color_secundario: string;
  tipografia: string;
  logo_archivo_id: string | null;
  favicon_archivo_id: string | null;
}

/**
 * SQL crudo (regla 11): el ORM no llama funciones `SECURITY DEFINER` de conjunto. Las tres leen entre tenants con dueño
 * `org_lector` y devuelven lo mínimo (db/02m_cms.sql). No necesitan tenant ni transacción: las usan el worker y la
 * ruta pública.
 */
export class LecturaPublicaSql implements LecturaPublica {
  constructor(private readonly dataSource: Pick<DataSource, 'query'>) {}

  async sitioPorHost(host: string): Promise<SitioPublico | null> {
    const [fila] = await this.consultar<FilaSitioPublico>('SELECT * FROM cms.sitio_por_host($1)', [host]);
    return fila ? sitioPublicoDesdeFila(fila) : null;
  }

  async dominiosPorVerificar(): Promise<DominioPorVerificar[]> {
    const filas = await this.consultar<{ id: string; tenant_id: string }>('SELECT id, tenant_id FROM cms.dominios_por_verificar()');
    return filas.map((fila) => ({ dominioId: fila.id, tenantId: fila.tenant_id }));
  }

  async subdominioOcupado(subdominio: string): Promise<boolean> {
    const [fila] = await this.consultar<{ ocupado: boolean }>('SELECT cms.subdominio_ocupado($1) AS ocupado', [subdominio]);
    return fila.ocupado;
  }

  private consultar<T>(sql: string, parametros: unknown[] = []): Promise<T[]> {
    return this.dataSource.query(sql, parametros);
  }
}

function sitioPublicoDesdeFila(fila: FilaSitioPublico): SitioPublico {
  return {
    tenantId: fila.tenant_id,
    sitioId: fila.sitio_id,
    productoCodigo: fila.producto_codigo,
    host: fila.host,
    idioma: fila.idioma,
    colorPrimario: fila.color_primario,
    colorSecundario: fila.color_secundario,
    tipografia: fila.tipografia,
    logoArchivoId: fila.logo_archivo_id,
    faviconArchivoId: fila.favicon_archivo_id,
  };
}
