import { csvBytes, fechaLocal } from './csv.js';
import { segunIdioma, type FixedTextLanguage } from './language.js';
import {
  explainScan,
  localizeScanExplanation,
  type ScanValidationInput,
} from './scan-explanation.js';

/**
 * Lo que el CSV necesita de un escaneo reciente. Es un subconjunto estructural
 * del escaneo que devuelve el backend: cualquier `RecentScan` lo cumple, y este
 * módulo no depende de la forma completa del cliente.
 */
export interface ScanCsvRow {
  timestamp: string;
  checkpointName: string | null;
  patrollerName: string | null;
  fraudFlagged: boolean;
  /** Estado de validación en lenguaje de cliente. */
  validacion: string;
  /** Motivos reales de la sospecha; vacío si no es sospechoso. */
  motivosSospecha: string[];
  /** Los códigos del backend: si vienen, el texto en otro idioma se redacta desde ellos. */
  codigos?: ScanValidationInput;
  dispositivo?: { modelo?: string; sistema?: string; bateriaPct?: number };
  distanciaGpsM?: number;
}

// En inglés, las del Excel de escaneos del panel donde hay equivalente (Date, Patroller,
// Checkpoint, Validation): el cliente reconoce las mismas columnas en los dos ficheros.
const CABECERAS: Record<FixedTextLanguage, readonly string[]> = {
  es: [
    'Fecha y hora',
    'Vigilante',
    'Checkpoint',
    'Ubicación',
    'Validación',
    'Sospechoso',
    'Distancia GPS (m)',
    'Dispositivo',
    'Batería %',
  ],
  en: [
    'Date',
    'Patroller',
    'Checkpoint',
    'Location',
    'Validation',
    'Suspicious',
    'GPS distance (m)',
    'Device',
    'Battery %',
  ],
  fr: [
    'Date et heure',
    'Agent',
    'Checkpoint',
    'Site',
    'Validation',
    'Suspect',
    'Distance GPS (m)',
    'Appareil',
    'Batterie %',
  ],
};

/** El escaneo fuera del historial del plan (`validacion` empieza por «oculto»). */
const OCULTO: Record<FixedTextLanguage, string> = {
  es: 'oculto por la retención de datos',
  en: 'hidden (data retention)',
  fr: 'masqué (conservation des données)',
};

/** Lo que no se reconoce en otro idioma: ni en español ni inventado. */
const SIN_DATO = '—';

/**
 * La validación y la sospecha en el idioma del fichero. `validacion` y `motivosSospecha` llegan
 * redactados en español por `explainScan`; en inglés y francés se vuelven a redactar desde sus
 * códigos (`codigos`, o si faltan, releyendo el texto con `localizeScanExplanation`), con su motivo. Lo que no se reconoce sale como «—» en la
 * validación y se quita de los motivos.
 */
function validacionYSospecha(
  scan: ScanCsvRow,
  idioma: FixedTextLanguage
): { validacion: string; sospecha: string } {
  const oculto = scan.validacion.startsWith('oculto');
  const { validacion, motivosSospecha } = oculto
    ? { validacion: OCULTO[idioma], motivosSospecha: [] }
    : scan.codigos
      ? explainScan(scan.codigos, idioma)
      : localizeScanExplanation(scan, idioma);
  const motivos = scan.fraudFlagged ? motivosSospecha : [];
  const sospecha = !scan.fraudFlagged
    ? segunIdioma(idioma, { es: 'no', en: 'no', fr: 'non' })
    : segunIdioma(idioma, {
        es: motivos.length > 0 ? `sí: ${motivos.join('; ')}` : 'sí',
        en: motivos.length > 0 ? `yes: ${motivos.join('; ')}` : 'yes',
        fr: motivos.length > 0 ? `oui : ${motivos.join(' ; ')}` : 'oui',
      });
  return { validacion: validacion ?? SIN_DATO, sospecha };
}

function dispositivo(scan: ScanCsvRow): string {
  const { modelo, sistema } = scan.dispositivo ?? {};
  return [modelo, sistema].filter(Boolean).join(' · ');
}

/**
 * Escaneos como CSV para Excel (formato y saneado en `csv.ts`), con cabeceras y
 * valores fijos en `opts.idioma` (por defecto, español).
 */
export function scansCsv(
  scans: readonly ScanCsvRow[],
  opts: { tz: string; ubicacionDe: (scan: ScanCsvRow) => string; idioma?: FixedTextLanguage }
): Buffer {
  const idioma = opts.idioma ?? 'es';
  const filas = scans.map((s) => {
    const { validacion, sospecha } = validacionYSospecha(s, idioma);
    return [
      fechaLocal(s.timestamp, opts.tz),
      s.patrollerName,
      s.checkpointName,
      opts.ubicacionDe(s),
      validacion,
      sospecha,
      s.distanciaGpsM,
      dispositivo(s),
      s.dispositivo?.bateriaPct,
    ];
  });
  return csvBytes(CABECERAS[idioma], filas);
}
