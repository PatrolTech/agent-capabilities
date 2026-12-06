import type { FixedTextLanguage } from './language.js';

/**
 * Traduce el estado de validación y las señales antifraude de un escaneo a
 * lenguaje de cliente. Sin esto el modelo solo veía `verified` + `flagged` y
 * decía «sospechoso pero ya verificado» inventándose el motivo. Validación y sospecha son independientes: un escaneo puede
 * ser válido y a la vez sospechoso.
 *
 * Fuente: la validación de escaneos y los tipos de fraude del backend. Los textos van en
 * español por defecto (lo que ve el modelo) y en inglés o francés para los ficheros del cliente.
 */

interface TextosEscaneo {
  /** Sin prometer si cuenta o no en la ronda: con Guardia Estricto un válido fuera de orden no cuenta. */
  estados: Record<string, string>;
  sinEstado: string;
  conMotivo: (estado: string, motivo: string) => string;
  motivos: Record<string, string>;
  reglas: Record<string, string>;
  distancia: (metros: number, precision?: number) => string;
  sinMotivoDetallado: string;
}

const CHIP_CORRUPTO = {
  es: 'los datos del chip NFC están corruptos',
  en: "the NFC chip's data is corrupted",
  fr: 'les données de la puce NFC sont corrompues',
};
const CLAVE_CHIP = {
  es: 'problema interno con la clave criptográfica del chip NFC',
  en: "internal problem with the NFC chip's cryptographic key",
  fr: 'problème interne avec la clé cryptographique de la puce NFC',
};
/** Los motivos que comparten texto (el cliente no distingue entre ellos). */
const motivosComunes = (idioma: FixedTextLanguage): Record<string, string> => ({
  master_key_unavailable: CLAVE_CHIP[idioma],
  key_decryption_failed: CLAVE_CHIP[idioma],
  invalid_key: CLAVE_CHIP[idioma],
  malformed_picc: CHIP_CORRUPTO[idioma],
  malformed_cmac: CHIP_CORRUPTO[idioma],
});

