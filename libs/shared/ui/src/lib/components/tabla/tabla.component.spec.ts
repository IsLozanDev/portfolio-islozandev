import { BreakpointObserver, type BreakpointState } from '@angular/cdk/layout';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { MatPaginatorHarness } from '@angular/material/paginator/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { MatSortHarness } from '@angular/material/sort/testing';
import { of } from 'rxjs';
import { AccionesFilaDirective } from '../../directives/acciones-fila.directive';
import { CeldaTablaDirective } from '../../directives/celda-tabla.directive';
import type { CambioOrden, CambioPagina, ColumnaTabla } from '../../models/columna-tabla';
import { arrastrarAsa, prepararAsaDeColumna, presionarTecla } from '../../../testing/asa-de-columna';
import { TablaComponent } from './tabla.component';

interface Usuario {
  id: string;
  nombre: string;
  correo: string;
}

const TOTAL_USUARIOS = 37;
const USUARIOS: Usuario[] = Array.from({ length: 10 }, (_, indice) => ({
  id: `u-${indice}`,
  nombre: `Usuario ${indice}`,
  correo: `usuario${indice}@vitrina.pe`,
}));
const COLUMNAS_USUARIO: ColumnaTabla<Usuario>[] = [
  { clave: 'nombre', titulo: 'Nombre', ordenable: true },
  { clave: 'correo', titulo: 'Correo' },
];

@Component({
  imports: [TablaComponent, AccionesFilaDirective],
  template: `
    <vit-tabla
      [columnas]="columnas()"
      [filas]="filas()"
      [total]="total()"
      [cargando]="cargando()"
      [indicePagina]="indicePagina()"
      [tamanoPagina]="tamanoPagina()"
      [ordenEnServidor]="ordenEnServidor()"
      (pagina)="paginas.push($event)"
      (orden)="ordenes.push($event)"
    >
      <ng-template vitAccionesFila let-fila>
        <button type="button">Editar {{ fila.nombre }}</button>
      </ng-template>
    </vit-tabla>
  `,
})
class TablaDePrueba {
  readonly columnas = signal<ColumnaTabla<Usuario>[]>(COLUMNAS_USUARIO);
  readonly filas = signal<Usuario[]>(USUARIOS);
  readonly total = signal(TOTAL_USUARIOS);
  readonly cargando = signal(false);
  readonly indicePagina = signal(0);
  readonly tamanoPagina = signal<number | undefined>(undefined);
  readonly ordenEnServidor = signal(false);
  readonly paginas: CambioPagina[] = [];
  readonly ordenes: CambioOrden[] = [];
}

