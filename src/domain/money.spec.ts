import { describe, it, expect } from 'vitest';
import { formatMoney } from './money.js';

describe('formatMoney', () => {
  it('formatea como el panel, sin decimales si no los hay y con espacio normal', () => {
    expect(formatMoney(11, 'EUR')).toBe('11 €');
    expect(formatMoney(250, 'USD')).toBe('250 US$');
    expect(formatMoney(2.5, 'EUR')).toBe('2,5 €');
    expect(formatMoney(11, 'EUR')).not.toContain('\u00a0');
  });

  it('con el formato del idioma del cliente, mismo importe y moneda', () => {
    expect(formatMoney(11, 'EUR', 'en')).toBe('\u20ac11');
    expect(formatMoney(250, 'USD', 'en')).toBe('US$250');
    expect(formatMoney(2.5, 'GBP', 'en')).toBe('\u00a32.5');
    expect(formatMoney(11, 'EUR', 'fr')).toBe('11 \u20ac');
    expect(formatMoney(1250.5, 'EUR', 'fr')).toBe('1 250,5 \u20ac');
    expect(formatMoney(11, 'EUR', 'es')).toBe('11 \u20ac');
  });

  it('una moneda que Intl no admite no lanza: valor y moneda tal cual', () => {
    expect(formatMoney(11, 'EURO')).toBe('11 EURO');
    expect(formatMoney(2.5, '', 'en')).toBe('2.5 ');
  });
});
