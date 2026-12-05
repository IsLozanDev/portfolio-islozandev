import { Dominio, MENSAJE_PLAZO_VENCIDO, type EstadoDominio, type RegistroDns } from '../src/domain/dominio.js';
import { TransicionDominioInvalidaError } from '../src/domain/errores.js';
import { EVENTOS_CMS } from '../src/domain/eventos-cms.js';
import { Host } from '../src/domain/host.js';

const REGISTRADO_EN = new Date('2026-12-01T10:00:00Z');
const MINUTO_MS = 60 * 1000;
const HORA_MS = 60 * MINUTO_MS;
const despuesDe = (milisegundos: number) => new Date(REGISTRADO_EN.getTime() + milisegundos);

const REGISTROS: RegistroDns[] = [
  { tipo: 'CNAME', nombre: 'www.polleriadonlucho.pe', valor: 'cname.sazonpos.pe' },
  { tipo: 'TXT', nombre: '_vitrina.www.polleriadonlucho.pe', valor: 'vitrina-verificacion=abc' },
];

const datosBase = (host: string) => ({
  id: 'dominio-1',
  tenantId: 'tenant-a',
  sitioId: 'sitio-1',
  productoCodigo: 'REST',
  host: Host.crear(host),
  ahora: REGISTRADO_EN,
});

const propio = () => Dominio.registrarPropio({ ...datosBase('www.polleriadonlucho.pe'), registrosDns: REGISTROS });

/** Lleva un dominio propio recién registrado al estado pedido, sin eventos pendientes. */
function propioEn(estado: EstadoDominio): Dominio {
  const dominio = propio();
  if (estado === 'VERIFICADO' || estado === 'ACTIVO') dominio.marcarVerificado(REGISTRADO_EN);
  if (estado === 'ACTIVO') dominio.activar(REGISTRADO_EN);
  if (estado === 'ERROR') dominio.fallar('sin registros', REGISTRADO_EN);
  if (estado === 'RETIRADO') dominio.retirar(REGISTRADO_EN);
  dominio.pullEvents();
  return dominio;
}

const tiposDeEvento = (dominio: Dominio) => dominio.pullEvents().map((evento) => evento.eventType);

describe('Dominio: creación', () => {
  it('el subdominio de la plataforma nace ACTIVO, en versión 1 y sin evento (TR-CA-289)', () => {
    const dominio = Dominio.subdominioActivo(datosBase('donlucho.sazonpos.pe'));
    expect(dominio).toMatchObject({ estado: 'ACTIVO', tipo: 'SUBDOMINIO', host: 'donlucho.sazonpos.pe', version: 1 });
    expect(dominio.activadoEn).toEqual(REGISTRADO_EN);
    expect(dominio.registrosDns).toEqual([]);
    expect(dominio.pullEvents()).toEqual([]);
  });

  it('el propio nace PENDIENTE_DNS con sus registros y el plazo desde ahora, y publica cms.dominio.registrado (TR-CA-290)', () => {
    const dominio = propio();
    expect(dominio).toMatchObject({ estado: 'PENDIENTE_DNS', tipo: 'PROPIO', version: 1 });
    expect(dominio.registrosDns).toEqual(REGISTROS);
    expect(dominio.verificacionDesde).toEqual(REGISTRADO_EN);
    const [evento] = dominio.pullEvents();
    expect(evento).toMatchObject({
      eventType: EVENTOS_CMS.dominioRegistrado,
      aggregateType: 'cms_dominio',
      payload: { dominio_id: 'dominio-1', sitio_id: 'sitio-1', producto_codigo: 'REST', host: 'www.polleriadonlucho.pe', tipo: 'PROPIO' },
    });
  });

  it('reconstituir copia los registros: cambiar la entrada no cambia el agregado', () => {
    const original = propio();
    const registros = original.registrosDns.map((registro) => ({ ...registro }));
    const dominio = Dominio.reconstituir('dominio-1', 3, {
      tenantId: 'tenant-a',
      sitioId: 'sitio-1',
      productoCodigo: 'REST',
      host: original.host,
      tipo: 'PROPIO',
      estado: 'PENDIENTE_DNS',
      registrosDns: registros,
      verificacionDesde: REGISTRADO_EN,
      ultimaVerificacionEn: null,
      verificadoEn: null,
      activadoEn: null,
      ultimoError: null,
      creadoEn: REGISTRADO_EN,
      actualizadoEn: REGISTRADO_EN,
    });
    registros[0].valor = 'otro';
    expect(dominio.registrosDns[0].valor).toBe('cname.sazonpos.pe');
    expect(dominio.version).toBe(3);
  });
});

