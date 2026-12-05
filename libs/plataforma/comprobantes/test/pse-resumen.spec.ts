import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { Clock } from '@vitrina/plataforma/kernel';
import type { ProveedorFe } from '../src/application/ports/proveedores-fe.js';
import type { CredencialesPse, DocumentoBaja, DocumentoResumen } from '../src/application/ports/pse-ose.port.js';
import { documentoDesdeComprobante } from '../src/domain/comprobante/documento-desde-comprobante.js';
import { lineaResumenDe } from '../src/domain/resumen/item-resumen.js';
import { CircuitBreaker } from '../src/infrastructure/pse/circuit-breaker.js';
import { PseNubefact } from '../src/infrastructure/pse/nubefact/pse.nubefact.js';
import { PseConCircuito } from '../src/infrastructure/pse/pse-con-circuito.js';
import { PseSimulador, TOKEN_SIMULAR_EN_PROCESO, TOKEN_SIMULAR_ERROR, TOKEN_SIMULAR_RECHAZO } from '../src/infrastructure/pse/simulador/pse.simulador.js';
import { PseSunat, type BuscarSoap } from '../src/infrastructure/pse/sunat/pse.sunat.js';
import { CLAVE_PFX, crearPfx, RUC_EMPRESA } from './support/certificados.js';
import { comprobante, EMPRESA, ESTABLECIMIENTO } from './support/comprobante-de-prueba.js';
import { consultasUbl } from './support/xpath-ubl.js';

const AHORA = new Date('2026-11-25T15:00:00Z');
const URL_BETA = 'https://e-beta.sunat.gob.pe/ol-ti-itcpfegem-beta/billService';
const CLAVE_SOL = 'clave-sol-secreta';
const TICKET = '1764003612345';
const SUNAT: ProveedorFe = {
  codigo: 'SUNAT',
  requiereCertificado: true,
  seriePrueba: 'BP01',
  dominiosPermitidos: ['e-beta.sunat.gob.pe', 'e-factura.sunat.gob.pe'],
  urlBeta: URL_BETA,
  urlProduccion: 'https://e-factura.sunat.gob.pe/ol-ti-itcpfegem/billService',
  urlConsultaProduccion: null,
};
const pfx = crearPfx(AHORA);
const credenciales: CredencialesPse = { url: null, usuario: 'MODDATOS', token: CLAVE_SOL, ambiente: 'BETA', certificado: { pfx, clave: CLAVE_PFX } };
const EMISOR = { ruc: RUC_EMPRESA, razonSocial: EMPRESA.razonSocial };
const boleta = comprobante({ tipo: 'BOLETA', serie: 'B001', modoEnvio: 'RESUMEN', adquirente: null }, 7);
const documentoBoleta = documentoDesdeComprobante(boleta, { ...EMPRESA, ruc: RUC_EMPRESA }, ESTABLECIMIENTO, '0');
const resumen: DocumentoResumen = {
  identificador: 'RC-20261125-1',
  fechaEmision: '2026-11-24',
  fechaGeneracion: '2026-11-25',
  emisor: EMISOR,
  lineas: [lineaResumenDe(documentoBoleta, 'ADICIONAR', 1)],
  porFirmar: [{ comprobanteId: boleta.id, documento: documentoBoleta }],
};
const baja: DocumentoBaja = {
  identificador: 'RA-20261125-1',
  fechaEmision: '2026-11-24',
  fechaGeneracion: '2026-11-25',
  emisor: EMISOR,
  lineas: [{ numeroLinea: 1, tipo: '01', serie: 'F001', numero: 102, motivo: 'RUC errado' }],
};
const CONSULTA = { ruc: RUC_EMPRESA, ticket: TICKET };
const leerFixture = (nombre: string) => readFileSync(new URL(`./fixtures/sunat/${nombre}`, import.meta.url), 'utf8');
const respuestaHttp = (status: number, cuerpo: string): ReturnType<BuscarSoap> => Promise.resolve({ status, text: () => Promise.resolve(cuerpo) });

function respuestaGetStatus(codigo: string, cdr: string): string {
  const zip = zipSync({ [`R-${RUC_EMPRESA}-RC-20261125-1.xml`]: strToU8(cdr) });
  return `<soap-env:Envelope xmlns:soap-env="http://schemas.xmlsoap.org/soap/envelope/"><soap-env:Body>
    <br:getStatusResponse xmlns:br="http://service.sunat.gob.pe"><status><statusCode>${codigo}</statusCode><content>${Buffer.from(zip).toString('base64')}</content></status></br:getStatusResponse>
    </soap-env:Body></soap-env:Envelope>`;
}

