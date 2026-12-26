/** Nombre de los ejecutores de plataforma (spec 68); los de productos futuros se muestran con su código. */
const ETIQUETAS_EJECUTOR: Readonly<Record<string, string>> = {
  PER: 'Personas',
  NOT: 'Notificaciones',
  FE: 'Facturación',
};

export function etiquetaDeEjecutor(ejecutor: string): string {
  return ETIQUETAS_EJECUTOR[ejecutor] ?? ejecutor;
}
