/** Los ítems de las listas internas que se pliegan en el panel (84e). La galería se pliega en el 84f. */
export type TipoItemPlegable = 'capa' | 'testimonio' | 'servicio';

/** El texto que identifica al ítem cuando está contraído. */
const CAMPO_PRINCIPAL: Readonly<Record<TipoItemPlegable, string>> = {
  capa: 'titulo',
  testimonio: 'autor',
  servicio: 'nombre',
};

/** «Capa 2»: la etiqueta del tipo y la posición, desde 1. */
export function tituloDeItem(etiqueta: string, indice: number): string {
  return `${etiqueta} ${indice + 1}`;
}

export function resumenDeItem(tipo: TipoItemPlegable, valor: Readonly<Record<string, unknown>>): string {
  const texto = valor[CAMPO_PRINCIPAL[tipo]];
  return typeof texto === 'string' ? texto.trim() : '';
}
