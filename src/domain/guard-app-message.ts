import { segunIdioma, type FixedTextLanguage } from './language.js';
import { DEFAULT_URLS, type PatrolTechUrls } from './urls.js';

/** Las fichas de la app de vigilantes en las tiendas (los enlaces que inyecta el consumidor). */
export type GuardAppStores = Pick<PatrolTechUrls, 'playStore' | 'appStore'>;

export interface GuardAppMessageOptions {
  /** Enlaces de las tiendas; por defecto, los de producción. */
  tiendas?: GuardAppStores;
  /** País ISO-2 del cliente: en México (`MX`) la ficha en español tiene otro nombre. */
  pais?: string | null;
}

/**
 * Nombre de la ficha de la app de vigilantes en Google Play y en la App Store, en el idioma
 * del mensaje (el mismo en las dos tiendas). En el móvil, ya instalada, se llama «Patrol Tech
 * Scan»; para buscarla en la tienda, el de la ficha.
 */
export function guardAppStoreName(idioma: FixedTextLanguage, pais?: string | null): string {
  if (idioma === 'es' && pais?.toUpperCase() === 'MX') return 'Rondines Guardia · PatrolTech';
  return segunIdioma(idioma, {
    es: 'Rondas Vigilante · PatrolTech',
    en: 'Guard Patrol Scan · PatrolTech',
    fr: 'Ronde Agent · PatrolTech',
  });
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
  { tiendas = DEFAULT_URLS, pais }: GuardAppMessageOptions = {}
): string {
  const app = guardAppStoreName(idioma, pais);
  const { playStore, appStore } = tiendas;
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
