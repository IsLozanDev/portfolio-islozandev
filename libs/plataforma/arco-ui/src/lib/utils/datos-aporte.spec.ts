import { DATOS_APORTE_AUD, DATOS_APORTE_PER } from '../../testing/solicitudes-de-prueba';
import { textoDeValor, vistaDeAporte } from './datos-aporte';

describe('vista de los datos de un aporte (spec 67)', () => {
  it('PER: los campos sueltos como lista de campo y valor, con etiqueta, fecha de día y lista de textos', () => {
    expect(vistaDeAporte(DATOS_APORTE_PER).campos).toEqual([
      { clave: 'nombres', etiqueta: 'Nombres', valor: 'Juana' },
      { clave: 'apellido_paterno', etiqueta: 'Apellido paterno', valor: 'Quispe' },
      { clave: 'fecha_nacimiento', etiqueta: 'Fecha nacimiento', valor: '14/05/1990' },
      { clave: 'roles', etiqueta: 'Roles', valor: 'CLIENTE' },
    ]);
  });

  it('PER: las listas de objetos como tablas con una columna por clave y la lista vacía como «Sin registros»', () => {
    const [contactos, direcciones, consentimientos] = vistaDeAporte(DATOS_APORTE_PER).bloques;
    if (contactos.tipo !== 'tabla' || consentimientos.tipo !== 'tabla') throw new Error('se esperaban tablas');

    expect(contactos.columnas.map(({ titulo, movil }) => [titulo, movil])).toEqual([
      ['Tipo', 'titulo'],
      ['Valor', 'detalle'],
      ['Principal', 'detalle'],
    ]);
    expect(contactos.filas).toEqual([
      { tipo: 'CORREO', valor: 'juana@correo.pe', principal: 'Sí' },
      { tipo: 'TELEFONO', valor: '+51987654321', principal: 'No' },
    ]);
    expect(direcciones).toEqual({ tipo: 'vacia', clave: 'direcciones', etiqueta: 'Direcciones' });
    expect(consentimientos.columnas.map(({ titulo }) => titulo)).toContain('Versión texto');
    expect(consentimientos.filas[0]['otorgado_en']).toMatch(/^1\/09\/26, 10:30/);
  });

  it('AUD: el rango como campos, los accesos como tabla y el aviso solo con truncado', () => {
    const vista = vistaDeAporte(DATOS_APORTE_AUD);
    expect(vista.campos.map(({ etiqueta, valor }) => `${etiqueta}=${valor}`)).toEqual(['Desde=12/10/2025', 'Hasta=12/10/2026']);
    expect(vista.bloques.map(({ tipo, etiqueta }) => `${tipo}:${etiqueta}`)).toEqual(['tabla:Accesos']);
    expect(vista.truncado).toBe(false);
    expect(vistaDeAporte({ ...DATOS_APORTE_AUD, truncado: true }).truncado).toBe(true);
  });

  it('un objeto anidado va como grupo con sus datos, que se pintan con la misma vista', () => {
    const pedido = { codigo_pedido: 'P-1', pagado: true };
    const [grupo] = vistaDeAporte({ pedido }).bloques;
    expect(grupo).toEqual({ tipo: 'grupo', clave: 'pedido', etiqueta: 'Pedido', datos: pedido });
    expect(vistaDeAporte(pedido).campos.map(({ etiqueta, valor }) => `${etiqueta}=${valor}`)).toEqual(['Código pedido=P-1', 'Pagado=Sí']);
  });

  it('dentro de una celda nada sale como JSON: objetos como «Campo: valor», listas de objetos como conteo, vacíos como raya', () => {
    expect(textoDeValor({ calle: 'Av. Sol', numero: 12 })).toBe('Calle: Av. Sol · Número: 12');
    expect(textoDeValor([{ a: 1 }, { a: 2 }])).toBe('2 registros');
    expect(textoDeValor([])).toBe('Sin registros');
    expect([textoDeValor(null), textoDeValor(''), textoDeValor(undefined)]).toEqual(['—', '—', '—']);
  });
});
