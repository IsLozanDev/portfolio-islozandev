import { colorDeMuestra, crearGrupoFondo, elegirOpcionFondo, fondoDeGrupo } from './fondo-bloque';

const COLORES = { primario: '#A63A12', secundario: '#2b2118' };

describe('fondo-bloque (84e)', () => {
  it('cada muestra de la marca tiene su color; «Suave» es el 6 % del primario sobre blanco', () => {
    expect(colorDeMuestra('ninguno', COLORES)).toBe('#ffffff');
    expect(colorDeMuestra('suave', COLORES)).toBe('#faf3f1');
    expect(colorDeMuestra('primario', COLORES)).toBe('#a63a12');
    expect(colorDeMuestra('secundario', COLORES)).toBe('#2b2118');
  });

  it('un fondo de la marca abre con su opción y el color deshabilitado', () => {
    const grupo = crearGrupoFondo('suave');
    expect(grupo.controls.opcion.value).toBe('suave');
    expect(grupo.controls.color.disabled).toBe(true);
    expect(grupo.valid).toBe(true);
    expect(fondoDeGrupo(grupo)).toBe('suave');
  });

  it('un color propio abre con «Otro» y su color', () => {
    const grupo = crearGrupoFondo('#1e3a5f');
    expect(grupo.controls.opcion.value).toBe('otro');
    expect(grupo.controls.color.enabled).toBe(true);
    expect(fondoDeGrupo(grupo)).toBe('#1e3a5f');
  });

  it('pasar a «Otro» arranca con el color de la muestra anterior; salir lo deshabilita', () => {
    const grupo = crearGrupoFondo('secundario');
    elegirOpcionFondo(grupo, 'otro', COLORES);
    expect(grupo.controls.color.value).toBe('#2b2118');
    grupo.controls.color.setValue('#1E3A5F');
    expect(fondoDeGrupo(grupo)).toBe('#1e3a5f');

    grupo.controls.color.setValue('#12zz00');
    expect(grupo.invalid).toBe(true);
    elegirOpcionFondo(grupo, 'primario', COLORES);
    expect(grupo.valid).toBe(true);
    expect(fondoDeGrupo(grupo)).toBe('primario');
  });
});
