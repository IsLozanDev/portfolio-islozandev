import { uuidV7 } from '@vitrina/plataforma/kernel-infra';
import { CODIGO_ADJUNTO_NO_LEIDO, EntregarMensaje } from '../src/application/entregar-mensaje.js';
import { EnviarNotificacion } from '../src/application/enviar-notificacion.js';
import type { AdjuntoNotificacion, EnviarNotificacionComando } from '../src/application/ports/notificacion.port.js';
import type { IntentoEnCurso } from '../src/application/ports/cola-envios.js';
import { ErrorTemporalProveedor } from '../src/application/ports/proveedor-correo.js';
import { exigirTamanoAdjuntos, MAXIMO_ADJUNTOS, MAXIMO_BYTES_ADJUNTOS, numerarAdjuntos } from '../src/domain/adjunto.js';
import { AdjuntosDemasiadoGrandesError, DemasiadosAdjuntosError } from '../src/domain/errores.js';
import { INTENTOS_ENVIO } from '../src/infrastructure/bullmq/cola-envios.js';
import { escenario, TENANT_A } from './support/dobles.js';

const intento = (numero: number): IntentoEnCurso => ({ numero, esUltimo: numero >= INTENTOS_ENVIO });
const PDF = new TextEncoder().encode('%PDF-1.7 factura');
const XML = new TextEncoder().encode('<Invoice/>');

function adjunto(nombre: string, mime = 'application/pdf'): AdjuntoNotificacion {
  return { archivoId: uuidV7(), nombre, mime };
}

