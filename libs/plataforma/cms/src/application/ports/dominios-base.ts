/** Producto → dominio base, del parámetro global `plat.cms.dominios_base`. Un producto tiene sitio si aparece aquí. */
export interface DominiosBase {
  todos(): Promise<Readonly<Record<string, string>>>;
}

export const PARAMETRO_DOMINIOS_BASE = 'plat.cms.dominios_base';
