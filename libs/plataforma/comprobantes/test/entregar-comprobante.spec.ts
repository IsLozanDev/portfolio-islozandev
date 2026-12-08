import { ACCION_ENTREGAR_COMPROBANTE, EVENTO_SIN_DESTINATARIO, EVENTO_SIN_XML } from '../src/application/entregar-comprobante.js';
import { claveDeEntrega, claveDeReenvio } from '../src/domain/entrega/clave-entrega.js';
import { nombreAdjunto } from '../src/domain/entrega/nombre-adjunto.js';
import { variablesEntrega } from '../src/domain/entrega/variables-entrega.js';
import { ComprobanteNoEncontradoError, ComprobanteNoEntregableError, EntregaSinDestinatarioError } from '../src/domain/errores.js';
import { comprobante, EN_DOLARES } from './support/comprobante-de-prueba.js';
import { ADQUIRENTE_ANDINA, CORREO_ANDINA, crearDoblesEntrega, PDF_A4, PERSONA, XML_FIRMADO } from './support/dobles-entrega.js';
import { TENANT_B, USUARIO } from './support/dobles.js';

const EVENTO = '0193f3a0-0000-7000-8000-00000000ee01';
const CLAVE_PEDIDO = '0193f3a0-0000-7000-8000-00000000cc01';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('EntregarComprobante.automatica: consumidor de cpe.aceptado (spec 59)', () => {
  let dobles: ReturnType<typeof crearDoblesEntrega>;
  const entregar = (eventId = EVENTO) => dobles.caso.automatica({ eventId, comprobanteId: dobles.comprobanteId });

  beforeEach(() => {
    dobles = crearDoblesEntrega();
  });

  it('TR-CA-157: F001-00000100 aceptada con correo → CPE_EMITIDO TRANSACCIONAL con el PDF A4 y el XML firmado adjuntos y la entrega registrada', async () => {
    await entregar();

    expect(dobles.representacion.pedidos).toEqual([{ comprobanteId: dobles.comprobanteId, formato: 'A4' }]);
    expect(dobles.notificaciones.comandos).toEqual([
      {
        plantilla: 'CPE_EMITIDO',
        destinatario: { correo: CORREO_ANDINA },
        variables: {
          razon_social_emisor: 'EMPRESA DE PRUEBA SAC',
          tipo: 'Factura electrónica',
          serie_numero: 'F001-00000100',
          total: '118.00',
          moneda: 'PEN',
          fecha_emision: '24/11/2026',
          nombre_adquirente: 'COMERCIAL ANDINA SAC',
        },
        finalidad: 'TRANSACCIONAL',
        claveIdempotencia: claveDeEntrega(EVENTO),
        adjuntos: [
          { archivoId: PDF_A4, nombre: '20601234561-01-F001-00000100.pdf', mime: 'application/pdf' },
          { archivoId: XML_FIRMADO, nombre: '20601234561-01-F001-00000100.xml', mime: 'application/xml' },
        ],
      },
    ]);
    expect(dobles.entregas.filas).toEqual([
      expect.objectContaining({
        comprobanteId: dobles.comprobanteId,
        origen: 'AUTOMATICA',
        destinoHash: `sha256:${CORREO_ANDINA}`,
        conXml: true,
        solicitadoPor: null,
      }),
    ]);
    expect(dobles.auditoria.entradas).toEqual([]);
  });

  it('ACEPTADO_CON_OBSERVACIONES también se entrega', async () => {
    dobles.cambiarComprobante('ACEPTADO_CON_OBSERVACIONES');

    await entregar();

    expect(dobles.notificaciones.comandos).toHaveLength(1);
    expect(dobles.entregas.filas).toHaveLength(1);
  });

  it.each(['PENDIENTE_ENVIO', 'RECHAZADO', 'ANULADO'] as const)('%s no se entrega y termina sin error', async (estado) => {
    dobles.cambiarComprobante(estado);

    await expect(entregar()).resolves.toBeUndefined();

    expect(dobles.notificaciones.comandos).toEqual([]);
    expect(dobles.representacion.pedidos).toEqual([]);
  });

  it('sin adquirente.correo y con personaId: se envía a la persona (NOT resuelve su correo principal en PER)', async () => {
    dobles.notificaciones.correosDePersona.set(PERSONA, 'pagos@andina.pe');
    dobles.cambiarComprobante('ACEPTADO', { adquirente: { ...ADQUIRENTE_ANDINA, correo: null, personaId: PERSONA } });

    await entregar();

    expect(dobles.notificaciones.comandos[0].destinatario).toEqual({ personaId: PERSONA });
    expect(dobles.entregas.filas[0].destinoHash).toBe('sha256:pagos@andina.pe');
  });

  it('sin correo ni personaId: ni mensaje ni entrega, log fe.entrega.sin_destinatario y el evento se da por consumido', async () => {
    dobles.cambiarComprobante('ACEPTADO', { adquirente: { ...ADQUIRENTE_ANDINA, correo: null, personaId: null } });

    await expect(entregar()).resolves.toBeUndefined();

    expect(dobles.notificaciones.comandos).toEqual([]);
    expect(dobles.entregas.filas).toEqual([]);
    expect(dobles.avisos).toEqual([
      { mensaje: EVENTO_SIN_DESTINATARIO, datos: { comprobante_id: dobles.comprobanteId, comprobante: 'F001-00000100', origen: 'AUTOMATICA' } },
    ]);
  });

  it('con personaId de una persona sin correo: también termina con fe.entrega.sin_destinatario, sin entrega', async () => {
    dobles.cambiarComprobante('ACEPTADO', { adquirente: { ...ADQUIRENTE_ANDINA, correo: null, personaId: PERSONA } });

    await expect(entregar()).resolves.toBeUndefined();

    expect(dobles.entregas.filas).toEqual([]);
    expect(dobles.avisos.map((aviso) => aviso.mensaje)).toEqual([EVENTO_SIN_DESTINATARIO]);
  });

  it('TR-RNF-008: el mismo cpe.aceptado dos veces deja un solo mensaje y una sola entrega', async () => {
    await entregar();
    await entregar();

    expect(dobles.notificaciones.registradas.size).toBe(1);
    expect(dobles.entregas.filas).toHaveLength(1);
    expect(dobles.informes.map((informe) => informe.datos.repetida)).toEqual([false, true]);
  });

  it('TR-RN-025: destinatario con baja del canal → el mensaje queda DESCARTADO en NOT y la entrega se registra igual', async () => {
    dobles.notificaciones.conBaja.add(CORREO_ANDINA);

    await entregar();

    expect(dobles.entregas.filas).toHaveLength(1);
    expect(dobles.informes[0].datos).toMatchObject({ estado: 'DESCARTADO', origen: 'AUTOMATICA' });
  });

  it('sin xml_archivo_id (ARC falló en el 52): solo el PDF, con_xml = false y el log fe.entrega.sin_xml', async () => {
    dobles.cambiarComprobante('ACEPTADO', { xmlArchivoId: null });

    await entregar();

    expect(dobles.notificaciones.comandos[0].adjuntos).toEqual([{ archivoId: PDF_A4, nombre: '20601234561-01-F001-00000100.pdf', mime: 'application/pdf' }]);
    expect(dobles.entregas.filas[0].conXml).toBe(false);
    expect(dobles.avisos).toEqual([{ mensaje: EVENTO_SIN_XML, datos: { comprobante_id: dobles.comprobanteId, comprobante: 'F001-00000100' } }]);
  });

  it('TR-RNF-010: el comprobante de otro tenant no existe para el consumidor', async () => {
    dobles.contexto.alcance = { tenantId: TENANT_B };

    await expect(entregar()).rejects.toThrow(ComprobanteNoEncontradoError);
  });

  it('TR-RNF-026: los logs llevan ids, serie-número y el hash; nunca el correo ni el nombre del adquirente', async () => {
    dobles.cambiarComprobante('ACEPTADO', { xmlArchivoId: null });

    await entregar();

    const registrado = JSON.stringify([dobles.informes, dobles.avisos]);
    expect(registrado).not.toContain(`"${CORREO_ANDINA}"`);
    expect(registrado).not.toContain('COMERCIAL ANDINA');
    expect(dobles.informes[0].datos).toEqual({
      comprobante_id: dobles.comprobanteId,
      comprobante: 'F001-00000100',
      origen: 'AUTOMATICA',
      estado: 'ENCOLADO',
      destino_hash: `sha256:${CORREO_ANDINA}`,
      con_xml: false,
      repetida: false,
    });
  });
});

