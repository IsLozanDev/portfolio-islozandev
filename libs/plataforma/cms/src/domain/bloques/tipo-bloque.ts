/**
 * Un tipo de bloque de página. Los cambios a un tipo existente solo agregan campos opcionales: así las versiones ya
 * guardadas siguen siendo válidas. Un cambio incompatible es un tipo nuevo.
 *
 * Un tipo dinámico se llama `<producto>.<nombre>` y solo guarda su configuración; los datos se obtienen al renderizar.
 * Las propiedades de su esquema llevan `title`: el editor arma su formulario desde ahí.
 */
export interface TipoBloque {
  codigo: string;
  nombre: string;
  dinamico: boolean;
  esquema: EsquemaBloque;
  /** Ids de ARC de las imágenes del contenido, ya validado contra `esquema`. */
  archivosDe(contenido: Record<string, unknown>): string[];
}

export interface EsquemaBloque {
  type: 'object';
  properties: Record<string, object>;
  required?: string[];
  additionalProperties: false;
}

const CODIGO_ESTATICO = /^[a-z]+(?:_[a-z]+)*$/;
const CODIGO_DINAMICO = /^[a-z]+\.[a-z]+(?:_[a-z]+)*$/;

/** Falla al arrancar: dos tipos con el mismo código o un tipo mal declarado. */
export class TipoBloqueMalDeclaradoError extends Error {}

/** Los tipos de bloque que acepta una página: los estáticos de `cms` y los que registran los productos. */
export class RegistroTiposBloque {
  private readonly tipos = new Map<string, TipoBloque>();

  constructor(tipos: readonly TipoBloque[]) {
    for (const tipo of tipos) this.registrar(tipo);
  }

  porCodigo(codigo: string): TipoBloque | undefined {
    return this.tipos.get(codigo);
  }

  todos(): TipoBloque[] {
    return [...this.tipos.values()];
  }

  private registrar(tipo: TipoBloque): void {
    if (this.tipos.has(tipo.codigo)) throw new TipoBloqueMalDeclaradoError(`Tipo de bloque repetido: ${tipo.codigo}`);
    exigirCodigo(tipo);
    if (tipo.dinamico) exigirTitulos(tipo);
    this.tipos.set(tipo.codigo, tipo);
  }
}

function exigirCodigo(tipo: TipoBloque): void {
  const formato = tipo.dinamico ? CODIGO_DINAMICO : CODIGO_ESTATICO;
  if (!formato.test(tipo.codigo)) {
    const esperado = tipo.dinamico ? '<producto>.<nombre>' : 'minúsculas y guion bajo';
    throw new TipoBloqueMalDeclaradoError(`El código del tipo de bloque ${tipo.codigo} no sigue ${esperado}`);
  }
}

function exigirTitulos(tipo: TipoBloque): void {
  const sinTitulo = Object.entries(tipo.esquema.properties)
    .filter(([, propiedad]) => typeof (propiedad as { title?: unknown }).title !== 'string')
    .map(([nombre]) => nombre);
  if (sinTitulo.length > 0) {
    throw new TipoBloqueMalDeclaradoError(`Las propiedades de ${tipo.codigo} necesitan title: ${sinTitulo.join(', ')}`);
  }
}