class RelojFijo implements Clock {
  now(): Date {
    return new Date(AHORA);
  }
}

describe('sendSummary y getStatus de SUNAT (spec 55, respuestas grabadas)', () => {
  let llamadas: { url: string; opciones: RequestInit }[];
  let registros: Record<string, unknown>[];
  let siguiente: () => ReturnType<BuscarSoap>;
  let adaptador: PseSunat;

  beforeEach(() => {
    llamadas = [];
    registros = [];
    siguiente = () => respuestaHttp(200, leerFixture('send-summary-ticket.xml'));
    adaptador = new PseSunat(
      { obtener: () => Promise.resolve(SUNAT) },
      new CircuitBreaker(new RelojFijo()),
      (mensaje, datos) => registros.push({ mensaje, ...datos }),
      (url, opciones) => {
        llamadas.push({ url, opciones });
        return siguiente();
      },
    );
  });

  it('resumen → TICKET, con el RC firmado en el ZIP RUC-RC-…, SOAPAction urn:sendSummary y la firma de cada boleta', async () => {
    const respuesta = await adaptador.enviarResumen(credenciales, resumen);
    expect(respuesta).toMatchObject({ resultado: 'TICKET', ticket: TICKET });
    expect(respuesta.firmas?.map((firma) => firma.comprobanteId)).toEqual([boleta.id]);
    expect(strFromU8(respuesta.firmas?.[0].xmlFirmado as Uint8Array)).toContain('<ds:Signature');

    const [{ url, opciones }] = llamadas;
    expect(url).toBe(URL_BETA);
    expect(opciones).toMatchObject({ method: 'POST', headers: { SOAPAction: 'urn:sendSummary' }, redirect: 'error' });
    const { valor } = consultasUbl(String(opciones.body));
    expect(valor('//*[local-name()="Username"]')).toBe(`${RUC_EMPRESA}MODDATOS`);
    expect(valor('//*[local-name()="sendSummary"]/fileName')).toBe(`${RUC_EMPRESA}-RC-20261125-1.zip`);
    const entradas = unzipSync(Buffer.from(valor('//*[local-name()="sendSummary"]/contentFile') ?? '', 'base64'));
    const xml = strFromU8(entradas[`${RUC_EMPRESA}-RC-20261125-1.xml`]);
    expect(xml).toContain('SummaryDocuments-1');
    expect(xml).toContain('<ds:Signature');
    expect(JSON.stringify(registros)).not.toContain(CLAVE_SOL);
  });

  it('baja → TICKET con el RA firmado', async () => {
    const respuesta = await adaptador.enviarBaja(credenciales, baja);
    expect(respuesta).toMatchObject({ resultado: 'TICKET', ticket: TICKET, firmas: [] });
    expect(strFromU8(respuesta.xmlFirmado as Uint8Array)).toContain('VoidedDocuments-1');
  });

  it('fault de rechazo → RECHAZADO sin ticket; fault 0102 → CREDENCIAL_INVALIDA; 5xx o sin ticket → ERROR_TECNICO', async () => {
    siguiente = () => respuestaHttp(500, leerFixture('fault-2335.xml'));
    expect(await adaptador.enviarResumen(credenciales, resumen)).toMatchObject({ resultado: 'RECHAZADO', ticket: null, codigo: '2335' });
    siguiente = () => respuestaHttp(500, leerFixture('fault-0102.xml'));
    expect(await adaptador.enviarResumen(credenciales, resumen)).toMatchObject({ resultado: 'CREDENCIAL_INVALIDA', ticket: null });
    siguiente = () => respuestaHttp(503, 'Service Unavailable');
    expect(await adaptador.enviarBaja(credenciales, baja)).toMatchObject({ resultado: 'ERROR_TECNICO', codigo: 'HTTP_503' });
    siguiente = () => respuestaHttp(200, '<ok/>');
    expect(await adaptador.enviarBaja(credenciales, baja)).toMatchObject({ resultado: 'ERROR_TECNICO', codigo: 'RESPUESTA_INVALIDA' });
    siguiente = () => Promise.reject(new TypeError('fetch failed'));
    expect(await adaptador.enviarBaja(credenciales, baja)).toMatchObject({ resultado: 'ERROR_TECNICO', ticket: null, codigo: 'RED' });
  });

  it('sin certificado no llama a SUNAT: CREDENCIAL_INVALIDA', async () => {
    const respuesta = await adaptador.enviarResumen({ ...credenciales, certificado: undefined }, resumen);
    expect(respuesta).toMatchObject({ resultado: 'CREDENCIAL_INVALIDA', codigo: 'SIN_CERTIFICADO' });
    expect(llamadas).toHaveLength(0);
  });

  it('getStatus 0 con CDR aceptado → ACEPTADO con el CDR; SOAPAction urn:getStatus con el ticket', async () => {
    siguiente = () => respuestaHttp(200, respuestaGetStatus('0', leerFixture('cdr-aceptado.xml')));
    const respuesta = await adaptador.consultarTicket(credenciales, CONSULTA);
    expect(respuesta).toMatchObject({ resultado: 'ACEPTADO', codigo: '0' });
    expect(respuesta.cdr).toBeInstanceOf(Uint8Array);
    const [{ opciones }] = llamadas;
    expect(opciones.headers).toMatchObject({ SOAPAction: 'urn:getStatus' });
    expect(consultasUbl(String(opciones.body)).valor('//*[local-name()="getStatus"]/ticket')).toBe(TICKET);
  });

  it('getStatus 98 → EN_PROCESO; 99 con CDR de rechazo → RECHAZADO con el código; fault → ERROR_TECNICO', async () => {
    siguiente = () => respuestaHttp(200, leerFixture('get-status-en-proceso.xml'));
    expect(await adaptador.consultarTicket(credenciales, CONSULTA)).toMatchObject({ resultado: 'EN_PROCESO', codigo: '98' });
    siguiente = () => respuestaHttp(200, respuestaGetStatus('99', leerFixture('cdr-resumen-rechazado.xml')));
    expect(await adaptador.consultarTicket(credenciales, CONSULTA)).toMatchObject({
      resultado: 'RECHAZADO',
      codigo: '2072',
      descripcion: 'CustomizationID - La versión del documento no es la correcta',
    });
    siguiente = () => respuestaHttp(500, leerFixture('fault-ticket-0127.xml'));
    expect(await adaptador.consultarTicket(credenciales, CONSULTA)).toMatchObject({ resultado: 'ERROR_TECNICO', codigo: '0127' });
  });
});