describe('EntregarComprobante.manual: reenvío (spec 59)', () => {
  let dobles: ReturnType<typeof crearDoblesEntrega>;
  const reenviar = (correo?: string, claveIdempotencia = CLAVE_PEDIDO) => dobles.caso.manual(dobles.comprobanteId, { correo, claveIdempotencia });

  beforeEach(() => {
    dobles = crearDoblesEntrega();
  });

  it('sin correo usa el del comprobante y devuelve entregaId, mensajeId y el estado de NOT, auditado como fe.comprobante.entregar', async () => {
    const entrega = await reenviar();

    expect(entrega).toEqual({ entregaId: dobles.entregas.filas[0].id, mensajeId: dobles.entregas.filas[0].mensajeId, estado: 'ENCOLADO' });
    expect(dobles.entregas.filas[0]).toMatchObject({ origen: 'MANUAL', solicitadoPor: USUARIO, conXml: true });
    expect(dobles.notificaciones.comandos[0]).toMatchObject({ destinatario: { correo: CORREO_ANDINA }, claveIdempotencia: claveDeReenvio(dobles.comprobanteId, CLAVE_PEDIDO) });
    expect(dobles.auditoria.entradas).toEqual([
      {
        accion: ACCION_ENTREGAR_COMPROBANTE,
        entidadTipo: 'comprobante_fe',
        entidadId: dobles.comprobanteId,
        despues: { entrega_id: entrega.entregaId, mensaje_id: entrega.mensajeId, estado: 'ENCOLADO', con_xml: true, destino_hash: `sha256:${CORREO_ANDINA}` },
      },
    ]);
  });

  it('con correo en el cuerpo manda a ese correo y el comprobante no cambia', async () => {
    const antes = (await dobles.comprobantes.porId(dobles.comprobanteId))?.datos.adquirente;

    await reenviar('caja@andina.pe');

    expect(dobles.notificaciones.comandos[0].destinatario).toEqual({ correo: 'caja@andina.pe' });
    expect((await dobles.comprobantes.porId(dobles.comprobanteId))?.datos.adquirente).toEqual(antes);
  });

  it('un comprobante no aceptado → ComprobanteNoEntregableError (409), sin mensaje', async () => {
    dobles.cambiarComprobante('PENDIENTE_ENVIO');

    await expect(reenviar()).rejects.toThrow(ComprobanteNoEntregableError);

    expect(dobles.notificaciones.comandos).toEqual([]);
  });

  it('sin correo en el cuerpo ni en el comprobante → EntregaSinDestinatarioError (422); también con una persona sin correo', async () => {
    dobles.cambiarComprobante('ACEPTADO', { adquirente: { ...ADQUIRENTE_ANDINA, correo: null, personaId: null } });
    await expect(reenviar()).rejects.toThrow(EntregaSinDestinatarioError);

    dobles.cambiarComprobante('ACEPTADO', { adquirente: { ...ADQUIRENTE_ANDINA, correo: null, personaId: PERSONA } });
    await expect(reenviar()).rejects.toThrow(EntregaSinDestinatarioError);

    expect(dobles.entregas.filas).toEqual([]);
    expect(dobles.auditoria.entradas).toEqual([]);
  });

  it('la misma Idempotency-Key no duplica el mensaje ni la auditoría; otra clave es otro reenvío', async () => {
    const primero = await reenviar();
    const repetido = await reenviar();
    const otro = await reenviar(undefined, '0193f3a0-0000-7000-8000-00000000cc02');

    expect(repetido).toEqual(primero);
    expect(otro.mensajeId).not.toBe(primero.mensajeId);
    expect(dobles.entregas.filas).toHaveLength(2);
    expect(dobles.auditoria.entradas).toHaveLength(2);
  });
});

