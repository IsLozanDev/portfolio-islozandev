import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import type { Clock } from '@vitrina/plataforma/kernel';
import type { ProveedorFe } from '../src/application/ports/proveedores-fe.js';
import type { ConsultaCdr, CredencialesPse } from '../src/application/ports/pse-ose.port.js';
import { CircuitBreaker } from '../src/infrastructure/pse/circuit-breaker.js';
import {
  PseSimulador,
  TOKEN_SIMULAR_NO_EXISTE,
  TOKEN_SIMULAR_YA_REGISTRADO,
} from '../src/infrastructure/pse/simulador/pse.simulador.js';
import { CODIGOS_CONSULTA_SUNAT, resultadoDeConsulta } from '../src/infrastructure/pse/sunat/codigos-consulta-sunat.js';
import { resultadoDeCodigo } from '../src/infrastructure/pse/sunat/codigos-sunat.js';
import { CODIGOS_ADAPTADOR_SUNAT, PseSunat, type BuscarSoap } from '../src/infrastructure/pse/sunat/pse.sunat.js';
import { armarSobreGetStatusCdr, leerEstadoCdr } from '../src/infrastructure/pse/sunat/sobre-get-status-cdr.js';
import { descomprimirCdr } from '../src/infrastructure/pse/sunat/zip-sunat.js';
import { consultasUbl } from './support/xpath-ubl.js';

const RUC = '20601234561';
const URL_CONSULTA = 'https://e-factura.sunat.gob.pe/ol-it-wsconscpegem/billConsultService';
const CLAVE_SOL = 'clave-sol<&>';
const CONSULTA: ConsultaCdr = { ruc: RUC, tipo: '01', serie: 'F001', numero: 7 };
const SUNAT: ProveedorFe = {
  codigo: 'SUNAT',
  requiereCertificado: true,
  seriePrueba: 'BP01',
  dominiosPermitidos: ['e-beta.sunat.gob.pe', 'e-factura.sunat.gob.pe'],
  urlBeta: 'https://e-beta.sunat.gob.pe/ol-ti-itcpfegem-beta/billService',
  urlProduccion: 'https://e-factura.sunat.gob.pe/ol-ti-itcpfegem/billService',
  urlConsultaProduccion: URL_CONSULTA,
};
const EN_PRODUCCION: CredencialesPse = { url: null, usuario: 'MODDATOS', token: CLAVE_SOL, ambiente: 'PRODUCCION' };
const EN_BETA: CredencialesPse = { ...EN_PRODUCCION, ambiente: 'BETA' };
const leerFixture = (nombre: string) => readFileSync(new URL(`./fixtures/sunat/${nombre}`, import.meta.url), 'utf8');
const respuestaHttp = (status: number, cuerpo: string): ReturnType<BuscarSoap> => Promise.resolve({ status, text: () => Promise.resolve(cuerpo) });

/** La forma de la respuesta de getStatusCdr con el ZIP del CDR en `content`. */
function respuestaConCdr(codigo: string, cdr: string): string {
  const zip = zipSync({ [`R-${RUC}-01-F001-00000007.xml`]: strToU8(cdr) });
  return `<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body>
    <ns2:getStatusCdrResponse xmlns:ns2="http://service.sunat.gob.pe"><statusCdr>
      <content>${Buffer.from(zip).toString('base64')}</content><statusCode>${codigo}</statusCode><statusMessage>La constancia existe</statusMessage>
    </statusCdr></ns2:getStatusCdrResponse></S:Body></S:Envelope>`;
}

const reloj: Clock = { now: () => new Date('2026-11-28T15:00:00Z') };

