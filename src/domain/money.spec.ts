import { describe, it, expect } from 'vitest';
import { importe } from './money.js';

describe('importe', () => {
  it('formatea como el panel, sin decimales si no los hay y con espacio normal', () => {
    expect(importe(11, 'EUR')).toBe('11 €');
    expect(importe(250, 'USD')).toBe('250 US$');
    expect(importe(2.5, 'EUR')).toBe('2,5 €');
    expect(importe(11, 'EUR')).not.toContain('\u00a0');
  });

  it('con el formato del idioma del cliente, mismo importe y moneda', () => {
    expect(importe(11, 'EUR', 'en')).toBe('\u20ac11');
    expect(importe(250, 'USD', 'en')).toBe('US$250');
    expect(importe(2.5, 'GBP', 'en')).toBe('\u00a32.5');
    expect(importe(11, 'EUR', 'fr')).toBe('11 \u20ac');
    expect(importe(1250.5, 'EUR', 'fr')).toBe('1 250,5 \u20ac');
    expect(importe(11, 'EUR', 'es')).toBe('11 \u20ac');
  });
});
