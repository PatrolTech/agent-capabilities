import { z } from 'zod';
import { segunIdioma } from '../domain/language.js';
import { normalizeName } from '../domain/resolve-by-name.js';
import { ubicacionPedida } from './support/elegir-ubicacion.js';
import {
  INTERNO,
  maybeApplied,
  NOMBRE_LITERAL,
  sinCambios,
  sinPlazaDeUbicacion,
} from './support/shared.js';
import { defineBotAction, type ActionDefinition, type ActionEnv } from './types.js';

/**
 * Crear, editar y borrar una ubicación. Los ids
 * (ubicación, organización) salen SIEMPRE de la sesión y de `listLocations` de
 * esa organización, nunca de lo que diga el modelo.
 */

// ---------------------------------------------------------------------------
// create_location
// ---------------------------------------------------------------------------

const createLocationParams = {
  nombre: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .describe(`Nombre de la ubicación, p. ej. «Nave 3» o «Centro comercial». ${NOMBRE_LITERAL}`),
  direccion: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .optional()
    .describe('Dirección postal. OMÍTELA si el cliente no la ha dicho: no es obligatoria.'),
};

export function createLocation(env: ActionEnv): ActionDefinition {
  const { gateway } = env;
  return defineBotAction({
    nombre: 'create_location',
    tool: 'proponer_crear_ubicacion',
    descripcion:
      'Prepara el alta de una ubicación (sede, sitio) en la organización. NO la crea: le envía al cliente un resumen con un botón ' +
      'para confirmarlo. Úsala cuando el cliente quiera añadir una sede. Pregunta solo el nombre si falta; va literal, como lo ' +
      'escribió el cliente. Sus checkpoints se crean después, cuando la ubicación ya exista: no los propongas en la misma confirmación.',
    params: createLocationParams,
    rolMinimo: 'ADMIN',
    rolDeOrganizacion: true,
    async preparar(ctx, p) {
      const ubicaciones = await gateway.listLocations(ctx.org.orgId, ctx.token);
      // El backend no exige nombres únicos: dos ubicaciones iguales ya no se pueden elegir por su nombre.
      const otra = ubicaciones.find((l) => normalizeName(l.name) === normalizeName(p.nombre));
      if (otra)
        return {
          error: `Ya hay una ubicación que se llama «${otra.name}»: díselo al usuario y, si quiere otra, pídele un nombre distinto.`,
        };
      const sinPlaza = await sinPlazaDeUbicacion(env, ctx);
      return sinPlaza ? { error: sinPlaza } : { params: p };
    },
    // Dos con el mismo nombre en un lote son la misma: la lista de `preparar` aún no trae la primera.
    huella: (p) => normalizeName(p.nombre),
    resumen(p, { idioma, organizacion }) {
      const cual = `«${p.nombre}»${p.direccion ? ` (${p.direccion})` : ''}`;
      return segunIdioma(idioma, {
        es: `Crear la ubicación ${cual} en ${organizacion}. Todos los vigilantes de la organización quedarán asignados a ella.`,
        en: `Create the location ${cual} in ${organizacion}. All the guards of the organization will be assigned to it.`,
        fr: `Créer le site ${cual} dans ${organizacion}. Tous les agents de l'organisation y seront affectés.`,
      });
    },
    async ejecutar(ctx, p) {
      const conEseNombre = async () =>
        (await gateway.listLocations(ctx.org.orgId, ctx.token)).find(
          (l) => normalizeName(l.name) === normalizeName(p.nombre)
        );
      // La API no tiene clave de idempotencia para este alta: se vuelve a mirar por si se creó entre proponer y confirmar.
      const otra = await conEseNombre();
      if (otra)
        throw sinCambios(ctx.language, {
          es: `ya hay una ubicación que se llama «${otra.name}».`,
          en: `there is already a location called «${otra.name}».`,
          fr: `il existe déjà un site appelé «${otra.name}».`,
        });
      let dudosa = false;
      try {
        await gateway.createLocation(
          {
            organizationId: ctx.org.orgId,
            name: p.nombre,
            ...(p.direccion ? { address: p.direccion } : {}),
            ...(ctx.clientName ? { clientName: ctx.clientName } : {}),
          },
          ctx.token
        );
      } catch (err) {
        // Un timeout o un 5xx no dice si se creó, y antes no había otra con ese nombre.
        dudosa = maybeApplied(err) && !!(await conEseNombre().catch(() => undefined));
        if (!dudosa) throw err;
      }
      // La API crea la ubicación antes de asignarle los vigilantes: tras un error, esa parte no consta.
      const sigue = dudosa
        ? {
            es: 'Comprueba en el panel que tus vigilantes están asignados.',
            en: 'Check in the dashboard that your guards are assigned to it.',
            fr: 'Vérifiez dans le tableau de bord que vos agents y sont affectés.',
          }
        : {
            es: 'Ya puedes añadirle checkpoints.',
            en: 'You can now add checkpoints to it.',
            fr: 'Vous pouvez maintenant y ajouter des checkpoints.',
          };
      return {
        texto: segunIdioma(ctx.language, {
          es: `✅ Ubicación «${p.nombre}» creada en ${ctx.org.name}. ${sigue.es}`,
          en: `✅ Location «${p.nombre}» created in ${ctx.org.name}. ${sigue.en}`,
          fr: `✅ Site «${p.nombre}» créé dans ${ctx.org.name}. ${sigue.fr}`,
        }),
      };
    },
  });
}

