import { csvBytes, fechaLocal } from './csv.js';
import type { FixedTextLanguage } from './language.js';

/**
 * Lo que el CSV necesita de un registro de acceso: subconjunto estructural del
 * registro que devuelve el backend (cualquier `AccessLogEntry` lo cumple).
 */
export interface AccessLogCsvRow {
  fecha: string;
  tipo: 'ENTRY' | 'EXIT';
  zona: string | null;
  persona: string | null;
  identificadorPersona: string | null;
  visitante: string | null;
  documentoVisitante: string | null;
  empresaVisitante: string | null;
  destino: string | null;
  notas: string | null;
}

/**
 * Registros del Control de Acceso como CSV para Excel, con las mismas columnas
 * que la tabla del panel, en `opts.idioma` (por defecto, español). Aquí SÍ va el documento del visitante: es lo mismo que
 * ve en el panel; lo que no se hace es escribirlo en el texto del chat.
 */

const CABECERAS: Record<FixedTextLanguage, readonly string[]> = {
  es: [
    'Fecha y hora',
    'Tipo',
    'Ubicación',
    'Zona',
    'Persona autorizada',
    'Identificador',
    'Visitante',
    'Documento',
    'Empresa',
    'Destino',
    'Notas',
  ],
  en: [
    'Date',
    'Type',
    'Location',
    'Zone',
    'Authorised person',
    'Identifier',
    'Visitor',
    'Document',
    'Company',
    'Destination',
    'Notes',
  ],
  fr: [
    'Date et heure',
    'Type',
    'Site',
    'Zone',
    'Personne autorisée',
    'Identifiant',
    'Visiteur',
    'Document',
    'Entreprise',
    'Destination',
    'Notes',
  ],
};

export const TIPO_ACCESO = { ENTRY: 'Entrada', EXIT: 'Salida' } as const;

const TIPO_ACCESO_POR_IDIOMA: Record<FixedTextLanguage, Record<'ENTRY' | 'EXIT', string>> = {
  es: TIPO_ACCESO,
  en: { ENTRY: 'Entry', EXIT: 'Exit' },
  fr: { ENTRY: 'Entrée', EXIT: 'Sortie' },
};

export function accessLogsCsv<R extends AccessLogCsvRow>(
  registros: readonly R[],
  opts: { tz: string; ubicacionDe: (registro: R) => string; idioma?: FixedTextLanguage }
): Buffer {
  const idioma = opts.idioma ?? 'es';
  return csvBytes(
    CABECERAS[idioma],
    registros.map((a) => [
      fechaLocal(a.fecha, opts.tz),
      TIPO_ACCESO_POR_IDIOMA[idioma][a.tipo],
      opts.ubicacionDe(a),
      a.zona,
      a.persona,
      a.identificadorPersona,
      a.visitante,
      a.documentoVisitante,
      a.empresaVisitante,
      a.destino,
      a.notas,
    ])
  );
}
