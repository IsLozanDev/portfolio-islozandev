import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { BloquePagina, ImagenesPagina } from '../../models/bloque';
import { MARCA_RENDER_POR_DEFECTO, type MarcaRender } from '../../models/marca-sitio';
import { PaginaComponent } from './pagina.component';

const ARCHIVO_FACHADA = '11111111-1111-4111-8111-111111111111';
const ARCHIVO_SALON = '22222222-2222-4222-8222-222222222222';
const URL_FACHADA = 'https://archivos.ejemplo.pe/fachada.webp';

const bloque = (tipo: string, contenido: Record<string, unknown>, id = `${tipo}-1`): BloquePagina => ({ id, tipo, contenido });

describe('PaginaComponent (spec 84b)', () => {
  let fixture: ComponentFixture<PaginaComponent>;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const buscar = (selector: string) => elemento().querySelector(selector);
  const texto = (selector: string) => buscar(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  async function mostrar(
    bloques: BloquePagina[],
    opciones: { imagenes?: ImagenesPagina; marca?: MarcaRender; tiposDinamicos?: Record<string, string> } = {},
  ): Promise<void> {
    fixture = TestBed.createComponent(PaginaComponent);
    fixture.componentRef.setInput('bloques', bloques);
    if (opciones.imagenes) fixture.componentRef.setInput('imagenes', opciones.imagenes);
    if (opciones.marca) fixture.componentRef.setInput('marca', opciones.marca);
    if (opciones.tiposDinamicos) fixture.componentRef.setInput('tiposDinamicos', opciones.tiposDinamicos);
    await fixture.whenStable();
  }

  it('pinta los bloques en orden, cada uno con su id', async () => {
    await mostrar([bloque('texto', { cuerpo: 'Uno' }, 'a'), bloque('texto', { cuerpo: 'Dos' }, 'b')]);
    const ids = Array.from(elemento().querySelectorAll('[data-bloque-id]')).map((seccion) => seccion.getAttribute('data-bloque-id'));
    expect(ids).toEqual(['a', 'b']);
  });

  it('hero: título, subtítulo, botón e imagen con su URL', async () => {
    await mostrar(
      [
        bloque('hero', {
          titulo: 'Pollo a la brasa',
          subtitulo: 'Desde 1998',
          imagen: { archivo_id: ARCHIVO_FACHADA, alt: 'Fachada del local' },
          accion: { texto: 'Ver la carta', enlace: '/carta' },
        }),
      ],
      { imagenes: { [ARCHIVO_FACHADA]: URL_FACHADA } },
    );
    expect(texto('cms-bloque-hero h2')).toBe('Pollo a la brasa');
    expect(texto('cms-bloque-hero p')).toBe('Desde 1998');
    expect(buscar('cms-bloque-hero a')?.getAttribute('href')).toBe('/carta');
    const imagen = buscar('cms-bloque-hero img') as HTMLImageElement;
    expect(imagen.getAttribute('src')).toBe(URL_FACHADA);
    expect(imagen.getAttribute('alt')).toBe('Fachada del local');
    expect(imagen.getAttribute('loading')).toBe('lazy');
    expect(imagen.getAttribute('width')).toBeTruthy();
  });

  it('una imagen sin URL pinta el recuadro con su alt', async () => {
    await mostrar([bloque('galeria', { imagenes: [{ archivo_id: ARCHIVO_SALON, alt: 'Salón principal', leyenda: 'El salón' }] })]);
    expect(buscar('cms-bloque-galeria img')).toBeNull();
    expect(texto('[data-sin-imagen]')).toBe('Salón principal');
    expect(buscar('[data-sin-imagen]')?.getAttribute('aria-label')).toBe('Salón principal');
    expect(texto('cms-bloque-galeria figcaption')).toBe('El salón');
  });

  it('texto: convierte el Markdown y no deja etiquetas del usuario', async () => {
    await mostrar([bloque('texto', { titulo: 'Historia', cuerpo: 'Tres **generaciones** <script>alert(1)</script>' })]);
    expect(texto('cms-bloque-texto h2')).toBe('Historia');
    expect(texto('cms-bloque-texto strong')).toBe('generaciones');
    expect(buscar('cms-bloque-texto script')).toBeNull();
  });

  it('servicios: nombre, descripción y precio de cada uno', async () => {
    await mostrar([
      bloque('servicios', {
        titulo: 'Lo que ofrecemos',
        items: [
          { nombre: 'Salón', descripcion: 'Mesas para grupos', precio: 'Sin reserva' },
          { nombre: 'Delivery' },
        ],
      }),
    ]);
    const items = elemento().querySelectorAll('cms-bloque-servicios li');
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain('Mesas para grupos');
    expect(items[0].textContent).toContain('Sin reserva');
    expect(items[1].textContent?.trim()).toBe('Delivery');
  });

  it('testimonios: cita, autor y cargo', async () => {
    await mostrar([bloque('testimonios', { items: [{ autor: 'Ana', cargo: 'Clienta', cita: 'El mejor pollo' }] })]);
    expect(texto('cms-bloque-testimonios blockquote')).toBe('El mejor pollo');
    expect(texto('cms-bloque-testimonios figcaption b')).toBe('Ana');
    expect(texto('cms-bloque-testimonios figcaption small')).toBe('Clienta');
  });

  it('mapa: dirección y coordenadas en un recuadro', async () => {
    await mostrar([bloque('mapa', { direccion: 'Av. La Mar 1234', latitud: -12.1166, longitud: -77.0432, zoom: 16 })]);
    expect(texto('cms-bloque-mapa address b')).toBe('Av. La Mar 1234');
    expect(texto('cms-bloque-mapa address span')).toBe('-12.1166, -77.0432');
  });

  it('llamada a la acción: título, texto y botón', async () => {
    await mostrar([bloque('llamada_accion', { titulo: 'Reserve su mesa', texto: 'Para grupos', accion: { texto: 'Llamar', enlace: 'tel:015550134' } })]);
    expect(texto('cms-bloque-llamada-accion h2')).toBe('Reserve su mesa');
    expect(buscar('cms-bloque-llamada-accion a')?.getAttribute('href')).toBe('tel:015550134');
  });

  it('un enlace con esquema no admitido se pinta sin href', async () => {
    await mostrar([bloque('llamada_accion', { titulo: 'X', accion: { texto: 'Clic', enlace: 'javascript:alert(1)' } })]);
    expect(buscar('cms-bloque-llamada-accion a')).toBeNull();
    expect(texto('cms-bloque-llamada-accion .boton')).toBe('Clic');
  });

  it('un tipo dinámico pinta el marcador con su nombre', async () => {
    await mostrar([bloque('sucursales', {})], { tiposDinamicos: { sucursales: 'Sucursales' } });
    expect(texto('[data-marcador] b')).toBe('Sucursales');
    expect(texto('[data-marcador] span')).toBe('Se completa en el sitio publicado');
  });

  it('un tipo desconocido pinta el marcador con su código', async () => {
    await mostrar([bloque('carrusel', {})]);
    expect(texto('[data-marcador] b')).toBe('carrusel');
  });

  it('aplica la marca como variables CSS y muestra el logo', async () => {
    await mostrar([], { marca: { ...MARCA_RENDER_POR_DEFECTO, colorPrimario: '#a63a12', logoUrl: 'https://archivos.ejemplo.pe/logo.png' } });
    const contenedor = buscar('.cms-pagina') as HTMLElement;
    expect(contenedor.style.getPropertyValue('--sitio-color-primario')).toBe('#a63a12');
    expect(contenedor.style.getPropertyValue('--sitio-tipografia')).toBe("'Roboto', sans-serif");
    expect(buscar('[data-cabecera] img')?.getAttribute('src')).toBe('https://archivos.ejemplo.pe/logo.png');
  });

  it('sin logo no pinta la cabecera', async () => {
    await mostrar([]);
    expect(buscar('[data-cabecera]')).toBeNull();
  });
});
