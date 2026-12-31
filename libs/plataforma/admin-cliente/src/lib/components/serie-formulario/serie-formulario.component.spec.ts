import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { FormGroup } from '@angular/forms';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import { AvisosService } from '@vitrina/shared/ui';
import { EMPTY } from 'rxjs';
import { vi } from 'vitest';
import { crearDobleAvisos, type DobleAvisosCatalogos } from '../../../testing/catalogos-de-prueba';
import { estable } from '../../../testing/estable';
import { API_URL } from '../../../testing/http-de-prueba';
import { filaDetalleSerie, SUCURSAL_CAYMA, URL_SERIES, urlSucursalesDe } from '../../../testing/series-de-prueba';
import { SerieFormularioComponent, type DatosSerieFormulario } from './serie-formulario.component';

const SABORES = { id: 'e-sabores', nombre: 'Sabores SAC' };
const URL_UNIDADES = `${API_URL}/org/unidades`;
const CAJA = {
  id: 'u-caja',
  empresa_id: 'e-sabores',
  sucursal_id: SUCURSAL_CAYMA.id,
  tipo: 'CAJA',
  codigo: 'CAJA1',
  nombre: 'Caja 1',
  padre_id: null,
  atributos: {},
  activo: true,
  version: 1,
};
const DUPLICADA = { codigo: 'SERIE_DUPLICADA', mensaje: 'Ya existe la serie' };

