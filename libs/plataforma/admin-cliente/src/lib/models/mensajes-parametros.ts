import type { AlcanceParametro, OrigenValor, TipoParametro } from './parametro';

/** Textos de parámetros en admin (TR-RF-031 y TR-RF-033, spec 61), en español de Perú. */
export const ETIQUETAS_TIPO_PARAMETRO: Readonly<Record<TipoParametro, string>> = {
  TEXTO: 'Texto',
  NUMERO: 'Número',
  BOOLEANO: 'Sí / No',
  JSON: 'JSON',
};

export const ETIQUETAS_NIVEL_PARAMETRO: Readonly<Record<AlcanceParametro, string>> = {
  TENANT: 'Tenant',
  EMPRESA: 'Empresa',
  SUCURSAL: 'Sucursal',
};

export const ETIQUETAS_ORIGEN_PARAMETRO: Readonly<Record<OrigenValor, string>> = {
  ...ETIQUETAS_NIVEL_PARAMETRO,
  DEFECTO: 'Por defecto',
};

export const VALORES_LEGIBLES = {
  si: 'Sí',
  no: 'No',
} as const;

/** Lo que dice el esquema de una definición, como texto de ayuda. La validación real es la del servidor. */
export const RESTRICCIONES_PARAMETRO = {
  ninguna: 'Sin restricciones',
  desconocida: 'Ver restricciones en la API',
  numero: 'Número',
  numeroEntero: 'Número entero',
  entre: (base: string, minimo: number, maximo: number) => `${base} entre ${minimo} y ${maximo}`,
  desde: (base: string, minimo: number) => `${base} mayor o igual a ${minimo}`,
  hasta: (base: string, maximo: number) => `${base} menor o igual a ${maximo}`,
  unoDe: (opciones: string) => `Uno de: ${opciones}`,
  longitudEntre: (minimo: number, maximo: number) => `Entre ${minimo} y ${maximo} caracteres`,
  longitudDesde: (minimo: number) => `Al menos ${minimo} caracteres`,
  longitudHasta: (maximo: number) => `Como máximo ${maximo} caracteres`,
  formato: (patron: string) => `Formato: ${patron}`,
  campos: (nombres: string) => `Campos: ${nombres}`,
  lista: 'Lista de elementos',
  separador: '. ',
  separadorOpciones: ', ',
} as const;

export const ERRORES_VALOR_PARAMETRO = {
  numero: 'Se esperaba un número',
  booleano: 'Se esperaba Sí o No',
  jsonInvalido: (detalle: string) => `El JSON no es válido: ${detalle}`,
  jsonSinPosicion: 'revisa la sintaxis',
  jsonPosicion: (posicion: string) => `posición ${posicion}`,
  jsonNoEsObjeto: 'Se esperaba un objeto o una lista JSON',
} as const;

export const MENSAJES_PARAMETROS = {
  titulo: 'Parámetros',
  subtitulo:
    'Ajustes de la plataforma y de los productos contratados. Un valor de sucursal manda sobre el de la empresa y este sobre el del tenant; sin valor, se usa el de por defecto.',
  buscar: 'Buscar por código o descripción',
  producto: 'Producto',
  productoPlataforma: 'Plataforma',
  mostrarRetirados: 'Mostrar retirados',
  retirado: 'Retirado',
  soloLectura: 'Solo lectura',
  configurar: 'Configurar',
  ver: 'Ver',
  sinParametros: 'Aún no hay parámetros',
  sinCoincidencias: 'Ningún parámetro coincide con los filtros',
} as const;

export const COLUMNAS_PARAMETROS = {
  parametro: 'Parámetro',
  tipo: 'Tipo',
  seConfiguraHasta: 'Se configura hasta',
  efectivo: 'Efectivo',
  efectivoEn: (sucursal: string) => `Efectivo en ${sucursal}`,
} as const;

export const MENSAJES_PANEL_PARAMETRO = {
  cargando: 'Cargando parámetro…',
  cerrar: 'Cerrar',
  noExiste: 'El parámetro ya no existe',
  fijadoPorPlataforma: 'La plataforma fija este parámetro; solo cuenta el valor por defecto y no se configura por tenant, empresa ni sucursal.',
  tipo: 'Tipo',
  seConfiguraHasta: 'Se configura hasta',
  porDefecto: 'Por defecto',
  restricciones: 'Restricciones',
  defectoEnBloque: 'Ver abajo',
  valoresConfigurados: 'Valores configurados',
  sinNiveles: 'Ninguno: se usa el de por defecto',
  todoElTenant: 'Todo el tenant',
  modificadoEl: (fechaHora: string) => `Modificado el ${fechaHora}`,
  sinEfecto: 'Sin efecto',
  yaNoAplica: (alcanceMaximo: string) => `Ya no aplica: este parámetro se configura hasta ${alcanceMaximo.toLowerCase()}. Restablécelo para limpiarlo.`,
  loFijaLaPlataforma: 'La plataforma fija este parámetro. Restablécelo para limpiarlo.',
} as const;

export const MENSAJES_RESTABLECER_PARAMETRO = {
  restablecer: 'Restablecer',
  restablecerValorDe: (entidad: string) => `Restablecer el valor de ${entidad}`,
  titulo: (entidad: string) => `¿Restablecer el valor de ${entidad}?`,
  texto: (valor: string, nivel: string, entidad: string) =>
    `Se borra el valor ${valor} de ${nivel.toLowerCase()} ${entidad}. ${entidad} vuelve a heredar el valor de su nivel superior o el de por defecto.`,
  textoTenant: (valor: string) => `Se borra el valor ${valor} de todo el tenant. Vuelve a usarse el valor de por defecto.`,
  ahoraUsa: (entidad: string, valor: string, origen: string) => `${entidad} ahora usa ${valor} (${origen})`,
  yaRestablecido: 'Ese valor ya se había restablecido',
  sinAlcance: 'No tienes alcance sobre ese nivel',
} as const;

export const MENSAJES_FORMULARIO_PARAMETRO = {
  fijar: 'Fijar un valor',
  editarValorDe: (entidad: string) => `Editar el valor de ${entidad}`,
  nivel: 'Nivel',
  empresa: 'Empresa',
  sucursal: 'Sucursal',
  valor: 'Valor',
  limpiar: 'Limpiar',
  guardar: 'Guardar valor',
  guardadoEn: (entidad: string) => `Valor guardado en ${entidad}`,
  sinCambios: 'El valor ya era ese; no hubo cambios',
} as const;
