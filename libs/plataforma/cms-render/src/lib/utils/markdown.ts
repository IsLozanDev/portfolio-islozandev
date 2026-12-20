import { Marked, type RendererObject, type Tokens } from 'marked';

/**
 * Lo que se convierte: párrafos, negrita, cursiva, listas, enlaces y títulos `##` y `###`.
 * Todo lo demás sale como texto: HTML escapado, `#` y tablas como párrafo, imágenes como su texto.
 * La salida entra por `[innerHTML]`, que además pasa por el saneador de Angular.
 */
export const NIVELES_TITULO_PERMITIDOS: readonly number[] = [2, 3];

/** Los mismos esquemas que acepta la API para un enlace de bloque. */
const ENLACE_PERMITIDO = /^(?:\/(?!\/)\S*|https:\/\/\S+|mailto:\S+|tel:[+0-9() -]+)$/;

const ENTIDADES_HTML: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escaparHtml(texto: string): string {
  return texto.replace(/[&<>"']/g, (caracter) => ENTIDADES_HTML[caracter] ?? caracter);
}

export function esEnlacePermitido(enlace: string): boolean {
  return ENLACE_PERMITIDO.test(enlace);
}

const RENDER_RESTRINGIDO: RendererObject = {
  html({ text }: Tokens.HTML | Tokens.Tag) {
    return escaparHtml(text);
  },
  heading({ tokens, depth }: Tokens.Heading) {
    const contenido = this.parser.parseInline(tokens);
    if (!NIVELES_TITULO_PERMITIDOS.includes(depth)) return `<p>${contenido}</p>\n`;
    return `<h${depth}>${contenido}</h${depth}>\n`;
  },
  table({ raw }: Tokens.Table) {
    return `<p>${escaparHtml(raw.trim())}</p>\n`;
  },
  code({ text }: Tokens.Code) {
    return `<p>${escaparHtml(text)}</p>\n`;
  },
  codespan({ text }: Tokens.Codespan) {
    return escaparHtml(text);
  },
  blockquote({ tokens }: Tokens.Blockquote) {
    return this.parser.parse(tokens);
  },
  hr() {
    return '';
  },
  del({ tokens }: Tokens.Del) {
    return this.parser.parseInline(tokens);
  },
  image({ text }: Tokens.Image) {
    return escaparHtml(text);
  },
  checkbox() {
    return '';
  },
  link({ href, tokens }: Tokens.Link) {
    const contenido = this.parser.parseInline(tokens);
    if (!esEnlacePermitido(href)) return contenido;
    return `<a href="${escaparHtml(href)}">${contenido}</a>`;
  },
};

const conversor = new Marked({ async: false, gfm: true, breaks: false }, { renderer: RENDER_RESTRINGIDO });

export function convertirMarkdown(texto: string): string {
  return conversor.parse(texto, { async: false });
}
