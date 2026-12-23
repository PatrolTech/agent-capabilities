import { describe, it, expect } from 'vitest';
import {
  PatrolTechApiError,
  translateActionError,
  translateBackendError,
} from './backend-errors.js';
import { DEFAULT_URLS } from './urls.js';

// Cuerpos de error tal como los devuelve la API.
const apiError = (status: number, body: unknown) =>
  new PatrolTechApiError(status, '/api/checkpoints', body);
const enveloped = (message: string, meta: Record<string, unknown>) => ({
  success: false,
  message,
  data: null,
  meta,
});

describe('translateBackendError', () => {
  it('401 → sesión caducada (la única reintentable)', () => {
    const r = translateBackendError(
      apiError(401, enveloped('Token expired', { message: 'Token expired', code: 'TOKEN_EXPIRED' }))
    );
    expect(r.kind).toBe('session_expired');
    expect(r.mensajeCliente).toMatch(/No se ha hecho ningún cambio/);
  });

  it('403 → sin permiso', () => {
    const r = translateBackendError(
      apiError(403, enveloped('Insufficient permissions', { message: 'Insufficient permissions' }))
    );
    expect(r.kind).toBe('forbidden');
    expect(r.mensajeCliente).toMatch(/no tiene permiso/);
  });

  it('402 CHECKPOINT_LIMIT_REACHED → límite del plan con sus números y enlace a Licencia', () => {
    const r = translateBackendError(
      apiError(402, {
        success: false,
        message: 'Has alcanzado el límite de checkpoints de tu plan (5).',
        data: null,
        code: 'CHECKPOINT_LIMIT_REACHED',
        error: 'Has alcanzado el límite de checkpoints de tu plan (5).',
        resource: 'checkpoints',
        limit: 5,
        currentUsage: 5,
        upsell: { plans: [] },
      })
    );
    expect(r.kind).toBe('plan_limit');
    expect(r.mensajeCliente).toContain('límite de checkpoints de tu plan (5)');
    expect(r.mensajeCliente).toContain('https://dashboard.patroltech.online/license');
  });

  it('409 EXTRA_CHECKPOINT_CONFIRMATION_REQUIRED → da el precio y deriva al panel, sin ofrecer confirmar el cobro', () => {
    const r = translateBackendError(
      apiError(409, {
        success: false,
        message: 'Este checkpoint supera los incluidos en tu plan y añadirá un cargo.',
        data: null,
        code: 'EXTRA_CHECKPOINT_CONFIRMATION_REQUIRED',
        error: 'Este checkpoint supera los incluidos en tu plan y añadirá un cargo.',
        limit: 20,
        currentUsage: 20,
        extraPrice: { currency: 'EUR', interval: 'month', amount: 300 },
      })
    );
    expect(r.kind).toBe('extra_checkpoint');
    // El mismo formato que el precio del enlace de pago (formatMoney).
    expect(r.mensajeCliente).toContain('de 3 € al mes.');
    expect(r.mensajeCliente).toContain('desde el panel');
  });

  it('409 VERIFICATION_CODE_TAKEN → código en uso', () => {
    const r = translateBackendError(
      apiError(409, {
        success: false,
        message: 'Code taken',
        data: null,
        code: 'VERIFICATION_CODE_TAKEN',
        error: 'Code taken',
        conflictingCheckpointId: 'c1',
      })
    );
    expect(r.kind).toBe('code_taken');
  });

  describe('rutas: checkpoints que no se pueden añadir', () => {
    const archivado = () =>
      apiError(400, {
        success: false,
        message: 'Archived checkpoints cannot be added to a route',
        code: 'CHECKPOINT_ARCHIVED',
        data: { checkpointIds: ['c1'] },
      });
    const otroSitio = () =>
      apiError(400, {
        success: false,
        message: "Checkpoints must belong to the route's location",
        code: 'CHECKPOINT_NOT_IN_ROUTE_LOCATION',
        data: null,
      });

    it.each([
      ['es', 'ya tiene escaneos o rondas', 'archivarla desde el panel', 'única ubicación activa'],
      [
        'en',
        'already has scans or rounds',
        'archive it from the dashboard',
        'only active location',
      ],
      ['fr', 'a déjà des scans ou des rondes', "l'archiver depuis", 'seul site actif'],
    ] as const)(
      '409 al borrar una ubicación con historial o la última: por qué y qué hacer (%s)',
      (idioma, historial, archivar, ultima) => {
        const conHistorial = apiError(409, {
          code: 'LOCATION_HAS_HISTORY',
          message: 'This location has scans or rounds and cannot be deleted. Archive it instead.',
        });
        const r = translateBackendError(conHistorial, idioma);
        expect(r.kind).toBe('location_not_deletable');
        expect(r.mensajeCliente).toContain(historial);
        expect(r.mensajeCliente).toContain(archivar);
        expect(r.mensajeCliente).not.toContain('Archive it instead');
        const unica = apiError(409, {
          code: 'LAST_LOCATION',
          message: "Cannot remove the organization's last active location: l1",
        });
        expect(translateBackendError(unica, idioma)).toMatchObject({
          kind: 'location_not_deletable',
          mensajeCliente: expect.stringContaining(ultima),
        });
        expect(translateBackendError(unica, idioma).mensajeCliente).not.toContain('l1');
      }
    );

    it('403 FEATURE_NOT_AVAILABLE → es la licencia, no un permiso; con upsell: false, sin nombrarla', () => {
      const err = apiError(403, { code: 'FEATURE_NOT_AVAILABLE', message: 'No license found' });
      const casos = [
        ['es', 'La licencia de la organización no incluye', 'no está disponible'],
        ['en', "organization's license doesn't include", "isn't available"],
        ['fr', "La licence de l'organisation n'inclut pas", "n'est pas disponible"],
      ] as const;
      for (const [idioma, licencia, neutro] of casos) {
        const bot = translateBackendError(err, idioma);
        expect(bot.kind).toBe('feature_unavailable');
        expect(bot.mensajeCliente).toContain(licencia);
        expect(bot.mensajeCliente).toContain('/license');
        const mcp = translateBackendError(err, idioma, { upsell: false });
        expect(mcp.kind).toBe('feature_unavailable');
        expect(mcp.mensajeCliente).toContain(neutro);
        expect(mcp.mensajeCliente).not.toMatch(/licen[cs]|administra/i);
      }
      // Sin ese código sigue siendo falta de permiso.
      expect(translateBackendError(apiError(403, {})).kind).toBe('forbidden');
    });

    it('400 CHECKPOINT_ARCHIVED → archivado, en su idioma y sin el mensaje en inglés del backend', () => {
      const es = translateBackendError(archivado());
      expect(es.kind).toBe('checkpoint_archived');
      expect(es.mensajeCliente).toBe(
        'Ese checkpoint está archivado y un checkpoint archivado no se puede usar en rutas. No se ha hecho ningún cambio. Si vuelve a estar en servicio, desarchívalo primero.'
      );
      expect(translateBackendError(archivado(), 'en').mensajeCliente).toContain(
        'archived checkpoint cannot be used in routes'
      );
      expect(translateBackendError(archivado(), 'fr').mensajeCliente).toContain(
        'checkpoint archivé ne peut pas être utilisé dans un parcours'
      );
      expect(es.mensajeCliente).not.toMatch(/cannot be added/);
    });

    it('400 ROUTE_HAS_NO_CHECKPOINTS → la ruta no tiene checkpoints, en su idioma y sin el mensaje en inglés', () => {
      const vacia = () =>
        apiError(400, {
          success: false,
          message: 'A route with no checkpoints cannot be activated: add checkpoints to it first',
          code: 'ROUTE_HAS_NO_CHECKPOINTS',
          data: null,
        });
      const es = translateBackendError(vacia());
      expect(es.kind).toBe('route_without_checkpoints');
      expect(es.mensajeCliente).toBe(
        'Esa ruta no tiene checkpoints y una ruta sin checkpoints no se puede activar. No se ha hecho ningún cambio. Añádele checkpoints primero y luego actívala.'
      );
      expect(translateBackendError(vacia(), 'en').mensajeCliente).toBe(
        "That route has no checkpoints, and a route without checkpoints can't be activated. No changes have been made. Add checkpoints to it first, then activate it."
      );
      expect(translateBackendError(vacia(), 'fr').mensajeCliente).toBe(
        "Ce parcours n'a pas de checkpoints, et un parcours sans checkpoints ne peut pas être activé. Aucune modification n'a été effectuée. Ajoutez-y d'abord des checkpoints, puis activez-le."
      );
    });

    it('400 CHECKPOINT_NOT_IN_ROUTE_LOCATION → de otra ubicación, en su idioma', () => {
      const es = translateBackendError(otroSitio());
      expect(es.kind).toBe('checkpoint_other_location');
      expect(es.mensajeCliente).toBe(
        'Ese checkpoint no es de la ubicación de la ruta: una ruta solo lleva checkpoints de su ubicación. No se ha hecho ningún cambio.'
      );
      expect(translateBackendError(otroSitio(), 'en').mensajeCliente).toContain(
        "isn't in the route's location"
      );
      expect(translateBackendError(otroSitio(), 'fr').mensajeCliente).toContain(
        "n'est pas sur le site du parcours"
      );
    });
  });

  it('400 VALIDATION_ERROR (envuelto por el envelope) → datos no válidos, SIN repetir el «Request validation failed» técnico', () => {
    const r = translateBackendError(
      apiError(
        400,
        enveloped('Error', {
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Request validation failed', details: {} },
        })
      )
    );
    expect(r.kind).toBe('invalid_data');
    expect(r.mensajeCliente).toBe(
      'El panel no ha aceptado los datos. No se ha hecho ningún cambio.'
    );
  });

  it('422 → datos no válidos', () => {
    const r = translateBackendError(apiError(422, enveloped('El nombre es obligatorio', {})));
    expect(r).toMatchObject({
      kind: 'invalid_data',
      mensajeCliente: expect.stringContaining('El nombre es obligatorio'),
    });
  });

  it('451 → políticas pendientes de aceptar en el panel', () => {
    const r = translateBackendError(
      apiError(
        451,
        enveloped('Debes aceptar las políticas vigentes para continuar', { pending: [] })
      )
    );
    expect(r.kind).toBe('policies_pending');
    expect(r.mensajeCliente).toContain('https://dashboard.patroltech.online');
  });

  it('5xx y errores de red → no se ha hecho ningún cambio', () => {
    for (const err of [
      apiError(502, enveloped('Error', {})),
      new Error('network down'),
      'timeout',
    ]) {
      const r = translateBackendError(err);
      expect(r.kind).toBe('unavailable');
      expect(r.mensajeCliente).toMatch(/No se ha hecho ningún cambio/);
    }
  });

  describe('423 cuenta suspendida', () => {
    const suspended = (reason: string | undefined) =>
      apiError(423, {
        success: false,
        message: 'La cuenta de esta organización está suspendida',
        data: {
          code: 'ORGANIZATION_SUSPENDED',
          organizationId: 'o1',
          reason,
          scope: 'organization',
          effectiveAt: '2026-10-01T00:00:00Z',
        },
      });

    it('over_plan_limit → motivo y enlace a Licencia, sin invitar a seguir gratis', () => {
      const r = translateBackendError(suspended('over_plan_limit'));
      expect(r.kind).toBe('account_suspended');
      // Texto exacto: lo primero es que pague; quedarse gratis lo hace un Admin en el panel.
      expect(r.mensajeCliente).toBe(
        'La cuenta de esa organización está suspendida porque usa más de lo que incluye el plan gratuito (checkpoints, sitios o gestores). ' +
          'No se ha hecho ningún cambio. ' +
          'Un administrador puede reactivarla eligiendo un plan en Licencia: https://dashboard.patroltech.online/license.'
      );
    });

    it('unpaid → pago pendiente y enlace a Licencia', () => {
      const r = translateBackendError(suspended('unpaid'));
      expect(r.kind).toBe('account_suspended');
      expect(r.mensajeCliente).toContain('está suspendida por un pago pendiente.');
      expect(r.mensajeCliente).toContain(
        'pagando o actualizando el método de pago en Licencia: https://dashboard.patroltech.online/license'
      );
      expect(r.mensajeCliente).not.toContain('plan gratuito');
    });

    it('manual → sin motivo ni enlace: se ofrece revisarlo con el equipo', () => {
      const r = translateBackendError(suspended('manual'));
      expect(r.kind).toBe('account_suspended');
      expect(r.mensajeCliente).toContain('está suspendida. ');
      expect(r.mensajeCliente).toContain('Si crees que es un error');
      expect(r.mensajeCliente).not.toContain('/license');
    });

    it('en inglés, para cada motivo', () => {
      const a = translateBackendError(suspended('over_plan_limit'), 'en');
      expect(a.kind).toBe('account_suspended');
      expect(a.mensajeCliente).toContain(
        'account is suspended because it uses more than the free plan includes (checkpoints, sites or managers).'
      );
      expect(a.mensajeCliente).toContain(
        'choosing a plan in License: https://dashboard.patroltech.online/license.'
      );
      expect(a.mensajeCliente).not.toMatch(/write to me|stay on the free plan/);
      const f = translateBackendError(suspended('over_plan_limit'), 'fr');
      expect(f.mensajeCliente).toContain(
        "car elle utilise plus que ce qu'inclut le forfait gratuit (checkpoints, sites ou gestionnaires)."
      );
      expect(f.mensajeCliente).not.toMatch(/écrivez-moi|rester sur le forfait gratuit/);
      expect(translateBackendError(suspended('unpaid'), 'en').mensajeCliente).toContain(
        'because of a pending payment.'
      );
      const m = translateBackendError(suspended('manual'), 'en');
      expect(m.mensajeCliente).toContain('If you think this is a mistake');
      expect(m.mensajeCliente).not.toContain('/license');
    });

    it('motivo desconocido o ausente → texto genérico y cola de revisión manual', () => {
      for (const reason of ['otra_cosa', undefined]) {
        const r = translateBackendError(suspended(reason));
        expect(r.kind).toBe('account_suspended');
        expect(r.mensajeCliente).toContain('está suspendida. ');
        expect(r.mensajeCliente).toContain('Si crees que es un error');
        expect(r.mensajeCliente).not.toContain('/license');
      }
    });

    it('data.code no pisa el code de primer nivel en el 409 ni en el 402', () => {
      const data = { code: 'ORGANIZATION_SUSPENDED', reason: 'unpaid' };
      expect(
        translateBackendError(apiError(409, { code: 'VERIFICATION_CODE_TAKEN', data })).kind
      ).toBe('code_taken');
      expect(
        translateBackendError(
          apiError(402, { code: 'CHECKPOINT_LIMIT_REACHED', message: 'Límite.', data })
        ).kind
      ).toBe('plan_limit');
    });

    it('423 sin el código de suspensión → invalid_data como antes', () => {
      expect(translateBackendError(apiError(423, enveloped('Locked', {}))).kind).toBe(
        'invalid_data'
      );
    });
  });

  it('en inglés: mismos casos con el texto en inglés (el mensaje del 402 del backend, que va en español, no se usa)', () => {
    const r402 = translateBackendError(
      apiError(402, { message: 'Has alcanzado el límite (5).', code: 'CHECKPOINT_LIMIT_REACHED' }),
      'en'
    );
    expect(r402.kind).toBe('plan_limit');
    expect(r402.mensajeCliente).toContain("You've reached your plan's checkpoints limit.");
    expect(r402.mensajeCliente).not.toContain('Has alcanzado');
    const r409 = translateBackendError(
      apiError(409, {
        code: 'EXTRA_CHECKPOINT_CONFIRMATION_REQUIRED',
        extraPrice: { currency: 'EUR', interval: 'year', amount: 3600 },
      }),
      'en'
    );
    expect(r409.mensajeCliente).toContain('€36 per year');
    expect(translateBackendError(apiError(403, {}), 'en').mensajeCliente).toMatch(
      /No changes have been made/
    );
    expect(translateBackendError(apiError(451, {}), 'en').mensajeCliente).toContain(
      'accept the current policies'
    );
    expect(translateBackendError(new Error('x'), 'en').kind).toBe('unavailable');
  });

  it('en francés: mismos casos con el texto en francés (el mensaje del 402 del backend, en español, tampoco se usa)', () => {
    const r402 = translateBackendError(
      apiError(402, { message: 'Has alcanzado el límite (5).', code: 'CHECKPOINT_LIMIT_REACHED' }),
      'fr'
    );
    expect(r402.mensajeCliente).toContain(
      'Vous avez atteint la limite de checkpoints de votre forfait.'
    );
    expect(r402.mensajeCliente).not.toContain('Has alcanzado');
    const r409 = translateBackendError(
      apiError(409, {
        code: 'EXTRA_CHECKPOINT_CONFIRMATION_REQUIRED',
        extraPrice: { currency: 'EUR', interval: 'month', amount: 300 },
      }),
      'fr'
    );
    expect(r409.mensajeCliente).toContain('3 € par mois');
    expect(translateBackendError(apiError(403, {}), 'fr').mensajeCliente).toMatch(
      /Aucune modification n'a été effectuée/
    );
    expect(translateBackendError(apiError(451, {}), 'fr').mensajeCliente).toContain(
      'accepter les politiques en vigueur'
    );
    expect(translateBackendError(new Error('x'), 'fr').mensajeCliente).toMatch(/ne répond pas/);
  });

  describe('ubicaciones: errores traducidos por `code`, nunca con el mensaje del backend', () => {
    const nombreInvalido = () =>
      new PatrolTechApiError(400, '/api/locations', {
        success: false,
        code: 'INVALID_LOCATION_NAME',
        message: 'A location needs a name of 1 to 255 characters',
        error: 'A location needs a name of 1 to 255 characters',
      });
    const limiteUbicaciones = () =>
      new PatrolTechApiError(402, '/api/locations', {
        success: false,
        code: 'LOCATION_LIMIT_REACHED',
        message: 'Has alcanzado el límite de sitios de tu plan (1).',
        error: 'Has alcanzado el límite de sitios de tu plan (1).',
        resource: 'locations',
        limit: 1,
        currentUsage: 1,
        upsell: { plans: [] },
      });

    it('400 INVALID_LOCATION_NAME → el nombre no es válido, en es/en/fr', () => {
      expect(translateBackendError(nombreInvalido(), 'es')).toEqual({
        kind: 'invalid_data',
        mensajeCliente:
          'El nombre de la ubicación no es válido: tiene que tener entre 1 y 255 caracteres. No se ha hecho ningún cambio.',
      });
      expect(translateBackendError(nombreInvalido(), 'en').mensajeCliente).toBe(
        "The location name isn't valid: it must be 1 to 255 characters long. No changes have been made."
      );
      expect(translateBackendError(nombreInvalido(), 'fr').mensajeCliente).toBe(
        "Le nom du site n'est pas valide : il doit comporter entre 1 et 255 caractères. Aucune modification n'a été effectuée."
      );
      for (const idioma of ['es', 'en', 'fr'] as const) {
        expect(translateBackendError(nombreInvalido(), idioma).mensajeCliente).not.toContain(
          'A location needs'
        );
      }
    });

    it('402 LOCATION_LIMIT_REACHED → límite de ubicaciones con sus números, en es/en/fr', () => {
      expect(translateBackendError(limiteUbicaciones(), 'es').mensajeCliente).toBe(
        'Has alcanzado el límite de ubicaciones de tu plan (1). No se ha hecho ningún cambio. ' +
          'Puedes ampliar el plan en Licencia: https://dashboard.patroltech.online/license'
      );
      expect(translateBackendError(limiteUbicaciones(), 'en').mensajeCliente).toBe(
        "You've reached your plan's locations limit (1). No changes have been made. " +
          'You can upgrade your plan in License: https://dashboard.patroltech.online/license'
      );
      expect(translateBackendError(limiteUbicaciones(), 'fr').mensajeCliente).toBe(
        'Vous avez atteint la limite de sites de votre forfait (1). ' +
          "Aucune modification n'a été effectuée. " +
          'Vous pouvez changer de forfait dans Licence : https://dashboard.patroltech.online/license'
      );
      for (const idioma of ['es', 'en', 'fr'] as const) {
        const r = translateBackendError(limiteUbicaciones(), idioma);
        expect(r.kind).toBe('plan_limit');
        expect(r.mensajeCliente).not.toContain('sitios de tu plan');
      }
    });

    it('402 sin números ni recurso: el recurso sale del `code`', () => {
      const r = translateBackendError(
        apiError(402, { code: 'USER_LIMIT_REACHED', message: 'Límite.' }),
        'en'
      );
      expect(r.mensajeCliente).toContain(
        "You've reached your plan's managers (Editor or Admin) limit."
      );
    });

    it('402 con un `resource` inesperado: ni el código fuente de una función ni tapar el del `code`', () => {
      for (const resource of ['constructor', 'toString', '__proto__', 'routes', 42]) {
        const body = { code: 'LOCATION_LIMIT_REACHED', resource, limit: 3, currentUsage: 3 };
        const es = translateBackendError(apiError(402, body), 'es').mensajeCliente;
        expect(es, String(resource)).toContain(
          'Has alcanzado el límite de ubicaciones de tu plan (3).'
        );
        const neutro = translateBackendError(apiError(402, body), 'en', {
          upsell: false,
        }).mensajeCliente;
        expect(neutro, String(resource)).toContain(
          'The organization has reached its locations limit: 3 (3 in use).'
        );
      }
      // Sin `code` de límite, un recurso desconocido es el límite genérico.
      expect(
        translateBackendError(apiError(402, { resource: 'constructor', limit: 3 }), 'es')
          .mensajeCliente
      ).toContain('Has alcanzado el límite de tu plan.');
    });

    it('402 con números raros (texto, null, negativo, decimal): no se dicen', () => {
      for (const limit of ['5', null, -1, 2.5]) {
        const body = {
          code: 'CHECKPOINT_LIMIT_REACHED',
          resource: 'checkpoints',
          limit,
          currentUsage: 1,
        };
        expect(
          translateBackendError(apiError(402, body), 'es', { upsell: false }).mensajeCliente,
          String(limit)
        ).toBe(
          'Se ha alcanzado el límite de checkpoints de la organización. No se ha hecho ningún cambio.'
        );
      }
    });

    it('un código conocido que cae al genérico tampoco repite el mensaje del backend', () => {
      // INVALID_LOCATION_NAME con un estado que no es 400: genérico, sin el mensaje.
      const err = new PatrolTechApiError(422, '/api/locations', {
        code: 'INVALID_LOCATION_NAME',
        message: 'Nombre de ubicación no válido',
      });
      expect(translateBackendError(err, 'es').mensajeCliente).toBe(
        'El panel no ha aceptado los datos. No se ha hecho ningún cambio.'
      );
    });
  });

  describe('mensajes del backend que no son para el cliente (E2E staging)', () => {
    it('el mensaje repetido termina en punto antes de «No se ha hecho ningún cambio.»', () => {
      expect(
        translateBackendError(apiError(422, enveloped('El nombre es obligatorio', {})))
          .mensajeCliente
      ).toBe(
        'El panel no ha aceptado los datos: El nombre es obligatorio. No se ha hecho ningún cambio.'
      );
      expect(
        translateBackendError(apiError(422, enveloped('El nombre es obligatorio.', {})))
          .mensajeCliente
      ).not.toContain('..');
    });

    it('404 → «ya no existe» en su idioma, nunca «Location not found»', () => {
      const err = apiError(404, enveloped('Location not found', {}));
      expect(translateBackendError(err, 'es')).toEqual({
        kind: 'not_found',
        mensajeCliente:
          'Eso ya no existe en el panel: quizá se borró desde allí. No se ha hecho ningún cambio.',
      });
      expect(translateBackendError(err, 'en').mensajeCliente).toMatch(/no longer exists/);
      expect(translateBackendError(err, 'fr').mensajeCliente).toMatch(/n'existe plus/);
      for (const idioma of ['es', 'en', 'fr'] as const)
        expect(translateBackendError(err, idioma).mensajeCliente).not.toContain(
          'Location not found'
        );
    });

    it.each([
      'unique_user_role_scope already exists',
      'Database validation failed',
      'User already exists',
      'insert violates foreign key constraint',
    ])('«%s» no se repite: texto genérico', (m) => {
      expect(translateBackendError(apiError(400, enveloped(m, {})), 'es').mensajeCliente).toBe(
        'El panel no ha aceptado los datos. No se ha hecho ningún cambio.'
      );
    });

    it('en inglés y francés no se repite el mensaje del backend (va en español)', () => {
      const err = apiError(422, enveloped('El nombre es obligatorio', {}));
      expect(translateBackendError(err, 'en').mensajeCliente).toBe(
        "The dashboard didn't accept the data. No changes have been made."
      );
      expect(translateBackendError(err, 'fr').mensajeCliente).not.toContain('obligatorio');
    });
  });
});

// Nuevo respecto al bot: la URL del panel deja de ser una constante y se puede inyectar.
describe('translateBackendError · URL del panel inyectable', () => {
  const limite = () => apiError(402, { code: 'CHECKPOINT_LIMIT_REACHED', message: 'Límite.' });

  it('usa el panel de producción por defecto', () => {
    expect(DEFAULT_URLS.license).toBe('https://dashboard.patroltech.online/license');
    expect(translateBackendError(limite()).mensajeCliente).toContain(DEFAULT_URLS.license);
  });

  it.each(['es', 'en', 'fr'] as const)(
    'en %s usa la URL recibida en lugar de la de producción',
    (idioma) => {
      const r = translateBackendError(limite(), idioma, {
        urls: { dashboard: 'https://dashboard.staging.example.test' },
      });
      expect(r.mensajeCliente).toContain('https://dashboard.staging.example.test/license');
      expect(r.mensajeCliente).not.toContain('dashboard.patroltech.online');
    }
  );
});

// Política de upsell: el MCP nunca nombra planes ni invita a mejorarlos.
describe('translateBackendError · upsell', () => {
  const PLAN_RE = /\b(free|pro|business|plan|licencia|mejorar)\b/i;
  const LIMITE_CHECKPOINTS = {
    code: 'CHECKPOINT_LIMIT_REACHED',
    message: 'Has alcanzado el límite de checkpoints de tu plan (5).',
    resource: 'checkpoints',
    limit: 5,
    currentUsage: 5,
    upsell: { plans: [{ identifier: 'pro' }, { identifier: 'business' }] },
  };
  const LIMITE_GESTORES = {
    code: 'USER_LIMIT_REACHED',
    message: 'Has alcanzado el límite de usuarios gestores de tu plan (1).',
    resource: 'users',
    limit: 1,
    currentUsage: 1,
  };
  const suspendida = (reason: string) =>
    apiError(423, { data: { code: 'ORGANIZATION_SUSPENDED', reason } });
  const conPlan = [
    apiError(402, LIMITE_CHECKPOINTS),
    apiError(402, LIMITE_GESTORES),
    apiError(402, { code: 'LOCATION_LIMIT_REACHED', message: 'Límite de tu plan Free.' }),
    apiError(409, {
      code: 'EXTRA_CHECKPOINT_CONFIRMATION_REQUIRED',
      extraPrice: { currency: 'EUR', interval: 'month', amount: 300 },
    }),
    suspendida('over_plan_limit'),
    suspendida('unpaid'),
    suspendida('manual'),
  ];

  it.each(['es', 'en', 'fr'] as const)(
    'upsell: true (y sin opción) da los textos de siempre en %s',
    (idioma) => {
      for (const err of conPlan) {
        expect(translateBackendError(err, idioma, { upsell: true })).toEqual(
          translateBackendError(err, idioma)
        );
      }
      expect(translateBackendError(apiError(402, LIMITE_CHECKPOINTS), 'es').mensajeCliente).toBe(
        'Has alcanzado el límite de checkpoints de tu plan (5). No se ha hecho ningún cambio. ' +
          'Puedes ampliar el plan en Licencia: https://dashboard.patroltech.online/license'
      );
    }
  );

  it.each(['es', 'en', 'fr'] as const)(
    'upsell: false en %s: ni planes ni Licencia, y el mismo `kind`',
    (idioma) => {
      for (const err of conPlan) {
        const r = translateBackendError(err, idioma, { upsell: false });
        expect(r.kind).toBe(translateBackendError(err, idioma).kind);
        expect(r.mensajeCliente).not.toMatch(PLAN_RE);
        expect(r.mensajeCliente).not.toMatch(/forfait|gratuit|gratuito|upgrade|\/license/i);
      }
    }
  );

  it('upsell: false da el límite con sus números', () => {
    const neutro = (body: object, idioma: 'es' | 'en' | 'fr' = 'es') =>
      translateBackendError(apiError(402, body), idioma, { upsell: false }).mensajeCliente;

    expect(neutro(LIMITE_CHECKPOINTS)).toBe(
      'Se ha alcanzado el límite de checkpoints de la organización: 5 (5 en uso). No se ha hecho ningún cambio.'
    );
    expect(neutro(LIMITE_GESTORES)).toBe(
      'Se ha alcanzado el límite de gestores (Editor o Admin) de la organización: 1 (1 en uso). ' +
        'No se ha hecho ningún cambio. Puedes invitarla como Viewer (solo ver), que no ocupa plaza de gestor.'
    );
    expect(neutro(LIMITE_CHECKPOINTS, 'en')).toContain(
      'The organization has reached its checkpoints limit: 5 (5 in use).'
    );
    expect(neutro(LIMITE_CHECKPOINTS, 'fr')).toContain(
      "L'organisation a atteint sa limite de checkpoints : 5 (5 utilisés)."
    );
    // Sin números en el cuerpo: el recurso sale del `code` (el mensaje del backend nombra el plan).
    expect(neutro({ code: 'LOCATION_LIMIT_REACHED', message: 'Límite de tu plan Free.' })).toBe(
      'Se ha alcanzado el límite de ubicaciones de la organización. No se ha hecho ningún cambio.'
    );
    // Ni números ni un código de límite: genérico.
    expect(neutro({ message: 'Límite de tu plan Free.' })).toBe(
      'Se ha alcanzado un límite de uso de la organización. No se ha hecho ningún cambio.'
    );
  });

  it('upsell: false en la suspensión remite al panel, sin plan', () => {
    const r = translateBackendError(suspendida('over_plan_limit'), 'es', { upsell: false });
    expect(r.mensajeCliente).toBe(
      'La cuenta de esa organización está suspendida porque usa más checkpoints, sitios o gestores de los incluidos. ' +
        'No se ha hecho ningún cambio. Un administrador puede reactivarla desde el panel: https://dashboard.patroltech.online.'
    );
    const en = translateBackendError(suspendida('over_plan_limit'), 'en', { upsell: false });
    expect(en.mensajeCliente).toContain(
      'because it uses more checkpoints, sites or managers than are included.'
    );
    expect(en.mensajeCliente).toContain('from the dashboard: https://dashboard.patroltech.online.');
    const fr = translateBackendError(suspendida('over_plan_limit'), 'fr', { upsell: false });
    expect(fr.mensajeCliente).toContain(
      'car elle utilise plus de checkpoints, de sites ou de gestionnaires que ceux inclus.'
    );
    expect(fr.mensajeCliente).toContain(
      'depuis le tableau de bord : https://dashboard.patroltech.online.'
    );
  });
});

describe('translateBackendError en una lectura (`operation: read`)', () => {
  const SIN_CAMBIOS = /No se ha hecho ningún cambio|No changes have been made|Aucune modification/;

  it.each([
    ['503', apiError(503, {})],
    ['403', apiError(403, {})],
    ['404', apiError(404, {})],
    ['timeout', new Error('The operation was aborted due to timeout')],
  ])('%s: no dice que no se haya cambiado nada (una lectura nunca cambia nada)', (_caso, err) => {
    for (const idioma of ['es', 'en', 'fr'] as const) {
      const lectura = translateBackendError(err, idioma, { upsell: false, operation: 'read' });
      expect(lectura.mensajeCliente).not.toMatch(SIN_CAMBIOS);
      expect(lectura.mensajeCliente).not.toMatch(/ {2}|^ | $/);
      expect(translateBackendError(err, idioma, { upsell: false }).mensajeCliente).toMatch(
        SIN_CAMBIOS
      );
    }
  });

  it('el resto del mensaje es el mismo que el de una acción', () => {
    const err = apiError(503, {});
    expect(translateBackendError(err, 'en', { operation: 'read' })).toEqual({
      kind: 'unavailable',
      mensajeCliente:
        "I couldn't complete it because the dashboard isn't responding right now. Please try again in a few minutes.",
    });
  });
});

describe('translateActionError', () => {
  const PLAN_RE = /\b(free|pro|business|plan|licencia|mejorar)\b/i;
  const limite = apiError(402, {
    code: 'CHECKPOINT_LIMIT_REACHED',
    message: 'Has alcanzado el límite de checkpoints de tu plan (5).',
    resource: 'checkpoints',
    limit: 5,
    currentUsage: 5,
  });

  it('es translateBackendError sin upsell, en el idioma pedido', () => {
    for (const idioma of ['es', 'en', 'fr'] as const) {
      expect(translateActionError(limite, idioma, DEFAULT_URLS)).toEqual(
        translateBackendError(limite, idioma, { urls: DEFAULT_URLS, upsell: false })
      );
    }
    expect(translateActionError(limite, 'en', DEFAULT_URLS).mensajeCliente).not.toMatch(PLAN_RE);
  });

  it('un fallo que no es del backend sale como no disponible', () => {
    expect(translateActionError(new Error('boom'), 'fr', DEFAULT_URLS).kind).toBe('unavailable');
  });
});

// El backend pasa a dar el `message` en inglés (los `code`, `resource` y `limit` no cambian):
// el texto al cliente se construye en su idioma y nunca repite ese mensaje.
describe('translateBackendError · mensaje del backend en inglés', () => {
  const EN = 'You have reached the checkpoints limit of your plan (5).';
  const conMensajeEn = [
    apiError(402, {
      code: 'CHECKPOINT_LIMIT_REACHED',
      message: EN,
      resource: 'checkpoints',
      limit: 5,
    }),
    apiError(402, { code: 'USER_LIMIT_REACHED', message: EN }),
    apiError(402, { message: EN }),
    apiError(409, {
      code: 'EXTRA_CHECKPOINT_CONFIRMATION_REQUIRED',
      message: 'This checkpoint exceeds your plan and adds an extra charge.',
      extraPrice: { currency: 'EUR', interval: 'month', amount: 300 },
    }),
    apiError(502, { code: 'BILLING_UPDATE_FAILED', message: 'Billing update failed.' }),
  ];

  it.each(['es', 'en', 'fr'] as const)(
    'en %s ningún texto sale del mensaje del backend',
    (idioma) => {
      for (const err of conMensajeEn) {
        for (const upsell of [true, false]) {
          const texto = translateBackendError(err, idioma, { upsell }).mensajeCliente;
          expect(texto).not.toMatch(/You have reached|exceeds your plan|Billing update failed/);
        }
      }
    }
  );

  it('402 con recurso y límite: el texto en español sale del `code` y de los números', () => {
    expect(translateBackendError(conMensajeEn[0], 'es').mensajeCliente).toBe(
      'Has alcanzado el límite de checkpoints de tu plan (5). No se ha hecho ningún cambio. ' +
        'Puedes ampliar el plan en Licencia: https://dashboard.patroltech.online/license'
    );
  });

  it('502 BILLING_UPDATE_FAILED → panel no disponible, sin el mensaje', () => {
    expect(translateBackendError(conMensajeEn[4], 'es').kind).toBe('unavailable');
  });

  it('un 4xx sin `code` conocido y con el mensaje en inglés no se repite en español', () => {
    expect(
      translateBackendError(apiError(400, enveloped('Name is required', {})), 'es').mensajeCliente
    ).toBe('El panel no ha aceptado los datos. No se ha hecho ningún cambio.');
  });
});
