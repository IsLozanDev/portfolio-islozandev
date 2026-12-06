import { LOGO_ID, sitioDePrueba } from '../../testing/sitio-de-prueba';
import { aCargaMarca, cargarMarca, crearGrupoMarca, ERROR_COLOR } from './formulario-marca';

describe('formulario de marca', () => {
  it('carga la marca guardada sin cambios pendientes', () => {
    const grupo = crearGrupoMarca();
    grupo.markAsDirty();
    cargarMarca(grupo, sitioDePrueba().marca);

    expect(grupo.getRawValue()).toEqual({
      logoArchivoId: null,
      faviconArchivoId: null,
      colorPrimario: '#047857',
      colorSecundario: '#065f46',
      tipografia: 'Roboto',
    });
    expect(grupo.dirty).toBe(false);
    expect(grupo.valid).toBe(true);
  });

  it('el cuerpo del PUT lleva el logo pendiente, los colores en minúsculas y la versión leída', () => {
    const grupo = crearGrupoMarca();
    cargarMarca(grupo, sitioDePrueba().marca);
    grupo.patchValue({ logoArchivoId: LOGO_ID, colorPrimario: '#F5A623', tipografia: 'Lato' });

    expect(aCargaMarca(grupo, 2)).toEqual({
      logo_archivo_id: LOGO_ID,
      favicon_archivo_id: null,
      color_primario: '#f5a623',
      color_secundario: '#065f46',
      tipografia: 'Lato',
      version: 2,
    });
  });

  it('un color fuera de #rrggbb invalida el formulario', () => {
    const grupo = crearGrupoMarca();
    cargarMarca(grupo, sitioDePrueba().marca);
    grupo.controls.colorPrimario.setValue('#c0392');

    expect(grupo.controls.colorPrimario.errors).toEqual({ [ERROR_COLOR]: true });
    expect(grupo.valid).toBe(false);
  });
});
