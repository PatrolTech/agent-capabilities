import type { FixedTextLanguage } from './language.js';

/** Formato de número del idioma del cliente. */
const LOCALE: Record<FixedTextLanguage, string> = { es: 'es-ES', en: 'en-GB', fr: 'fr-FR' };

/**
 * El importe con su moneda en el formato del idioma del cliente, sin cambiar ni
 * el importe ni la moneda: «11 €», «250 US$» (español, por defecto); «€11»,
 * «US$250» (inglés); «11 €», «250 $US» (francés). Con espacio normal: Intl pone
 * uno duro (o fino, en francés). Una moneda que Intl no admite no lanza: sale
 * «<valor> <moneda>» tal cual.
 */
export function formatMoney(
  valor: number,
  moneda: string,
  idioma: FixedTextLanguage = 'es'
): string {
  let formato: Intl.NumberFormat;
  try {
    formato = new Intl.NumberFormat(LOCALE[idioma], {
      style: 'currency',
      currency: moneda,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  } catch {
    return `${valor} ${moneda}`;
  }
  return formato.format(valor).replace(/[\u00a0\u202f]/g, ' ');
}