describe('adjuntos del mensaje (spec 59)', () => {
  let piezas: ReturnType<typeof escenario>;
  let entregar: EntregarMensaje;
  const pdf = adjunto('20601234561-01-F001-00000100.pdf');
  const xml = adjunto('20601234561-01-F001-00000100.xml', 'application/xml');

  const comando = (adjuntos?: AdjuntoNotificacion[]): EnviarNotificacionComando => ({
    plantilla: 'PRUEBA_CORREO',
    destinatario: { correo: 'contabilidad@andina.pe' },
    variables: { nombre: 'Andina', producto: 'SazónPOS' },
    finalidad: 'TRANSACCIONAL',
    claveIdempotencia: uuidV7(),
    ...(adjuntos ? { adjuntos } : {}),
  });
  const registrar = (adjuntos?: AdjuntoNotificacion[]) => piezas.enTenant(TENANT_A, () => new EnviarNotificacion(piezas.envio).enviar(comando(adjuntos)));
  const estado = (mensajeId: string) => piezas.mensajes.guardado(mensajeId).instantanea();

  beforeEach(() => {
    piezas = escenario();
    entregar = new EntregarMensaje(piezas.entrega);
    piezas.lectorAdjuntos.archivos.set(pdf.archivoId, PDF);
    piezas.lectorAdjuntos.archivos.set(xml.archivoId, XML);
  });

  it('un mensaje con dos adjuntos los guarda en orden y el proveedor recibe sus bytes leídos de ARC', async () => {
    const { mensajeId } = await registrar([pdf, xml]);

    expect(estado(mensajeId).adjuntos).toEqual([
      { orden: 1, ...pdf },
      { orden: 2, ...xml },
    ]);
    await entregar.ejecutar({ tenantId: TENANT_A, mensajeId }, intento(1));

    expect(estado(mensajeId).estado).toBe('ENVIADO');
    expect(piezas.lectorAdjuntos.leidos).toEqual([pdf.archivoId, xml.archivoId]);
    expect(piezas.proveedor.enviados[0].adjuntos).toEqual([
      { nombre: pdf.nombre, mime: 'application/pdf', bytes: PDF },
      { nombre: xml.nombre, mime: 'application/xml', bytes: XML },
    ]);
  });

  it('más de 10 MB sumados → FALLIDO por error definitivo, sin llamar al proveedor ni relanzar', async () => {
    const grande = adjunto('grande.pdf');
    piezas.lectorAdjuntos.archivos.set(grande.archivoId, new Uint8Array(MAXIMO_BYTES_ADJUNTOS));
    const { mensajeId } = await registrar([grande, xml]);

    await expect(entregar.ejecutar({ tenantId: TENANT_A, mensajeId }, intento(1))).resolves.toBeUndefined();

    expect(estado(mensajeId)).toMatchObject({ estado: 'FALLIDO', motivoFallo: 'ADJUNTOS_DEMASIADO_GRANDES' });
    expect(piezas.mensajes.intentos).toEqual([
      expect.objectContaining({ numero: 1, resultado: 'ERROR_DEFINITIVO', respuestaProveedor: { codigo: 'ADJUNTOS_DEMASIADO_GRANDES' } }),
    ]);
    expect(piezas.proveedor.enviados).toEqual([]);
  });

  it('lector caído → error temporal que BullMQ reintenta; el mensaje sigue ENCOLADO y en el último intento queda FALLIDO', async () => {
    piezas.lectorAdjuntos.caido = true;
    const { mensajeId } = await registrar([pdf]);
    const trabajo = { tenantId: TENANT_A, mensajeId };

    await expect(entregar.ejecutar(trabajo, intento(1))).rejects.toThrow(ErrorTemporalProveedor);
    expect(estado(mensajeId).estado).toBe('ENCOLADO');
    await expect(entregar.ejecutar(trabajo, intento(2))).rejects.toThrow(ErrorTemporalProveedor);
    await expect(entregar.ejecutar(trabajo, intento(3))).rejects.toThrow(ErrorTemporalProveedor);

    expect(estado(mensajeId)).toMatchObject({ estado: 'FALLIDO', motivoFallo: 'REINTENTOS_AGOTADOS' });
    expect(piezas.mensajes.intentos.map(({ resultado, respuestaProveedor }) => [resultado, respuestaProveedor])).toEqual([
      ['ERROR_TEMPORAL', { codigo: CODIGO_ADJUNTO_NO_LEIDO }],
      ['ERROR_TEMPORAL', { codigo: CODIGO_ADJUNTO_NO_LEIDO }],
      ['ERROR_TEMPORAL', { codigo: CODIGO_ADJUNTO_NO_LEIDO }],
    ]);
    expect(piezas.proveedor.enviados).toEqual([]);
  });

  it('el lector vuelve: el reintento envía con los adjuntos', async () => {
    piezas.lectorAdjuntos.caido = true;
    const { mensajeId } = await registrar([pdf]);
    await expect(entregar.ejecutar({ tenantId: TENANT_A, mensajeId }, intento(1))).rejects.toThrow(ErrorTemporalProveedor);
    piezas.lectorAdjuntos.caido = false;

    await entregar.ejecutar({ tenantId: TENANT_A, mensajeId }, intento(2));

    expect(estado(mensajeId).estado).toBe('ENVIADO');
    expect(piezas.proveedor.enviados[0].adjuntos).toHaveLength(1);
  });

  it(`más de ${MAXIMO_ADJUNTOS} adjuntos → DemasiadosAdjuntosError al registrar, sin mensaje`, async () => {
    const seis = Array.from({ length: MAXIMO_ADJUNTOS + 1 }, (_, indice) => adjunto(`archivo-${indice}.pdf`));

    await expect(registrar(seis)).rejects.toThrow(DemasiadosAdjuntosError);

    expect(piezas.mensajes.filas.size).toBe(0);
  });

  it('sin adjuntos el flujo no cambia: el mensaje va sin adjuntos y no se lee nada de ARC', async () => {
    const { mensajeId } = await registrar();

    await entregar.ejecutar({ tenantId: TENANT_A, mensajeId }, intento(1));

    expect(estado(mensajeId)).toMatchObject({ estado: 'ENVIADO', adjuntos: [] });
    expect(piezas.proveedor.enviados[0].adjuntos).toEqual([]);
    expect(piezas.lectorAdjuntos.leidos).toEqual([]);
  });

  it('TR-RNF-026: los avisos y los intentos llevan el código, nunca el destino ni los bytes', async () => {
    piezas.lectorAdjuntos.caido = true;
    const { mensajeId } = await registrar([pdf]);

    await expect(entregar.ejecutar({ tenantId: TENANT_A, mensajeId }, intento(1))).rejects.toThrow();

    const registrado = JSON.stringify([piezas.avisos.llamadas, piezas.mensajes.intentos]);
    expect(registrado).not.toContain('andina.pe');
    expect(registrado).not.toContain('PDF-1.7');
  });
});

describe('dominio de adjuntos (spec 59)', () => {
  it('numerarAdjuntos numera desde 1 y admite hasta el máximo', () => {
    const solicitados = Array.from({ length: MAXIMO_ADJUNTOS }, (_, indice) => ({ archivoId: `a${indice}`, nombre: `${indice}.pdf`, mime: 'application/pdf' }));

    expect(numerarAdjuntos(solicitados).map((numerado) => numerado.orden)).toEqual([1, 2, 3, 4, 5]);
    expect(() => numerarAdjuntos([...solicitados, solicitados[0]])).toThrow(DemasiadosAdjuntosError);
  });

  it('exigirTamanoAdjuntos admite justo 10 MB sumados y rechaza un byte más', () => {
    const mitad = new Uint8Array(MAXIMO_BYTES_ADJUNTOS / 2);

    expect(() => exigirTamanoAdjuntos([mitad, mitad])).not.toThrow();
    expect(() => exigirTamanoAdjuntos([mitad, mitad, new Uint8Array(1)])).toThrow(AdjuntosDemasiadoGrandesError);
    expect(() => exigirTamanoAdjuntos([])).not.toThrow();
  });
});