describe('TablaComponent', () => {
  let fixture: ComponentFixture<TablaDePrueba>;
  let anfitrion: TablaDePrueba;

  beforeEach(async () => {
    fixture = TestBed.createComponent(TablaDePrueba);
    anfitrion = fixture.componentInstance;
    await fixture.whenStable();
  });

  function texto(): string {
    return fixture.nativeElement.textContent;
  }

  it('pinta cabeceras, celdas y la columna de acciones con la fila como contexto', () => {
    const cabeceras = [...fixture.nativeElement.querySelectorAll('th')].map((celda: HTMLElement) => celda.textContent?.trim());
    expect(cabeceras).toEqual(['Nombre', 'Correo', 'Acciones']);
    expect(fixture.nativeElement.querySelectorAll('tr.mat-mdc-row')).toHaveLength(10);
    expect(texto()).toContain('usuario3@vitrina.pe');
    expect(texto()).toContain('Editar Usuario 3');
  });

  it('sin filas muestra «No hay registros.»', async () => {
    anfitrion.filas.set([]);
    anfitrion.total.set(0);
    await fixture.whenStable();
    expect(texto()).toContain('No hay registros.');
    expect(texto()).toContain('0 de 0');
  });

  it('cargando muestra el spinner y no el estado vacío', async () => {
    anfitrion.filas.set([]);
    anfitrion.cargando.set(true);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('vit-cargando')).not.toBeNull();
    expect(texto()).not.toContain('No hay registros.');
  });

  it('el paginador está en español', async () => {
    const paginador = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatPaginatorHarness);
    expect(await paginador.getRangeLabel()).toBe('1 – 20 de 37');
    expect(texto()).toContain('Filas por página');
  });

  it('el combo ofrece 20, 50 y 100 filas y tamanoPagina elige una', async () => {
    const paginador = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatPaginatorHarness);
    anfitrion.tamanoPagina.set(50);
    await fixture.whenStable();

    expect(await paginador.getPageSize()).toBe(50);
    expect(await paginador.getRangeLabel()).toBe('1 – 37 de 37');
    const combo = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatSelectHarness);
    await combo.open();
    const opciones = await combo.getOptions();
    expect(await Promise.all(opciones.map((opcion) => opcion.getText()))).toEqual(['20', '50', '100']);
  });

  it('ir a la página 2 emite { indice: 1, tamano: 20 }', async () => {
    const paginador = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatPaginatorHarness);
    await paginador.goToNextPage();
    expect(anfitrion.paginas).toEqual([{ indice: 1, tamano: 20 }]);
    expect(await paginador.getRangeLabel()).toBe('21 – 37 de 37');
  });

  it('indicePagina vuelve el paginador a la primera página', async () => {
    const paginador = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatPaginatorHarness);
    anfitrion.indicePagina.set(1);
    await fixture.whenStable();
    expect(await paginador.getRangeLabel()).toBe('21 – 37 de 37');

    anfitrion.indicePagina.set(0);
    await fixture.whenStable();
    expect(await paginador.getRangeLabel()).toBe('1 – 20 de 37');
  });

  describe('orden por columna', () => {
    const CORREOS_DESORDENADOS = ['carla@vitrina.pe', 'ana@vitrina.pe', '—', 'bruno@vitrina.pe'];

    function nombresEnPantalla(): string[] {
      return [...fixture.nativeElement.querySelectorAll('tr.mat-mdc-row td.mat-column-nombre')].map((celda: HTMLElement) => celda.textContent?.trim() ?? '');
    }

    async function encabezados() {
      return (await TestbedHarnessEnvironment.loader(fixture).getHarness(MatSortHarness)).getSortHeaders();
    }

    beforeEach(async () => {
      anfitrion.filas.set(CORREOS_DESORDENADOS.map((correo, indice) => ({ id: `u-${indice}`, nombre: `Usuario ${indice}`, correo })));
      await fixture.whenStable();
    });

    it('el clic ordena las filas ascendente, luego descendente y luego vuelve al orden de llegada; lo vacío queda al final', async () => {
      const [, correo] = await encabezados();

      await correo.click();
      expect(nombresEnPantalla()).toEqual(['Usuario 1', 'Usuario 3', 'Usuario 0', 'Usuario 2']);
      await correo.click();
      expect(nombresEnPantalla()).toEqual(['Usuario 0', 'Usuario 3', 'Usuario 1', 'Usuario 2']);
      await correo.click();
      expect(nombresEnPantalla()).toEqual(['Usuario 0', 'Usuario 1', 'Usuario 2', 'Usuario 3']);
      expect(anfitrion.ordenes.at(0)).toEqual({ clave: 'correo', direccion: 'asc' });
    });

    it('la página siguiente llega ya ordenada', async () => {
      const [, correo] = await encabezados();
      await correo.click();

      anfitrion.filas.set([
        { id: 'u-8', nombre: 'Usuario 8', correo: 'zoe@vitrina.pe' },
        { id: 'u-9', nombre: 'Usuario 9', correo: 'aldo@vitrina.pe' },
      ]);
      await fixture.whenStable();

      expect(nombresEnPantalla()).toEqual(['Usuario 9', 'Usuario 8']);
    });

    it('valorOrden reemplaza al texto de la celda y ordenable: false deshabilita la columna', async () => {
      anfitrion.columnas.set([
        { clave: 'nombre', titulo: 'Nombre', valorOrden: (fila) => -Number(fila.id.slice(2)) },
        { clave: 'correo', titulo: 'Correo', ordenable: false },
      ]);
      await fixture.whenStable();
      const [nombre, correo] = await encabezados();

      await nombre.click();

      expect(nombresEnPantalla()).toEqual(['Usuario 3', 'Usuario 2', 'Usuario 1', 'Usuario 0']);
      expect(await correo.isDisabled()).toBe(true);
    });

    it('con ordenEnServidor solo emite el orden, sin reordenar, y solo en las columnas con ordenable: true', async () => {
      anfitrion.ordenEnServidor.set(true);
      await fixture.whenStable();
      const [nombre, correo] = await encabezados();

      await nombre.click();
      await nombre.click();

      expect(anfitrion.ordenes).toEqual([
        { clave: 'nombre', direccion: 'asc' },
        { clave: 'nombre', direccion: 'desc' },
      ]);
      expect(nombresEnPantalla()).toEqual(['Usuario 0', 'Usuario 1', 'Usuario 2', 'Usuario 3']);
      expect(await correo.isDisabled()).toBe(true);
    });
  });

  describe('ancho de las columnas', () => {
    const ANCHO_VISIBLE = 150;
    const ANCHO_DEL_CONTENIDO = 280;
    const CODIGO_ENTER = 13;

    function encabezado(clave: string): HTMLElement {
      return fixture.nativeElement.querySelector(`th.mat-column-${clave}`);
    }

    function celdas(clave: string): HTMLElement[] {
      return [...fixture.nativeElement.querySelectorAll(`td.mat-column-${clave}`)];
    }

    function asaDe(clave: string): HTMLElement {
      return prepararAsaDeColumna(encabezado(clave), { visible: ANCHO_VISIBLE, contenido: ANCHO_DEL_CONTENIDO });
    }

    it('arrastrar el asa fija el ancho del encabezado y de las celdas, sin ordenar', async () => {
      arrastrarAsa(asaDe('nombre'), 100, 300);
      await fixture.whenStable();

      for (const celda of [encabezado('nombre'), ...celdas('nombre')]) {
        expect(celda.style.width).toBe('350px');
        expect(celda.style.minWidth).toBe('350px');
        expect(celda.style.maxWidth).toBe('350px');
      }
      expect(celdas('correo')[0].style.width).toBe('');
      expect(anfitrion.ordenes).toEqual([]);
    });

    it('Enter en el asa ajusta la columna al contenido y no ordena', async () => {
      presionarTecla(asaDe('nombre'), 'Enter', CODIGO_ENTER);
      await fixture.whenStable();

      expect(encabezado('nombre').style.width).toBe('280px');
      expect(anfitrion.ordenes).toEqual([]);
    });

    it('el ancho elegido se conserva al cambiar de página', async () => {
      presionarTecla(asaDe('nombre'), 'ArrowRight');
      await fixture.whenStable();
      anfitrion.filas.set(USUARIOS.slice(0, 3));
      await fixture.whenStable();

      expect(celdas('nombre').map((celda) => celda.style.width)).toEqual(['166px', '166px', '166px']);
    });

    it('el ancho de una columna que deja la tabla se descarta', async () => {
      presionarTecla(asaDe('correo'), 'ArrowRight');
      await fixture.whenStable();
      anfitrion.columnas.set([COLUMNAS_USUARIO[0]]);
      await fixture.whenStable();
      anfitrion.columnas.set(COLUMNAS_USUARIO);
      await fixture.whenStable();

      expect(encabezado('correo').style.width).toBe('');
    });

    it('la columna de acciones no tiene asa', () => {
      expect(fixture.nativeElement.querySelectorAll('[role=separator]')).toHaveLength(2);
      expect(encabezado('acciones').querySelector('[role=separator]')).toBeNull();
    });
  });
});

