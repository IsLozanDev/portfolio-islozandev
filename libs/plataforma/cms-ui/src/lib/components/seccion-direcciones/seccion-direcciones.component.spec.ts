import type { HttpTestingController } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { AvisosService, PanelLateralService } from '@vitrina/shared/ui';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { API_URL, prepararHttpDePrueba } from '../../../testing/http-de-prueba';
import { DOMINIO_PROPIO_ID, dominioPropioDePrueba, respuestaDominioPropio, SITIO_ID, sitioDePrueba, subdominioDePrueba } from '../../../testing/sitio-de-prueba';
import type { Sitio } from '../../models/sitio';
import { PanelDominioPropioComponent } from '../panel-dominio-propio/panel-dominio-propio.component';
import { SeccionDireccionesComponent } from './seccion-direcciones.component';

const URL_DOMINIO = `${API_URL}/cms/sitios/${SITIO_ID}/dominios/${DOMINIO_PROPIO_ID}`;

describe('SeccionDireccionesComponent (spec 83b)', () => {
  let fixture: ComponentFixture<SeccionDireccionesComponent>;
  let http: HttpTestingController;
  let avisos: { toast: ReturnType<typeof vi.fn>; confirmarDestructiva: ReturnType<typeof vi.fn> };
  let panel: { abrir: ReturnType<typeof vi.fn> };
  let cambios: number;

  const elemento = () => fixture.nativeElement as HTMLElement;
  const buscar = (selector: string) => elemento().querySelector(selector);
  const texto = (selector: string) => buscar(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const boton = (accion: string) => buscar(`[data-accion="${accion}"]`) as HTMLButtonElement | null;

  async function estable(): Promise<void> {
    await new Promise((resolver) => setTimeout(resolver));
    await fixture.whenStable();
  }

  async function mostrar(sitio: Sitio, editable = true): Promise<void> {
    fixture = TestBed.createComponent(SeccionDireccionesComponent);
    fixture.componentRef.setInput('sitio', sitio);
    fixture.componentRef.setInput('editable', editable);
    fixture.componentInstance.cambiado.subscribe(() => cambios++);
    await fixture.whenStable();
  }

  const conPropio = (cambiosDominio: Parameters<typeof dominioPropioDePrueba>[0] = {}) =>
    sitioDePrueba({ dominios: [subdominioDePrueba(), dominioPropioDePrueba(cambiosDominio)] });

  beforeEach(() => {
    cambios = 0;
    avisos = { toast: vi.fn(), confirmarDestructiva: vi.fn() };
    panel = { abrir: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: AvisosService, useValue: avisos },
        { provide: PanelLateralService, useValue: panel },
      ],
    });
    http = prepararHttpDePrueba();
  });

  afterEach(() => http.verify());

  it('muestra el subdominio activo con botón de copiar', async () => {
    await mostrar(sitioDePrueba());
    expect(texto('[data-bloque="subdominio"]')).toContain('donlucho.sazonpos.pe');
    expect(texto('[data-bloque="subdominio"]')).toContain('Activo');
    expect(buscar('[data-bloque="subdominio"] [data-accion="copiar"]')?.getAttribute('aria-label')).toBe('Copiar donlucho.sazonpos.pe');
  });

  it('sin dominio propio ofrece «Agregar dominio propio», que abre el panel con el subdominio y el dominio base', async () => {
    panel.abrir.mockReturnValue({ afterClosed: () => of(dominioPropioDePrueba()) });
    await mostrar(sitioDePrueba());
    expect(texto('[data-vacio="sin-dominio-propio"]')).toContain('Use su propio dominio');

    boton('agregar-dominio')?.click();
    await estable();

    expect(panel.abrir).toHaveBeenCalledWith(PanelDominioPropioComponent, {
      datos: { sitioId: SITIO_ID, subdominio: 'donlucho.sazonpos.pe', dominioBase: 'sazonpos.pe' },
    });
    expect(cambios).toBe(1);
  });

  it('TR-CA-290: pendiente de DNS muestra estado, fechas, el aviso de 72 horas y los registros con botón de copiar', async () => {
    await mostrar(conPropio());

    expect(texto('[data-host="propio"]')).toBe('www.polleriadonlucho.pe');
    expect(texto('[data-chip="dominio-propio"]')).toBe('Pendiente de DNS');
    for (const etiqueta of ['Verificando desde', 'Última verificación', 'Plazo hasta']) expect(texto('[data-datos-dominio]')).toContain(etiqueta);
    expect(texto('[data-alerta="pendiente"]')).toContain('Verificamos cada 10 minutos durante 72 horas.');
    expect([...elemento().querySelectorAll('[data-registro]')].map((fila) => fila.getAttribute('data-registro'))).toEqual(['CNAME', 'TXT']);
    expect(buscar('[data-registro="TXT"] [data-accion="copiar"]')?.getAttribute('aria-label')).toBe('Copiar el valor del TXT');
  });

  it('«Verificar ahora» llama a /verificar y pide recargar el sitio', async () => {
    await mostrar(conPropio());
    boton('verificar')?.click();
    await estable();

    http.expectOne({ method: 'POST', url: `${URL_DOMINIO}/verificar` }).flush(respuestaDominioPropio({ ultima_verificacion_en: '2026-12-06T15:00:00.000Z' }));
    await estable();
    expect(cambios).toBe(1);
  });

  it('en ERROR muestra el último error y ofrece «Verificar ahora»', async () => {
    await mostrar(conPropio({ estado: 'ERROR', ultimoError: 'No se encontraron los registros DNS en 72 horas' }));
    expect(texto('[data-chip="dominio-propio"]')).toBe('Error de verificación');
    expect(texto('[data-alerta="error"]')).toContain('No se encontraron los registros DNS en 72 horas');
    expect(texto('[data-datos-dominio]')).toContain('Plazo vencido');
    expect(boton('verificar')).not.toBeNull();
  });

  it('activo: sin «Verificar ahora» y con el aviso de que responde con certificado', async () => {
    await mostrar(conPropio({ estado: 'ACTIVO' }));
    expect(texto('[data-alerta="activo"]')).toContain('El sitio responde en www.polleriadonlucho.pe con certificado.');
    expect(boton('verificar')).toBeNull();
    expect(boton('retirar')).not.toBeNull();
  });

  it('«Retirar dominio» pide confirmación destructiva; cancelar no llama a la API', async () => {
    avisos.confirmarDestructiva.mockResolvedValue({ confirmado: false });
    await mostrar(conPropio());
    expect(boton('retirar')?.classList).toContain('vit-destructivo');

    boton('retirar')?.click();
    await estable();

    expect(avisos.confirmarDestructiva).toHaveBeenCalledWith({
      titulo: '¿Retirar el dominio?',
      texto: 'www.polleriadonlucho.pe dejará de mostrar el sitio. El subdominio donlucho.sazonpos.pe sigue activo, y podrá agregar el dominio otra vez.',
      textoConfirmar: 'Retirar dominio',
    });
    expect(cambios).toBe(0);
  });

  it('confirmar el retiro llama a /retirar, avisa y pide recargar', async () => {
    avisos.confirmarDestructiva.mockResolvedValue({ confirmado: true, motivo: null });
    await mostrar(conPropio());
    boton('retirar')?.click();
    await estable();

    http.expectOne({ method: 'POST', url: `${URL_DOMINIO}/retirar` }).flush(respuestaDominioPropio({ estado: 'RETIRADO' }));
    await estable();
    expect(avisos.toast).toHaveBeenCalledWith('exito', 'Dominio retirado');
    expect(cambios).toBe(1);
  });

  it('TRANSICION_DOMINIO_INVALIDA muestra su mensaje y también recarga', async () => {
    await mostrar(conPropio());
    boton('verificar')?.click();
    await estable();

    http.expectOne(`${URL_DOMINIO}/verificar`).flush({ codigo: 'TRANSICION_DOMINIO_INVALIDA' }, { status: 409, statusText: 'Conflict' });
    await estable();
    expect(texto('[data-error="direcciones"]')).toBe('El dominio ya no está en un estado que permita esa acción. Se recargaron los datos.');
    expect(cambios).toBe(1);
  });

  it('sin permiso de configurar no hay acciones de dominio', async () => {
    await mostrar(conPropio(), false);
    expect(buscar('[data-acciones-dominio]')).toBeNull();

    await mostrar(sitioDePrueba(), false);
    expect(boton('agregar-dominio')).toBeNull();
  });
});
