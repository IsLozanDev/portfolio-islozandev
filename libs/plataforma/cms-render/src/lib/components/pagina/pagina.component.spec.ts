import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MotorMapaDoble, proveerMotorMapaDoble } from '../../../testing/motor-mapa.doble';
import type { BloquePagina, ImagenesPagina } from '../../models/bloque';
import { MARCA_RENDER_POR_DEFECTO, type MarcaRender } from '../../models/marca-sitio';
import { MARCO_RENDER_VACIO, type EnlaceSitio, type MarcoResuelto } from '../../models/marco';
import { PaginaComponent } from './pagina.component';

const ARCHIVO_FACHADA = '11111111-1111-4111-8111-111111111111';
const ARCHIVO_SALON = '22222222-2222-4222-8222-222222222222';
const URL_FACHADA = 'https://archivos.ejemplo.pe/fachada.webp';

const bloque = (tipo: string, contenido: Record<string, unknown>, id = `${tipo}-1`): BloquePagina => ({ id, tipo, contenido });

describe('PaginaComponent (spec 84b)', () => {
  let fixture: ComponentFixture<PaginaComponent>;
  let motorMapa: MotorMapaDoble;

  beforeEach(() => {
    motorMapa = new MotorMapaDoble();
    TestBed.configureTestingModule({ providers: [proveerMotorMapaDoble(motorMapa)] });
  });

  const elemento = () => fixture.nativeElement as HTMLElement;
  const buscar = (selector: string) => elemento().querySelector(selector);
  const texto = (selector: string) => buscar(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  /** Angular no garantiza el orden de las clases de un `[class]`. */
  const clasesOrdenadas = (elementoConClases: Element | null) => Array.from(elementoConClases?.classList ?? []).sort().join(' ');

  async function mostrar(
    bloques: BloquePagina[],
    opciones: {
      imagenes?: ImagenesPagina;
      marca?: MarcaRender;
      tiposDinamicos?: Record<string, string>;
      movimiento?: boolean;
      marco?: MarcoResuelto;
      ruta?: string;
      mapasInteractivos?: boolean;
    } = {},
  ): Promise<void> {
    fixture = TestBed.createComponent(PaginaComponent);
    fixture.componentRef.setInput('bloques', bloques);
    if (opciones.imagenes) fixture.componentRef.setInput('imagenes', opciones.imagenes);
    if (opciones.marca) fixture.componentRef.setInput('marca', opciones.marca);
    if (opciones.tiposDinamicos) fixture.componentRef.setInput('tiposDinamicos', opciones.tiposDinamicos);
    if (opciones.movimiento !== undefined) fixture.componentRef.setInput('movimiento', opciones.movimiento);
    if (opciones.marco) fixture.componentRef.setInput('marco', opciones.marco);
    if (opciones.ruta) fixture.componentRef.setInput('ruta', opciones.ruta);
    if (opciones.mapasInteractivos !== undefined) fixture.componentRef.setInput('mapasInteractivos', opciones.mapasInteractivos);
    await fixture.whenStable();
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

  describe('mapa (spec 84g)', () => {
    const mapa = bloque('mapa', { titulo: 'Dónde estamos', direccion: 'Av. La Mar 1234', latitud: -12.1166, longitud: -77.0432, zoom: 16 });
    const MIRAFLORES = { latitud: -12.1166, longitud: -77.0432 };
    const marca: MarcaRender = { ...MARCA_RENDER_POR_DEFECTO, colorPrimario: '#a63a12' };

    it('pinta el mapa centrado, con su zoom y el marcador del color primario de la marca', async () => {
      await mostrar([mapa], { marca });
      expect(texto('cms-bloque-mapa h2')).toBe('Dónde estamos');
      expect(motorMapa.opciones).toMatchObject({ centro: MIRAFLORES, zoom: 16, interactivo: true });
      expect(motorMapa.mapa?.marcador).toEqual({ coordenadas: MIRAFLORES, color: '#a63a12', editable: false });
      expect(buscar('cms-bloque-mapa [role="region"]')?.getAttribute('aria-label')).toBe('Mapa: Av. La Mar 1234');
    });

    it('debajo, la dirección sin coordenadas sueltas y «Cómo llegar» en una pestaña nueva', async () => {
      await mostrar([mapa]);
      const comoLlegar = buscar('cms-bloque-mapa [data-como-llegar]');
      expect(texto('cms-bloque-mapa address b')).toBe('Av. La Mar 1234');
      expect(texto('cms-bloque-mapa address')).not.toContain('-12.1166');
      expect(comoLlegar?.getAttribute('href')).toBe('https://www.google.com/maps/dir/?api=1&destination=-12.1166,-77.0432');
      expect(comoLlegar?.getAttribute('target')).toBe('_blank');
      expect(comoLlegar?.getAttribute('rel')).toBe('noopener');
    });

    it('con mapasInteractivos en false, el mapa no se arrastra ni hace zoom', async () => {
      await mostrar([mapa], { mapasInteractivos: false });
      expect(motorMapa.opciones?.interactivo).toBe(false);
    });

    it('si el mapa no puede pintarse, se oculta y quedan la dirección y «Cómo llegar»', async () => {
      motorMapa.falla = true;
      await mostrar([mapa]);
      expect((buscar('cms-bloque-mapa cms-mapa') as HTMLElement).hidden).toBe(true);
      expect(texto('cms-bloque-mapa address b')).toBe('Av. La Mar 1234');
      expect(buscar('cms-bloque-mapa [data-como-llegar]')).not.toBeNull();
    });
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

  describe('movimiento (spec 84c)', () => {
    const animados = [
      bloque('hero', { titulo: 'Hola', animacion: 'parallax' }),
      bloque('texto', { cuerpo: 'Historia', animacion: 'aparecer' }),
      bloque('servicios', { items: [{ nombre: 'Delivery' }], animacion: 'aparecer' }),
      bloque('mapa', { direccion: 'Av. La Mar 1234', latitud: -12.1, longitud: -77, zoom: 16 }),
    ];
    const clasesDe = (tipo: string) => clasesOrdenadas(buscar(`section[data-tipo="${tipo}"]`));

    it('cada bloque lleva la clase de su animación y la página la de movimiento', async () => {
      await mostrar(animados);
      expect(buscar('.cms-pagina')?.classList).toContain('cms-con-movimiento');
      expect(clasesDe('hero')).toBe('cms-fondo-suave cms-parallax');
      expect(clasesDe('texto')).toBe('cms-aparecer cms-fondo-ninguno');
      expect(clasesDe('servicios')).toBe('cms-aparecer cms-fondo-ninguno cms-inclinar');
      expect(clasesDe('mapa')).toBe('cms-fondo-ninguno');
      expect(buscar('cms-bloque-servicios li')?.hasAttribute('data-tarjeta')).toBe(true);
      expect(buscar('cms-bloque-hero [data-parallax="imagen"], cms-bloque-hero [data-parallax="texto"]')).not.toBeNull();
    });

    it('cinta: las frases en orden una vez para el lector; las copias de relleno ocultas', async () => {
      await mostrar([bloque('cinta', { frases: ['Leña de algarrobo', 'Desde 1998'] })]);
      const listas = elemento().querySelectorAll('cms-bloque-cinta ul');
      expect(listas.length).toBeGreaterThan(1);
      expect(listas[0].getAttribute('aria-hidden')).toBeNull();
      expect(Array.from(listas[0].querySelectorAll('li')).map((frase) => frase.textContent)).toEqual(['Leña de algarrobo', 'Desde 1998']);
      expect(Array.from(listas).slice(1).every((copia) => copia.getAttribute('aria-hidden') === 'true')).toBe(true);
    });

    it('galería lateral: fila con pista y sin clase de animación; la rejilla la conserva', async () => {
      const imagenes = [1, 2, 3].map((numero) => ({ archivo_id: `${numero}`, alt: `Foto ${numero}` }));
      await mostrar([
        bloque('galeria', { imagenes, disposicion: 'lateral', animacion: 'aparecer' }, 'lateral'),
        bloque('galeria', { imagenes, animacion: 'aparecer' }, 'rejilla'),
      ]);
      expect(elemento().querySelectorAll('[data-bloque-id="lateral"] [data-pista-lateral] figure')).toHaveLength(3);
      expect(buscar('[data-bloque-id="lateral"]')?.className).toBe('cms-fondo-ninguno');
      expect(clasesOrdenadas(buscar('[data-bloque-id="rejilla"]'))).toBe('cms-aparecer cms-fondo-ninguno');
      expect(buscar('[data-bloque-id="rejilla"] [data-pista-lateral]')).toBeNull();
    });

    it('secuencia: todos los pasos y capas en orden; la escena reúne los alt en su etiqueta', async () => {
      await mostrar([
        bloque('secuencia', {
          antetitulo: 'Paso a paso',
          titulo: 'Así se arma un cuarto de pollo',
          base: { archivo_id: ARCHIVO_FACHADA, alt: 'Plato vacío' },
          capas: [
            { imagen: { archivo_id: 'papas', alt: 'Papas fritas' }, titulo: 'Las papas', texto: 'Cortadas a mano.' },
            { imagen: { archivo_id: 'pollo', alt: 'Cuarto de pollo' }, titulo: 'El pollo' },
          ],
        }),
      ], { imagenes: { [ARCHIVO_FACHADA]: URL_FACHADA } });
      expect(texto('cms-bloque-secuencia h2')).toBe('Así se arma un cuarto de pollo');
      const pasos = Array.from(elemento().querySelectorAll('cms-bloque-secuencia .paso b')).map((paso) => paso.textContent?.trim());
      expect(pasos).toEqual(['1 · Las papas', '2 · El pollo']);
      const escena = buscar('[data-escena]');
      expect(escena?.getAttribute('role')).toBe('img');
      expect(escena?.getAttribute('aria-label')).toBe('Plato vacío, con Papas fritas, Cuarto de pollo');
      expect(elemento().querySelectorAll('[data-escena] cms-imagen')).toHaveLength(3);
      expect(elemento().querySelectorAll('[data-escena] [data-capa]')).toHaveLength(2);
      expect(buscar('[data-escena] img')?.getAttribute('loading')).toBe('lazy');
      const relato = buscar('cms-bloque-secuencia .relato') as Node;
      expect(relato.compareDocumentPosition(escena as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('con movimiento en false no lleva ninguna clase de animación', async () => {
      await mostrar(animados, { movimiento: false });
      expect(buscar('.cms-pagina')?.classList).not.toContain('cms-con-movimiento');
      expect(Array.from(elemento().querySelectorAll('section')).map((seccion) => seccion.className)).toEqual([
        'cms-fondo-suave',
        'cms-fondo-ninguno',
        'cms-fondo-ninguno',
        'cms-fondo-ninguno',
      ]);
    });
  });

  describe('fondo de sección (spec 84e)', () => {
    const seccion = (id: string) => buscar(`[data-bloque-id="${id}"]`) as HTMLElement;

    it('sin fondo, cada sección lleva el de su tipo: hero suave, cinta primario, llamada secundario y el resto ninguno', async () => {
      await mostrar([
        bloque('hero', { titulo: 'Hola' }),
        bloque('cinta', { frases: ['Desde 1998'] }),
        bloque('texto', { cuerpo: 'Historia' }),
        bloque('plat.sucursales', {}),
        bloque('llamada_accion', { titulo: 'Reserve', accion: { texto: 'Llamar', enlace: 'tel:015550134' } }),
      ], { movimiento: false });
      expect(Array.from(elemento().querySelectorAll('section')).map((elementoSeccion) => elementoSeccion.className)).toEqual([
        'cms-fondo-suave',
        'cms-fondo-primario',
        'cms-fondo-ninguno',
        'cms-fondo-ninguno',
        'cms-fondo-secundario',
      ]);
    });

    it('el fondo elegido reemplaza al del tipo, también en un tipo del producto', async () => {
      await mostrar([
        { ...bloque('hero', { titulo: 'Hola' }), fondo: 'ninguno' },
        { ...bloque('servicios', { items: [{ nombre: 'Delivery' }] }), fondo: 'primario' },
        { ...bloque('plat.sucursales', {}), fondo: 'suave' },
      ], { movimiento: false });
      expect(seccion('hero-1').className).toBe('cms-fondo-ninguno');
      expect(seccion('servicios-1').className).toBe('cms-fondo-primario');
      expect(seccion('plat.sucursales-1').className).toBe('cms-fondo-suave');
      expect(seccion('servicios-1').getAttribute('style')).toBeNull();
    });

    it('con color propio la sección lleva sus variables en línea, con el texto de mayor contraste', async () => {
      await mostrar([{ ...bloque('texto', { cuerpo: 'Historia' }), fondo: '#1e3a5f' }], { movimiento: false });
      const estilo = seccion('texto-1').style;
      expect(seccion('texto-1').className).toBe('cms-fondo-propio');
      expect(estilo.getPropertyValue('--seccion-fondo')).toBe('#1e3a5f');
      expect(estilo.getPropertyValue('--seccion-texto')).toBe('#ffffff');
      expect(estilo.getPropertyValue('--seccion-acento')).toBe('#ffffff');
    });
  });

  it('sin logo no pinta la cabecera', async () => {
    await mostrar([]);
    expect(buscar('[data-cabecera]')).toBeNull();
  });

  describe('marco del sitio (spec 84d)', () => {
    const enlace = (etiqueta: string, ruta: string, ancla: string | null, publicada = true): EnlaceSitio => ({
      etiqueta,
      ruta,
      ancla,
      href: ancla ? `${ruta}#${ancla}` : ruta,
      publicada,
    });
    const completo: MarcoResuelto = {
      nombre: 'Pollería Don Lucho',
      frase: 'Pollo a la brasa desde 1998',
      contacto: { direccion: 'Av. La Mar 1234', telefono: '(01) 555-0134', whatsapp: '955501340', correo: 'hola@donlucho.pe' },
      horario: [{ dias: 'Lunes a jueves', horas: '12:00 a 23:00' }],
      redes: { facebook: 'https://facebook.com/donlucho', tiktok: 'https://www.tiktok.com/@donlucho' },
      navegacion: [enlace('Carta', '/', 'carta'), enlace('Locales', '/locales', null), enlace('Eventos', '/eventos', null, false)],
      legales: {
        libro_reclamaciones: { href: 'https://reclamos.donlucho.pe', publicada: true },
        privacidad: { href: '/privacidad', publicada: true },
        terminos: { href: '/terminos', publicada: false },
      },
      razon_social: 'Inversiones Don Lucho S.A.C.',
    };
    const textos = (selector: string) => Array.from(elemento().querySelectorAll(selector)).map((nodo) => nodo.textContent?.trim());
    const hrefs = (selector: string) => Array.from(elemento().querySelectorAll(selector)).map((nodo) => nodo.getAttribute('href'));

    it('con el marco vacío no hay pie y la cabecera muestra solo el logo', async () => {
      await mostrar([], { marca: { ...MARCA_RENDER_POR_DEFECTO, logoUrl: 'https://archivos.ejemplo.pe/logo.png' }, marco: MARCO_RENDER_VACIO });
      expect(buscar('[data-pie]')).toBeNull();
      expect(buscar('[data-cabecera] img')).not.toBeNull();
      expect(buscar('[data-cabecera] nav')).toBeNull();
      expect(buscar('[data-cabecera] .nombre')).toBeNull();
    });

    it('la cabecera muestra el nombre y solo los enlaces publicados, en <nav> con nombre y en el menú de móvil', async () => {
      await mostrar([], { marco: completo, ruta: '/locales' });
      expect(texto('[data-cabecera] .nombre')).toBe('Pollería Don Lucho');
      expect(buscar('header nav.enlaces')?.getAttribute('aria-label')).toBe('Principal');
      expect(textos('header nav.enlaces a')).toEqual(['Carta', 'Locales']);
      expect(texto('header details.menu summary')).toBe('Menú');
      expect(textos('header details.menu a')).toEqual(['Carta', 'Locales']);
    });

    it('a una sección de la misma página enlaza con #ancla; de otra, con ruta#ancla', async () => {
      await mostrar([], { marco: completo, ruta: '/' });
      expect(hrefs('header nav.enlaces a')).toEqual(['#carta', '/locales']);
      await mostrar([], { marco: completo, ruta: '/locales' });
      expect(hrefs('header nav.enlaces a')).toEqual(['/#carta', '/locales']);
    });

    it('un bloque con ancla pinta su id; uno sin ancla, no', async () => {
      await mostrar([{ ...bloque('texto', { cuerpo: 'Carta' }, 'a'), ancla: 'carta' }, bloque('texto', { cuerpo: 'Otro' }, 'b')]);
      expect(Array.from(elemento().querySelectorAll('section')).map((seccion) => seccion.getAttribute('id'))).toEqual(['carta', null]);
    });

    it('el pie pinta las cuatro columnas, los enlaces de contacto y las redes con nombre accesible', async () => {
      await mostrar([], { marco: completo });
      expect(Array.from(elemento().querySelectorAll('footer [data-columna]')).map((columna) => columna.getAttribute('data-columna'))).toEqual([
        'marca',
        'contacto',
        'horario',
        'sitio',
      ]);
      expect(hrefs('[data-columna="contacto"] a')).toEqual(['tel:015550134', 'https://wa.me/51955501340', 'mailto:hola@donlucho.pe']);
      const redes = Array.from(elemento().querySelectorAll('.redes a'));
      expect(redes.map((red) => [red.getAttribute('aria-label'), red.getAttribute('target'), red.getAttribute('rel')])).toEqual([
        ['Facebook', '_blank', 'noopener noreferrer'],
        ['TikTok', '_blank', 'noopener noreferrer'],
      ]);
      expect(textos('[data-columna="sitio"] a')).toEqual(['Carta', 'Locales']);
      expect(textos('[data-columna="horario"] dt')).toEqual(['Lunes a jueves']);
    });

    it('la franja legal lleva © año y razón social, y solo los enlaces publicados con el libro destacado y externo', async () => {
      await mostrar([], { marco: completo });
      expect(texto('.legal > span')).toBe(`© ${new Date().getFullYear()} Inversiones Don Lucho S.A.C.`);
      const legales = Array.from(elemento().querySelectorAll('.enlaces-legales a'));
      expect(legales.map((legal) => [legal.textContent?.trim(), legal.classList.contains('destacado'), legal.getAttribute('target')])).toEqual([
        ['Libro de reclamaciones', true, '_blank'],
        ['Política de privacidad', false, null],
      ]);
      expect(buscar('.nombre-grande')?.getAttribute('aria-hidden')).toBe('true');
    });

    it('una columna sin datos no se pinta', async () => {
      await mostrar([], { marco: { nombre: 'Consultorio Rivera', contacto: { correo: 'cita@rivera.pe' }, navegacion: [enlace('Eventos', '/eventos', null, false)], legales: {} } });
      expect(Array.from(elemento().querySelectorAll('footer [data-columna]')).map((columna) => columna.getAttribute('data-columna'))).toEqual(['contacto']);
      expect(texto('.legal > span')).toBe(`© ${new Date().getFullYear()} Consultorio Rivera`);
      expect(buscar('.enlaces-legales')).toBeNull();
      expect(buscar('[data-cabecera] nav')).toBeNull();
    });
  });
});
