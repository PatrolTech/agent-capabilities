import { describe, it, expect } from 'vitest';
import { explainScan, localizeScanExplanation } from './scan-explanation.js';

describe('explainScan', () => {
  it('verified = válido (sin prometer que cuente en la ronda)', () => {
    const r = explainScan({
      validationStatus: 'verified',
      validationReason: null,
      fraudFlags: { flagged: false },
    });
    expect(r.validacion).toBe('válido: es un escaneo auténtico de un punto real');
    expect(r.motivosSospecha).toEqual([]);
  });

  it('pending_review con su motivo traducido', () => {
    const r = explainScan({
      validationStatus: 'pending_review',
      validationReason: 'untyped_scan_on_protected_checkpoint',
      fraudFlags: null,
    });
    expect(r.validacion).toBe(
      'pendiente de revisión: faltaban datos para verificarlo; no se descarta, y hoy no se puede aprobar ni rechazar a mano (motivo: escaneo sin datos de verificación en un checkpoint protegido)'
    );
  });

  it('rejected con su motivo traducido', () => {
    const r = explainScan({
      validationStatus: 'rejected',
      validationReason: 'out_of_radius',
      fraudFlags: null,
    });
    expect(r.validacion).toBe(
      'rechazado: la verificación falló (motivo: fuera de la distancia máxima configurada del checkpoint)'
    );
  });

  it('sig_mismatch es solo firma no válida, sin hablar de clonación', () => {
    const r = explainScan({
      validationStatus: 'rejected',
      validationReason: 'sig_mismatch',
      fraudFlags: null,
    });
    expect(r.validacion).toBe('rechazado: la verificación falló (motivo: firma no válida)');
  });

  it('traduce los motivos de clonación de etiquetas NFC', () => {
    const r = explainScan({
      validationStatus: 'rejected',
      validationReason: 'physical_uid_mismatch',
      fraudFlags: null,
    });
    expect(r.validacion).toMatch(/etiqueta clonada/);
  });

  it('motivo desconocido: el código tal cual', () => {
    const r = explainScan({
      validationStatus: 'rejected',
      validationReason: 'motivo_nuevo_x',
      fraudFlags: null,
    });
    expect(r.validacion).toBe('rechazado: la verificación falló (motivo: motivo_nuevo_x)');
  });

  it('sin estado de validación lo dice, sin inventar', () => {
    expect(
      explainScan({ validationStatus: null, validationReason: null, fraudFlags: null }).validacion
    ).toBe('sin estado de validación');
  });

  it('gpsProximity fallida: GPS más lejos que el radio, severidad media', () => {
    const r = explainScan({
      validationStatus: 'verified',
      validationReason: null,
      fraudFlags: { flagged: true, gpsProximity: { status: 'fail', distance: 120 } },
    });
    expect(r.motivosSospecha).toEqual([
      'el GPS del móvil estaba más lejos del punto que la distancia máxima configurada (severidad media)',
    ]);
    // válido y sospechoso a la vez
    expect(r.validacion).toMatch(/^válido/);
  });

  it('gpsProximity fallida con distancia: la dice (distingue un radio ajustado de un punto mal situado)', () => {
    const r = explainScan({
      validationStatus: 'verified',
      validationReason: null,
      fraudFlags: {
        flagged: true,
        gpsProximity: {
          status: 'fail',
          distanceMeters: 3212.4,
          accuracyMeters: 8.7,
          effectiveDistanceMeters: 3203.7,
        },
      },
    });
    expect(r.motivosSospecha).toEqual([
      'el GPS del móvil estaba más lejos del punto que la distancia máxima configurada (severidad media) (el móvil estaba a 3212 m del punto guardado, con precisión GPS de ±9 m)',
    ]);
  });

  it('undergroundMode fallida: punto subterráneo pero el móvil SÍ tenía cobertura, señal leve', () => {
    const r = explainScan({
      validationStatus: 'verified',
      validationReason: null,
      fraudFlags: { flagged: true, undergroundMode: { status: 'fail' } },
    });
    expect(r.motivosSospecha).toEqual([
      'el punto está marcado como subterráneo, pero el móvil tenía cobertura (wifi o datos móviles), lo que sugiere que no estaba en ese lugar (señal leve) (severidad baja)',
    ]);
  });

  it('patrollerLocationMismatch fallida: ubicación no asignada, severidad alta', () => {
    const r = explainScan({
      validationStatus: 'verified',
      validationReason: null,
      fraudFlags: { flagged: true, patrollerLocationMismatch: { status: 'fail' } },
    });
    expect(r.motivosSospecha).toEqual([
      'el vigilante escaneó en una ubicación a la que no está asignado (severidad alta)',
    ]);
  });

  it('varias reglas fallidas a la vez; las que pasan o se omiten no cuentan', () => {
    const r = explainScan({
      validationStatus: 'verified',
      validationReason: null,
      fraudFlags: {
        flagged: true,
        gpsProximity: { status: 'fail' },
        undergroundMode: { status: 'skipped' },
        patrollerLocationMismatch: { status: 'fail' },
      },
    });
    expect(r.motivosSospecha).toHaveLength(2);
    expect(r.motivosSospecha[0]).toMatch(/GPS del móvil/);
    expect(r.motivosSospecha[1]).toMatch(/no está asignado/);
  });

  it('no sospechoso: sin motivos aunque venga el detalle de reglas', () => {
    const r = explainScan({
      validationStatus: 'verified',
      validationReason: null,
      fraudFlags: { flagged: false, gpsProximity: { status: 'pass' } },
    });
    expect(r.motivosSospecha).toEqual([]);
  });

  it('sospechoso sin regla reconocible: lo dice en vez de dejar hueco para adivinar', () => {
    const r = explainScan({
      validationStatus: 'verified',
      validationReason: null,
      fraudFlags: { flagged: true, reglaNueva: { status: 'fail' } },
    });
    expect(r.motivosSospecha).toEqual(['reglaNueva']);

    const sinDetalle = explainScan({
      validationStatus: 'verified',
      validationReason: null,
      fraudFlags: { flagged: true },
    });
    expect(sinDetalle.motivosSospecha).toEqual(['marcado como sospechoso sin motivo detallado']);
  });
});