describe('armarSobreGetStatusCdr', () => {
  const sobre = armarSobreGetStatusCdr({ usuario: `${RUC}MODDATOS`, clave: CLAVE_SOL }, CONSULTA);
  const { valor } = consultasUbl(sobre);

  it('lleva el UsernameToken y los cuatro parámetros del comprobante', () => {
    expect(valor('//*[local-name()="Username"]')).toBe(`${RUC}MODDATOS`);
    expect(valor('//*[local-name()="Password"]')).toBe(CLAVE_SOL);
    expect(valor('//*[local-name()="getStatusCdr"]/rucComprobante')).toBe(RUC);
    expect(valor('//*[local-name()="getStatusCdr"]/tipoComprobante')).toBe('01');
    expect(valor('//*[local-name()="getStatusCdr"]/serieComprobante')).toBe('F001');
    expect(valor('//*[local-name()="getStatusCdr"]/numeroComprobante')).toBe('7');
  });
});

describe('leerEstadoCdr y codigos-consulta-sunat', () => {
  it('lee el código, el mensaje y el ZIP del CDR', () => {
    const leido = leerEstadoCdr(respuestaConCdr('0004', leerFixture('cdr-aceptado.xml')));
    expect(leido).toMatchObject({ codigo: '0004', descripcion: 'La constancia existe' });
    expect(descomprimirCdr(leido?.cdr ?? new Uint8Array())).toContain('ResponseCode');
  });

  it('sin content el CDR es null; sin statusCdr, null', () => {
    expect(leerEstadoCdr(leerFixture('status-cdr-no-existe.xml'))).toMatchObject({ codigo: '0011', cdr: null });
    expect(leerEstadoCdr('<S:Envelope xmlns:S="http://schemas.xmlsoap.org/soap/envelope/"><S:Body/></S:Envelope>')).toBeNull();
  });

  it('mapea los códigos conocidos y trata los desconocidos como técnicos', () => {
    expect(CODIGOS_CONSULTA_SUNAT).toEqual({ '0001': 'ACEPTADO', '0002': 'RECHAZADO', '0003': 'ACEPTADO', '0011': 'NO_EXISTE' });
    expect(resultadoDeConsulta('0011')).toBe('NO_EXISTE');
    expect(resultadoDeConsulta('0010')).toBe('ERROR_TECNICO');
  });

  it('el 1033 del envío es YA_REGISTRADO, no un error técnico', () => {
    expect(resultadoDeCodigo('1033', false)).toBe('YA_REGISTRADO');
    expect(resultadoDeCodigo('1032', false)).toBe('ERROR_TECNICO');
  });
});

