import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { EMPTY } from 'rxjs';
import { vi } from 'vitest';
import { API_URL, prepararHttpDePrueba } from '../../../testing/http-de-prueba';
import { PAGINA_ID, respuestaDetallePagina } from '../../../testing/pagina-de-prueba';
import { SITIO_ID } from '../../../testing/sitio-de-prueba';
import { PanelCrearPaginaComponent, type DatosPanelCrearPagina } from './panel-crear-pagina.component';

const URL_PAGINAS = `${API_URL}/cms/sitios/${SITIO_ID}/paginas`;

describe('PanelCrearPaginaComponent (spec 84b)', () => {
  let fixture: ComponentFixture<PanelCrearPaginaComponent>;
  let http: HttpTestingController;
  let cerrar: ReturnType<typeof vi.fn>;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const buscar = (selector: string) => elemento().querySelector(selector);
  const texto = (selector: string) => buscar(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const campo = (nombre: string) => buscar(`[data-campo="${nombre}"]`) as HTMLInputElement;
  const botonCrear = () => buscar('button[type="submit"]') as HTMLButtonElement;

  async function estable(): Promise<void> {
    await new Promise((resolver) => setTimeout(resolver));
    await fixture.whenStable();
  }

  async function escribir(nombre: string, valor: string): Promise<void> {
    campo(nombre).value = valor;
    campo(nombre).dispatchEvent(new Event('input'));
    await estable();
  }

  beforeEach(async () => {
    cerrar = vi.fn();
    const datos: DatosPanelCrearPagina = { sitioId: SITIO_ID, host: 'donlucho.sazonpos.pe' };
    TestBed.configureTestingModule({
      imports: [PanelCrearPaginaComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: datos },
        { provide: MatDialogRef, useValue: { close: cerrar, keydownEvents: () => EMPTY } },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    http = prepararHttpDePrueba();
    fixture = TestBed.createComponent(PanelCrearPaginaComponent);
    await estable();
  });

  afterEach(() => http.verify());

  it('TR-CA-292: propone el slug desde el título y muestra la dirección', async () => {
    await escribir('titulo', 'Nuestros especialistas');
    expect(campo('slug').value).toBe('nuestros-especialistas');
    expect(texto('[data-direccion] strong')).toBe('donlucho.sazonpos.pe/nuestros-especialistas');
  });

  it('el slug deja de seguir al título cuando el usuario lo edita, y crea con el slug elegido', async () => {
    await escribir('titulo', 'Nuestros especialistas');
    await escribir('slug', 'especialistas');
    await escribir('titulo', 'Nuestros especialistas en terapia');
    expect(campo('slug').value).toBe('especialistas');

    botonCrear().click();
    await estable();
    const pedido = http.expectOne({ method: 'POST', url: URL_PAGINAS });
    expect(pedido.request.body).toEqual({ titulo: 'Nuestros especialistas en terapia', slug: 'especialistas' });
    pedido.flush(respuestaDetallePagina());
    await estable();
    expect(cerrar).toHaveBeenCalledWith(expect.objectContaining({ id: PAGINA_ID }));
  });

  it('un slug con mayúsculas o espacios muestra el error de formato sin llamar a la API', async () => {
    await escribir('titulo', 'Contacto');
    await escribir('slug', 'Mi Contacto');
    expect(texto('[data-error="slug"]')).toBe('Solo minúsculas sin tildes, números y guiones; sin guion al inicio ni al final.');
    expect(botonCrear().disabled).toBe(true);
    http.expectNone(URL_PAGINAS);
  });

  it('TR-CA-293: SLUG_EN_USO se muestra bajo el slug y el panel no se cierra', async () => {
    await escribir('titulo', 'Contacto');
    botonCrear().click();
    await estable();
    http.expectOne(URL_PAGINAS).flush({ codigo: 'SLUG_EN_USO', mensaje: 'x' }, { status: 409, statusText: 'Conflict' });
    await estable();

    expect(texto('[data-error="slug"]')).toBe('El slug ya está en uso en este sitio');
    expect(cerrar).not.toHaveBeenCalled();
    expect(botonCrear().disabled).toBe(true);

    await escribir('slug', 'contacto-2');
    expect(botonCrear().disabled).toBe(false);
  });

  it('un título de menos de 3 caracteres no deja crear', async () => {
    await escribir('titulo', 'Ab');
    expect(botonCrear().disabled).toBe(true);
  });

  it('otro error de la API se muestra arriba del formulario', async () => {
    await escribir('titulo', 'Contacto');
    botonCrear().click();
    await estable();
    http.expectOne(URL_PAGINAS).flush({ codigo: 'LIMITE_PAGINAS', mensaje: 'x' }, { status: 422, statusText: 'Unprocessable Entity' });
    await estable();
    expect(texto('[data-error="panel"]')).toBe('El sitio ya tiene el máximo de 200 páginas.');
  });
});