interface Membresia {
  correo: string;
  estado: string;
}

@Component({
  imports: [TablaComponent],
  template: '<vit-tabla [columnas]="columnas" [filas]="filas" [total]="1" />',
})
class TablaConTono {
  readonly columnas: ColumnaTabla<Membresia>[] = [
    { clave: 'correo', titulo: 'Correo' },
    { clave: 'estado', titulo: 'Estado', tono: (fila) => (fila.estado === 'Activo' ? 'exito' : 'neutro') },
  ];
  readonly filas: Membresia[] = [{ correo: 'ana@vitrina.pe', estado: 'Activo' }];
}

interface Archivo {
  nombre: string;
  importable: string;
}

@Component({
  imports: [TablaComponent],
  template: `<vit-tabla [columnas]="columnas" [filas]="filas" [total]="2" />`,
})
class TablaConIcono {
  readonly columnas: ColumnaTabla<Archivo>[] = [
    { clave: 'nombre', titulo: 'Nombre' },
    { clave: 'importable', titulo: 'Importable', icono: (fila) => (fila.importable === 'Sí' ? 'upload_file' : null) },
  ];
  readonly filas: Archivo[] = [
    { nombre: 'UBIGEO', importable: 'Sí' },
    { nombre: 'MEDIO_PAGO', importable: '—' },
  ];
}

