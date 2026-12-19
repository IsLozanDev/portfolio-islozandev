import { ComprobarEsquemasAlArrancar } from '../src/application/comprobar-esquemas-al-arrancar.js';
import { ConsultarCatalogoEventos } from '../src/application/consultar-catalogo-eventos.js';
import type { ModoArranqueEsquemas, PoliticaArranque } from '../src/application/modo-arranque.js';
import { RegistrarEsquemas } from '../src/application/registrar-esquemas.js';
import { SincronizarSuscripciones } from '../src/application/sincronizar-suscripciones.js';
import { PROBLEMAS_CONTRATO, verificarContrato } from '../src/domain/contrato-esquemas.js';
import { EsquemasRechazadosError, EsquemasSinRegistrarError, SuscripcionSinDeclararError, TipoDeEventoNoEncontradoError } from '../src/domain/errores.js';
import { CatalogoEnMemoria, CITA_V1, CITA_V2, CITA_V3_SIN_PROFESIONAL, declarar, objeto } from './support/catalogo-en-memoria.js';

const CANCELADA_V1 = declarar('cita.cancelada', 1, objeto({ motivo: { type: 'string' } }));

interface Aviso {
  mensaje: string;
  datos: Record<string, unknown>;
}

function politica(modo: ModoArranqueEsquemas): PoliticaArranque & { avisos: Aviso[] } {
  const avisos: Aviso[] = [];
  return { modo, avisos, avisar: (mensaje, datos) => avisos.push({ mensaje, datos }) };
}

describe('RegistrarEsquemas (TR-RF-094)', () => {
  let catalogo: CatalogoEnMemoria;
  let registrar: RegistrarEsquemas;

  beforeEach(() => {
    catalogo = new CatalogoEnMemoria();
    registrar = new RegistrarEsquemas(catalogo);
  });

  it('registra las versiones nuevas y la segunda corrida informa 0 cambios (TR-RNF-120)', async () => {
    const declaraciones = [CITA_V1, CANCELADA_V1];

    expect(await registrar.ejecutar({ declaraciones })).toEqual({ nuevas: ['cita.cancelada@1', 'cita.creada@1'], sinCambio: 0, soloVerificado: false });
    expect(await registrar.ejecutar({ declaraciones })).toEqual({ nuevas: [], sinCambio: 2, soloVerificado: false });
    expect(catalogo.esquemas).toHaveLength(2);
  });

  it('TR-CA-231: con v1 registrada, v2 con el opcional modalidad queda aceptada', async () => {
    await registrar.ejecutar({ declaraciones: [CITA_V1] });

    expect((await registrar.ejecutar({ declaraciones: [CITA_V2] })).nuevas).toEqual(['cita.creada@2']);
  });

  it('TR-CA-232: v3 sin el obligatorio profesional_id se rechaza con el campo y la regla, y no escribe nada', async () => {
    await registrar.ejecutar({ declaraciones: [CITA_V1, CITA_V2] });

    const intento = registrar.ejecutar({ declaraciones: [CANCELADA_V1, CITA_V3_SIN_PROFESIONAL] });

    await expect(intento).rejects.toThrow(EsquemasRechazadosError);
    await expect(intento).rejects.toThrow('cita.creada@3 INCOMPATIBLE: profesional_id CAMPO_OBLIGATORIO_ELIMINADO (contra v1), profesional_id CAMPO_OBLIGATORIO_ELIMINADO (contra v2)');
    expect(catalogo.esquemas.map(({ tipo, version }) => `${tipo}@${version}`)).toEqual(['cita.creada@1', 'cita.creada@2']);
  });

  it('una versión ya registrada con otro esquema falla sin escribir las demás', async () => {
    await registrar.ejecutar({ declaraciones: [CITA_V1] });
    const v1Cambiada = declarar('cita.creada', 1, objeto({ fecha_hora: { type: 'string' } }));

    await expect(registrar.ejecutar({ declaraciones: [v1Cambiada, CANCELADA_V1] })).rejects.toThrow('cita.creada@1 DIFIERE');
    expect(catalogo.esquemas).toHaveLength(1);
  });

  it('un hueco de versión (v1 a v3) falla sin escribir', async () => {
    await registrar.ejecutar({ declaraciones: [CITA_V1] });

    await expect(registrar.ejecutar({ declaraciones: [declarar('cita.creada', 3, CITA_V2.esquema)] })).rejects.toThrow('cita.creada@3 HUECO_DE_VERSION');
    expect(catalogo.esquemas).toHaveLength(1);
  });

  it('con soloVerificar decide igual pero no escribe', async () => {
    expect(await registrar.ejecutar({ declaraciones: [CITA_V1], soloVerificar: true })).toEqual({ nuevas: ['cita.creada@1'], sinCambio: 0, soloVerificado: true });
    expect(catalogo.esquemas).toEqual([]);
    await expect(registrar.ejecutar({ declaraciones: [declarar('cita.creada', 2, CITA_V1.esquema)], soloVerificar: true })).rejects.toThrow(EsquemasRechazadosError);
  });
});

