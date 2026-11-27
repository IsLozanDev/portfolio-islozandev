import { ObtenerRepresentacion, EVENTO_LOGO_NO_LEIDO } from '../src/application/representacion/obtener-representacion.js';
import type { EmpresaEmisora } from '../src/application/ports/empresa-emisora.port.js';
import { Comprobante } from '../src/domain/comprobante/comprobante.js';
import type { EstadoComprobante } from '../src/domain/comprobante/tipo-comprobante.js';
import { ComprobanteNoEncontradoError, ComprobanteRechazadoError } from '../src/domain/errores.js';
import { comprobante, linea } from './support/comprobante-de-prueba.js';
import { ComprobantesMemoria, emisorEn } from './support/dobles-emision.js';
import { ArchivosRepresentacionMemoria, GeneradorEspia, RepresentacionesMemoria, VIGENCIA_URL_MS } from './support/dobles-representacion.js';
import { ContextoFijo, EMPRESA, TENANT_A, TENANT_B, UnidadDeTrabajoMemoria } from './support/dobles.js';

const HASH = 'qZyB0E1Yx3cH4kq0xU1n8Yp3m6Q=';
const LOGO = 'logo-1';
const BYTES_LOGO = Uint8Array.from([0x89, 0x50, 0x4e, 0x47]);
const ADQUIRENTE = { tipoDocumento: 'DNI', numero: '45781236', nombre: 'JUANA QUISPE', correo: null, personaId: null };

function empresa(cambios: Partial<EmpresaEmisora> = {}): EmpresaEmisora {
  return {
    id: EMPRESA,
    ruc: '20601234561',
    activa: true,
    razonSocial: 'RESTAURANTE EL SAZON SAC',
    nombreComercial: 'EL SAZON',
    domicilioFiscal: 'AV. LARCO 123',
    ubigeo: '150122',
    logoArchivoId: null,
    telefono: null,
    correo: null,
    sitioWeb: null,
    ...cambios,
  };
}

function armar(datosEmpresa: EmpresaEmisora = empresa()) {
  const contexto = new ContextoFijo({ tenantId: TENANT_A });
  const emisor = emisorEn('VERIFICADO');
  const comprobantes = new ComprobantesMemoria(contexto);
  const representaciones = new RepresentacionesMemoria(contexto);
  const archivos = new ArchivosRepresentacionMemoria();
  const generador = new GeneradorEspia();
  const avisos: { mensaje: string; datos: Record<string, unknown> }[] = [];
  const caso = new ObtenerRepresentacion({
    unidadDeTrabajo: new UnidadDeTrabajoMemoria(),
    comprobantes,
    emisores: { porId: (id) => Promise.resolve(id === emisor.id ? emisor : null) },
    empresas: { obtener: () => Promise.resolve(datosEmpresa) },
    catalogos: { codigoSunatTipoDocumento: (codigo) => Promise.resolve(codigo === 'DNI' ? '1' : null) },
    representaciones,
    archivos,
    generador,
    avisar: (mensaje, datos) => avisos.push({ mensaje, datos }),
  });
  const boleta = comprobante({ tenantId: TENANT_A, empresaId: EMPRESA, emisorId: emisor.id, tipo: 'BOLETA', serie: 'B002', adquirente: ADQUIRENTE, lineas: [linea('1', '100')] }, 125);
  comprobantes.filas.push(boleta);
  /** Lo que deja el 52 (o la baja del 55) en la fila, sin pasar por las transiciones del agregado. */
  const cambiarEstado = (estado: EstadoComprobante, hash: string | null = null) => {
    const respuesta = hash === null ? null : { resultado: 'ACEPTADO' as const, codigo: '0', descripcion: null, observaciones: [], hash, xmlArchivoId: null, cdrArchivoId: null, respondidoEn: new Date() };
    comprobantes.filas = [Comprobante.reconstituir({ ...boleta.datos, estado, respuesta })];
  };
  return { caso, contexto, boleta, representaciones, archivos, generador, avisos, cambiarEstado };
}