const TEXTOS: Record<FixedTextLanguage, TextosEscaneo> = {
  es: {
    estados: {
      verified: 'válido: es un escaneo auténtico de un punto real',
      pending_review:
        'pendiente de revisión: faltaban datos para verificarlo; no se descarta, y hoy no se puede aprobar ni rechazar a mano',
      rejected: 'rechazado: la verificación falló',
    },
    sinEstado: 'sin estado de validación',
    conMotivo: (estado, motivo) => `${estado} (motivo: ${motivo})`,
    motivos: {
      checkpoint_not_found: 'la etiqueta o código no está vinculado a ningún checkpoint',
      checkpoint_archived: 'el checkpoint está archivado (dado de baja)',
      untyped_scan_on_protected_checkpoint:
        'escaneo sin datos de verificación en un checkpoint protegido',
      missing_verification_payload: 'faltan los datos de verificación',
      unsupported_verification_type: 'tipo de verificación no soportado',
      no_methods_configured: 'el checkpoint no tiene métodos activos de este tipo',
      method_not_configured: 'el método de verificación no está bien configurado',
      no_matching_method: 'no coincidió con ningún método configurado en el checkpoint',
      invalid_payload: 'datos de verificación inválidos',
      code_mismatch: 'el código no coincide con el del checkpoint',
      invalid_uid: 'el UID de la etiqueta no es válido',
      uid_mismatch: 'el UID de la etiqueta no coincide con el configurado',
      checkpoint_has_no_coords:
        'el checkpoint no tiene coordenadas, así que no se puede comprobar la geocerca',
      out_of_radius: 'fuera de la distancia máxima configurada del checkpoint',
      chip_uid_missing: 'falta el UID del chip NFC',
      chip_not_registered: 'el chip NFC no está registrado',
      chip_does_not_belong_to_checkpoint: 'el chip NFC pertenece a otro checkpoint',
      ...motivosComunes('es'),
      sig_mismatch: 'firma no válida',
      cmac_mismatch: 'firma anticlonado inválida (posible clonación de la etiqueta)',
      counter_replay: 'se detectó una repetición de un escaneo anterior (anticlonado)',
      physical_uid_mismatch: 'etiqueta clonada: el enlace está grabado en un chip físico distinto',
      physical_uid_required: 'falta el UID físico del chip para comprobar que no está clonado',
    },
    reglas: {
      gpsProximity:
        'el GPS del móvil estaba más lejos del punto que la distancia máxima configurada (severidad media)',
      // Falla cuando el punto es subterráneo pero el móvil SÍ tenía cobertura.
      undergroundMode:
        'el punto está marcado como subterráneo, pero el móvil tenía cobertura (wifi o datos móviles), lo que sugiere que no estaba en ese lugar (señal leve) (severidad baja)',
      patrollerLocationMismatch:
        'el vigilante escaneó en una ubicación a la que no está asignado (severidad alta)',
    },
    distancia: (m, p) =>
      ` (el móvil estaba a ${m} m del punto guardado${p !== undefined ? `, con precisión GPS de ±${p} m` : ''})`,
    sinMotivoDetallado: 'marcado como sospechoso sin motivo detallado',
  },
  en: {
    estados: {
      verified: 'valid: it is an authentic scan of a real checkpoint',
      pending_review:
        'pending review: some data was missing to verify it; it is not discarded, and for now it cannot be approved or rejected by hand',
      rejected: 'rejected: verification failed',
    },
    sinEstado: 'no validation status',
    conMotivo: (estado, motivo) => `${estado} (reason: ${motivo})`,
    motivos: {
      checkpoint_not_found: 'the tag or code is not linked to any checkpoint',
      checkpoint_archived: 'the checkpoint is archived (decommissioned)',
      untyped_scan_on_protected_checkpoint:
        'scan without verification data on a protected checkpoint',
      missing_verification_payload: 'the verification data is missing',
      unsupported_verification_type: 'unsupported verification type',
      no_methods_configured: 'the checkpoint has no active methods of this type',
      method_not_configured: 'the verification method is not configured correctly',
      no_matching_method: 'it did not match any method configured on the checkpoint',
      invalid_payload: 'invalid verification data',
      code_mismatch: "the code does not match the checkpoint's code",
      invalid_uid: "the tag's UID is not valid",
      uid_mismatch: "the tag's UID does not match the configured one",
      checkpoint_has_no_coords:
        'the checkpoint has no coordinates, so the geofence cannot be checked',
      out_of_radius: "outside the checkpoint's configured maximum distance",
      chip_uid_missing: "the NFC chip's UID is missing",
      chip_not_registered: 'the NFC chip is not registered',
      chip_does_not_belong_to_checkpoint: 'the NFC chip belongs to another checkpoint',
      ...motivosComunes('en'),
      sig_mismatch: 'invalid signature',
      cmac_mismatch: 'invalid anti-cloning signature (the tag may have been cloned)',
      counter_replay: 'a replay of an earlier scan was detected (anti-cloning)',
      physical_uid_mismatch: 'cloned tag: the link is written on a different physical chip',
      physical_uid_required: "the chip's physical UID is missing to check that it is not cloned",
    },
    reglas: {
      gpsProximity:
        "the phone's GPS was farther from the checkpoint than the configured maximum distance (medium severity)",
      undergroundMode:
        'the checkpoint is marked as underground, but the phone had coverage (Wi-Fi or mobile data), which suggests it was not there (weak signal) (low severity)',
      patrollerLocationMismatch:
        'the guard scanned at a location they are not assigned to (high severity)',
    },
    distancia: (m, p) =>
      ` (the phone was ${m} m from the saved checkpoint${p !== undefined ? `, with a GPS accuracy of ±${p} m` : ''})`,
    sinMotivoDetallado: 'flagged as suspicious with no detailed reason',
  },
  fr: {
    estados: {
      verified: "valide : c'est un scan authentique d'un vrai point",
      pending_review:
        "en attente de vérification : il manquait des données pour le vérifier ; il n'est pas écarté, et pour l'instant il ne peut être ni approuvé ni rejeté à la main",
      rejected: 'rejeté : la vérification a échoué',
    },
    sinEstado: 'sans statut de validation',
    conMotivo: (estado, motivo) => `${estado} (motif : ${motivo})`,
    motivos: {
      checkpoint_not_found: "l'étiquette ou le code n'est lié à aucun checkpoint",
      checkpoint_archived: 'le checkpoint est archivé (mis hors service)',
      untyped_scan_on_protected_checkpoint:
        'scan sans données de vérification sur un checkpoint protégé',
      missing_verification_payload: 'les données de vérification manquent',
      unsupported_verification_type: 'type de vérification non pris en charge',
      no_methods_configured: "le checkpoint n'a aucune méthode active de ce type",
      method_not_configured: "la méthode de vérification n'est pas bien configurée",
      no_matching_method: 'il ne correspond à aucune méthode configurée sur le checkpoint',
      invalid_payload: 'données de vérification invalides',
      code_mismatch: 'le code ne correspond pas à celui du checkpoint',
      invalid_uid: "l'UID de l'étiquette n'est pas valide",
      uid_mismatch: "l'UID de l'étiquette ne correspond pas à celui configuré",
      checkpoint_has_no_coords:
        "le checkpoint n'a pas de coordonnées, donc le géorepérage ne peut pas être vérifié",
      out_of_radius: 'en dehors de la distance maximale configurée du checkpoint',
      chip_uid_missing: "l'UID de la puce NFC manque",
      chip_not_registered: "la puce NFC n'est pas enregistrée",
      chip_does_not_belong_to_checkpoint: 'la puce NFC appartient à un autre checkpoint',
      ...motivosComunes('fr'),
      sig_mismatch: 'signature non valide',
      cmac_mismatch: "signature anticlonage invalide (l'étiquette a peut-être été clonée)",
      counter_replay: "la répétition d'un scan précédent a été détectée (anticlonage)",
      physical_uid_mismatch:
        'étiquette clonée : le lien est gravé sur une puce physique différente',
      physical_uid_required:
        "l'UID physique de la puce manque pour vérifier qu'elle n'est pas clonée",
    },
    reglas: {
      gpsProximity:
        'le GPS du téléphone était plus loin du point que la distance maximale configurée (gravité moyenne)',
      undergroundMode:
        "le point est marqué comme souterrain, mais le téléphone avait du réseau (wifi ou données mobiles), ce qui laisse penser qu'il n'y était pas (signal faible) (gravité faible)",
      patrollerLocationMismatch:
        "l'agent a scanné sur un site auquel il n'est pas affecté (gravité élevée)",
    },
    distancia: (m, p) =>
      ` (le téléphone était à ${m} m du point enregistré${p !== undefined ? `, avec une précision GPS de ±${p} m` : ''})`,
    sinMotivoDetallado: 'signalé comme suspect sans motif détaillé',
  },
};