describe('PseSunat.consultarCdr (respuestas grabadas)', () => {
  let llamadas: { url: string; opciones: RequestInit }[];
  let registros: Record<string, unknown>[];
  let siguiente: () => ReturnType<BuscarSoap>;
  let proveedor: ProveedorFe;
  let adaptador: PseSunat;

  beforeEach(() => {
    llamadas = [];
    registros = [];
    proveedor = { ...SUNAT };
    siguiente = () => respuestaHttp(200, respuestaConCdr('0004', leerFixture('cdr-aceptado.xml')));
    adaptador = new PseSunat(
      { obtener: () => Promise.resolve(proveedor) },
      new CircuitBreaker(reloj),
      (mensaje, datos) => registros.push({ mensaje, ...datos }),
      (url, opciones) => {
        llamadas.push({ url, opciones });
        return siguiente();
      },
    );
  });

  it('un emisor en beta no llama a billConsultService: CONSULTA_NO_DISPONIBLE', async () => {
    const respuesta = await adaptador.consultarCdr(EN_BETA, CONSULTA);

    expect(respuesta).toMatchObject({ resultado: 'CONSULTA_NO_DISPONIBLE', codigo: CODIGOS_ADAPTADOR_SUNAT.consultaSoloProduccion });
    expect(llamadas).toHaveLength(0);
  });

  it('en producción llama a la URL del catálogo con urn:getStatusCdr y, con el CDR, manda el CDR', async () => {
    const respuesta = await adaptador.consultarCdr(EN_PRODUCCION, CONSULTA);

    expect(llamadas[0]?.url).toBe(URL_CONSULTA);
    expect(llamadas[0]?.opciones.headers).toMatchObject({ SOAPAction: 'urn:getStatusCdr' });
    expect(llamadas[0]?.opciones.redirect).toBe('error');
    expect(respuesta).toMatchObject({ resultado: 'ACEPTADO', codigo: '0' });
    expect(respuesta.cdr).toBeInstanceOf(Uint8Array);
  });

  it('0011 sin CDR → NO_EXISTE', async () => {
    siguiente = () => respuestaHttp(200, leerFixture('status-cdr-no-existe.xml'));
    await expect(adaptador.consultarCdr(EN_PRODUCCION, CONSULTA)).resolves.toMatchObject({ resultado: 'NO_EXISTE', codigo: '0011' });
  });

  it('fault, 5xx, red o respuesta sin statusCdr → ERROR_TECNICO', async () => {
    siguiente = () => respuestaHttp(500, leerFixture('fault-0109.xml'));
    await expect(adaptador.consultarCdr(EN_PRODUCCION, CONSULTA)).resolves.toMatchObject({ resultado: 'ERROR_TECNICO', codigo: '0109' });
    siguiente = () => respuestaHttp(503, '');
    await expect(adaptador.consultarCdr(EN_PRODUCCION, CONSULTA)).resolves.toMatchObject({ resultado: 'ERROR_TECNICO', codigo: 'HTTP_503' });
    siguiente = () => Promise.reject(new TypeError('fetch failed'));
    await expect(adaptador.consultarCdr(EN_PRODUCCION, CONSULTA)).resolves.toMatchObject({ resultado: 'ERROR_TECNICO', codigo: CODIGOS_ADAPTADOR_SUNAT.red });
    siguiente = () => respuestaHttp(200, '<ok/>');
    await expect(adaptador.consultarCdr(EN_PRODUCCION, CONSULTA)).resolves.toMatchObject({ resultado: 'ERROR_TECNICO', codigo: CODIGOS_ADAPTADOR_SUNAT.respuestaInvalida });
  });

  it('una URL de consulta fuera de los dominios permitidos no se llama (anti-SSRF)', async () => {
    proveedor = { ...SUNAT, urlConsultaProduccion: 'https://otro.example.com/billConsultService' };
    await expect(adaptador.consultarCdr(EN_PRODUCCION, CONSULTA)).resolves.toMatchObject({ resultado: 'CONSULTA_NO_DISPONIBLE', codigo: CODIGOS_ADAPTADOR_SUNAT.urlNoPermitida });
    expect(llamadas).toHaveLength(0);
  });

  it('TR-RNF-026: el log de la consulta no lleva la clave, el sobre ni el CDR', async () => {
    await adaptador.consultarCdr(EN_PRODUCCION, CONSULTA);

    expect(registros).toEqual([{ mensaje: 'Consulta del CDR a SUNAT', ruc_emisor: RUC, comprobante: '01-F001-00000007', codigo: '0', resultado: 'ACEPTADO' }]);
    expect(JSON.stringify(registros)).not.toContain(CLAVE_SOL);
  });
});

describe('PseSimulador (spec 56b)', () => {
  const simulador = new PseSimulador();
  const credenciales = (token: string): CredencialesPse => ({ url: null, usuario: null, token, ambiente: 'BETA' });

  it('la consulta devuelve un CDR ficticio aceptado, y NO_EXISTE con su token', async () => {
    const aceptado = await simulador.consultarCdr(credenciales(TOKEN_SIMULAR_YA_REGISTRADO), CONSULTA);
    expect(aceptado).toMatchObject({ resultado: 'ACEPTADO', codigo: '0' });
    expect(descomprimirCdr(aceptado.cdr ?? new Uint8Array())).toContain('<ResponseCode>0</ResponseCode>');

    await expect(simulador.consultarCdr(credenciales(TOKEN_SIMULAR_NO_EXISTE), CONSULTA)).resolves.toMatchObject({ resultado: 'NO_EXISTE' });
  });
});