describe('dominio de la entrega (spec 59)', () => {
  it('claveDeEntrega y claveDeReenvio son UUID v5 deterministas y distintos entre eventos, comprobantes y claves', () => {
    expect(claveDeEntrega(EVENTO)).toMatch(UUID);
    expect(claveDeEntrega(EVENTO)).toBe(claveDeEntrega(EVENTO));
    expect(claveDeEntrega(EVENTO)).not.toBe(claveDeEntrega('0193f3a0-0000-7000-8000-00000000ee02'));
    expect(claveDeReenvio('c1', CLAVE_PEDIDO)).toMatch(UUID);
    expect(claveDeReenvio('c1', CLAVE_PEDIDO)).toBe(claveDeReenvio('c1', CLAVE_PEDIDO.toUpperCase()));
    expect(claveDeReenvio('c1', CLAVE_PEDIDO)).not.toBe(claveDeReenvio('c2', CLAVE_PEDIDO));
    expect(claveDeReenvio('c1', EVENTO)).not.toBe(claveDeEntrega(EVENTO));
  });

  it('nombreAdjunto sigue la regla RUC-TT-SERIE-NUMERO del 52', () => {
    const boleta = comprobante({ tipo: 'BOLETA', serie: 'B002' }, 125);

    expect(nombreAdjunto('20601234561', boleta, 'pdf')).toBe('20601234561-03-B002-00000125.pdf');
    expect(nombreAdjunto('20601234561', boleta, 'xml')).toBe('20601234561-03-B002-00000125.xml');
  });

  it('variablesEntrega nombra la boleta y formatea la fecha como se imprime', () => {
    const boleta = comprobante({ tipo: 'BOLETA', serie: 'B002', ...EN_DOLARES }, 125);

    expect(variablesEntrega(boleta, 'EL SAZON SAC')).toMatchObject({ tipo: 'Boleta de venta electrónica', serie_numero: 'B002-00000125', moneda: 'USD', fecha_emision: '24/11/2026' });
  });
});