/** De vuelta del texto de `validacion` (en español) a su estado, para contar (empieza siempre por la palabra del estado). */
export function validationBucket(validacion: string): 'valido' | 'pendiente' | 'rechazado' | null {
  if (validacion.startsWith('válido')) return 'valido';
  if (validacion.startsWith('pendiente')) return 'pendiente';
  if (validacion.startsWith('rechazado')) return 'rechazado';
  return null;
}

export interface ScanValidationInput {
  validationStatus: string | null;
  validationReason: string | null;
  fraudFlags: { flagged?: boolean; [regla: string]: unknown } | null;
}

export interface ScanExplanation {
  validacion: string;
  /** Vacío si el escaneo no está marcado como sospechoso. */
  motivosSospecha: string[];
}

function reglaFallida(valor: unknown): boolean {
  return (
    typeof valor === 'object' && valor !== null && (valor as { status?: unknown }).status === 'fail'
  );
}

/**
 * A cuánto estaba el móvil del punto: con unos metros de más, la distancia es
 * demasiado ajustada; con cientos o miles, el punto está mal situado en el mapa.
 */
function distanciaGps(valor: unknown, t: TextosEscaneo): string {
  const { distanceMeters, accuracyMeters } = valor as {
    distanceMeters?: unknown;
    accuracyMeters?: unknown;
  };
  if (typeof distanceMeters !== 'number') return '';
  return t.distancia(
    Math.round(distanceMeters),
    typeof accuracyMeters === 'number' ? Math.round(accuracyMeters) : undefined
  );
}

/**
 * La validación y los motivos de sospecha de un escaneo, en `idioma` (por defecto, español:
 * lo que ve el modelo). Un estado, motivo o regla que no se conoce sale con su código tal cual.
 */
export function explainScan(
  scan: ScanValidationInput,
  idioma: FixedTextLanguage = 'es'
): ScanExplanation {
  const t = TEXTOS[idioma];
  const estado = scan.validationStatus
    ? (t.estados[scan.validationStatus] ?? scan.validationStatus)
    : t.sinEstado;
  const motivo = scan.validationReason
    ? (t.motivos[scan.validationReason] ?? scan.validationReason)
    : null;
  const validacion = motivo ? t.conMotivo(estado, motivo) : estado;

  if (scan.fraudFlags?.flagged !== true) return { validacion, motivosSospecha: [] };
  const motivosSospecha = Object.entries(scan.fraudFlags)
    .filter(([regla, valor]) => regla !== 'flagged' && reglaFallida(valor))
    .map(
      ([regla, valor]) =>
        (t.reglas[regla] ?? regla) + (regla === 'gpsProximity' ? distanciaGps(valor, t) : '')
    );
  return {
    validacion,
    motivosSospecha: motivosSospecha.length > 0 ? motivosSospecha : [t.sinMotivoDetallado],
  };
}

