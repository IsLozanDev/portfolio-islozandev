import { FormArray } from '@angular/forms';
import { CATALOGO_BLOQUES } from '../models/catalogo-bloques';
import {
  contenidoDeFormulario,
  crearFormularioBloque,
  formularioGaleria,
  formularioHero,
  formularioLlamadaAccion,
  formularioMapa,
  formularioTexto,
  grupoImagenGaleria,
  moverEnLista,
} from './formularios-bloque';

const ARCHIVO = '0193f3a0-0000-7000-8000-000000000a01';

describe('formularios de bloque (spec 84b)', () => {
  it('cada tipo abre inválido con su contenido inicial', () => {
    for (const [tipo, entrada] of Object.entries(CATALOGO_BLOQUES)) {
      const grupo = crearFormularioBloque(tipo as keyof typeof CATALOGO_BLOQUES, entrada.contenidoInicial());
      expect(grupo.invalid, tipo).toBe(true);
    }
  });

  it('hero: sin imagen ni botón es válido y el contenido no los lleva', () => {
    const grupo = formularioHero({ titulo: ' Pollo a la brasa ', subtitulo: '' });
    expect(grupo.valid).toBe(true);
    expect(contenidoDeFormulario(grupo)).toEqual({ titulo: 'Pollo a la brasa' });
  });

  it('hero: una imagen sin texto alternativo lo invalida; con texto, viaja completa', () => {
    const grupo = formularioHero({ titulo: 'X' });
    grupo.controls.imagen.controls.archivo_id.setValue(ARCHIVO);
    expect(grupo.controls.imagen.controls.alt.hasError('required')).toBe(true);
    grupo.controls.imagen.controls.alt.setValue('Fachada');
    expect(grupo.valid).toBe(true);
    expect(contenidoDeFormulario(grupo)).toEqual({ titulo: 'X', imagen: { archivo_id: ARCHIVO, alt: 'Fachada' } });
  });

  it('hero: un botón con texto pide enlace válido', () => {
    const grupo = formularioHero({ titulo: 'X' });
    grupo.controls.accion.controls.texto.setValue('Ver la carta');
    expect(grupo.controls.accion.controls.enlace.hasError('required')).toBe(true);
    grupo.controls.accion.controls.enlace.setValue('javascript:alert(1)');
    expect(grupo.controls.accion.controls.enlace.hasError('enlace')).toBe(true);
    grupo.controls.accion.controls.enlace.setValue('/carta');
    expect(grupo.valid).toBe(true);
  });

  it('texto: rechaza etiquetas HTML y acepta «2 < 3»', () => {
    const grupo = formularioTexto({ cuerpo: '<script>alert(1)</script>' });
    expect(grupo.controls.cuerpo.hasError('sinHtml')).toBe(true);
    grupo.controls.cuerpo.setValue('2 < 3 y **negrita**');
    expect(grupo.valid).toBe(true);
  });

  it('galería: sin imágenes es inválida; cada imagen necesita archivo y texto alternativo', () => {
    const grupo = formularioGaleria({ imagenes: [] });
    expect(grupo.invalid).toBe(true);
    grupo.controls.imagenes.push(grupoImagenGaleria({ archivo_id: ARCHIVO, alt: '' }));
    expect(grupo.invalid).toBe(true);
    grupo.controls.imagenes.at(0).controls.alt.setValue('Salón');
    expect(contenidoDeFormulario(grupo)).toEqual({ imagenes: [{ archivo_id: ARCHIVO, alt: 'Salón' }] });
  });

  it('mapa: coordenadas en rango y zoom entero de 1 a 20', () => {
    const grupo = formularioMapa({ direccion: 'Av. La Mar 1234', latitud: -12.1, longitud: -200, zoom: 16.5 });
    expect(grupo.controls.longitud.hasError('min')).toBe(true);
    expect(grupo.controls.zoom.hasError('entero')).toBe(true);
  });

  it('llamada a la acción exige el botón completo', () => {
    const grupo = formularioLlamadaAccion({ titulo: 'Reserve', accion: { texto: 'Llamar', enlace: '' } });
    expect(grupo.controls.accion.controls.enlace.hasError('required')).toBe(true);
  });

  it('moverEnLista cambia el orden sin salirse de los bordes', () => {
    const lista = new FormArray([grupoImagenGaleria({ alt: 'a' }), grupoImagenGaleria({ alt: 'b' })]);
    moverEnLista(lista, 0, 1);
    expect(lista.controls.map((control) => control.value.alt)).toEqual(['b', 'a']);
    moverEnLista(lista, 1, 2);
    expect(lista.controls.map((control) => control.value.alt)).toEqual(['b', 'a']);
  });
});