describe('Dominio: transiciones permitidas', () => {
  it('PENDIENTE_DNS → VERIFICADO sin evento, con verificado_en', () => {
    const dominio = propioEn('PENDIENTE_DNS');
    dominio.marcarVerificado(despuesDe(HORA_MS));
    expect(dominio.estado).toBe('VERIFICADO');
    expect(dominio.verificadoEn).toEqual(despuesDe(HORA_MS));
    expect(dominio.version).toBe(2);
    expect(dominio.pullEvents()).toEqual([]);
  });

  it('VERIFICADO → ACTIVO con activado_en y cms.dominio.activado', () => {
    const dominio = propioEn('VERIFICADO');
    dominio.activar(despuesDe(HORA_MS));
    expect(dominio.estado).toBe('ACTIVO');
    expect(dominio.activadoEn).toEqual(despuesDe(HORA_MS));
    expect(tiposDeEvento(dominio)).toEqual([EVENTOS_CMS.dominioActivado]);
  });

  it('PENDIENTE_DNS → ERROR con ultimo_error y cms.dominio.fallido', () => {
    const dominio = propioEn('PENDIENTE_DNS');
    dominio.fallar('sin CNAME', despuesDe(HORA_MS));
    expect(dominio).toMatchObject({ estado: 'ERROR', ultimoError: 'sin CNAME' });
    expect(tiposDeEvento(dominio)).toEqual([EVENTOS_CMS.dominioFallido]);
  });

  it.each<EstadoDominio>(['PENDIENTE_DNS', 'ERROR'])('«Verificar de nuevo» devuelve %s a PENDIENTE_DNS, reinicia el plazo y borra el error', (estado) => {
    const dominio = propioEn(estado);
    dominio.reiniciarVerificacion(despuesDe(80 * HORA_MS));
    expect(dominio).toMatchObject({ estado: 'PENDIENTE_DNS', ultimoError: null });
    expect(dominio.verificacionDesde).toEqual(despuesDe(80 * HORA_MS));
    expect(dominio.pullEvents()).toEqual([]);
  });

  it.each<EstadoDominio>(['PENDIENTE_DNS', 'VERIFICADO', 'ACTIVO', 'ERROR'])('un dominio propio %s se retira con cms.dominio.retirado', (estado) => {
    const dominio = propioEn(estado);
    dominio.retirar(despuesDe(HORA_MS));
    expect(dominio.estado).toBe('RETIRADO');
    expect(dominio.actualizadoEn).toEqual(despuesDe(HORA_MS));
    expect(tiposDeEvento(dominio)).toEqual([EVENTOS_CMS.dominioRetirado]);
  });

  it('registrar un intento guarda ultima_verificacion_en y sube la versión sin cambiar el estado', () => {
    const dominio = propioEn('PENDIENTE_DNS');
    const versionAntes = dominio.version;
    dominio.registrarIntento(despuesDe(10 * MINUTO_MS));
    expect(dominio.ultimaVerificacionEn).toEqual(despuesDe(10 * MINUTO_MS));
    expect(dominio.estado).toBe('PENDIENTE_DNS');
    expect(dominio.version).toBe(versionAntes + 1);
  });
});

