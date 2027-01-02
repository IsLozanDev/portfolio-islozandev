/** Sin permiso del navegador o fuera de un contexto seguro, `writeText` falla: devuelve false en vez de lanzar. */
export async function copiarAlPortapapeles(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}
