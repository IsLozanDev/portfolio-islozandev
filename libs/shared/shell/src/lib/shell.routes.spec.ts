import { Component } from '@angular/core';
import { autenticadoGuard, sesionGuard } from '@vitrina/shared/auth';
import { LayoutComponent } from './components/layout/layout.component';
import { CLAVE_NOMBRE_APP, CLAVE_PREFIJO_MENU, CLAVE_RUTA_INICIO } from './models/datos-ruta-shell';
import { NoEncontradoPage } from './pages/no-encontrado/no-encontrado.page';
import { ProhibidoPage } from './pages/prohibido/prohibido.page';
import { SeleccionarSucursalPage } from './pages/seleccionar-sucursal/seleccionar-sucursal.page';
import { SinAccesosPage } from './pages/sin-accesos/sin-accesos.page';
import { rutasDelShell } from './shell.routes';

@Component({ template: '' })
class Hija {}

describe('rutasDelShell', () => {
  const [seleccionar, sinAccesos, layout] = rutasDelShell([{ path: 'usuarios', component: Hija }]);

  it('selección de sucursal y sin accesos van fuera del layout con sesionGuard', () => {
    expect(seleccionar).toMatchObject({ path: 'seleccionar-sucursal', canActivate: [sesionGuard] });
    expect(sinAccesos).toMatchObject({ path: 'sin-accesos', canActivate: [sesionGuard] });
  });

  it('el layout exige contexto y pone las hijas antes de 403 y del comodín 404', () => {
    expect(layout).toMatchObject({ path: '', canActivate: [autenticadoGuard], data: { [CLAVE_NOMBRE_APP]: 'Plataforma' } });
    expect(layout.children?.map((ruta) => ruta.path)).toEqual(['usuarios', '403', '**']);
  });

  it('el nombre de la app viaja en data del layout', () => {
    const [, , layoutPropio] = rutasDelShell([], 'SazónPOS');
    expect(layoutPropio.data).toEqual({ [CLAVE_NOMBRE_APP]: 'SazónPOS' });
  });

  it('el prefijo del menú viaja en data del layout solo si se pasa', () => {
    const [, , layoutConsola] = rutasDelShell([], 'Consola de plataforma', '/consola');
    expect(layoutConsola.data).toEqual({ [CLAVE_NOMBRE_APP]: 'Consola de plataforma', [CLAVE_PREFIJO_MENU]: '/consola' });
  });

  it('la ruta de inicio viaja en data del layout solo si se pasa', () => {
    const [, , layoutAdmin] = rutasDelShell([], 'Administración', '/admin', '/');
    expect(layoutAdmin.data).toEqual({ [CLAVE_NOMBRE_APP]: 'Administración', [CLAVE_PREFIJO_MENU]: '/admin', [CLAVE_RUTA_INICIO]: '/' });
  });

  it('cada ruta lazy carga su componente', async () => {
    const rutasLazy = [seleccionar, sinAccesos, layout, ...(layout.children ?? []).filter((ruta) => ruta.loadComponent)];
    const componentes = await Promise.all(rutasLazy.map((ruta) => (ruta.loadComponent as () => Promise<unknown>)()));

    expect(componentes).toEqual([SeleccionarSucursalPage, SinAccesosPage, LayoutComponent, ProhibidoPage, NoEncontradoPage]);
  });
});
