/** Una versión nueva se compara con las 2 anteriores (TR-RNF-117): la v4 con v3 y v2, no con v1. */
export const VERSIONES_ANTERIORES_COMPARADAS = 2;

export const REGLAS_COMPATIBILIDAD = {
  campoObligatorioEliminado: 'CAMPO_OBLIGATORIO_ELIMINADO',
  campoObligatorioVueltoOpcional: 'CAMPO_OBLIGATORIO_VUELTO_OPCIONAL',
  campoVueltoObligatorio: 'CAMPO_VUELTO_OBLIGATORIO',
  campoObligatorioNuevo: 'CAMPO_OBLIGATORIO_NUEVO',
  tipoCambiado: 'TIPO_CAMBIADO',
  enumReducido: 'ENUM_REDUCIDO',
  cambioEntreEnumYTipo: 'CAMBIO_ENTRE_ENUM_Y_TIPO',
  esquemaNoVerificable: 'ESQUEMA_NO_VERIFICABLE',
} as const;

export type ReglaCompatibilidad = (typeof REGLAS_COMPATIBILIDAD)[keyof typeof REGLAS_COMPATIBILIDAD];

export interface RupturaCompatibilidad {
  /** Campo del payload: `profesional_id`, `titular.documento`, `lineas[].codigo`; `$` es la raíz. */
  ruta: string;
  regla: ReglaCompatibilidad;
}

export const RUTA_RAIZ = '$';
const SUFIJO_ELEMENTOS = '[]';
/** Con estas palabras no se puede decidir campo por campo si la versión nueva rompe a quien lee la anterior. */
const PALABRAS_NO_VERIFICABLES = ['oneOf', 'anyOf', 'allOf', '$ref'];

type NodoEsquema = Record<string, unknown>;

/**
 * Compatibilidad de lectura hacia atrás (TR-RF-094): quien lee la versión anterior debe poder leer la nueva.
 * No compara restricciones finas (`pattern`, `minItems`, `maxLength`).
 */
export function verificarCompatibilidad(anterior: object, nueva: object): RupturaCompatibilidad[] {
  const noVerificables = sinRepetir([...buscarNoVerificables(anterior, nueva, RUTA_RAIZ), ...buscarNoVerificables(nueva, anterior, RUTA_RAIZ)]);
  if (noVerificables.length > 0) return noVerificables;
  return compararNodos(anterior as NodoEsquema, nueva as NodoEsquema, RUTA_RAIZ);
}

/** Lo que es idéntico en la otra versión no rompe a nadie: ahí no hace falta poder comparar campo por campo. */
function buscarNoVerificables(esquema: unknown, enLaOtraVersion: unknown, ruta: string): RupturaCompatibilidad[] {
  if (!esNodo(esquema) || textoCanonico(esquema) === textoCanonico(enLaOtraVersion)) return [];
  const otra = esNodo(enLaOtraVersion) ? enLaOtraVersion : {};
  const propias = PALABRAS_NO_VERIFICABLES.some((palabra) => palabra in esquema) ? [{ ruta, regla: REGLAS_COMPATIBILIDAD.esquemaNoVerificable }] : [];
  const deCampos = Object.entries(propiedadesDe(esquema)).flatMap(([campo, subesquema]) => buscarNoVerificables(subesquema, propiedadesDe(otra)[campo], rutaDeCampo(ruta, campo)));
  return [...propias, ...deCampos, ...buscarNoVerificables(esquema.items, otra.items, rutaDeElementos(ruta)), ...buscarNoVerificables(esquema.additionalProperties, otra.additionalProperties, ruta)];
}

function compararNodos(anterior: NodoEsquema, nueva: NodoEsquema, ruta: string): RupturaCompatibilidad[] {
  const deForma = compararForma(anterior, nueva, ruta);
  // Si el tipo del nodo cambió, comparar sus campos solo repetiría la misma ruptura hacia adentro.
  if (deForma.length > 0) return deForma;
  return [...compararCampos(anterior, nueva, ruta), ...compararElementos(anterior, nueva, ruta)];
}

function compararForma(anterior: NodoEsquema, nueva: NodoEsquema, ruta: string): RupturaCompatibilidad[] {
  const enumAnterior = valoresEnum(anterior);
  const enumNuevo = valoresEnum(nueva);
  if ((enumAnterior === null) !== (enumNuevo === null)) return [{ ruta, regla: REGLAS_COMPATIBILIDAD.cambioEntreEnumYTipo }];
  if (textoCanonico(anterior.type) !== textoCanonico(nueva.type)) return [{ ruta, regla: REGLAS_COMPATIBILIDAD.tipoCambiado }];
  if (enumAnterior && enumNuevo && enumAnterior.some((valor) => !enumNuevo.includes(valor))) return [{ ruta, regla: REGLAS_COMPATIBILIDAD.enumReducido }];
  return [];
}

