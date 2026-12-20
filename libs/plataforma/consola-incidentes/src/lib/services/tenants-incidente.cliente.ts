import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import type { TenantElegible } from '../models/tenant-elegible';
import { solicitar } from '../utils/solicitar';

const RUTA_TENANTS = '/org/tenants';
/** Las opciones del autocompletado: una página corta, la búsqueda la hace el servidor. */
const TAMANO_OPCIONES_TENANT = 10;

/** `GET /v1/org/tenants` del operador (spec 17a): `q` busca en código o nombre. */
@Injectable({ providedIn: 'root' })
export class TenantsIncidenteCliente {
  private readonly http = inject(HttpClient);
  private readonly urlTenants = inject(CONFIG_AUTH).apiUrl + RUTA_TENANTS;

  async buscar(texto: string): Promise<TenantElegible[]> {
    const params = new HttpParams().set('q', texto).set('pagina', 1).set('tamano', TAMANO_OPCIONES_TENANT);
    const respuesta = await solicitar(this.http.get<{ items: TenantElegible[] }>(this.urlTenants, { params }));
    return respuesta.items.map(({ id, codigo, nombre }) => ({ id, codigo, nombre }));
  }
}