describe('Simulador, Nubefact y circuito con el resumen (spec 55)', () => {
  const simulador = new PseSimulador();

  it('simulador: TICKET y ACEPTADO con CDR; RECHAZADO, EN_PROCESO y ERROR_TECNICO según el token', async () => {
    const enviado = await simulador.enviarResumen(credenciales, resumen);
    expect(enviado).toMatchObject({ resultado: 'TICKET', ticket: `SIM-${RUC_EMPRESA}-RC-20261125-1` });
    expect(enviado.firmas).toHaveLength(1);
    const consulta = { ruc: RUC_EMPRESA, ticket: enviado.ticket ?? '' };
    expect(await simulador.consultarTicket(credenciales, consulta)).toMatchObject({ resultado: 'ACEPTADO', codigo: '0' });
    expect(await simulador.consultarTicket({ ...credenciales, token: TOKEN_SIMULAR_RECHAZO }, consulta)).toMatchObject({ resultado: 'RECHAZADO' });
    expect(await simulador.consultarTicket({ ...credenciales, token: TOKEN_SIMULAR_EN_PROCESO }, consulta)).toMatchObject({ resultado: 'EN_PROCESO' });
    expect(await simulador.enviarBaja({ ...credenciales, token: TOKEN_SIMULAR_ERROR }, baja)).toMatchObject({ resultado: 'ERROR_TECNICO', ticket: null });
  });

  it('Nubefact responde NO_SOPORTADO al resumen y a la baja', async () => {
    const nubefact = new PseNubefact(new CircuitBreaker(new RelojFijo()));
    expect(await nubefact.enviarResumen()).toMatchObject({ resultado: 'NO_SOPORTADO', ticket: null });
    expect(await nubefact.enviarBaja()).toMatchObject({ resultado: 'NO_SOPORTADO' });
  });

  it('con el circuito abierto no llama al proveedor; un error técnico cuenta como fallo', async () => {
    const registrados: boolean[] = [];
    let permitir = false;
    const circuito = {
      permitir: () => Promise.resolve(permitir),
      registrar: (_proveedor: string, _ambiente: string, fallo: boolean) => {
        registrados.push(fallo);
        return Promise.resolve();
      },
    };
    const conCircuito = new PseConCircuito('SIMULADO', simulador, circuito);
    expect(await conCircuito.enviarResumen(credenciales, resumen)).toMatchObject({ resultado: 'ERROR_TECNICO', codigo: 'CIRCUITO_ABIERTO' });
    expect(registrados).toEqual([]);
    permitir = true;
    await conCircuito.enviarBaja({ ...credenciales, token: TOKEN_SIMULAR_ERROR }, baja);
    await conCircuito.consultarTicket(credenciales, CONSULTA);
    expect(registrados).toEqual([true, false]);
  });
});
