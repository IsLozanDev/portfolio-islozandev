import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import { map, type Observable } from 'rxjs';
import type { CargaCambiarMarco, PaginaEnlazable } from '../models/marco';
import {
  aDisponibilidad,
  aDominioSitio,
  aMarcaCambiada,
  aProductoConSitio,
  aSitio,
  type CargaCambiarMarca,
  type CargaCrearSitio,
  type Disponibilidad,
  type DisponibilidadRespuesta,
  type DominioRespuesta,
  type DominioSitio,
  type MarcaCambiada,
  type MarcaCambiadaRespuesta,
  type ProductoConSitio,
  type ProductoConSitioRespuesta,
  type Sitio,
  type SitioRespuesta,
} from '../models/sitio';
import { conErroresCms, solicitar } from '../utils/solicitar';

export const RUTA_CMS = '/cms';

/** Las rutas de /v1/cms de los specs 83 y 84d. Los errores salen como `ErrorCms`. */
@Injectable({ providedIn: 'root' })
export class SitiosCliente {
  private readonly http = inject(HttpClient);
  private readonly urlCms = inject(CONFIG_AUTH).apiUrl + RUTA_CMS;
  private readonly urlSitios = `${this.urlCms}/sitios`;

  listar(): Promise<Sitio[]> {
    return solicitar(this.http.get<SitioRespuesta[]>(this.urlSitios).pipe(map((sitios) => sitios.map(aSitio))));
  }

  obtener(sitioId: string): Promise<Sitio> {
    return solicitar(this.http.get<SitioRespuesta>(this.urlDe(sitioId)).pipe(map(aSitio)));
  }

  /** Sin convertir a promesa: desuscribirse aborta la consulta (espera de 400 ms del panel de crear). */
  observarDisponibilidad(subdominio: string): Observable<Disponibilidad> {
    const parametros = new HttpParams().set('subdominio', subdominio);
    return conErroresCms(this.http.get<DisponibilidadRespuesta>(`${this.urlSitios}/disponibilidad`, { params: parametros })).pipe(
      map(aDisponibilidad),
    );
  }

  /** Con suscripción vigente y dominio base, todavía sin sitio. */
  productosConSitio(): Promise<ProductoConSitio[]> {
    return solicitar(
      this.http.get<ProductoConSitioRespuesta[]>(`${this.urlCms}/productos-con-sitio`).pipe(map((productos) => productos.map(aProductoConSitio))),
    );
  }

  crear(carga: CargaCrearSitio): Promise<Sitio> {
    return solicitar(this.http.post<SitioRespuesta>(this.urlSitios, carga).pipe(map(aSitio)));
  }

  cambiarMarca(sitioId: string, carga: CargaCambiarMarca): Promise<MarcaCambiada> {
    return solicitar(this.http.put<MarcaCambiadaRespuesta>(`${this.urlDe(sitioId)}/marca`, carga).pipe(map(aMarcaCambiada)));
  }

  /** Reemplaza la cabecera y el pie completos (84d). */
  guardarMarco(sitioId: string, carga: CargaCambiarMarco): Promise<Sitio> {
    return solicitar(this.http.put<SitioRespuesta>(`${this.urlDe(sitioId)}/marco`, carga).pipe(map(aSitio)));
  }

  paginasEnlazables(sitioId: string): Promise<PaginaEnlazable[]> {
    return solicitar(this.http.get<PaginaEnlazable[]>(`${this.urlDe(sitioId)}/paginas-enlazables`));
  }

  registrarDominio(sitioId: string, host: string): Promise<DominioSitio> {
    return this.pedirDominio(this.http.post<DominioRespuesta>(`${this.urlDe(sitioId)}/dominios`, { host }));
  }

  verificarDominio(sitioId: string, dominioId: string): Promise<DominioSitio> {
    return this.pedirDominio(this.http.post<DominioRespuesta>(`${this.urlDominioDe(sitioId, dominioId)}/verificar`, null));
  }

  retirarDominio(sitioId: string, dominioId: string): Promise<DominioSitio> {
    return this.pedirDominio(this.http.post<DominioRespuesta>(`${this.urlDominioDe(sitioId, dominioId)}/retirar`, null));
  }

  private pedirDominio(peticion: Observable<DominioRespuesta>): Promise<DominioSitio> {
    return solicitar(peticion.pipe(map(aDominioSitio)));
  }

  private urlDe(sitioId: string): string {
    return `${this.urlSitios}/${encodeURIComponent(sitioId)}`;
  }

  private urlDominioDe(sitioId: string, dominioId: string): string {
    return `${this.urlDe(sitioId)}/dominios/${encodeURIComponent(dominioId)}`;
  }
}