describe('Dominio: transiciones prohibidas', () => {
  const PROHIBIDAS: Array<[EstadoDominio, string, (dominio: Dominio) => void]> = [
    ['VERIFICADO', 'verificar', (dominio) => dominio.marcarVerificado(REGISTRADO_EN)],
    ['ACTIVO', 'verificar', (dominio) => dominio.marcarVerificado(REGISTRADO_EN)],
    ['ERROR', 'verificar', (dominio) => dominio.marcarVerificado(REGISTRADO_EN)],
    ['RETIRADO', 'verificar', (dominio) => dominio.marcarVerificado(REGISTRADO_EN)],
    ['PENDIENTE_DNS', 'activar', (dominio) => dominio.activar(REGISTRADO_EN)],
    ['ACTIVO', 'activar', (dominio) => dominio.activar(REGISTRADO_EN)],
    ['ERROR', 'activar', (dominio) => dominio.activar(REGISTRADO_EN)],
    ['RETIRADO', 'activar', (dominio) => dominio.activar(REGISTRADO_EN)],
    ['VERIFICADO', 'fallar', (dominio) => dominio.fallar('x', REGISTRADO_EN)],
    ['ACTIVO', 'fallar', (dominio) => dominio.fallar('x', REGISTRADO_EN)],
    ['ERROR', 'fallar', (dominio) => dominio.fallar('x', REGISTRADO_EN)],
    ['RETIRADO', 'fallar', (dominio) => dominio.fallar('x', REGISTRADO_EN)],
    ['VERIFICADO', 'reiniciar', (dominio) => dominio.reiniciarVerificacion(REGISTRADO_EN)],
    ['ACTIVO', 'reiniciar', (dominio) => dominio.reiniciarVerificacion(REGISTRADO_EN)],
    ['RETIRADO', 'reiniciar', (dominio) => dominio.reiniciarVerificacion(REGISTRADO_EN)],
    ['RETIRADO', 'retirar', (dominio) => dominio.retirar(REGISTRADO_EN)],
  ];

  it.each(PROHIBIDAS)('un dominio %s no puede %s: TRANSICION_DOMINIO_INVALIDA', (estado, _accion, transicion) => {
    const dominio = propioEn(estado);
    expect(() => transicion(dominio)).toThrow(TransicionDominioInvalidaError);
    expect(dominio.estado).toBe(estado);
  });

  it('el subdominio de la plataforma no se retira', () => {
    const subdominio = Dominio.subdominioActivo(datosBase('donlucho.sazonpos.pe'));
    expect(() => subdominio.retirar(REGISTRADO_EN)).toThrow(TransicionDominioInvalidaError);
    expect(subdominio.estado).toBe('ACTIVO');
  });
});

describe('Dominio: plazo de verificación DNS (72 h)', () => {
  it('a las 72 h y un minuto sin verificar pasa a ERROR con ultimo_error', () => {
    const dominio = propioEn('PENDIENTE_DNS');
    expect(dominio.vencerSiCorresponde(despuesDe(72 * HORA_MS + MINUTO_MS))).toBe(true);
    expect(dominio).toMatchObject({ estado: 'ERROR', ultimoError: MENSAJE_PLAZO_VENCIDO });
    expect(tiposDeEvento(dominio)).toEqual([EVENTOS_CMS.dominioFallido]);
  });

  it.each([
    ['71 h 59 min', 71 * HORA_MS + 59 * MINUTO_MS],
    ['72 h justas', 72 * HORA_MS],
  ])('a las %s sigue PENDIENTE_DNS', (_caso, transcurrido) => {
    const dominio = propioEn('PENDIENTE_DNS');
    expect(dominio.vencerSiCorresponde(despuesDe(transcurrido))).toBe(false);
    expect(dominio.estado).toBe('PENDIENTE_DNS');
    expect(dominio.pullEvents()).toEqual([]);
  });

  it('el plazo se cuenta desde el último «Verificar de nuevo»', () => {
    const dominio = propioEn('ERROR');
    dominio.reiniciarVerificacion(despuesDe(100 * HORA_MS));
    expect(dominio.vencerSiCorresponde(despuesDe(171 * HORA_MS))).toBe(false);
    expect(dominio.vencerSiCorresponde(despuesDe(172 * HORA_MS + MINUTO_MS))).toBe(true);
  });

  it.each<EstadoDominio>(['VERIFICADO', 'ACTIVO', 'RETIRADO'])('un dominio %s no vence', (estado) => {
    expect(propioEn(estado).plazoVencido(despuesDe(1000 * HORA_MS))).toBe(false);
  });

  it('el subdominio de la plataforma no vence', () => {
    expect(Dominio.subdominioActivo(datosBase('donlucho.sazonpos.pe')).plazoVencido(despuesDe(1000 * HORA_MS))).toBe(false);
  });
});