describe('TablaComponent con ícono', () => {
  it('pinta el ícono con el valor como texto accesible; sin ícono, el valor', async () => {
    const fixture = TestBed.createComponent(TablaConIcono);
    await fixture.whenStable();
    const [, conIcono, , sinIcono] = fixture.nativeElement.querySelectorAll('td.mat-mdc-cell') as NodeListOf<HTMLElement>;

    expect(conIcono.querySelector('mat-icon')?.textContent?.trim()).toBe('upload_file');
    expect(conIcono.querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
    expect(conIcono.querySelector('.sr-only')?.textContent?.trim()).toBe('Sí');
    expect(sinIcono.querySelector('mat-icon')).toBeNull();
    expect(sinIcono.textContent?.trim()).toBe('—');
  });
});

describe('TablaComponent con tono', () => {
  it('la columna con tono pinta un chip y la columna sin tono pinta texto', async () => {
    const fixture = TestBed.createComponent(TablaConTono);
    await fixture.whenStable();
    const [celdaCorreo, celdaEstado] = fixture.nativeElement.querySelectorAll('td.mat-mdc-cell') as NodeListOf<HTMLElement>;

    expect(celdaCorreo.querySelector('vit-chip-estado')).toBeNull();
    expect(celdaCorreo.textContent?.trim()).toBe('ana@vitrina.pe');
    const chip = celdaEstado.querySelector('vit-chip-estado span');
    expect(chip?.textContent?.trim()).toBe('Activo');
    expect(chip?.classList).toContain('bg-chip-exito');
  });
});

interface Contacto {
  nombre: string;
  correo: string;
  telefono: string;
  estado: string;
}

@Component({
  imports: [TablaComponent, AccionesFilaDirective],
  template: `
    <vit-tabla [columnas]="columnas" [filas]="filas" [total]="1">
      <ng-template vitAccionesFila let-fila>
        <button type="button">Ver {{ fila.nombre }}</button>
      </ng-template>
    </vit-tabla>
  `,
})
class TablaMovil {
  readonly columnas: ColumnaTabla<Contacto>[] = [
    { clave: 'nombre', titulo: 'Nombre', movil: 'titulo' },
    { clave: 'correo', titulo: 'Correo', movil: 'detalle' },
    { clave: 'telefono', titulo: 'Teléfono' },
    { clave: 'estado', titulo: 'Estado', movil: 'estado', tono: () => 'advertencia' },
  ];
  readonly filas: Contacto[] = [{ nombre: 'Ana Torres', correo: 'ana@vitrina.pe', telefono: '999888777', estado: 'Invitado' }];
}

function simularAncho(esMovil: boolean): void {
  const estado: BreakpointState = { matches: esMovil, breakpoints: {} };
  TestBed.overrideProvider(BreakpointObserver, { useValue: { observe: () => of(estado) } });
}

describe('TablaComponent en celular', () => {
  it('pinta una lista con título, detalle, chip de estado y acciones, sin las columnas sin movil', async () => {
    simularAncho(true);
    const fixture = TestBed.createComponent(TablaMovil);
    await fixture.whenStable();
    const elemento: HTMLElement = fixture.nativeElement;
    const item = elemento.querySelector('li');

    expect(elemento.querySelector('table')).toBeNull();
    expect(elemento.querySelectorAll('li')).toHaveLength(1);
    expect(item?.querySelector('.font-medium')?.textContent?.trim()).toBe('Ana Torres');
    expect(item?.textContent).toContain('ana@vitrina.pe');
    expect(item?.querySelector('vit-chip-estado span')?.classList).toContain('bg-chip-advertencia');
    expect(item?.querySelector('button')?.textContent).toBe('Ver Ana Torres');
    expect(item?.textContent).not.toContain('999888777');
  });

  it('la lista no tiene asas para cambiar el ancho de columnas', async () => {
    simularAncho(true);
    const fixture = TestBed.createComponent(TablaMovil);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[role=separator]')).toBeNull();
  });

  it('en escritorio pinta la tabla con todas las columnas', async () => {
    simularAncho(false);
    const fixture = TestBed.createComponent(TablaMovil);
    await fixture.whenStable();
    const elemento: HTMLElement = fixture.nativeElement;

    expect(elemento.querySelector('ul')).toBeNull();
    expect(elemento.querySelector('table')?.textContent).toContain('999888777');
  });
});

@Component({
  imports: [TablaComponent, CeldaTablaDirective],
  template: `
    <vit-tabla [columnas]="columnas" [filas]="filas" [total]="1">
      <ng-template vitCeldaTabla="correo" let-fila>
        <a [href]="'mailto:' + fila.correo">Escribir a {{ fila.nombre }}</a>
      </ng-template>
    </vit-tabla>
  `,
})
class TablaConCelda {
  readonly columnas: ColumnaTabla<Contacto>[] = [
    { clave: 'nombre', titulo: 'Nombre', movil: 'titulo' },
    { clave: 'correo', titulo: 'Correo', movil: 'detalle' },
    { clave: 'telefono', titulo: 'Teléfono' },
  ];
  readonly filas: Contacto[] = [{ nombre: 'Ana Torres', correo: 'ana@vitrina.pe', telefono: '999888777', estado: 'Invitado' }];
}

describe('TablaComponent con vitCeldaTabla', () => {
  it.each([false, true])('la plantilla reemplaza el texto de su columna (celular: %s); las demás quedan igual', async (esMovil) => {
    simularAncho(esMovil);
    const fixture = TestBed.createComponent(TablaConCelda);
    await fixture.whenStable();
    const enlace: HTMLAnchorElement | null = fixture.nativeElement.querySelector('a[href="mailto:ana@vitrina.pe"]');

    expect(enlace?.textContent?.trim()).toBe('Escribir a Ana Torres');
    expect(fixture.nativeElement.textContent).toContain('Ana Torres');
  });
});

@Component({
  imports: [TablaComponent, CeldaTablaDirective],
  template: `
    <vit-tabla [columnas]="columnas" [filas]="filas" [total]="1">
      <ng-template vitCeldaTabla="telefono" let-fila>
        <a [href]="'tel:' + fila.telefono">{{ fila.telefono }}</a>
      </ng-template>
    </vit-tabla>
  `,
})
class TablaConTitulos {
  readonly columnas: ColumnaTabla<Contacto>[] = [
    { clave: 'nombre', titulo: 'Nombre' },
    { clave: 'correo', titulo: 'Correo' },
    { clave: 'telefono', titulo: 'Teléfono' },
    { clave: 'estado', titulo: 'Estado', tono: () => 'exito' },
  ];
  readonly filas: Contacto[] = [{ nombre: 'Ana Lucía Torres Villanueva de la Cruz', correo: '', telefono: '999888777', estado: 'Activo' }];
}

describe('TablaComponent: texto completo al pasar el mouse', () => {
  it('las celdas de texto llevan title con el valor; las vacías, las de plantilla y las de chip no', async () => {
    const fixture = TestBed.createComponent(TablaConTitulos);
    await fixture.whenStable();
    const [nombre, correo, telefono, estado] = fixture.nativeElement.querySelectorAll('td.mat-mdc-cell') as NodeListOf<HTMLElement>;

    expect(nombre.title).toBe('Ana Lucía Torres Villanueva de la Cruz');
    expect(correo.hasAttribute('title')).toBe(false);
    expect(telefono.hasAttribute('title')).toBe(false);
    expect(estado.hasAttribute('title')).toBe(false);
  });

  it('la celda con ícono no lleva title; sin ícono, sí', async () => {
    const fixture = TestBed.createComponent(TablaConIcono);
    await fixture.whenStable();
    const [, conIcono, , sinIcono] = fixture.nativeElement.querySelectorAll('td.mat-mdc-cell') as NodeListOf<HTMLElement>;

    expect(conIcono.hasAttribute('title')).toBe(false);
    expect(sinIcono.title).toBe('—');
  });
});

@Component({
  imports: [TablaComponent, CeldaTablaDirective],
  template: `
    <vit-tabla [columnas]="columnas" [filas]="filas" [total]="1">
      <ng-template vitCeldaTabla="estado" let-fila>
        <span data-prueba="avatar">{{ fila.nombre.charAt(0) }}</span>
      </ng-template>
    </vit-tabla>
  `,
})
class TablaConInicio {
  readonly columnas: ColumnaTabla<Contacto>[] = [
    { clave: 'estado', titulo: 'Avatar', movil: 'inicio' },
    { clave: 'nombre', titulo: 'Nombre', movil: 'titulo' },
  ];
  readonly filas: Contacto[] = [{ nombre: 'Ana Torres', correo: 'ana@vitrina.pe', telefono: '999888777', estado: 'Invitado' }];
}

describe('TablaComponent con rol inicio (spec 17d)', () => {
  it('en celular pinta la plantilla de la columna inicio antes del título', async () => {
    simularAncho(true);
    const fixture = TestBed.createComponent(TablaConInicio);
    await fixture.whenStable();
    const item: HTMLElement | null = fixture.nativeElement.querySelector('li');

    expect(item?.firstElementChild?.querySelector('[data-prueba=avatar]')?.textContent).toBe('A');
    expect(item?.querySelector('.font-medium')?.textContent?.trim()).toBe('Ana Torres');
  });
});