// ---------------------------------------------------------------------------
// De vuelta del texto en español a los códigos (para los ficheros en otro idioma)
// ---------------------------------------------------------------------------

/**
 * Un código del backend (`out_of_radius`, `gpsProximity`): con guion bajo o una mayúscula por
 * dentro. Una sola palabra en minúscula («duplicado») puede ser español: no es un código.
 * Expresiones lineales y un tope de largo: sin alternativas solapadas que disparen el backtracking.
 */
const CODIGO_MAX = 64;
const esCodigo = (texto: string): boolean =>
  texto.length <= CODIGO_MAX &&
  /^[A-Za-z][A-Za-z0-9_]*$/.test(texto) &&
  /_|[a-z0-9][A-Z]/.test(texto);
const ES = TEXTOS.es;
const claveDe = (tabla: Record<string, string>, texto: string): string | undefined =>
  Object.keys(tabla).find((clave) => tabla[clave] === texto);
const codigoOClave = (tabla: Record<string, string>, texto: string): string | undefined =>
  claveDe(tabla, texto) ?? (esCodigo(texto) ? texto : undefined);
const DISTANCIA_ES_RE =
  /^ \(el móvil estaba a (\d+) m del punto guardado(?:, con precisión GPS de ±(\d+) m)?\)$/;

/**
 * El estado y el motivo de una `validacion` escrita por `explainScan` en español, o `undefined`
 * si el texto no es suyo. Un estado o motivo desconocido que es un código se conserva; un motivo
 * en texto libre se pierde antes que salir en español.
 */
function validacionDesdeEspanol(
  validacion: string
): Pick<ScanValidationInput, 'validationStatus' | 'validationReason'> | undefined {
  // Siempre casa: el estado es todo el texto salvo un «(motivo: …)» final, que es opcional.
  const m = /^(.*?)(?: \(motivo: (.*)\))?$/s.exec(validacion);
  const textoEstado = m?.[1] ?? validacion;
  const textoMotivo: string | undefined = m?.[2];
  const validationStatus =
    textoEstado === ES.sinEstado ? null : codigoOClave(ES.estados, textoEstado);
  if (validationStatus === undefined) return undefined;
  const validationReason =
    textoMotivo === undefined ? null : (codigoOClave(ES.motivos, textoMotivo) ?? null);
  return { validationStatus, validationReason };
}

/** Las reglas antifraude de unos `motivosSospecha` en español; las que no se reconocen, fuera. */
function sospechaDesdeEspanol(motivos: readonly string[]): ScanValidationInput['fraudFlags'] {
  const flags: Record<string, unknown> = { flagged: true };
  for (const motivo of motivos) {
    const regla = Object.keys(ES.reglas).find((r) => motivo.startsWith(ES.reglas[r]));
    if (regla) {
      const d = DISTANCIA_ES_RE.exec(motivo.slice(ES.reglas[regla].length));
      flags[regla] = {
        status: 'fail',
        ...(d ? { distanceMeters: Number(d[1]) } : {}),
        ...(d?.[2] ? { accuracyMeters: Number(d[2]) } : {}),
      };
    } else if (esCodigo(motivo)) flags[motivo] = { status: 'fail' };
  }
  return flags;
}

/**
 * Una explicación de `explainScan` (en español, la que trae cada escaneo) en otro idioma, para los
 * ficheros del cliente. Reconoce sus propios textos; lo que no reconoce no sale en español: un
 * estado desconocido da `validacion: null`, un motivo desconocido se quita y una sospecha sin
 * ninguna regla reconocida sale como «sin motivo detallado».
 */
export function localizeScanExplanation(
  explicacion: ScanExplanation,
  idioma: FixedTextLanguage
): { validacion: string | null; motivosSospecha: string[] } {
  if (idioma === 'es') return explicacion;
  const validacion = validacionDesdeEspanol(explicacion.validacion);
  const traducida = explainScan(
    {
      validationStatus: validacion?.validationStatus ?? null,
      validationReason: validacion?.validationReason ?? null,
      fraudFlags:
        explicacion.motivosSospecha.length > 0
          ? sospechaDesdeEspanol(explicacion.motivosSospecha)
          : null,
    },
    idioma
  );
  return { ...traducida, validacion: validacion ? traducida.validacion : null };
}
