import { contraste, textoLegibleSobre } from './contraste';

/** WCAG 2.1, 1.4.11: contraste mínimo de un componente (el botón) contra lo que lo rodea. */
const CONTRASTE_MINIMO_COMPONENTE = 3;

export type VariablesFondo = Readonly<Record<string, string>>;

/**
 * Variables `--seccion-*` de un color propio. El texto, el texto suave y el acento son el blanco o el negro de mayor
 * contraste, que siempre pasa AA. El botón sigue con el primario salvo que se pierda contra el fondo: entonces se invierte.
 */
export function variablesFondo(color: string, colorPrimario: string): VariablesFondo {
  const texto = textoLegibleSobre(color);
  const variables = {
    '--seccion-fondo': color,
    '--seccion-texto': texto,
    '--seccion-texto-suave': texto,
    '--seccion-acento': texto,
  };
  if (contraste(colorPrimario, color) >= CONTRASTE_MINIMO_COMPONENTE) return variables;
  return { ...variables, '--seccion-boton-fondo': texto, '--seccion-boton-texto': color };
}