function compararCampos(anterior: NodoEsquema, nueva: NodoEsquema, ruta: string): RupturaCompatibilidad[] {
  const camposAnteriores = propiedadesDe(anterior);
  const camposNuevos = propiedadesDe(nueva);
  const obligatoriosAntes = obligatoriosDe(anterior);
  const obligatoriosAhora = obligatoriosDe(nueva);
  const nombres = new Set([...Object.keys(camposAnteriores), ...obligatoriosAntes, ...Object.keys(camposNuevos), ...obligatoriosAhora]);

  return [...nombres].flatMap((campo) => {
    const rutaCampo = rutaDeCampo(ruta, campo);
    const regla = reglaDeCampo({
      existia: campo in camposAnteriores || obligatoriosAntes.has(campo),
      existe: campo in camposNuevos || obligatoriosAhora.has(campo),
      eraObligatorio: obligatoriosAntes.has(campo),
      esObligatorio: obligatoriosAhora.has(campo),
    });
    const propias = regla ? [{ ruta: rutaCampo, regla }] : [];
    const subesquemaAnterior = camposAnteriores[campo];
    const subesquemaNuevo = camposNuevos[campo];
    if (!esNodo(subesquemaAnterior) || !esNodo(subesquemaNuevo)) return propias;
    return [...propias, ...compararNodos(subesquemaAnterior, subesquemaNuevo, rutaCampo)];
  });
}

interface CambioDeCampo {
  existia: boolean;
  existe: boolean;
  eraObligatorio: boolean;
  esObligatorio: boolean;
}

function reglaDeCampo({ existia, existe, eraObligatorio, esObligatorio }: CambioDeCampo): ReglaCompatibilidad | null {
  if (!existia) return esObligatorio ? REGLAS_COMPATIBILIDAD.campoObligatorioNuevo : null;
  if (!existe) return eraObligatorio ? REGLAS_COMPATIBILIDAD.campoObligatorioEliminado : null;
  // Para quien lee, un obligatorio que pasa a opcional puede faltar: cuenta como quitarlo.
  if (eraObligatorio && !esObligatorio) return REGLAS_COMPATIBILIDAD.campoObligatorioVueltoOpcional;
  if (!eraObligatorio && esObligatorio) return REGLAS_COMPATIBILIDAD.campoVueltoObligatorio;
  return null;
}

function compararElementos(anterior: NodoEsquema, nueva: NodoEsquema, ruta: string): RupturaCompatibilidad[] {
  if (!esNodo(anterior.items) || !esNodo(nueva.items)) return [];
  return compararNodos(anterior.items, nueva.items, rutaDeElementos(ruta));
}

function propiedadesDe(esquema: NodoEsquema): Record<string, unknown> {
  return esNodo(esquema.properties) ? esquema.properties : {};
}

function obligatoriosDe(esquema: NodoEsquema): Set<string> {
  return new Set(Array.isArray(esquema.required) ? (esquema.required as string[]) : []);
}

/** Los valores de `enum` en su forma canónica, o null si el nodo no tiene `enum`. */
function valoresEnum(esquema: NodoEsquema): string[] | null {
  return Array.isArray(esquema.enum) ? esquema.enum.map(textoCanonico) : null;
}

function esNodo(valor: unknown): valor is NodoEsquema {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function rutaDeCampo(ruta: string, campo: string): string {
  return ruta === RUTA_RAIZ ? campo : `${ruta}.${campo}`;
}

function rutaDeElementos(ruta: string): string {
  return `${ruta}${SUFIJO_ELEMENTOS}`;
}

function sinRepetir(rupturas: RupturaCompatibilidad[]): RupturaCompatibilidad[] {
  const vistas = new Set<string>();
  return rupturas.filter(({ ruta, regla }) => {
    const clave = `${ruta}|${regla}`;
    if (vistas.has(clave)) return false;
    vistas.add(clave);
    return true;
  });
}

/** JSON con las claves de cada objeto ordenadas: `jsonb` no conserva el orden en que se escribió. */
export function textoCanonico(valor: unknown): string {
  return JSON.stringify(ordenarClaves(valor)) ?? '';
}

function ordenarClaves(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(ordenarClaves);
  if (!esNodo(valor)) return valor;
  return Object.fromEntries(
    Object.keys(valor)
      .sort()
      .map((clave) => [clave, ordenarClaves(valor[clave])]),
  );
}