describe('SerieFormularioComponent (spec 60)', () => {
  let fixture: ComponentFixture<SerieFormularioComponent>;
  let http: HttpTestingController;
  let avisos: DobleAvisosCatalogos;
  let cerrar: ReturnType<typeof vi.fn>;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const formulario = () => (fixture.componentInstance as unknown as { formulario: FormGroup })['formulario'];
  const guardar = () => elemento().querySelector<HTMLButtonElement>('button[type="submit"]');
  const textoDe = (selector: string) => elemento().querySelector(selector)?.textContent?.trim() ?? null;
  const pedidosDeAlta = () => http.match({ method: 'POST', url: URL_SERIES });

  async function abrir(datos: DatosSerieFormulario = { empresas: [SABORES], empresaId: null }): Promise<void> {
    avisos = crearDobleAvisos();
    cerrar = vi.fn();
    TestBed.configureTestingModule({
      imports: [SerieFormularioComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CONFIG_AUTH, useValue: { apiUrl: API_URL } },
        { provide: AvisosService, useValue: avisos },
        { provide: MAT_DIALOG_DATA, useValue: datos },
        { provide: MatDialogRef, useValue: { close: cerrar, keydownEvents: () => EMPTY } },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SerieFormularioComponent);
    await fixture.whenStable();
    http.expectOne((pedido) => pedido.url === urlSucursalesDe(SABORES.id)).flush({ items: [SUCURSAL_CAYMA], total: 1 });
    http.expectOne((pedido) => pedido.url === URL_UNIDADES).flush({ items: [CAJA], total: 1 });
    await estable(fixture);
  }

  async function escribirSerie(codigo: string): Promise<void> {
    const campo = elemento().querySelector<HTMLInputElement>('[data-campo="serie"]');
    if (!campo) throw new Error('falta el campo serie');
    campo.value = codigo;
    campo.dispatchEvent(new Event('input'));
    campo.dispatchEvent(new Event('blur'));
    await estable(fixture);
  }

  async function llenar(valores: Record<string, unknown>): Promise<void> {
    formulario().patchValue(valores);
    await estable(fixture);
  }

  async function enviar(): Promise<void> {
    elemento().querySelector('form')?.dispatchEvent(new Event('submit'));
    await estable(fixture);
  }

  afterEach(() => http.verify());

  it('con una sola empresa la toma por defecto y pide sus sucursales y unidades activas', async () => {
    await abrir();

    expect(formulario().getRawValue()).toMatchObject({ empresaId: SABORES.id, reinicio: 'NUNCA', ultimoNumero: 0, digitos: 8, crearNotas: true });
  });

  it('TR-CA-091: «B001» como factura muestra el mensaje bajo el campo sin llamar a la API y deja «Guardar» deshabilitado', async () => {
    await abrir();
    await llenar({ tipo: 'FACTURA', sucursalId: SUCURSAL_CAYMA.id });

    await escribirSerie('b001');

    expect(formulario().getRawValue().serie).toBe('B001');
    expect(textoDe('[data-error="serie"]')).toBe('Las series de factura deben iniciar con F y tener 4 caracteres');
    expect(guardar()?.disabled).toBe(true);
    expect(pedidosDeAlta()).toEqual([]);
  });

  it('SP-13: no ofrece pedidos ni órdenes de compra, que los crea el producto', async () => {
    await abrir();

    elemento().querySelector<HTMLElement>('[data-campo="tipo"] .mat-mdc-select-trigger, mat-select[data-campo="tipo"] .mat-mdc-select-trigger')?.click();
    await estable(fixture);
    const opciones = [...document.querySelectorAll('mat-option')].map((opcion) => opcion.textContent?.trim());

    expect(opciones).toContain('Ticket');
    expect(opciones).not.toContain('Pedido');
    expect(opciones).not.toContain('Orden de compra');
  });

  it('cambiar el tipo vuelve a validar el código ya escrito', async () => {
    await abrir();
    await llenar({ tipo: 'BOLETA', sucursalId: SUCURSAL_CAYMA.id });
    await escribirSerie('B002');
    expect(textoDe('[data-error="serie"]')).toBeNull();

    await llenar({ tipo: 'FACTURA' });

    expect(textoDe('[data-error="serie"]')).toBe('Las series de factura deben iniciar con F y tener 4 caracteres');
  });

  it('con un comprobante la sucursal es obligatoria, la unidad no aparece y los dígitos quedan fijos en 8', async () => {
    await abrir();
    await llenar({ tipo: 'TICKET', digitos: 3 });
    expect(elemento().querySelector('[data-campo="unidad"]')).not.toBeNull();

    await llenar({ tipo: 'BOLETA' });
    await escribirSerie('B002');

    expect(elemento().querySelector('[data-campo="unidad"]')).toBeNull();
    expect(formulario().controls['digitos'].disabled).toBe(true);
    expect(formulario().getRawValue().digitos).toBe(8);
    expect(textoDe('[data-ayuda="digitos"]')).toBe('Los comprobantes electrónicos usan 8 dígitos.');
    expect(formulario().controls['sucursalId'].hasError('required')).toBe(true);
    expect(guardar()?.disabled).toBe(true);

    await llenar({ sucursalId: SUCURSAL_CAYMA.id });
    expect(guardar()?.disabled).toBe(false);
  });

  it('el último número que no cabe en los dígitos muestra su mensaje', async () => {
    await abrir();
    await llenar({ tipo: 'TICKET', digitos: 3 });
    await escribirSerie('A');

    formulario().controls['ultimoNumero'].setValue(1000);
    formulario().controls['ultimoNumero'].markAsTouched();
    await estable(fixture);

    expect(textoDe('[data-error="ultimo-numero"]')).toBe('El último número no cabe en 3 dígitos');
  });

  it('elegir una unidad toma su sucursal', async () => {
    await abrir();
    await llenar({ tipo: 'TICKET' });

    await llenar({ unidadId: CAJA.id });

    expect(formulario().getRawValue().sucursalId).toBe(SUCURSAL_CAYMA.id);
  });

  it('la vista previa muestra el siguiente número mientras se llena el alta', async () => {
    await abrir();
    expect(elemento().querySelector('[data-vista-previa]')).toBeNull();

    await llenar({ tipo: 'BOLETA', sucursalId: SUCURSAL_CAYMA.id });
    await escribirSerie('B002');
    expect(textoDe('[data-siguiente]')).toBe('B002-00000001');

    await llenar({ ultimoNumero: 124 });
    expect(textoDe('[data-siguiente]')).toBe('B002-00000125');
  });

  it('TR-CA-090: B002 de boleta en Cayma sin la casilla hace un POST, cierra y avisa «Serie B002 creada»', async () => {
    await abrir();
    await llenar({ tipo: 'BOLETA', sucursalId: SUCURSAL_CAYMA.id, crearNotas: false });
    await escribirSerie('B002');

    await enviar();
    const [pedido] = pedidosDeAlta();
    expect(pedido.request.body).toEqual({
      empresa_id: SABORES.id,
      sucursal_id: SUCURSAL_CAYMA.id,
      unidad_id: null,
      tipo: 'BOLETA',
      serie: 'B002',
      digitos: 8,
      reinicio: 'NUNCA',
      ultimo_numero: 0,
    });
    pedido.flush(filaDetalleSerie({ ultimo_numero: 0, siguiente_formateado: 'B002-00000001' }));
    await estable(fixture);

    expect(cerrar).toHaveBeenCalledWith('creada');
    expect(avisos.toast).toHaveBeenCalledWith('exito', 'Serie B002 creada');
  });

  it('F003 con la casilla crea factura, NC y ND; si la ND ya existía el aviso lo dice', async () => {
    await abrir();
    await llenar({ tipo: 'FACTURA', sucursalId: SUCURSAL_CAYMA.id });
    await escribirSerie('F003');
    expect(elemento().querySelector('[data-campo="crear-notas"]')).not.toBeNull();

    await enviar();
    pedidosDeAlta()[0].flush(filaDetalleSerie({ tipo: 'FACTURA', serie: 'F003' }));
    await estable(fixture);
    pedidosDeAlta()[0].flush(filaDetalleSerie({ tipo: 'NOTA_CREDITO', serie: 'F003' }));
    await estable(fixture);
    pedidosDeAlta()[0].flush(DUPLICADA, { status: 409, statusText: 'Conflict' });
    await estable(fixture);

    expect(cerrar).toHaveBeenCalledWith('creada');
    expect(avisos.exito).toHaveBeenCalledWith('Serie F003 creada', 'Factura F003: creada. Nota de crédito F003: creada. Nota de débito F003: ya existía');
  });

  it('un 409 en la principal pone el mensaje bajo Serie, no intenta las notas y el panel sigue abierto con los datos', async () => {
    await abrir();
    await llenar({ tipo: 'BOLETA', sucursalId: SUCURSAL_CAYMA.id });
    await escribirSerie('B002');

    await enviar();
    pedidosDeAlta()[0].flush(DUPLICADA, { status: 409, statusText: 'Conflict' });
    await estable(fixture);

    expect(textoDe('[data-error="serie"]')).toBe('Ya existe la serie B002 de boleta en la empresa');
    expect(pedidosDeAlta()).toEqual([]);
    expect(cerrar).not.toHaveBeenCalled();
    expect(formulario().getRawValue()).toMatchObject({ tipo: 'BOLETA', serie: 'B002', sucursalId: SUCURSAL_CAYMA.id });
  });

  it('un 400 AMBITO_INVALIDO va bajo la sucursal', async () => {
    await abrir();
    await llenar({ tipo: 'BOLETA', sucursalId: SUCURSAL_CAYMA.id, crearNotas: false });
    await escribirSerie('B002');

    await enviar();
    pedidosDeAlta()[0].flush({ codigo: 'AMBITO_INVALIDO', mensaje: 'La sucursal no pertenece a la empresa' }, { status: 400, statusText: 'Bad Request' });
    await estable(fixture);

    expect(textoDe('[data-error="sucursal"]')).toBe('La sucursal no pertenece a la empresa');
  });

  it('un 403 ACTOR_SIN_ALCANCE muestra su aviso y el panel sigue abierto', async () => {
    await abrir();
    await llenar({ tipo: 'BOLETA', sucursalId: SUCURSAL_CAYMA.id, crearNotas: false });
    await escribirSerie('B002');

    await enviar();
    pedidosDeAlta()[0].flush({ codigo: 'ACTOR_SIN_ALCANCE', mensaje: 'No tiene alcance sobre la sucursal' }, { status: 403, statusText: 'Forbidden' });
    await estable(fixture);

    expect(avisos.toast).toHaveBeenCalledWith('error', 'No tiene alcance sobre la sucursal');
    expect(cerrar).not.toHaveBeenCalled();
  });

  it('un 401 MFA_REQUERIDA se muestra en el panel y no pierde los datos', async () => {
    await abrir();
    await llenar({ tipo: 'BOLETA', sucursalId: SUCURSAL_CAYMA.id, crearNotas: false });
    await escribirSerie('B002');

    await enviar();
    pedidosDeAlta()[0].flush({ codigo: 'MFA_REQUERIDA', mensaje: 'Confirma tu identidad' }, { status: 401, statusText: 'Unauthorized' });
    await estable(fixture);

    expect(textoDe('[data-error="panel"]')).toBe('Confirma tu identidad');
    expect(formulario().getRawValue()).toMatchObject({ serie: 'B002' });
  });

  it('como en el canvas: ayuda del formato bajo Serie, Sucursal opcional fuera de comprobantes y «Crear 3 series» con la casilla', async () => {
    await abrir();
    await llenar({ tipo: 'FACTURA', sucursalId: SUCURSAL_CAYMA.id });
    await escribirSerie('F003');

    expect(textoDe('[data-ayuda="serie"]')).toBe('F y 3 letras o dígitos: F001.');
    expect(guardar()?.textContent?.trim()).toBe('Crear 3 series');

    await llenar({ crearNotas: false });
    expect(guardar()?.textContent?.trim()).toBe('Crear serie');

    await llenar({ tipo: 'TICKET' });
    expect(elemento().querySelector('[data-campo="sucursal"]')?.closest('mat-form-field')?.querySelector('mat-label')?.textContent?.trim()).toBe('Sucursal (opcional)');
    expect(textoDe('[data-ayuda="digitos"]')).toBe('De 1 a 10.');
  });
});