describe('explainScan en inglés y francés', () => {
  const escaneo = {
    validationStatus: 'rejected',
    validationReason: 'cmac_mismatch',
    fraudFlags: {
      flagged: true,
      gpsProximity: { status: 'fail', distanceMeters: 40.2 },
    },
  };

  it('traduce estado, motivo y reglas con su distancia', () => {
    expect(explainScan(escaneo, 'en')).toEqual({
      validacion:
        'rejected: verification failed (reason: invalid anti-cloning signature (the tag may have been cloned))',
      motivosSospecha: [
        "the phone's GPS was farther from the checkpoint than the configured maximum distance (medium severity) (the phone was 40 m from the saved checkpoint)",
      ],
    });
    expect(explainScan(escaneo, 'fr').validacion).toBe(
      "rejeté : la vérification a échoué (motif : signature anticlonage invalide (l'étiquette a peut-être été clonée))"
    );
  });

  it('los tres idiomas tienen los mismos estados, motivos y reglas', () => {
    const motivos = [
      'checkpoint_not_found',
      'out_of_radius',
      'malformed_picc',
      'invalid_key',
      'physical_uid_required',
    ];
    for (const idioma of ['en', 'fr'] as const) {
      for (const validationReason of motivos) {
        const { validacion } = explainScan(
          { validationStatus: 'rejected', validationReason, fraudFlags: null },
          idioma
        );
        expect(validacion, `${idioma} ${validationReason}`).not.toContain(validationReason);
      }
    }
  });
});

describe('localizeScanExplanation', () => {
  const casos = [
    { validationStatus: 'verified', validationReason: null, fraudFlags: null },
    {
      validationStatus: 'pending_review',
      validationReason: 'missing_verification_payload',
      fraudFlags: null,
    },
    {
      validationStatus: 'rejected',
      validationReason: 'uid_mismatch',
      fraudFlags: {
        flagged: true,
        gpsProximity: { status: 'fail', distanceMeters: 812, accuracyMeters: 10 },
        undergroundMode: { status: 'fail' },
        patrollerLocationMismatch: { status: 'fail' },
      },
    },
    { validationStatus: null, validationReason: null, fraudFlags: { flagged: true } },
  ];

  it.each(['en', 'fr'] as const)(
    'del texto en español a %s, igual que explainScan en ese idioma',
    (idioma) => {
      for (const caso of casos) {
        expect(localizeScanExplanation(explainScan(caso), idioma)).toEqual(
          explainScan(caso, idioma)
        );
      }
    }
  );

  it('en español no cambia nada', () => {
    const es = explainScan(casos[2]);
    expect(localizeScanExplanation(es, 'es')).toEqual(es);
  });

  it('un estado que no reconoce da null y un motivo libre se pierde: nada sale en español', () => {
    expect(
      localizeScanExplanation({ validacion: 'texto libre', motivosSospecha: [] }, 'en').validacion
    ).toBeNull();
    expect(
      localizeScanExplanation(
        {
          validacion: 'rechazado: la verificación falló (motivo: algo nuevo)',
          motivosSospecha: [],
        },
        'en'
      ).validacion
    ).toBe('rejected: verification failed');
  });

  it('una sola palabra en minúscula no es un código: no sale en español', () => {
    const en = localizeScanExplanation(
      {
        validacion: 'rechazado (motivo: duplicado)',
        motivosSospecha: ['duplicado'],
      },
      'en'
    );
    expect(en.validacion).toBeNull();
    expect(en.motivosSospecha).toEqual(['flagged as suspicious with no detailed reason']);
    expect(
      localizeScanExplanation(
        { validacion: 'rechazado: la verificación falló (motivo: duplicado)', motivosSospecha: [] },
        'fr'
      ).validacion
    ).toBe('rejeté : la vérification a échoué');
  });

  it('un texto largo que casi parece un código se descarta en milisegundos (sin backtracking)', () => {
    const inicio = performance.now();
    for (const texto of ['A'.repeat(40) + '!', 'a_'.repeat(5000) + '!', 'aB'.repeat(5000)]) {
      const en = localizeScanExplanation({ validacion: texto, motivosSospecha: [texto] }, 'en');
      expect(en.validacion).toBeNull();
      expect(en.motivosSospecha).toEqual(['flagged as suspicious with no detailed reason']);
    }
    expect(performance.now() - inicio).toBeLessThan(100);
  });

  it('un código desconocido (snake_case o camelCase) se conserva tal cual', () => {
    const en = localizeScanExplanation(
      { validacion: 'new_status (motivo: new_reason)', motivosSospecha: ['newRule'] },
      'en'
    );
    expect(en.validacion).toBe('new_status (reason: new_reason)');
    expect(en.motivosSospecha).toEqual(['newRule']);
  });
});