// ---------------------------------------------------------------------------
// edit_location
// ---------------------------------------------------------------------------

const editLocationParams = {
  ubicacion: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe('Nombre actual de la ubicación. Pregúntalo solo si tiene varias.'),
  nombre: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .optional()
    .describe(`Nombre nuevo. OMÍTELO si no cambia. ${NOMBRE_LITERAL}`),
  direccion: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .optional()
    .describe('Dirección nueva. OMÍTELO si no cambia (no se puede dejar vacía).'),
  ubicacion_id: z.string().optional().describe(INTERNO),
  direccion_actual: z.string().optional().describe(INTERNO),
};

export function editLocation({ gateway }: ActionEnv): ActionDefinition {
  return defineBotAction({
    nombre: 'edit_location',
    tool: 'proponer_editar_ubicacion',
    descripcion:
      'Prepara cambiar el nombre y/o la dirección de una ubicación de la organización. NO lo cambia: le envía al cliente un resumen ' +
      'con un botón para confirmarlo. Sus checkpoints, rutas y escaneos no cambian.',
    params: editLocationParams,
    rolMinimo: 'EDITOR',
    async preparar(ctx, p) {
      if (!p.nombre && !p.direccion)
        return {
          error: 'Falta qué cambiar: el nombre nuevo o la dirección. Pregúntaselo al usuario.',
        };
      const ubicaciones = await gateway.listLocations(ctx.org.orgId, ctx.token);
      const u = ubicacionPedida(ubicaciones, p.ubicacion, 'cambiar');
      if ('error' in u) return u;
      const loc = u.item;
      // El backend no exige nombres únicos: dos ubicaciones iguales ya no se pueden elegir por su nombre.
      const otra =
        p.nombre &&
        ubicaciones.find(
          (l) => l.id !== loc.id && normalizeName(l.name) === normalizeName(p.nombre!)
        );
      if (otra)
        return {
          error: `Ya hay otra ubicación que se llama «${otra.name}»: pide al usuario un nombre distinto.`,
        };
      // Solo viaja lo que cambia de verdad.
      const nombre = p.nombre && p.nombre !== loc.name ? p.nombre : undefined;
      const direccion =
        p.direccion && p.direccion !== (loc.address ?? '').trim() ? p.direccion : undefined;
      if (!nombre && !direccion)
        return {
          error: `La ubicación «${loc.name}» ya tiene ese nombre y esa dirección: no hay nada que cambiar.`,
        };
      return {
        params: {
          ubicacion: loc.name,
          ubicacion_id: loc.id,
          nombre,
          direccion,
          direccion_actual: direccion ? (loc.address ?? undefined) : undefined,
        },
      };
    },
    resumen(p, { idioma, organizacion }) {
      const t = segunIdioma(idioma, {
        es: { nombre: 'nombre', direccion: 'dirección', antes: 'antes' },
        en: { nombre: 'name', direccion: 'address', antes: 'was' },
        fr: { nombre: 'nom', direccion: 'adresse', antes: 'avant' },
      });
      const cambios = [
        ...(p.nombre ? [`${t.nombre} → «${p.nombre}»`] : []),
        ...(p.direccion
          ? [
              `${t.direccion} → «${p.direccion}»${p.direccion_actual ? ` (${t.antes} «${p.direccion_actual}»)` : ''}`,
            ]
          : []),
      ].join('; ');
      return segunIdioma(idioma, {
        es: `Cambiar la ubicación «${p.ubicacion}» de ${organizacion}: ${cambios}.`,
        en: `Change the location «${p.ubicacion}» of ${organizacion}: ${cambios}.`,
        fr: `Modifier le site «${p.ubicacion}» de ${organizacion} : ${cambios}.`,
      });
    },
    async ejecutar(ctx, p) {
      if (!p.ubicacion_id) throw new Error('edit_location sin ubicacion_id (no pasó por preparar)');
      await gateway.updateLocation(
        {
          id: p.ubicacion_id,
          ...(p.nombre ? { name: p.nombre } : {}),
          ...(p.direccion ? { address: p.direccion } : {}),
        },
        ctx.token
      );
      const nombre = p.nombre ?? p.ubicacion;
      return {
        texto: segunIdioma(ctx.language, {
          es: `✅ Ubicación «${nombre}» de ${ctx.org.name} actualizada.`,
          en: `✅ Location «${nombre}» of ${ctx.org.name} updated.`,
          fr: `✅ Site «${nombre}» de ${ctx.org.name} mis à jour.`,
        }),
      };
    },
  });
}

