import type { HttpTestingController } from '@angular/common/http/testing';
import type { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatInputHarness } from '@angular/material/input/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { EMPTY } from 'rxjs';
import { vi } from 'vitest';
import { COMPROBANTE_ID, lineaDePrueba, respuestaDetalleDePrueba } from '../../../testing/comprobante-de-prueba';
import { API_URL, prepararHttpDePrueba } from '../../../testing/http-de-prueba';
import { aDetalleMonitor, type LineaComprobanteRespuesta } from '../../models/comprobante-monitor';
import { PanelNotaCreditoComponent, type DatosPanelNotaCredito } from './panel-nota-credito.component';

/** El origen del canvas: F001-00000098 por S/ 844,88. */
const URL_NOTAS = `${API_URL}/fe/comprobantes/${COMPROBANTE_ID}/notas-credito`;
const NOTA_ID = '0193f3a0-0000-7000-8000-000000000777';
const EMITIDA = { comprobante_id: NOTA_ID, serie: 'FC01', numero: 12, numero_formateado: 'FC01-00000012', estado: 'PENDIENTE_ENVIO' };

const LINEAS_ORIGEN: LineaComprobanteRespuesta[] = [
  lineaDePrueba({ orden: 1, descripcion: 'Menú ejecutivo', cantidad: '10.0000', valor_unitario: '25.0000', valor_venta: '250.00', igv: '45.00' }),
  lineaDePrueba({ orden: 2, descripcion: 'Pisco sour', cantidad: '8.0000', valor_unitario: '22.0000', valor_venta: '176.00', igv: '31.68' }),
  lineaDePrueba({ orden: 3, descripcion: 'Servicio de catering', unidad: 'ZZ', cantidad: '1.0000', valor_unitario: '290.0000', valor_venta: '290.00', igv: '52.20' }),
];

