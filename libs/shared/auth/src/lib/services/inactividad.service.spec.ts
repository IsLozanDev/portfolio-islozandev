import { HttpTestingController } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { ConfigAuth } from '../config/config';
import { DobleSupabase, proveerAuthDePrueba, responderMiContexto, sesionDePrueba } from '../../testing/doble-supabase';
import { COOKIE_ULTIMA_ACTIVIDAD, cookieDeUltimaActividad, InactividadService } from './inactividad.service';
import { SesionService } from './sesion.service';

@Component({ template: '' })
class Pagina {}

const MINUTO = 60_000;

function leerActividad(): number {
  return Number(document.cookie.match(new RegExp(`${COOKIE_ULTIMA_ACTIVIDAD}=(\\d+)`))?.[1]);
}

function guardarActividad(momento: number): void {
  document.cookie = `${COOKIE_ULTIMA_ACTIVIDAD}=${momento}; path=/`;
}

function borrarActividad(): void {
  document.cookie = `${COOKIE_ULTIMA_ACTIVIDAD}=; path=/; max-age=0`;
}

describe('InactividadService (TR-RNF-014)', () => {
  let supabase: DobleSupabase;
  let sesion: SesionService;
  let router: Router;

  async function arrancar(config: Partial<ConfigAuth> = {}): Promise<void> {
    supabase.sesionGuardada = sesionDePrueba();
    TestBed.configureTestingModule({
      providers: [...proveerAuthDePrueba(supabase, config), provideRouter([{ path: '**', component: Pagina }])],
    });
    sesion = TestBed.inject(SesionService);
    router = TestBed.inject(Router);
    await Promise.all([sesion.iniciar(), responderMiContexto(TestBed.inject(HttpTestingController))]);
    await router.navigateByUrl('/caja');
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    TestBed.inject(InactividadService);
    TestBed.tick();
  }

  function pasar(minutos: number): void {
    vi.advanceTimersByTime(minutos * MINUTO);
  }

  function actuar(): void {
    document.dispatchEvent(new KeyboardEvent('keydown'));
  }

  beforeEach(() => {
    supabase = new DobleSupabase();
    borrarActividad();
  });

  afterEach(() => {
    vi.useRealTimers();
    borrarActividad();
  });

  it('tras 30 min sin actividad en ninguna app cierra la sesión y va a /auth/ingresar?motivo=inactividad', async () => {
    await arrancar();

    pasar(30);

    await vi.waitFor(() => expect(router.url).toBe('/auth/ingresar?motivo=inactividad'));
    expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(sesion.autenticado()).toBe(false);
  });

  it('antes de 30 min no cierra', async () => {
    await arrancar();

    pasar(29);

    expect(supabase.auth.signOut).not.toHaveBeenCalled();
  });

  it('la actividad en esta pestaña reinicia el plazo', async () => {
    await arrancar();
    pasar(20);
    actuar();

    pasar(20);

    expect(supabase.auth.signOut).not.toHaveBeenCalled();
  });

  it('si otra app registró actividad hace menos de 30 min, no cierra', async () => {
    await arrancar();
    pasar(25);
    guardarActividad(Date.now());

    pasar(10);

    expect(supabase.auth.signOut).not.toHaveBeenCalled();
  });

  it('comparte la última actividad con las otras apps', async () => {
    await arrancar();

    expect(leerActividad()).toBe(Date.now());
  });

  it('una marca vieja de una sesión anterior no cierra la sesión nueva', async () => {
    guardarActividad(Date.now() - 120 * MINUTO);
    await arrancar();

    pasar(1);

    expect(supabase.auth.signOut).not.toHaveBeenCalled();
  });

  it('inactividadMinutos: 5 cambia el plazo', async () => {
    await arrancar({ inactividadMinutos: 5 });

    pasar(5);

    await vi.waitFor(() => expect(supabase.auth.signOut).toHaveBeenCalled());
  });

  it('al volver a la pestaña tras el plazo cierra aunque el temporizador no haya corrido', async () => {
    await arrancar();
    vi.setSystemTime(Date.now() + 31 * MINUTO);

    document.dispatchEvent(new Event('visibilitychange'));

    await vi.waitFor(() => expect(supabase.auth.signOut).toHaveBeenCalled());
  });

  it('se detiene en SIGNED_OUT', async () => {
    await arrancar();

    supabase.emitir('SIGNED_OUT', null);
    TestBed.tick();
    pasar(60);

    expect(supabase.auth.signOut).not.toHaveBeenCalled();
  });

  it('con las cookies bloqueadas sigue con la actividad de esta pestaña', async () => {
    bloquearCookies();
    try {
      await arrancar();

      pasar(30);

      await vi.waitFor(() => expect(supabase.auth.signOut).toHaveBeenCalled());
    } finally {
      desbloquearCookies();
    }
    expect(() => document.cookie).not.toThrow();
  });
});

describe('cookieDeUltimaActividad', () => {
  it('lleva domain solo si hay dominioCookie', () => {
    expect(cookieDeUltimaActividad(1, 'https:', undefined)).not.toContain('domain');
    expect(cookieDeUltimaActividad(1, 'https:', '.vitrina.pe')).toContain('; domain=.vitrina.pe');
  });

  it('lleva secure solo en https:', () => {
    expect(cookieDeUltimaActividad(1, 'https:', undefined)).toContain('; secure');
    expect(cookieDeUltimaActividad(1, 'http:', undefined)).not.toContain('secure');
  });

  it('usa path / y samesite lax', () => {
    expect(cookieDeUltimaActividad(1, 'http:', undefined)).toBe(`${COOKIE_ULTIMA_ACTIVIDAD}=1; path=/; samesite=lax`);
  });
});

/** Sin `vi.spyOn`: con `get` y `set` de la misma propiedad no se restaura, y rompe los archivos siguientes. */
function bloquearCookies(): void {
  const rechazar = (): never => {
    throw new Error('bloqueado');
  };
  Object.defineProperty(document, 'cookie', { configurable: true, get: rechazar, set: rechazar });
}

/** Al borrar la propiedad propia vuelve la de `Document.prototype`. */
function desbloquearCookies(): void {
  Reflect.deleteProperty(document, 'cookie');
}
