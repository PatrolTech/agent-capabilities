import { describe, it, expect } from 'vitest';
import { explainScan } from './scan-explanation.js';
import { scansCsv, type ScanCsvRow } from './scans-csv.js';

const scan = (over: Partial<ScanCsvRow> = {}): ScanCsvRow => ({
  timestamp: '2026-07-29T08:00:00Z',
  checkpointName: 'Entrada',
  patrollerName: 'Juan Pérez',
  fraudFlagged: false,
  validacion: 'válido',
  motivosSospecha: [],
  ...over,
});

const texto = (buf: Buffer): string => buf.toString('utf8');

describe('scansCsv', () => {
  it('UTF-8 con BOM, separador ; y cabeceras en español', () => {
    const csv = texto(scansCsv([scan()], { tz: 'Europe/Madrid', ubicacionDe: () => 'Sede' }));
    expect(csv.startsWith('﻿')).toBe(true);
    const [cabecera] = csv.slice(1).split('\r\n');
    expect(cabecera).toBe(
      'Fecha y hora;Vigilante;Checkpoint;Ubicación;Validación;Sospechoso;Distancia GPS (m);Dispositivo;Batería %'
    );
  });

  it('la fecha va en la zona horaria del cliente', () => {
    const madrid = texto(scansCsv([scan()], { tz: 'Europe/Madrid', ubicacionDe: () => '' }));
    const mexico = texto(scansCsv([scan()], { tz: 'America/Mexico_City', ubicacionDe: () => '' }));
    expect(madrid.split('\r\n')[1].startsWith('2026-07-29 10:00:00;')).toBe(true);
    expect(mexico.split('\r\n')[1].startsWith('2026-07-29 02:00:00;')).toBe(true);
  });

  it('una fila con sospecha, dispositivo, batería y distancia; un nombre con fórmula queda neutralizado', () => {
    const csv = texto(
      scansCsv(
        [
          scan({
            patrollerName: '=cmd|calc',
            fraudFlagged: true,
            motivosSospecha: ['GPS lejos', 'otra'],
            distanciaGpsM: 120,
            dispositivo: { modelo: 'Galaxy A5', sistema: 'Android 14', bateriaPct: 37 },
          }),
        ],
        { tz: 'UTC', ubicacionDe: () => 'Sede Central' }
      )
    );
    expect(csv.split('\r\n')[1]).toBe(
      `2026-07-29 08:00:00;'=cmd|calc;Entrada;Sede Central;válido;"sí: GPS lejos; otra";120;Galaxy A5 · Android 14;37`
    );
  });

  it('solo se sanean las columnas de texto: distancia y batería, numéricas, salen tal cual', () => {
    const csv = texto(
      scansCsv(
        [
          scan({
            patrollerName: ' =1+1',
            checkpointName: '\t=1+1',
            distanciaGpsM: -3,
            dispositivo: { modelo: '+34 600', bateriaPct: 5 },
          }),
        ],
        { tz: 'UTC', ubicacionDe: () => '@Sede' }
      )
    );
    expect(csv.split('\r\n')[1]).toBe(
      `2026-07-29 08:00:00;' =1+1;"'\t=1+1";'@Sede;válido;no;-3;'+34 600;5`
    );
  });

  it('en inglés: cabeceras del Excel del panel, validación y sospecha con su motivo traducido', () => {
    const rechazado = explainScan({
      validationStatus: 'rejected',
      validationReason: 'code_mismatch',
      fraudFlags: {
        flagged: true,
        gpsProximity: { status: 'fail', distanceMeters: 812.4, accuracyMeters: 9.6 },
        patrollerLocationMismatch: { status: 'fail' },
      },
    });
    const csv = texto(
      scansCsv(
        [
          scan({ ...rechazado, fraudFlagged: true }),
          scan(
            explainScan({
              validationStatus: 'pending_review',
              validationReason: null,
              fraudFlags: null,
            })
          ),
          scan({ validacion: 'oculto por la retención de datos' }),
        ],
        { tz: 'UTC', ubicacionDe: () => 'HQ', idioma: 'en' }
      )
    ).slice(1);
    const [cabecera, filaRechazado, pendiente, oculto] = csv.split('\r\n');
    expect(cabecera).toBe(
      'Date;Patroller;Checkpoint;Location;Validation;Suspicious;GPS distance (m);Device;Battery %'
    );
    expect(filaRechazado).toBe(
      '2026-07-29 08:00:00;Juan Pérez;Entrada;HQ;' +
        "rejected: verification failed (reason: the code does not match the checkpoint's code);" +
        `"yes: the phone's GPS was farther from the checkpoint than the configured maximum distance (medium severity) ` +
        '(the phone was 812 m from the saved checkpoint, with a GPS accuracy of ±10 m); ' +
        'the guard scanned at a location they are not assigned to (high severity)";;;'
    );
    expect(pendiente).toContain(
      ';"pending review: some data was missing to verify it; it is not discarded'
    );
    expect(pendiente).toContain(';no;');
    expect(oculto).toContain(';hidden (data retention);no;');
    expect(csv).not.toMatch(/válido|rechazado|pendiente|motivo|sí/);
  });

  it('en francés', () => {
    const csv = texto(
      scansCsv(
        [
          scan(
            explainScan({ validationStatus: 'verified', validationReason: null, fraudFlags: null })
          ),
          scan({
            ...explainScan({
              validationStatus: 'verified',
              validationReason: null,
              fraudFlags: { flagged: true, undergroundMode: { status: 'fail' } },
            }),
            fraudFlagged: true,
          }),
        ],
        { tz: 'UTC', ubicacionDe: () => 'Siège', idioma: 'fr' }
      )
    );
    const [cabecera, fila, sospechosa] = csv.slice(1).split('\r\n');
    expect(cabecera).toBe(
      'Date et heure;Agent;Checkpoint;Site;Validation;Suspect;Distance GPS (m);Appareil;Batterie %'
    );
    expect(fila).toBe(
      "2026-07-29 08:00:00;Juan Pérez;Entrada;Siège;valide : c'est un scan authentique d'un vrai point;non;;;"
    );
    expect(sospechosa).toContain(';"oui : le point est marqué comme souterrain');
  });

  it('en inglés y francés, lo que no se reconoce no sale en español: «—» o fuera', () => {
    const csv = texto(
      scansCsv(
        [
          scan({ validacion: 'algo que no es de explainScan' }),
          scan({
            validacion: 'rechazado: la verificación falló (motivo: un motivo libre)',
            fraudFlagged: true,
            motivosSospecha: ['un motivo libre', 'nuevaRegla'],
          }),
          scan({ validacion: 'manual_override (motivo: new_reason)' }),
          scan({ fraudFlagged: true, motivosSospecha: ['otra cosa'] }),
        ],
        { tz: 'UTC', ubicacionDe: () => 'HQ', idioma: 'en' }
      )
    ).slice(1);
    const [, desconocida, motivoLibre, codigos, sinMotivo] = csv.split('\r\n');
    expect(desconocida).toContain(';HQ;—;no;');
    // El motivo libre se pierde; la regla desconocida sale con su código (no es español).
    expect(motivoLibre).toContain(';HQ;rejected: verification failed;yes: nuevaRegla;');
    // Un estado y un motivo desconocidos que son códigos salen tal cual.
    expect(codigos).toContain(';HQ;manual_override (reason: new_reason);no;');
    expect(sinMotivo).toContain(';yes: flagged as suspicious with no detailed reason;');
  });

  it('con los códigos del escaneo, el CSV en otro idioma se redacta desde ellos y no desde el texto', () => {
    const fila = scan({
      fraudFlagged: true,
      // Un texto que no se reconoce: sin los códigos saldría «—».
      validacion: 'texto que no casa con ningún estado',
      motivosSospecha: ['motivo libre'],
      codigos: {
        validationStatus: 'rejected',
        validationReason: 'uid_mismatch',
        fraudFlags: { flagged: true, gpsProximity: { status: 'fail', distanceMeters: 120 } },
      },
    });
    const [, linea] = texto(
      scansCsv([fila], { tz: 'UTC', ubicacionDe: () => '', idioma: 'en' })
    ).split('\r\n');
    expect(linea).toContain(
      "rejected: verification failed (reason: the tag's UID does not match the configured one)"
    );
    expect(linea).toContain("yes: the phone's GPS was farther");
    expect(linea).toContain('(the phone was 120 m from the saved checkpoint)');
    expect(linea).not.toMatch(/texto que no casa|motivo libre/);
  });
});
