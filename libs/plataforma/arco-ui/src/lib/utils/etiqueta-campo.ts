/** Palabras frecuentes en las claves de los aportes que en español llevan tilde. */
const PALABRAS_CON_TILDE: Readonly<Record<string, string>> = {
  codigo: 'código',
  descripcion: 'descripción',
  direccion: 'dirección',
  informacion: 'información',
  numero: 'número',
  pais: 'país',
  razon: 'razón',
  telefono: 'teléfono',
  ubicacion: 'ubicación',
  ultimo: 'último',
  version: 'versión',
  creacion: 'creación',
  modificacion: 'modificación',
  electronico: 'electrónico',
};

const SEPARADORES = /[_\s-]+/;
const ANTES_DE_MAYUSCULA = /(?<=[a-záéíóúñ0-9])(?=[A-Z])/;

/** Clave de un aporte a etiqueta legible: «version_texto» → «Versión texto», «otorgadoEn» → «Otorgado en». */
export function etiquetaDeCampo(clave: string): string {
  const palabras = clave
    .split(SEPARADORES)
    .flatMap((parte) => parte.split(ANTES_DE_MAYUSCULA))
    .filter((palabra) => palabra.length > 0)
    .map((palabra) => palabra.toLowerCase())
    .map((palabra) => PALABRAS_CON_TILDE[palabra] ?? palabra);
  const frase = palabras.join(' ');
  return frase.charAt(0).toUpperCase() + frase.slice(1);
}
