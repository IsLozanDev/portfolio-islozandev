import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DATOS_APORTE_AUD, DATOS_APORTE_PER } from '../../../testing/solicitudes-de-prueba';
import { VistaDatosAporteComponent } from './vista-datos-aporte.component';

@Component({
  imports: [VistaDatosAporteComponent],
  template: '<vit-vista-datos-aporte [datos]="datos()" />',
})
class Anfitrion {
  readonly datos = signal<Record<string, unknown>>(DATOS_APORTE_PER);
}

describe('VistaDatosAporteComponent (spec 67)', () => {
  async function pintar(datos: Record<string, unknown>): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.componentInstance.datos.set(datos);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const textos = (raiz: Element, selector: string) => [...raiz.querySelectorAll(selector)].map((nodo) => nodo.textContent?.trim());

  it('PER: lista de campo y valor, tablas de contactos y consentimientos, y «Sin registros» en direcciones; sin JSON crudo', async () => {
    const vista = await pintar(DATOS_APORTE_PER);

    expect(textos(vista, '[data-prueba="campos"] dt')).toEqual(['Nombres', 'Apellido paterno', 'Fecha nacimiento', 'Roles']);
    expect(textos(vista, '[data-prueba="campos"] dd')).toEqual(['Juana', 'Quispe', '14/05/1990', 'CLIENTE']);
    expect(vista.querySelectorAll('[data-bloque="contactos"] tbody tr')).toHaveLength(2);
    expect(vista.querySelector('[data-bloque="consentimientos"] thead')?.textContent).toContain('Versión texto');
    expect(vista.querySelector('[data-bloque="direcciones"] [data-prueba="sin-registros"]')?.textContent?.trim()).toBe('Sin registros');
    expect(vista.textContent).not.toMatch(/[{}[\]"]/);
  });

  it('AUD: tabla de accesos y aviso solo cuando viene truncado', async () => {
    expect((await pintar(DATOS_APORTE_AUD)).querySelector('[data-aviso="truncado"]')).toBeNull();

    const truncada = await pintar({ ...DATOS_APORTE_AUD, truncado: true });
    expect(truncada.querySelector('[data-aviso="truncado"]')?.textContent?.trim()).toContain('Se muestran los últimos 5 000 accesos');
    expect(truncada.querySelectorAll('[data-bloque="accesos"] tbody tr')).toHaveLength(1);
  });

  it('pagina en el cliente de a 50 filas', async () => {
    const accesos = Array.from({ length: 120 }, (_, indice) => ({ recurso_id: `EXP-${indice}` }));
    const vista = await pintar({ accesos });
    expect(vista.querySelectorAll('[data-bloque="accesos"] tbody tr')).toHaveLength(50);
    expect(vista.querySelector('[data-bloque="accesos"] mat-paginator')?.textContent).toContain('120');
  });

  it('un objeto anidado se pinta con la misma vista, dentro', async () => {
    const vista = await pintar({ pedido: { codigo_pedido: 'P-1', pagado: true } });
    const anidada = vista.querySelector('[data-bloque="pedido"] vit-vista-datos-aporte');
    expect(textos(anidada as Element, 'dd')).toEqual(['P-1', 'Sí']);
  });
});
