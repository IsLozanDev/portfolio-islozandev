import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import { map, type Observable } from 'rxjs';
import {
  aPaginaDetalle,
  aPaginaResumen,
  aSitioDePaginas,
  type CargaCrearPagina,
  type CargaGuardarBorrador,
  type DetallePaginaRespuesta,
  type PaginaDetalle,
  type PaginaResumen,
  type ResumenPaginaRespuesta,
  type SitioDePaginas,
  type SitioDePaginasRespuesta,
  type TipoBloque,
} from '../models/pagina';
import { solicitar } from '../utils/solicitar';
import { RUTA_CMS } from './sitios.cliente';

/** Las rutas de páginas, tipos de bloque y sitios de páginas del spec 84. Los errores salen como `ErrorCms`. */
@Injectable({ providedIn: 'root' })
export class PaginasCliente {
  private readonly http = inject(HttpClient);
  private readonly urlCms = inject(CONFIG_AUTH).apiUrl + RUTA_CMS;

  /** Sitios activos con su marca, con `plat.pagina.consultar` (sin `plat.sitio.consultar`). */
  listarSitios(): Promise<SitioDePaginas[]> {
    return solicitar(
      this.http.get<SitioDePaginasRespuesta[]>(`${this.urlCms}/sitios-de-paginas`).pipe(map((sitios) => sitios.map(aSitioDePaginas))),
    );
  }

  tiposBloque(): Promise<TipoBloque[]> {
    return solicitar(this.http.get<TipoBloque[]>(`${this.urlCms}/tipos-bloque`));
  }

  /** Completa, hasta 200: la portada primero y después por slug. */
  listar(sitioId: string): Promise<PaginaResumen[]> {
    return solicitar(
      this.http.get<ResumenPaginaRespuesta[]>(this.urlPaginasDe(sitioId)).pipe(map((paginas) => paginas.map(aPaginaResumen))),
    );
  }

  crear(sitioId: string, carga: CargaCrearPagina): Promise<PaginaDetalle> {
    return this.pedirDetalle(this.http.post<DetallePaginaRespuesta>(this.urlPaginasDe(sitioId), carga));
  }

  obtener(paginaId: string): Promise<PaginaDetalle> {
    return this.pedirDetalle(this.http.get<DetallePaginaRespuesta>(this.urlDe(paginaId)));
  }

  guardarBorrador(paginaId: string, carga: CargaGuardarBorrador): Promise<PaginaDetalle> {
    return this.pedirDetalle(this.http.put<DetallePaginaRespuesta>(`${this.urlDe(paginaId)}/borrador`, carga));
  }

  descartarBorrador(paginaId: string): Promise<PaginaDetalle> {
    return this.pedirDetalle(this.http.delete<DetallePaginaRespuesta>(`${this.urlDe(paginaId)}/borrador`));
  }

  publicar(paginaId: string, version: number): Promise<PaginaDetalle> {
    return this.pedirDetalle(this.http.post<DetallePaginaRespuesta>(`${this.urlDe(paginaId)}/publicar`, { version }));
  }

  despublicar(paginaId: string, version: number): Promise<PaginaDetalle> {
    return this.pedirDetalle(this.http.post<DetallePaginaRespuesta>(`${this.urlDe(paginaId)}/despublicar`, { version }));
  }

  marcarPortada(paginaId: string, version: number): Promise<PaginaDetalle> {
    return this.pedirDetalle(this.http.post<DetallePaginaRespuesta>(`${this.urlDe(paginaId)}/portada`, { version }));
  }

  eliminar(paginaId: string): Promise<void> {
    return solicitar(this.http.delete<void>(this.urlDe(paginaId)));
  }

  private pedirDetalle(peticion: Observable<DetallePaginaRespuesta>): Promise<PaginaDetalle> {
    return solicitar(peticion.pipe(map(aPaginaDetalle)));
  }

  private urlPaginasDe(sitioId: string): string {
    return `${this.urlCms}/sitios/${encodeURIComponent(sitioId)}/paginas`;
  }

  private urlDe(paginaId: string): string {
    return `${this.urlCms}/paginas/${encodeURIComponent(paginaId)}`;
  }
}
