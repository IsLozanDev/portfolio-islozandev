/** Lo que el render necesita de la marca del sitio: colores ya validados (`#rrggbb`). */
export interface MarcaRender {
  colorPrimario: string;
  colorSecundario: string;
  tipografia: string;
  logoUrl: string | null;
}

/** La misma que pone la API a un sitio nuevo (`MARCA_POR_DEFECTO` del dominio CMS). */
export const MARCA_RENDER_POR_DEFECTO: MarcaRender = {
  colorPrimario: '#047857',
  colorSecundario: '#065f46',
  tipografia: 'Roboto',
  logoUrl: null,
};