describe('ComprobarEsquemasAlArrancar', () => {
  let catalogo: CatalogoEnMemoria;

  beforeEach(async () => {
    catalogo = new CatalogoEnMemoria();
    await new RegistrarEsquemas(catalogo).ejecutar({ declaraciones: [CITA_V1] });
  });

  it('no hace nada si cada declaración está registrada idéntica', async () => {
    const estricta = politica('estricto');

    await expect(new ComprobarEsquemasAlArrancar(catalogo, estricta).ejecutar([CITA_V1])).resolves.toBeUndefined();
    expect(estricta.avisos).toEqual([]);
  });

  it('en modo estricto, una declaración que falta o difiere detiene el arranque y nombra cuáles', async () => {
    const comprobar = new ComprobarEsquemasAlArrancar(catalogo, politica('estricto'));
    const v1Cambiada = declarar('cita.creada', 1, objeto({ fecha_hora: { type: 'string' } }));

    await expect(comprobar.ejecutar([CITA_V1, CANCELADA_V1])).rejects.toThrow(EsquemasSinRegistrarError);
    await expect(comprobar.ejecutar([v1Cambiada, CANCELADA_V1])).rejects.toThrow('cita.creada@1, cita.cancelada@1');
  });

  it('en modo aviso arranca y registra el error', async () => {
    const aviso = politica('aviso');

    await expect(new ComprobarEsquemasAlArrancar(catalogo, aviso).ejecutar([CITA_V1, CANCELADA_V1])).resolves.toBeUndefined();
    expect(aviso.avisos).toEqual([{ mensaje: expect.stringContaining('cita.cancelada@1'), datos: { codigo: 'ESQUEMAS_SIN_REGISTRAR', diferencias: ['cita.cancelada@1'] } }]);
  });
});

describe('SincronizarSuscripciones', () => {
  let catalogo: CatalogoEnMemoria;
  const AGENDA = { tipo: 'cita.creada', consumidor: 'agenda' };
  const AVISOS = { tipo: 'cita.cancelada', consumidor: 'avisos' };
  const declaraciones = [CITA_V1, CANCELADA_V1];

  beforeEach(() => {
    catalogo = new CatalogoEnMemoria();
  });

  it('deja en la tabla las suscripciones del proceso y repetirlo no cambia nada', async () => {
    const sincronizar = new SincronizarSuscripciones(catalogo, politica('estricto'));

    expect(await sincronizar.ejecutar({ proceso: 'worker', suscripciones: [AGENDA, AVISOS], declaraciones })).toEqual({ agregadas: 2, borradas: 0 });
    expect(await sincronizar.ejecutar({ proceso: 'worker', suscripciones: [AGENDA, AVISOS], declaraciones })).toEqual({ agregadas: 0, borradas: 0 });
    expect(catalogo.suscripciones).toEqual([{ ...AGENDA, proceso: 'worker' }, { ...AVISOS, proceso: 'worker' }]);
  });

  it('un consumidor retirado desaparece al reiniciar, sin tocar las filas de otro proceso', async () => {
    const sincronizar = new SincronizarSuscripciones(catalogo, politica('estricto'));
    const DE_LA_API = { tipo: 'cita.creada', consumidor: 'tablero' };
    await sincronizar.ejecutar({ proceso: 'api', suscripciones: [DE_LA_API], declaraciones });
    await sincronizar.ejecutar({ proceso: 'worker', suscripciones: [AGENDA, AVISOS], declaraciones });

    expect(await sincronizar.ejecutar({ proceso: 'worker', suscripciones: [AGENDA], declaraciones })).toEqual({ agregadas: 0, borradas: 1 });
    expect(catalogo.suscripciones).toEqual([{ ...DE_LA_API, proceso: 'api' }, { ...AGENDA, proceso: 'worker' }]);
  });

  it('en modo estricto, una suscripción a un tipo sin declarar detiene el arranque y no escribe', async () => {
    const sincronizar = new SincronizarSuscripciones(catalogo, politica('estricto'));

    const intento = sincronizar.ejecutar({ proceso: 'worker', suscripciones: [AGENDA, AVISOS], declaraciones: [CITA_V1] });

    await expect(intento).rejects.toThrow(SuscripcionSinDeclararError);
    await expect(intento).rejects.toThrow('avisos:cita.cancelada');
    expect(catalogo.suscripciones).toEqual([]);
  });

  it('en modo aviso la registra igual y deja el error en el log', async () => {
    const aviso = politica('aviso');

    await new SincronizarSuscripciones(catalogo, aviso).ejecutar({ proceso: 'worker', suscripciones: [AVISOS], declaraciones: [CITA_V1] });

    expect(catalogo.suscripciones).toEqual([{ ...AVISOS, proceso: 'worker' }]);
    expect(aviso.avisos[0].datos).toEqual({ codigo: 'SUSCRIPCION_SIN_DECLARAR', suscripciones: ['avisos:cita.cancelada'] });
  });

  it('un tipo de un producto externo, registrado solo en la tabla, cuenta como declarado', async () => {
    await new RegistrarEsquemas(catalogo).ejecutar({ declaraciones: [CANCELADA_V1] });

    const resultado = await new SincronizarSuscripciones(catalogo, politica('estricto')).ejecutar({ proceso: 'worker', suscripciones: [AVISOS], declaraciones: [] });

    expect(resultado).toEqual({ agregadas: 1, borradas: 0 });
  });
});

