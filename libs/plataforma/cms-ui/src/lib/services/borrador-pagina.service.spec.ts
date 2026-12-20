import { TestBed } from '@angular/core/testing';
import { bloqueTextoDePrueba, paginaDetalleDePrueba } from '../../testing/pagina-de-prueba';
import { BLOQUES_MAXIMOS, BorradorPaginaService } from './borrador-pagina.service';

const PUBLICADA = { numero: 1, titulo: 'Inicio publicado', bloques: [bloqueTextoDePrueba({ id: 'publicado' })] };

describe('BorradorPaginaService (spec 84b)', () => {
  let borrador: BorradorPaginaService;
  const ids = () => borrador.bloques().map((bloque) => bloque.id);

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [BorradorPaginaService] });
    borrador = TestBed.inject(BorradorPaginaService);
    borrador.cargar(paginaDetalleDePrueba());
  });

  it('parte del borrador si existe y sin cambios', () => {
    expect(borrador.titulo()).toBe('Nuestros especialistas');
    expect(borrador.slug()).toBe('especialistas');
    expect(borrador.bloques()).toHaveLength(1);
    expect(borrador.hayCambios()).toBe(false);
  });

  it('sin borrador parte de la versión publicada', () => {
    borrador.cargar(paginaDetalleDePrueba({ borrador: null, publicada: PUBLICADA }));
    expect(borrador.titulo()).toBe('Inicio publicado');
    expect(ids()).toEqual(['publicado']);
  });

  it('agregar, cambiar y quitar marcan cambios; descartar vuelve a lo guardado', () => {
    borrador.agregar('mapa', { direccion: 'Av. Larco 345' });
    expect(borrador.bloques()).toHaveLength(2);
    expect(borrador.bloques()[1].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(borrador.hayCambios()).toBe(true);

    borrador.cambiar(0, { cuerpo: 'Otro texto' });
    expect(borrador.bloques()[0].contenido).toEqual({ cuerpo: 'Otro texto' });

    borrador.quitar(1);
    borrador.descartarCambios();
    expect(borrador.bloques()).toEqual([bloqueTextoDePrueba()]);
    expect(borrador.hayCambios()).toBe(false);
  });

  it('cambiar el título marca cambios y volver al original los quita', () => {
    borrador.cambiarDatos('Especialistas', 'especialistas');
    expect(borrador.hayCambios()).toBe(true);
    borrador.cambiarDatos('Nuestros especialistas', 'especialistas');
    expect(borrador.hayCambios()).toBe(false);
  });

  it('mover cambia el orden', () => {
    borrador.agregar('mapa', {});
    borrador.agregar('hero', {});
    const [primero, segundo, tercero] = ids();
    borrador.mover(2, 0);
    expect(ids()).toEqual([tercero, primero, segundo]);
    borrador.mover(0, 5);
    expect(ids()).toEqual([tercero, primero, segundo]);
  });

  it(`con ${BLOQUES_MAXIMOS} bloques queda completo y no agrega más`, () => {
    for (let indice = 1; indice < BLOQUES_MAXIMOS + 2; indice++) borrador.agregar('texto', { cuerpo: `${indice}` });
    expect(borrador.bloques()).toHaveLength(BLOQUES_MAXIMOS);
    expect(borrador.completo()).toBe(true);
  });

  it('el error de un bloque lo sigue al moverlo y se limpia al cambiarlo', () => {
    borrador.agregar('mapa', {});
    const idMapa = ids()[1];
    borrador.marcarError(1, 'Bloque 2, direccion: requerido');
    borrador.mover(1, 0);
    expect(borrador.errorDeBloque()).toEqual({ bloqueId: idMapa, mensaje: 'Bloque 2, direccion: requerido' });
    borrador.cambiar(0, { direccion: 'Av. Larco 345' });
    expect(borrador.errorDeBloque()).toBeNull();
  });

  it('la carga de guardado lleva título recortado, bloques y la versión leída', () => {
    borrador.cambiarDatos('  Equipo  ', 'equipo');
    expect(borrador.cargaGuardar()).toEqual({ titulo: 'Equipo', slug: 'equipo', bloques: [bloqueTextoDePrueba()], version: 1 });
  });

  it('84d: agregar y cambiar guardan el ancla; sin ancla el bloque no lleva la clave', () => {
    borrador.agregar('mapa', { direccion: 'Av. Larco 345' }, { ancla: 'contacto' });
    expect(borrador.bloques()[1].ancla).toBe('contacto');
    expect(borrador.anclasSalvo(0)).toEqual(['contacto']);
    expect(borrador.anclasSalvo(1)).toEqual([]);

    borrador.cambiar(1, { direccion: 'Av. Larco 345' });
    expect(borrador.bloques()[1]).not.toHaveProperty('ancla');
    expect(borrador.cargaGuardar().bloques[1]).not.toHaveProperty('ancla');
  });

  it('84e: el fondo del tipo no se guarda; otro sí, y volver al del tipo quita la clave', () => {
    borrador.agregar('hero', { titulo: 'Hola' }, { fondo: 'suave' });
    expect(borrador.bloques()[1]).not.toHaveProperty('fondo');

    borrador.cambiar(1, { titulo: 'Hola' }, { fondo: 'secundario' });
    expect(borrador.bloques()[1].fondo).toBe('secundario');

    borrador.cambiar(1, { titulo: 'Hola' }, { fondo: '#1e3a5f', ancla: 'inicio' });
    expect(borrador.bloques()[1]).toMatchObject({ fondo: '#1e3a5f', ancla: 'inicio' });

    borrador.cambiar(1, { titulo: 'Hola' }, { fondo: 'suave' });
    expect(borrador.bloques()[1]).not.toHaveProperty('fondo');
  });

  it('84e: aceptar un bloque sin cambios con el fondo de su tipo no deja la página con cambios', () => {
    const [guardado] = borrador.bloques();
    borrador.cambiar(0, guardado.contenido, { fondo: 'ninguno' });
    expect(borrador.hayCambios()).toBe(false);
  });
});
