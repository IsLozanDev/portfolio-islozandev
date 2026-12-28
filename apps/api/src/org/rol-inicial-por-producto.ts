import type { ProductoCodigo } from '@vitrina/plataforma/org';

/** Rol predefinido que el propietario recibe en el alta, además de PLAT_PROPIETARIO. Sin entrada, no recibe otro. */
const ROL_INICIAL_POR_PRODUCTO: Partial<Record<ProductoCodigo, string>> = {
  REST: 'REST_ADMIN_LOCAL',
};

export function rolesInicialesDe(producto: ProductoCodigo): string[] {
  const rol = ROL_INICIAL_POR_PRODUCTO[producto];
  return rol === undefined ? [] : [rol];
}