describe('ConsultarCatalogoEventos', () => {
  let catalogo: CatalogoEnMemoria;
  let consultar: ConsultarCatalogoEventos;

  beforeEach(async () => {
    catalogo = new CatalogoEnMemoria();
    consultar = new ConsultarCatalogoEventos(catalogo);
    await new RegistrarEsquemas(catalogo).ejecutar({ declaraciones: [CITA_V1, CITA_V2, declarar('pedido.creado', 1, objeto({}), { productor: 'REST', publico: true })] });
    await new SincronizarSuscripciones(catalogo, politica('estricto')).ejecutar({
      proceso: 'worker',
      suscripciones: [
        { tipo: 'cita.creada', consumidor: 'recordatorios' },
        { tipo: 'cita.creada', consumidor: 'agenda' },
      ],
      declaraciones: [],
    });
  });

  it('lista cada tipo con productor, versiones en orden y consumidores', async () => {
    const tipos = await consultar.listar();

    expect(tipos.map(({ tipo, productor, publico, consumidores }) => ({ tipo, productor, publico, consumidores }))).toEqual([
      { tipo: 'cita.creada', productor: 'PSI', publico: false, consumidores: ['agenda', 'recordatorios'] },
      { tipo: 'pedido.creado', productor: 'REST', publico: true, consumidores: [] },
    ]);
    expect(tipos[0].versiones.map(({ version }) => version)).toEqual([1, 2]);
    expect(tipos[0].versiones[1].esquema).toEqual(CITA_V2.esquema);
  });

  it('filtra por tipo y por productor', async () => {
    expect((await consultar.listar({ productor: 'REST' })).map(({ tipo }) => tipo)).toEqual(['pedido.creado']);
    expect((await consultar.listar({ tipo: 'cita.creada' })).map(({ tipo }) => tipo)).toEqual(['cita.creada']);
    expect(await consultar.listar({ tipo: 'cita.creada', productor: 'REST' })).toEqual([]);
  });

  it('el detalle de un tipo que no existe da TIPO_DE_EVENTO_NO_ENCONTRADO', async () => {
    expect((await consultar.detalle('pedido.creado')).versiones).toHaveLength(1);
    await expect(consultar.detalle('pedido.anulado')).rejects.toThrow(TipoDeEventoNoEncontradoError);
  });
});

describe('verificarContrato (TR-RNF-117)', () => {
  it('sin problemas cuando cada declaración está publicada idéntica', () => {
    expect(verificarContrato([CITA_V2, CANCELADA_V1], [CITA_V1, CITA_V2, CANCELADA_V1])).toEqual([]);
  });

  it('falla si se edita el esquema de una versión publicada', () => {
    const v2Editada = declarar('cita.creada', 2, objeto({ fecha_hora: { type: 'string' }, profesional_id: { type: 'string' } }));
    expect(verificarContrato([v2Editada], [CITA_V1, CITA_V2])).toEqual([`cita.creada@2 ${PROBLEMAS_CONTRATO.difiere}`]);
  });

  it('falla si una declaración nueva no está en la instantánea', () => {
    expect(verificarContrato([CITA_V2, CANCELADA_V1], [CITA_V1])).toEqual([`cita.creada@2 ${PROBLEMAS_CONTRATO.sinPublicar}`, `cita.cancelada@1 ${PROBLEMAS_CONTRATO.sinPublicar}`]);
  });

  it('falla si una versión nueva rompe compatibilidad con las anteriores, esté o no publicada', () => {
    const ruptura = 'cita.creada@3 INCOMPATIBLE: profesional_id CAMPO_OBLIGATORIO_ELIMINADO (contra v1), profesional_id CAMPO_OBLIGATORIO_ELIMINADO (contra v2)';
    expect(verificarContrato([CITA_V3_SIN_PROFESIONAL], [CITA_V1, CITA_V2])).toEqual([`cita.creada@3 ${PROBLEMAS_CONTRATO.sinPublicar}`, ruptura]);
    expect(verificarContrato([CITA_V3_SIN_PROFESIONAL], [CITA_V1, CITA_V2, CITA_V3_SIN_PROFESIONAL])).toEqual([ruptura]);
  });

  it('falla si la versión declarada deja un hueco', () => {
    expect(verificarContrato([declarar('cita.creada', 3, CITA_V2.esquema)], [CITA_V1])).toEqual([`cita.creada@3 ${PROBLEMAS_CONTRATO.sinPublicar}`, 'cita.creada@3 HUECO_DE_VERSION']);
  });
});
