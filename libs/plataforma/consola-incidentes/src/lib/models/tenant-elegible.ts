/** Opción del autocompletado de tenants afectados: fila de `GET /v1/org/tenants` (spec 17a). */
export interface TenantElegible {
  id: string;
  codigo: string;
  nombre: string;
}
