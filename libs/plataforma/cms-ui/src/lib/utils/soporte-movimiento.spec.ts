import { vi } from 'vitest';
import { navegadorAnimaPorDesplazamiento } from './soporte-movimiento';

describe('navegadorAnimaPorDesplazamiento (spec 84c)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('pregunta a CSS.supports por animation-timeline', () => {
    const supports = vi.fn(() => true);
    vi.stubGlobal('CSS', { supports });
    expect(navegadorAnimaPorDesplazamiento()).toBe(true);
    expect(supports).toHaveBeenCalledWith('animation-timeline: view()');
  });

  it('sin soporte o sin CSS devuelve false', () => {
    vi.stubGlobal('CSS', { supports: () => false });
    expect(navegadorAnimaPorDesplazamiento()).toBe(false);
    vi.stubGlobal('CSS', undefined);
    expect(navegadorAnimaPorDesplazamiento()).toBe(false);
  });
});
