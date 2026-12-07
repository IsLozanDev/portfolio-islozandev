import { vi } from 'vitest';
import { abrirEnPestanaNueva } from './pestana-nueva';

const URL_FIRMADA = 'https://almacen.ejemplo/cpe.xml?token=abc';

function ventanaDePrueba(pestana: Partial<Window> | null) {
  return { open: vi.fn(() => pestana) } as unknown as Window & { open: ReturnType<typeof vi.fn> };
}

describe('abrirEnPestanaNueva', () => {
  it('abre la pestaña antes de pedir la URL, le quita la referencia a la app y la lleva a la URL firmada', async () => {
    const pestana = { opener: {}, location: { href: '' }, close: vi.fn() } as unknown as Window;
    const ventana = ventanaDePrueba(pestana);
    const obtenerUrl = vi.fn(async () => {
      expect(ventana.open).toHaveBeenCalledWith('', '_blank');
      return URL_FIRMADA;
    });

    await abrirEnPestanaNueva(ventana, obtenerUrl);

    expect(pestana.opener).toBeNull();
    expect(pestana.location.href).toBe(URL_FIRMADA);
  });

  it('si la API falla, cierra la pestaña vacía y propaga el error', async () => {
    const pestana = { opener: {}, location: { href: '' }, close: vi.fn() } as unknown as Window;
    const error = new Error('sin archivo');

    await expect(abrirEnPestanaNueva(ventanaDePrueba(pestana), async () => Promise.reject(error))).rejects.toBe(error);
    expect(pestana.close).toHaveBeenCalledOnce();
  });

  it('si el navegador no dio la pestaña, abre la URL sin referencia a la app', async () => {
    const ventana = ventanaDePrueba(null);

    await abrirEnPestanaNueva(ventana, async () => URL_FIRMADA);

    expect(ventana.open).toHaveBeenLastCalledWith(URL_FIRMADA, '_blank', 'noopener');
  });
});