// ---------------------------------------------------------------------------
// delete_location
// ---------------------------------------------------------------------------

const deleteLocationParams = {
  ubicacion: z.string().trim().min(1).describe('Nombre de la ubicación a borrar'),
  ubicacion_id: z.string().optional().describe(INTERNO),
  checkpoints: z.number().int().nonnegative().optional().describe(INTERNO),
  rutas: z.number().int().nonnegative().optional().describe(INTERNO),
};

/** «3 checkpoints», «1 ruta»… (el sustantivo ya en el idioma). */
const cuantos = (n: number, singular: string, plural: string): string =>
  `${n} ${n === 1 ? singular : plural}`;

export function deleteLocation({ gateway }: ActionEnv): ActionDefinition {
  return defineBotAction({
    nombre: 'delete_location',
    tool: 'proponer_borrar_ubicacion',
    descripcion:
      'Prepara BORRAR una ubicación. NO la borra: le envía al cliente un resumen con un botón para confirmarlo. Es IRREVERSIBLE: ' +
      'borra también sus checkpoints, sus rutas, su control de acceso y los permisos de esa ubicación. Si ya tiene escaneos o rondas, ' +
      'PatrolTech no deja borrarla: hay que archivarla desde el panel. No se puede borrar la única ubicación de la organización. Si el cliente solo quiere que ' +
      'sus checkpoints dejen de contar para el plan, propón antes archivarlos (proponer_archivar_checkpoint), que no borra nada.',
    params: deleteLocationParams,
    rolMinimo: 'ADMIN',
    // Un admin de ubicación no basta: el backend podría dejarle borrar otras ubicaciones de la organización.
    rolDeOrganizacion: true,
    async preparar(ctx, p) {
      const ubicaciones = await gateway.listLocations(ctx.org.orgId, ctx.token);
      const u = ubicacionPedida(ubicaciones, p.ubicacion, 'borrar', false);
      if ('error' in u) return u;
      const loc = u.item;
      if (ubicaciones.length <= 1) {
        return {
          error:
            `«${loc.name}» es la única ubicación de «${ctx.org.name}»: no se puede borrar. ` +
            'Si quiere cambiarle el nombre o la dirección, propón proponer_editar_ubicacion.',
        };
      }
      // La cuenta es informativa (listas capadas o ubicaciones que fallan pueden dejarla corta); el aviso de borrado no depende de ella.
      const [activos, archivados, rutas] = await Promise.all([
        gateway.listCheckpoints(ctx.org.orgId, ctx.token),
        gateway.listArchivedCheckpoints(ctx.org.orgId, ctx.token),
        gateway.listRoutes(ctx.org.orgId, ctx.token),
      ]);
      const checkpoints = [...activos.items, ...archivados.items].filter(
        (c) => c.locationId === loc.id
      ).length;
      return {
        params: {
          ubicacion: loc.name,
          ubicacion_id: loc.id,
          checkpoints,
          rutas: rutas.items.filter((r) => r.locationId === loc.id).length,
        },
      };
    },
    resumen(p, { idioma, organizacion }) {
      const cps = p.checkpoints ?? 0;
      const rutas = p.rutas ?? 0;
      return segunIdioma(idioma, {
        es:
          `Borrar la ubicación «${p.ubicacion}» de ${organizacion}.\n` +
          `⚠️ SE BORRARÁN TODOS SUS CHECKPOINTS (${cps}), SUS RUTAS (${rutas}), SU CONTROL DE ACCESO ` +
          'Y LOS PERMISOS DE ESA UBICACIÓN. NO SE PUEDE DESHACER. Si ya tiene escaneos o rondas, no se borrará nada: habrá que archivarla desde el panel.',
        en:
          `Delete the location «${p.ubicacion}» of ${organizacion}.\n` +
          `⚠️ ALL ITS CHECKPOINTS (${cps}), ITS ROUTES (${rutas}), ITS ACCESS CONTROL ` +
          'AND THE PERMISSIONS FOR THAT LOCATION WILL BE DELETED. THIS CANNOT BE UNDONE. If it already has scans or rounds, nothing will be deleted: archive it from the dashboard instead.',
        fr:
          `Supprimer le site «${p.ubicacion}» de ${organizacion}.\n` +
          `⚠️ TOUS SES CHECKPOINTS (${cps}), SES PARCOURS (${rutas}), SON CONTRÔLE D'ACCÈS ` +
          "ET LES AUTORISATIONS DE CE SITE SERONT SUPPRIMÉS. C'EST IRRÉVERSIBLE. S'il a déjà des scans ou des rondes, rien ne sera supprimé : archivez-le depuis le tableau de bord.",
      });
    },
    async ejecutar(ctx, p) {
      if (!p.ubicacion_id)
        throw new Error('delete_location sin ubicacion_id (no pasó por preparar)');
      await gateway.deleteLocation(p.ubicacion_id, ctx.token);
      const cps = p.checkpoints ?? 0;
      const rutas = p.rutas ?? 0;
      return {
        texto: segunIdioma(ctx.language, {
          es: `✅ Ubicación «${p.ubicacion}» borrada de ${ctx.org.name}, junto con ${cuantos(cps, 'checkpoint', 'checkpoints')} y ${cuantos(rutas, 'ruta', 'rutas')}.`,
          en: `✅ Location «${p.ubicacion}» deleted from ${ctx.org.name}, along with ${cuantos(cps, 'checkpoint', 'checkpoints')} and ${cuantos(rutas, 'route', 'routes')}.`,
          fr: `✅ Site «${p.ubicacion}» supprimé de ${ctx.org.name}, avec ${cuantos(cps, 'checkpoint', 'checkpoints')} et ${cuantos(rutas, 'parcours', 'parcours')}.`,
        }),
      };
    },
  });
}
