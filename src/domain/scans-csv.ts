import { csvBytes, fechaLocal } from './csv.js';
import { segunIdioma, type FixedTextLanguage } from './language.js';
import { validationBucket } from './scan-explanation.js';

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

const ESTADO: Record<Exclude<FixedTextLanguage, 'es'>, Record<string, string>> = {
  en: {
    valido: 'Verified',
    pendiente: 'Pending review',
    rechazado: 'Rejected',
    oculto: 'Hidden (data retention)',
  },
  fr: {
    valido: 'Vérifié',
    pendiente: 'En attente de vérification',
    rechazado: 'Rejeté',
    oculto: 'Masqué (conservation des données)',
  },
};

/**
 * La validación en el idioma del fichero. En español, el texto completo con su
 * motivo. ponytail: en inglés y francés solo el estado (Verified / Pending review /
 * Rejected): `validacion` y `motivosSospecha` llegan ya redactados en español desde
 * `explainScan`, sin los códigos del backend; traducir el motivo pide que el escaneo
 * traiga esos códigos (o `explainScan` en los tres idiomas).
 */
function validacion(texto: string, idioma: FixedTextLanguage): string {
  if (idioma === 'es') return texto;
  const estado = texto.startsWith('oculto') ? 'oculto' : validationBucket(texto);
  return estado ? ESTADO[idioma][estado] : texto;
}

function sospecha(scan: ScanCsvRow, idioma: FixedTextLanguage): string {
  if (!scan.fraudFlagged) return segunIdioma(idioma, { es: 'no', en: 'no', fr: 'non' });
  return segunIdioma(idioma, {
    es: `sí: ${scan.motivosSospecha.join('; ')}`,
    en: 'yes',
    fr: 'oui',
  });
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
  const filas = scans.map((s) => [
    fechaLocal(s.timestamp, opts.tz),
    s.patrollerName,
    s.checkpointName,
    opts.ubicacionDe(s),
    validacion(s.validacion, idioma),
    sospecha(s, idioma),
    s.distanciaGpsM,
    dispositivo(s),
    s.dispositivo?.bateriaPct,
  ]);
  return csvBytes(CABECERAS[idioma], filas);
}