describe('ObtenerRepresentacion (TR-RF-061)', () => {
  it('TR-CA-155: el primer TICKET80 se genera, se guarda en ARC como B002-00000125.pdf y se devuelve en bytes', async () => {
    const { caso, boleta, archivos, representaciones, generador } = armar();

    const obtenida = await caso.ejecutar(boleta.id, 'TICKET80');

    const [{ archivoId }] = archivos.guardados;
    expect(obtenida).toEqual({ formato: 'TICKET80', nombre: 'B002-00000125.pdf', pdf: archivos.objetos.get(archivoId) });
    expect(generador.generadas.map((generada) => generada.formato)).toEqual(['TICKET80']);
    expect(archivos.guardados).toEqual([{ archivoId, comprobanteId: boleta.id, nombre: 'B002-00000125.pdf' }]);
    expect(representaciones.filas).toEqual([expect.objectContaining({ comprobanteId: boleta.id, formato: 'TICKET80', archivoId, tenantId: TENANT_A, version: 1 })]);
    expect(archivos.lecturas).toBe(0);
  });

  it('segundo pedido sin cambio de estado ni de hash: devuelve el guardado sin regenerar (también de PENDIENTE_ENVIO a ENVIADO)', async () => {
    const { caso, boleta, archivos, generador, cambiarEstado } = armar();
    const primero = await caso.ejecutar(boleta.id, 'TICKET80');

    cambiarEstado('ENVIADO');
    const segundo = await caso.ejecutar(boleta.id, 'TICKET80');

    expect(generador.generadas).toHaveLength(1);
    expect(archivos.guardados).toHaveLength(1);
    expect(segundo).toEqual(primero);
    expect(archivos.lecturas).toBe(1);
  });

  it('antes de la respuesta el QR lleva el hash vacío; tras ACEPTADO el siguiente pedido regenera con el hash del 52', async () => {
    const { caso, boleta, archivos, representaciones, generador, cambiarEstado } = armar();
    await caso.ejecutar(boleta.id, 'TICKET80');
    expect(generador.ultima?.cadenaQr.endsWith('|')).toBe(true);

    cambiarEstado('ACEPTADO', HASH);
    await caso.ejecutar(boleta.id, 'TICKET80');

    expect(generador.generadas).toHaveLength(2);
    expect(generador.ultima?.cadenaQr.endsWith(`|${HASH}`)).toBe(true);
    expect(archivos.guardados).toHaveLength(2);
    expect(representaciones.filas).toEqual([expect.objectContaining({ archivoId: archivos.guardados[1].archivoId, version: 2 })]);
  });

  it('A4: devuelve la URL firmada de ARC (900 s) del PDF guardado; cada formato tiene su fila', async () => {
    const { caso, boleta, archivos, representaciones } = armar();
    const antes = Date.now();

    const obtenida = await caso.ejecutar(boleta.id, 'A4');
    await caso.ejecutar(boleta.id, 'TICKET80');

    expect(obtenida).toEqual({ formato: 'A4', url: `https://storage.invalid/${archivos.guardados[0].archivoId}?token=firmado`, expiraEn: expect.any(Date) });
    if (obtenida.formato !== 'A4') throw new Error('se esperaba A4');
    expect(obtenida.expiraEn.getTime() - antes).toBeLessThanOrEqual(VIGENCIA_URL_MS + 1000);
    expect(representaciones.filas.map((fila) => fila.formato)).toEqual(['A4', 'TICKET80']);
  });

  it('ANULADO: regenera con marca de agua; RECHAZADO: ComprobanteRechazadoError sin generar', async () => {
    const { caso, boleta, generador, cambiarEstado } = armar();
    await caso.ejecutar(boleta.id, 'A4');

    cambiarEstado('ANULADO', HASH);
    await caso.ejecutar(boleta.id, 'A4');
    expect(generador.ultima?.marcaAgua).toBe('ANULADO');

    cambiarEstado('RECHAZADO');
    await expect(caso.ejecutar(boleta.id, 'A4')).rejects.toThrow(ComprobanteRechazadoError);
    expect(generador.generadas).toHaveLength(2);
  });

  it('TR-RNF-010: el comprobante de otro tenant no existe (404)', async () => {
    const { caso, contexto, boleta, generador } = armar();
    contexto.alcance = { tenantId: TENANT_B };

    await expect(caso.ejecutar(boleta.id, 'TICKET80')).rejects.toThrow(ComprobanteNoEncontradoError);
    expect(generador.generadas).toEqual([]);
  });

  it('el QR lleva el tipo SUNAT del documento del adquirente (cat. 06)', async () => {
    const { caso, boleta, generador } = armar();

    await caso.ejecutar(boleta.id, 'TICKET80');

    expect(generador.ultima?.cadenaQr).toBe('20601234561|03|B002|00000125|18.00|118.00|2026-11-24|1|45781236|');
  });

  it('con logo: lo lee de ARC y lo pasa al dibujo', async () => {
    const { caso, boleta, archivos, generador } = armar(empresa({ logoArchivoId: LOGO }));
    archivos.objetos.set(LOGO, BYTES_LOGO);

    await caso.ejecutar(boleta.id, 'A4');

    expect(generador.ultima?.emisor.logo).toEqual(BYTES_LOGO);
  });

  it('logo asignado pero ilegible: genera con el nombre comercial y avisa sin datos del adquirente (TR-RNF-026)', async () => {
    const { caso, boleta, generador, avisos } = armar(empresa({ logoArchivoId: LOGO }));

    await caso.ejecutar(boleta.id, 'A4');

    expect(generador.ultima?.emisor).toMatchObject({ logo: null, nombreEnLugarDelLogo: 'EL SAZON' });
    expect(avisos).toEqual([{ mensaje: EVENTO_LOGO_NO_LEIDO, datos: { comprobante_id: boleta.id, logo_archivo_id: LOGO, error: 'TypeError' } }]);
    const visible = JSON.stringify(avisos);
    for (const dato of [ADQUIRENTE.numero, ADQUIRENTE.nombre]) expect(visible).not.toContain(dato);
  });
});