describe('PanelNotaCreditoComponent (spec 58b)', () => {
  let fixture: ComponentFixture<PanelNotaCreditoComponent>;
  let cargador: HarnessLoader;
  let cerrar: ReturnType<typeof vi.fn>;
  let http: HttpTestingController;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const buscar = (selector: string) => elemento().querySelector(selector);
  const texto = (selector: string) => buscar(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const botonEmitir = () => buscar('button[type="submit"]') as HTMLButtonElement;
  const filasLinea = () => [...elemento().querySelectorAll('[data-linea]')];

  async function abrir({ saldo = '844.88', tipoPedido = null as string | null, lineas = LINEAS_ORIGEN } = {}): Promise<void> {
    cerrar = vi.fn();
    const detalle = aDetalleMonitor(respuestaDetalleDePrueba({ numero: 'F001-00000098', total: '844.88', saldo, lineas, adquirente: { tipo_documento: '6', numero: '20100070970', nombre: 'Restaurante Don Lucho SAC' } }));
    const datos: DatosPanelNotaCredito = { detalle, tipoPedido };
    TestBed.configureTestingModule({ imports: [PanelNotaCreditoComponent] });
    http = prepararHttpDePrueba([
      { provide: MAT_DIALOG_DATA, useValue: datos },
      { provide: MatDialogRef, useValue: { close: cerrar, keydownEvents: () => EMPTY } },
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
    ]);
    fixture = TestBed.createComponent(PanelNotaCreditoComponent);
    cargador = TestbedHarnessEnvironment.loader(fixture);
    await fixture.whenStable();
  }

  async function escribir(campo: string, valor: string): Promise<void> {
    const entrada = await cargador.getHarness(MatInputHarness.with({ selector: `[data-campo="${campo}"]` }));
    await entrada.setValue(valor);
    await fixture.whenStable();
  }

  async function marcar(descripcion: string): Promise<void> {
    for (const casilla of await cargador.getAllHarnesses(MatCheckboxHarness)) {
      if ((await casilla.getAriaLabel()) === descripcion) await casilla.check();
    }
    await fixture.whenStable();
  }

  async function elegirTipo(texto: string): Promise<void> {
    const select = await cargador.getHarness(MatSelectHarness.with({ selector: '[data-campo="tipo"]' }));
    await select.open();
    await select.clickOptions({ text: texto });
    await fixture.whenStable();
  }

  it('abre con la NC 07, el origen, el saldo y «Emitir nota» deshabilitado sin líneas marcadas', async () => {
    await abrir();

    expect(texto('[data-contexto]')).toBe('Modifica la factura F001-00000098 · Restaurante Don Lucho SAC');
    expect(texto('[data-origen="total"]')).toBe('S/ 844,88');
    expect(texto('[data-origen="saldo"]')).toBe('S/ 844,88');
    expect(await (await cargador.getHarness(MatSelectHarness)).getValueText()).toBe('07 · Devolución por ítem');
    expect(texto('[data-marcadas]')).toBe('0 marcadas');
    expect(botonEmitir().disabled).toBe(true);
  });

  it('TR-RF-055: 2 de 8 pisco sour a S/ 22,00 → S/ 44,00 + IGV 18 % S/ 7,92 = S/ 51,92, y se puede emitir', async () => {
    await abrir();
    await escribir('motivo', 'Devolución de 2 pisco sour');
    await marcar('Pisco sour');

    (buscar('[data-editor="cantidad"] [data-accion="mas"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(texto('[data-cantidad]')).toBe('2');
    expect(texto('[data-editor="cantidad"]')).toContain('de 8');
    expect(texto('[data-marcadas]')).toBe('1 marcada');
    expect(texto('[data-total="valor-venta"]')).toBe('S/ 44,00');
    expect(texto('[data-totales]')).toContain('IGV 18 %');
    expect(texto('[data-total="igv"]')).toBe('S/ 7,92');
    expect(texto('[data-total="nota"]')).toBe('S/ 51,92');
    expect(botonEmitir().disabled).toBe(false);
  });

  it('el selector de cantidad va de 1 a la cantidad del origen', async () => {
    await abrir({ lineas: [lineaDePrueba({ orden: 1, descripcion: 'Pisco sour', cantidad: '2.0000' })] });
    await marcar('Pisco sour');
    const menos = () => buscar('[data-accion="menos"]') as HTMLButtonElement;
    const mas = () => buscar('[data-accion="mas"]') as HTMLButtonElement;

    expect(menos().disabled).toBe(true);
    mas().click();
    await fixture.whenStable();

    expect(texto('[data-cantidad]')).toBe('2');
    expect(mas().disabled).toBe(true);
  });

  it('con ?tipo=01 abre la NC 01: las líneas del origen solo de lectura, la franja y los importes del origen', async () => {
    await abrir({ tipoPedido: '01' });
    await escribir('motivo', 'Anulación de la operación');

    expect(texto('[data-franja="total"]')).toContain('La nota repite las 3 líneas de la factura y la anula por completo.');
    expect(filasLinea()).toHaveLength(3);
    expect(elemento().querySelector('mat-checkbox')).toBeNull();
    expect(texto('[data-total="nota"]')).toBe('S/ 844,88');
    expect(botonEmitir().disabled).toBe(false);
  });

  it('con notas previas, 01, 02 y 06 quedan deshabilitados con su ayuda, y ?tipo=01 abre la NC 07', async () => {
    await abrir({ saldo: '120.00', tipoPedido: '01' });
    const select = await cargador.getHarness(MatSelectHarness);
    await select.open();
    const opciones = await select.getOptions();
    const deshabilitadas = [];
    for (const opcion of opciones) if (await opcion.isDisabled()) deshabilitadas.push(await opcion.getText());

    expect(deshabilitadas).toEqual(['01 · Anulación de la operación', '02 · Anulación por error en el RUC', '06 · Devolución total']);
    expect(await select.getValueText()).toBe('07 · Devolución por ítem');
    expect(texto('[data-ayuda="tipo"]')).toBe('Las anulaciones y la devolución total no están disponibles: el comprobante ya tiene notas de crédito.');
  });

  it('si el total supera el saldo, el total va en error, aparece la franja y no se puede emitir', async () => {
    await abrir({ saldo: '120.00' });
    await escribir('motivo', 'Devolución de 5 menús');
    await marcar('Menú ejecutivo');
    for (let vez = 0; vez < 4; vez++) {
      (buscar('[data-accion="mas"]') as HTMLButtonElement).click();
      await fixture.whenStable();
    }

    expect(texto('[data-total="nota"]')).toBe('S/ 147,50');
    expect(buscar('[data-total="nota"]')?.parentElement?.classList).toContain('text-error');
    expect(texto('[data-franja="saldo"]')).toContain('El monto supera el saldo disponible del comprobante (S/ 120,00).');
    expect(botonEmitir().disabled).toBe(true);
  });

  it('NC 05: al marcar aparece el descuento y la línea muestra el descuento con signo menos', async () => {
    await abrir();
    await elegirTipo('05 · Descuento por ítem');
    await marcar('Servicio de catering');
    await escribir('descuento', '40,5');

    expect(filasLinea()[2].querySelector('[data-subtotal]')?.textContent?.trim()).toBe('− S/ 40,50');
    expect(texto('[data-total="nota"]')).toBe('S/ 47,79');
  });

  it('NC 03: al marcar aparece «Descripción correcta» con la del origen, la ayuda de monto 0 y total 0', async () => {
    await abrir();
    await elegirTipo('03 · Corrección por error en la descripción');
    await marcar('Servicio de catering');

    const correccion = await cargador.getHarness(MatInputHarness.with({ selector: '[data-campo="correccion"]' }));
    expect(await correccion.getValue()).toBe('Servicio de catering');
    expect(texto('[data-ayuda="correccion"]')).toBe('La corrección va con monto 0: solo cambia la descripción.');
    expect(texto('[data-total="nota"]')).toBe('S/ 0,00');
  });

  it('NC 04: la línea libre con la afectación única del origen y el total con IGV', async () => {
    await abrir({ tipoPedido: '04' });
    await escribir('motivo', 'Descuento por pronto pago');
    await escribir('libre-descripcion', 'Descuento por pronto pago');
    await escribir('libre-monto', '50');

    expect(texto('[data-lineas="libre"] h3')).toBe('Descuento global');
    expect(texto('[data-ayuda="afectacion"]')).toBe('Afectación: gravado (10), la única del origen.');
    expect(texto('[data-total="nota"]')).toBe('S/ 59,00');
    expect(botonEmitir().disabled).toBe(false);
  });

  it('NC 09 con un origen de varias afectaciones pide elegir la afectación', async () => {
    await abrir({ tipoPedido: '09', lineas: [lineaDePrueba({ orden: 1 }), lineaDePrueba({ orden: 2, afectacion_igv: '20' })] });

    expect(buscar('[data-campo="libre-afectacion"]')).not.toBeNull();
    expect(buscar('[data-ayuda="afectacion"]')).toBeNull();
  });

  it('cambiar de tipo descarta lo marcado', async () => {
    await abrir();
    await marcar('Pisco sour');
    await elegirTipo('05 · Descuento por ítem');

    expect(texto('[data-marcadas]')).toBe('0 marcadas');
  });

  it('«Cancelar» cierra sin resultado', async () => {
    await abrir();
    (elemento().querySelector('vit-acciones-formulario button[type="button"]') as HTMLButtonElement).click();

    expect(cerrar).toHaveBeenCalledWith();
  });

  describe('emisión', () => {
    afterEach(() => http.verify());

    async function prepararDevolucion(): Promise<void> {
      await abrir();
      await escribir('motivo', 'Devolución de 2 pisco sour');
      await marcar('Pisco sour');
      (buscar('[data-accion="mas"]') as HTMLButtonElement).click();
      await fixture.whenStable();
    }

    /** La respuesta pasa por promesas: se espera una vuelta del bucle antes de pintar. */
    async function estable(): Promise<void> {
      await new Promise((resolver) => setTimeout(resolver));
      await fixture.whenStable();
    }

    async function emitir(): Promise<void> {
      botonEmitir().click();
      await estable();
    }

    async function responderError(codigo: string): Promise<void> {
      http.expectOne(URL_NOTAS).flush({ codigo, mensaje: 'x' }, { status: 422, statusText: 'Unprocessable Entity' });
      await estable();
    }

    it('TR-RF-055: la NC 07 envía la línea con cantidad 2 y una Idempotency-Key; al emitir cierra con la nota', async () => {
      await prepararDevolucion();
      await emitir();

      const peticion = http.expectOne({ method: 'POST', url: URL_NOTAS });
      expect(peticion.request.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
      expect(peticion.request.body).toEqual({
        tipo_nota: '07',
        motivo: 'Devolución de 2 pisco sour',
        lineas: [{ descripcion: 'Pisco sour', unidad: 'NIU', cantidad: '2', valor_unitario: '22.0000', afectacion_igv: '10' }],
      });
      peticion.flush(EMITIDA, { status: 201, statusText: 'Created' });
      await fixture.whenStable();

      expect(cerrar).toHaveBeenCalledWith({ comprobanteId: NOTA_ID, numero: 'FC01-00000012' });
    });

    it('la NC 01 se envía sin `lineas`', async () => {
      await abrir({ tipoPedido: '01' });
      await escribir('motivo', 'Anulación de la operación');
      await emitir();

      const peticion = http.expectOne(URL_NOTAS);
      expect(peticion.request.body).toEqual({ tipo_nota: '01', motivo: 'Anulación de la operación' });
      peticion.flush(EMITIDA, { status: 201, statusText: 'Created' });
    });

    it('un 4xx deja el panel abierto con lo editado y el mensaje en español arriba del cuerpo', async () => {
      await prepararDevolucion();
      await emitir();
      await responderError('MONTO_SUPERA_SALDO');

      expect(cerrar).not.toHaveBeenCalled();
      expect(texto('[data-error="emision"]')).toContain('El monto supera el saldo disponible del comprobante. Pulse Actualizar para ver el saldo vigente.');
      expect(texto('[data-cantidad]')).toBe('2');
      expect(botonEmitir().disabled).toBe(false);
    });

    it('SERIE_AMBIGUA muestra «Serie de la nota» y el reintento la envía en mayúsculas', async () => {
      await prepararDevolucion();
      await emitir();
      await responderError('SERIE_AMBIGUA');

      expect(texto('[data-error="emision"]')).toContain('Escriba la serie.');
      expect(buscar('[data-campo="serie"]')).not.toBeNull();
      expect(texto('vit-panel-lateral')).toContain('Empieza con F, como el comprobante. Ejemplo: FC01.');
      expect(botonEmitir().disabled).toBe(true);

      await escribir('serie', 'fc02');
      await emitir();

      const reintento = http.expectOne(URL_NOTAS);
      expect(reintento.request.body).toMatchObject({ tipo_nota: '07', serie: 'FC02' });
      reintento.flush(EMITIDA, { status: 201, statusText: 'Created' });
    });

    it.each([
      [0, true],
      [503, true],
      [422, false],
    ])('después de un estado %i, reintentar con el mismo cuerpo reusa la clave: %s', async (estado, reusa) => {
      await prepararDevolucion();
      await emitir();
      const primera = http.expectOne(URL_NOTAS);
      const clave = primera.request.headers.get('Idempotency-Key');
      if (estado === 0) primera.error(new ProgressEvent('error'), { status: 0 });
      else primera.flush({ codigo: 'X', mensaje: 'x' }, { status: estado, statusText: 'x' });
      await estable();

      await emitir();
      const segunda = http.expectOne(URL_NOTAS);

      expect(segunda.request.headers.get('Idempotency-Key') === clave).toBe(reusa);
      segunda.flush(EMITIDA, { status: 201, statusText: 'Created' });
    });

    it('tras un error de red, si el cuerpo cambió va una clave nueva', async () => {
      await prepararDevolucion();
      await emitir();
      const primera = http.expectOne(URL_NOTAS);
      const clave = primera.request.headers.get('Idempotency-Key');
      primera.error(new ProgressEvent('error'), { status: 0 });
      await estable();

      (buscar('[data-accion="mas"]') as HTMLButtonElement).click();
      await fixture.whenStable();
      await emitir();
      const segunda = http.expectOne(URL_NOTAS);

      expect(segunda.request.body.lineas[0].cantidad).toBe('3');
      expect(segunda.request.headers.get('Idempotency-Key')).not.toBe(clave);
      segunda.flush(EMITIDA, { status: 201, statusText: 'Created' });
    });
  });
});
