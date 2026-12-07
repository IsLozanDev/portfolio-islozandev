const DESTINO_PESTANA_NUEVA = '_blank';
const SIN_REFERENCIA_A_LA_APP = 'noopener';

/**
 * La pestaña se abre en el clic, antes de pedir la URL firmada: abierta después de esperar a la API, el navegador
 * la toma como emergente y la bloquea. Si la API falla, la pestaña vacía se cierra y el error sigue.
 */
export async function abrirEnPestanaNueva(ventana: Window, obtenerUrl: () => Promise<string>): Promise<void> {
  const pestana = ventana.open('', DESTINO_PESTANA_NUEVA);
  if (pestana) pestana.opener = null;
  try {
    const url = await obtenerUrl();
    if (!pestana) {
      ventana.open(url, DESTINO_PESTANA_NUEVA, SIN_REFERENCIA_A_LA_APP);
      return;
    }
    pestana.location.href = url;
  } catch (error) {
    pestana?.close();
    throw error;
  }
}
