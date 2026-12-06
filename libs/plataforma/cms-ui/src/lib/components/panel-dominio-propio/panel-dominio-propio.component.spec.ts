import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { EMPTY } from 'rxjs';
import { vi } from 'vitest';
import { API_URL, prepararHttpDePrueba } from '../../../testing/http-de-prueba';
import { respuestaDominioPropio, SITIO_ID } from '../../../testing/sitio-de-prueba';
import { PanelDominioPropioComponent, type DatosPanelDominioPropio } from './panel-dominio-propio.component';

const URL_DOMINIOS = `${API_URL}/cms/sitios/${SITIO_ID}/dominios`;
const DATOS: DatosPanelDominioPropio = { sitioId: SITIO_ID, subdominio: 'donlucho.sazonpos.pe', dominioBase: 'sazonpos.pe' };

describe('PanelDominioPropioComponent (spec 83b)', () => {
  let fixture: ComponentFixture<PanelDominioPropioComponent>;
  let http: HttpTestingController;
  let cerrar: ReturnType<typeof vi.fn>;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const texto = (selector: string) => elemento().querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  async function estable(): Promise<void> {
    await new Promise((resolver) => setTimeout(resolver));
    await fixture.whenStable();
  }

  async function escribirYEnviar(host: string): Promise<void> {
    const campo = elemento().querySelector('[data-campo="host"]') as HTMLInputElement;
    campo.value = host;
    campo.dispatchEvent(new Event('input'));
    (elemento().querySelector('button[type="submit"]') as HTMLButtonElement).click();
    await estable();
  }

  beforeEach(async () => {
    cerrar = vi.fn();
    TestBed.configureTestingModule({
      imports: [PanelDominioPropioComponent],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: DATOS },
        { provide: MatDialogRef, useValue: { close: cerrar, keydownEvents: () => EMPTY } },
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      ],
    });
    http = prepararHttpDePrueba();
    fixture = TestBed.createComponent(PanelDominioPropioComponent);
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  it('explica qué sigue y que mientras tanto el sitio sigue en el subdominio', () => {
    expect(texto('[data-pasos]')).toContain('un CNAME y un TXT');
    expect(elemento().textContent).toContain('donlucho.sazonpos.pe');
    expect(elemento().textContent).toContain('No puede terminar en sazonpos.pe');
  });

  it('TR-CA-290: registra el host en minúsculas y cierra con el dominio pendiente de DNS', async () => {
    await escribirYEnviar('  WWW.PolleriaDonLucho.pe ');
    const alta = http.expectOne({ method: 'POST', url: URL_DOMINIOS });
    expect(alta.request.body).toEqual({ host: 'www.polleriadonlucho.pe' });
    alta.flush(respuestaDominioPropio());
    await estable();

    expect(cerrar).toHaveBeenCalledWith(expect.objectContaining({ host: 'www.polleriadonlucho.pe', estado: 'PENDIENTE_DNS' }));
  });

  it.each(['https://www.polleriadonlucho.pe', 'polleriadonlucho', 'www.polleria donlucho.pe'])('«%s» muestra el error de formato sin llamar a la API', async (host) => {
    await escribirYEnviar(host);
    expect(texto('[data-error="host"]')).toContain('Escriba el dominio completo');
    expect(cerrar).not.toHaveBeenCalled();
  });

  it.each([
    ['DOMINIO_EN_USO', 'Ese dominio ya lo usa otro sitio.'],
    ['DOMINIO_INVALIDO', 'Escriba el dominio completo, sin https:// ni rutas, y que no sea de la plataforma.'],
    ['DOMINIO_PROPIO_EXISTENTE', 'El sitio ya tiene un dominio propio. Retírelo antes de agregar otro.'],
  ])('%s se muestra con su mensaje y el panel sigue abierto', async (codigo, mensaje) => {
    await escribirYEnviar('www.polleriadonlucho.pe');
    http.expectOne(URL_DOMINIOS).flush({ codigo }, { status: 409, statusText: 'Conflict' });
    await estable();

    expect(texto('[data-error="panel"]')).toBe(mensaje);
    expect(cerrar).not.toHaveBeenCalled();
  });
});
