import { TestBed } from '@angular/core/testing';
import { MILISEGUNDOS_POR_MINUTO } from '../models/plazo-incidente';
import { RelojMinutoService } from './reloj-minuto.service';

describe('RelojMinutoService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-11T20:00:00Z'));
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('cambia la hora cada minuto, no antes', () => {
    const reloj = TestBed.inject(RelojMinutoService);
    expect(reloj.ahora().toISOString()).toBe('2026-10-11T20:00:00.000Z');

    vi.advanceTimersByTime(MILISEGUNDOS_POR_MINUTO - 1);
    expect(reloj.ahora().toISOString()).toBe('2026-10-11T20:00:00.000Z');

    vi.advanceTimersByTime(1);
    expect(reloj.ahora().toISOString()).toBe('2026-10-11T20:01:00.000Z');
  });
});
