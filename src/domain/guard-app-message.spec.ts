import { describe, it, expect } from 'vitest';
import {
  guardAppMessage,
  guardAppStoreName,
  PATROLTECH_GUARD_APP_STORE_NAMES,
  type GuardAppStoreNames,
} from './guard-app-message.js';

describe('guardAppStoreName', () => {
  it.each([
    ['ES', 'Rondas Vigilante · PatrolTech'],
    [null, 'Rondas Vigilante · PatrolTech'],
    [undefined, 'Rondas Vigilante · PatrolTech'],
    ['MX', 'Rondines Guardia · PatrolTech'],
    ['CO', 'Rondines Guardia · PatrolTech'],
    ['US', 'Rondines Guardia · PatrolTech'],
    ['mx', 'Rondines Guardia · PatrolTech'],
  ])('en español con país %s: «%s»', (pais, nombre) => {
    expect(guardAppStoreName('es', pais)).toBe(nombre);
  });

  it('un país que no es un código ISO-2 real cuenta como sin país', () => {
    expect(guardAppStoreName('es', 'México')).toBe('Rondas Vigilante · PatrolTech');
  });

  it.each(['ES', 'MX', 'US', 'GB', null])(
    'en inglés y francés, el mismo nombre en cualquier país (%s)',
    (pais) => {
      expect(guardAppStoreName('en', pais)).toBe('Guard Patrol Scan · PatrolTech');
      expect(guardAppStoreName('fr', pais)).toBe('Ronde Agent · PatrolTech');
    }
  );

  it('con los nombres de otro consumidor: su país concreto, el resto de países y sin país', () => {
    const nombres: GuardAppStoreNames = {
      es: { sinPais: 'A', otrosPaises: 'B', porPais: { AR: 'C' } },
      en: { sinPais: 'D' },
      fr: { sinPais: 'E' },
    };
    expect(guardAppStoreName('es', 'AR', nombres)).toBe('C');
    expect(guardAppStoreName('es', 'CL', nombres)).toBe('B');
    expect(guardAppStoreName('es', null, nombres)).toBe('A');
    expect(guardAppStoreName('en', 'AR', nombres)).toBe('D');
  });

  it('los de PatrolTech son los de por defecto', () => {
    expect(guardAppStoreName('es', 'PE', PATROLTECH_GUARD_APP_STORE_NAMES)).toBe(
      guardAppStoreName('es', 'PE')
    );
  });
});

describe('guardAppMessage', () => {
  const enlace = 'https://app.patroltech.online/org-1/ABCD1234';

  it('sin opciones: la app de PatrolTech, con la ficha de su idioma y los enlaces de producción', () => {
    const mensaje = guardAppMessage('Ana', enlace, 'es');
    expect(mensaje).toContain('Instala la app «Rondas Vigilante · PatrolTech»');
    expect(mensaje).toContain(
      'desde Google Play: https://play.google.com/store/apps/details?id=online.patroltech.app'
    );
    expect(mensaje).toContain('desde la App Store: https://apps.apple.com/app/id6841671142');
  });

  it('con país, enlaces y nombres del consumidor, ninguno de PatrolTech para la app', () => {
    const mensaje = guardAppMessage('Ana', 'https://app.example.test/org-1/X', 'es', {
      pais: 'MX',
      tiendas: {
        playStore: 'https://play.example.test/x',
        appStore: 'https://apps.example.test/x',
      },
      nombresFicha: {
        es: { sinPais: 'Otra', porPais: { MX: 'Otra MX' } },
        en: { sinPais: 'Other' },
        fr: { sinPais: 'Autre' },
      },
    });
    expect(mensaje).toContain('Instala la app «Otra MX»');
    expect(mensaje).toContain('desde Google Play: https://play.example.test/x');
    expect(mensaje).toContain('desde la App Store: https://apps.example.test/x');
    expect(mensaje).not.toMatch(/online\.patroltech\.app|id6841671142|Rondas Vigilante/);
  });
});
