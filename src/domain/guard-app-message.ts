import { normalizeCountry } from './country.js';
import { segunIdioma, type FixedTextLanguage } from './language.js';
import { DEFAULT_URLS, type PatrolTechUrls } from './urls.js';

/** Las fichas de la app de vigilantes en las tiendas (los enlaces que inyecta el consumidor). */
export type GuardAppStores = Pick<PatrolTechUrls, 'playStore' | 'appStore'>;

/** Nombre de la ficha de la app en las tiendas en un idioma, con su regla por país del cliente. */
export interface StoreListingName {
  /** Sin país del cliente (o con uno que no es un código ISO-2 real). */
  sinPais: string;
  /** Con país, en los que no están en `porPais`. Si falta, `sinPais`. */
  otrosPaises?: string;
  /** Países (ISO-2 en mayúsculas) con su propio nombre. */
  porPais?: Readonly<Record<string, string>>;
}

/** Nombres de la ficha de la app de vigilantes por idioma del mensaje. */
export type GuardAppStoreNames = Readonly<Record<FixedTextLanguage, StoreListingName>>;

/**
 * Nombres de la ficha de la app de vigilantes de PatrolTech, comprobados en la App
 * Store y en Google Play. En español, la ficha de España («Rondas Vigilante») solo
 * se ve en España; en el resto de países (México, Colombia, Argentina, Estados
 * Unidos…, y en Play es-419/es-US) es «Rondines Guardia». En inglés la App Store
 * la llama igual en todos los países (en Play en-GB es «Guard Tour Scan», pero el
 * mensaje lleva los enlaces). Ya instalada, bajo el icono pone «Patrol Tech Scan».
 */
export const PATROLTECH_GUARD_APP_STORE_NAMES: GuardAppStoreNames = Object.freeze({
  es: {
    sinPais: 'Rondas Vigilante · PatrolTech',
    otrosPaises: 'Rondines Guardia · PatrolTech',
    porPais: { ES: 'Rondas Vigilante · PatrolTech' },
  },
  en: { sinPais: 'Guard Patrol Scan · PatrolTech' },
  fr: { sinPais: 'Ronde Agent · PatrolTech' },
});

/**
 * Nombre de la ficha de la app en la tienda en el idioma del mensaje y el país del
 * cliente (ISO-2), según `nombres` (por defecto, los de PatrolTech).
 */
export function guardAppStoreName(
  idioma: FixedTextLanguage,
  pais?: string | null,
  nombres: GuardAppStoreNames = PATROLTECH_GUARD_APP_STORE_NAMES
): string {
  const ficha = nombres[idioma];
  const codigo = normalizeCountry(pais);
  if (!codigo) return ficha.sinPais;
  return ficha.porPais?.[codigo] ?? ficha.otrosPaises ?? ficha.sinPais;
}

/** Cómo citar la app de vigilantes: enlaces de las tiendas, país del cliente y nombres de la ficha. */
export interface GuardAppOptions {
  /** Enlaces de las tiendas; por defecto, los de PatrolTech en producción. */
  tiendas?: GuardAppStores;
  /** País ISO-2 del cliente: decide el nombre de la ficha (ver `guardAppStoreName`). */
  pais?: string | null;
  /** Nombres de la ficha por idioma y país; por defecto, los de PatrolTech. */
  nombresFicha?: GuardAppStoreNames;
}

/** La app tal como se cita en un texto: el nombre de su ficha y el enlace de cada tienda. */
export interface GuardAppListing extends GuardAppStores {
  nombre: string;
}

/** Nombre de la ficha y enlaces de las tiendas, con los valores por defecto de PatrolTech. */
export function guardAppListing(
  idioma: FixedTextLanguage,
  { tiendas = DEFAULT_URLS, pais, nombresFicha }: GuardAppOptions = {}
): GuardAppListing {
  return {
    nombre: guardAppStoreName(idioma, pais, nombresFicha),
    playStore: tiendas.playStore,
    appStore: tiendas.appStore,
  };
}

/**
 * Mensaje listo para que el administrador se lo reenvíe al vigilante (por
 * WhatsApp o email): qué es, su enlace personal y cómo instalar o abrir la app.
 * El bot no puede enviárselo al vigilante (el backend no tiene esa vía), así
 * que se lo deja preparado al administrador.
 *
 * Solo hechos comprobados del producto: la app está en Google Play (Android) y
 * en la App Store (iPhone, iOS 15 o posterior) con el nombre de su ficha; con
 * ella instalada, el enlace personal abre la app con el vigilante ya elegido y
 * basta pulsar «Iniciar Sesión»; sin ella, el mismo enlace abre la versión web
 * en el navegador (la alternativa), que se puede añadir a la pantalla de
 * inicio; permisos obligatorios Cámara, Ubicación y Notificaciones. El enlace
 * personal va primero: es el que importa y el que previsualiza WhatsApp.
 */
export function guardAppMessage(
  vigilante: string,
  enlace: string,
  idioma: FixedTextLanguage,
  opciones: GuardAppOptions = {}
): string {
  const { nombre: app, playStore, appStore } = guardAppListing(idioma, opciones);
  return segunIdioma(idioma, {
    es: [
      `Hola ${vigilante}, te paso tu acceso a PatrolTech, la app con la que escanearás los puntos de control en tus rondas.`,
      `Tu enlace personal (no lo compartas): ${enlace}`,
      `1. Instala la app «${app}»:`,
      `- Android, desde Google Play: ${playStore}`,
      `- iPhone (iOS 15 o posterior), desde la App Store: ${appStore}`,
      '2. Abre tu enlace personal: se abre la app con tu nombre ya elegido; solo tienes que pulsar «Iniciar Sesión».',
      'Si no puedes instalar la app, abre el enlace en el navegador: se abre la versión web, que puedes añadir a la pantalla de inicio desde el menú del navegador.',
      'Al entrar, concede los permisos de Cámara, Ubicación y Notificaciones.',
    ],
    en: [
      `Hi ${vigilante}, this is your access to PatrolTech, the app you'll use to scan the checkpoints on your rounds.`,
      `Your personal link (don't share it): ${enlace}`,
      `1. Install the «${app}» app:`,
      `- Android, from Google Play: ${playStore}`,
      `- iPhone (iOS 15 or later), from the App Store: ${appStore}`,
      '2. Open your personal link: it opens the app with your name already selected; just tap the sign-in button.',
      "If you can't install the app, open the link in your browser: it opens the web version, which you can add to your home screen from the browser menu.",
      'When you sign in, allow Camera, Location and Notifications.',
    ],
    fr: [
      `Bonjour ${vigilante}, voici votre accès à PatrolTech, l'application avec laquelle vous scannerez les points de contrôle pendant vos rondes.`,
      `Votre lien personnel (ne le partagez pas) : ${enlace}`,
      `1. Installez l'application «${app}» :`,
      `- Android, depuis Google Play : ${playStore}`,
      `- iPhone (iOS 15 ou ultérieur), depuis l'App Store : ${appStore}`,
      "2. Ouvrez votre lien personnel : l'application s'ouvre avec votre nom déjà sélectionné ; il suffit d'appuyer sur le bouton de connexion.",
      "Si vous ne pouvez pas installer l'application, ouvrez le lien dans le navigateur : la version web s'ouvre, et vous pouvez l'ajouter à l'écran d'accueil depuis le menu du navigateur.",
      'À la connexion, autorisez la Caméra, la Localisation et les Notifications.',
    ],
  }).join('\n');
}
