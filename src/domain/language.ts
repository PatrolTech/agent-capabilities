/**
 * Idioma BASE de un locale (`es_MX` → `es`, `en-US` → `en`).
 *
 * Hay canales que solo tienen textos por idioma base: se normaliza al guardar el
 * idioma del contacto y al usarlo, para que el que se guarda y el que se usa sean
 * el mismo.
 */
export function baseLanguage(language: string): string {
  return language.split(/[-_]/)[0].toLowerCase();
}

export type ReplyLanguage = 'es' | 'en' | 'fr';

const SUPPORTED: readonly ReplyLanguage[] = ['es', 'en', 'fr'];

// Palabras frecuentes en chats de soporte: funcionales, fórmulas de cortesía y
// verbos y nombres del día a día que solo existen en un idioma. Las que comparten
// dos idiomas ("de", "la", "que", "en") puntúan en ambos y no deshacen empates; por
// eso se dejan FUERA las que cambiarían de idioma en un mensaje corto: "a" (artículo
// en, preposición es, verbo fr), "on" en francés (inglés «on»), "real", "site",
// "page", "photos", "message", "date", "app", "ok" (iguales en dos o tres idiomas) o
// "come", "has", "mes" (palabra corriente en otro idioma).
const palabras = (texto: string): ReadonlySet<string> => new Set(texto.trim().split(/\s+/));

const FUNCTION_WORDS: Record<ReplyLanguage, ReadonlySet<string>> = {
  es: palabras(`
    el la los las un una unos unas de del al y o que en con por para sin sobre desde hasta entre
    es son era fue ser estar está están estoy estás estamos hay ha he han hemos hecho hace hago hacer
    tengo tiene tienes tienen tenemos puedo puede puedes pueden podemos podría quiero quiere quieres
    quisiera necesito necesita necesitamos sale salen aparece aparecen llega llegan funciona funcionan
    veo ver verlo cambiar crear añadir poner borrar quitar descargar mandar enviar
    no sí yo tú usted ustedes mi mis tu su sus me te se nos le lo les este esta esto estos estas ese
    esa eso esos esas pero porque pues entonces como cómo qué cuál cual cuáles quién cuando cuándo
    donde dónde cuánto cuánta cuántos cuántas muy más menos también tampoco ya todavía aún ahora hoy
    ayer mañana siempre nunca nada algo todo todos todas otro otra otros otras mismo misma cada aquí
    ahí allí así bien mal mejor ningún ninguna alguien hola gracias muchas buenos buenas buen días
    tardes noches vale perfecto claro perdón disculpa disculpe favor ayuda saludos semana hora
    vigilante vigilantes ronda rondas informe incidencia incidencias ubicación móvil
  `),
  en: palabras(`
    the an and or of to in on at for with from by about into than then as
    is are was were be been being am have has had having do does did don't doesn't didn't isn't aren't
    wasn't won't can can't cannot will would should could may might must i i'm i've i'll you your
    you're he she it it's its we they them my our their him her his this that that's these those
    what what's which who when where how why not no yes just but so if there there's here up out
    all any some every each other another more much many very really still already again also only
    now today yesterday tomorrow new same after before because while get got go going want wanted
    know see show shows find found make made use used work works working try tried let let's like
    one two time day week month nothing something anything hi hello hey thanks thank please sorry
    good morning way need help
    guard guards patroller patrollers computer phone website report english spanish french comes
  `),
  fr: palabras(`
    le la les un une des du de au aux et ou que qui en dans avec pour par sur sous sans chez
    est sont suis êtes sommes avons avez ont ai as était été être avoir fait faire peux peut veux
    voudrais pouvez voulez dois doit faut voir vois trouve trouver ajouter créer supprimer changer
    marche fonctionne affiche arrive je tu il elle nous vous ils elles moi toi lui leur leurs mon ma
    mes ton ta votre vos notre nos ce cette ces cela ça mais pas ne oui non très aussi encore déjà
    toujours jamais rien tout tous toute toutes autre même chaque maintenant aujourd'hui hier demain
    parce car donc alors mieux trop peu comment combien quoi quel quelle quels quelles pourquoi
    quand où bonjour bonsoir salut merci beaucoup plaît svp stp désolé c'est j'ai mois semaine
    jour heure ici voilà agent agents ronde rondes rapport
  `),
};

/**
 * Elisión francesa (`l'`, `d'`, `n'`, `qu'`…): no existe en inglés ni en español,
 * así que delata el francés por sí sola, y lo que va detrás se puntúa como palabra.
 */
const ELISION_FR = /^(?:qu|[cdjlmnst])'(.+)$/;
// Caracteres que delatan el idioma (una sola vez por texto, no por aparición).
const CHAR_SIGNALS: Record<Exclude<ReplyLanguage, 'en'>, RegExp> = {
  es: /[ñ¿¡áíóú]/,
  fr: /[çàèêœâîôûùëï]/,
};
const CHAR_SIGNAL_WEIGHT = 2;
// Saludos que solo existen en un idioma: bastan solos para decidir («Hi» → inglés). Sin esto, un
// «Hi» no llegaba al mínimo y ganaba el idioma guardado del contacto.
const GREETINGS: Record<ReplyLanguage, ReadonlySet<string>> = {
  es: new Set(['hola', 'buenas']),
  en: new Set(['hi', 'hello', 'hey']),
  fr: new Set(['bonjour', 'bonsoir', 'salut']),
};
/** Puntos mínimos para decidir: con menos, el texto no dice nada fiable («ok», «Gracias»). */
const MIN_SCORE = 2;

/**
 * Quita lo que el SISTEMA escribe en español dentro de un mensaje del cliente
 * (marcas de adjunto y la descripción de una imagen), que si no arrastraría la
 * detección al español. La transcripción de un audio sí son palabras del
 * cliente: se queda, sin su etiqueta.
 */
function customerWords(text: string): string {
  return (
    text
      .replace(/Contenido de la imagen:[\s\S]*?(?:<<\/adjunto_del_cliente>>|$)/g, ' ')
      .replace(/Transcripción del audio:/g, ' ')
      .replace(/<<\/?adjunto_del_cliente>>/g, ' ')
      .replace(/\[El usuario ha (?:enviado|compartido)[^\]]*\]/g, ' ')
      // El canal añade la opción pulsada en español («[opción: opt-2]»): su «ó» votaba español.
      .replace(/\[(?:opción|opcion|option):[^\]]*\]/gi, ' ')
  );
}

/**
 * Idioma de un texto del cliente, o `null` si es demasiado corto o no hay un
 * ganador claro («Hi», «ok», «👍», un número, «de la»).
 *
 * Heurística por palabras frecuentes (~150 por idioma) + caracteres propios, sin
 * dependencias. Techo: solo es/en/fr; frases de 1 palabra o de puro vocabulario
 * técnico no deciden; textos mezclados deciden por mayoría simple; otros idiomas
 * romances (pt, it, ca) pueden leerse como es/fr. Si hace falta más, un detector
 * de n-gramas (franc/cld3) o preguntar a un modelo.
 */
export function detectLanguage(text: string): ReplyLanguage | null {
  const clean = customerWords(text).toLowerCase().replace(/[’`]/g, "'");
  const scores: Record<ReplyLanguage, number> = { es: 0, en: 0, fr: 0 };
  for (const token of clean.match(/\p{L}+(?:'\p{L}+)*/gu) ?? []) {
    const elided = ELISION_FR.exec(token);
    if (elided && !FUNCTION_WORDS.fr.has(token)) scores.fr += 1;
    const word = elided && !FUNCTION_WORDS.fr.has(token) ? elided[1] : token;
    for (const lang of SUPPORTED) {
      if (GREETINGS[lang].has(word)) scores[lang] += MIN_SCORE;
      else if (FUNCTION_WORDS[lang].has(word)) scores[lang] += 1;
    }
  }
  if (CHAR_SIGNALS.es.test(clean)) scores.es += CHAR_SIGNAL_WEIGHT;
  if (CHAR_SIGNALS.fr.test(clean)) scores.fr += CHAR_SIGNAL_WEIGHT;

  const [first, second] = [...SUPPORTED].sort((a, b) => scores[b] - scores[a]);
  if (scores[first] < MIN_SCORE || scores[first] === scores[second]) return null;
  return first;
}

// Un Map y no un objeto: «constructor» o «toString» no son nombres de idioma.
const LANGUAGE_NAMES: ReadonlyMap<string, ReplyLanguage> = new Map([
  ['english', 'en'],
  ['inglés', 'en'],
  ['ingles', 'en'],
  ['anglais', 'en'],
  ['spanish', 'es'],
  ['español', 'es'],
  ['espanol', 'es'],
  ['castellano', 'es'],
  ['espagnol', 'es'],
  ['french', 'fr'],
  ['francés', 'fr'],
  ['frances', 'fr'],
  ['français', 'fr'],
  ['francais', 'fr'],
]);

// Lo que acompaña al nombre del idioma en una petición («Guide me in English»,
// «en español por favor», «parlez en français svp»). Cualquier otra palabra
// convierte el mensaje en una frase que solo MENCIONA un idioma («Still comes up in
// Spanish», «My app is in Spanish»), y eso no es pedir que el bot cambie.
const REQUEST_FILLER = palabras(`
  please pls plz in to me us you can could would guide speak talk reply answer respond write
  continue switch change the language now let's lets do it yes ok okay thanks thank
  en por favor porfa al el idioma habla háblame hablame hablar hablemos contesta contéstame
  contestame responde respóndeme respondeme escribe escríbeme escribeme sigue seguimos continúa
  continua puedes podemos cambia cambiar mejor guíame guiame sí si
  s'il vous plaît plait svp stp parle parlez parler réponds répondez écris écrivez continuez
  le la langue merci oui
`);
const MAX_REQUEST_WORDS = 8;

/**
 * El idioma que el cliente PIDE explícitamente («English», «English please», «in
 * English», «Guide me in English», «en español», «castellano», «Spanish please»,
 * «en français», «in French», «en inglés»), o `null` si el mensaje no es esa
 * petición. Manda sobre `detectLanguage`: «English» no lleva palabras funcionales
 * y «en inglés» se leería como español.
 *
 * Solo cuenta si el mensaje es la petición y nada más (un idioma y palabras de
 * relleno, hasta 8 palabras): «Still comes up in Spanish» o «The app is in
 * Spanish» hablan de otra cosa. Techo: no entiende peticiones con más contexto
 * («I don't speak Spanish, can we continue in English?»).
 */
export function explicitLanguageRequest(text: string): ReplyLanguage | null {
  const words =
    customerWords(text)
      .toLowerCase()
      .replace(/[’`]/g, "'")
      .match(/\p{L}+(?:'\p{L}+)*/gu) ?? [];
  if (words.length === 0 || words.length > MAX_REQUEST_WORDS) return null;
  const named = new Set<ReplyLanguage>();
  for (const word of words) {
    const language = LANGUAGE_NAMES.get(word);
    if (language) named.add(language);
    else if (!REQUEST_FILLER.has(word)) return null;
  }
  return named.size === 1 ? [...named][0] : null;
}

/**
 * Idioma en que debe ir la respuesta del bot: el que pide el último mensaje del
 * cliente («en inglés», que si no se leería como español); si no pide ninguno, el
 * idioma en que está escrito; si ese no decide, el de sus últimos 3 mensajes juntos; si tampoco, el idioma
 * (base) guardado del contacto; y, en último caso, español.
 */
export function resolveReplyLanguage(
  customerMessages: readonly string[],
  contactLanguage: string | null
): ReplyLanguage {
  const last = customerMessages.at(-1);
  const fromLast =
    last === undefined ? null : (explicitLanguageRequest(last) ?? detectLanguage(last));
  if (fromLast) return fromLast;
  const fromRecent = detectLanguage(customerMessages.slice(-3).join('\n'));
  if (fromRecent) return fromRecent;
  const contact = contactLanguage ? baseLanguage(contactLanguage) : null;
  return SUPPORTED.find((l) => l === contact) ?? 'es';
}

/**
 * Idioma de los textos FIJOS del bot (los que no escribe el modelo: confirmación
 * de una acción, errores del backend…). Hay versión en los tres idiomas de
 * respuesta, así que es el mismo idioma en que contesta el modelo.
 */
export type FixedTextLanguage = ReplyLanguage;

export function fixedTextLanguage(language: ReplyLanguage): FixedTextLanguage {
  return language;
}

/**
 * El texto del idioma pedido. Con un `Record` el compilador exige los tres: un
 * idioma nuevo no cae en silencio al de otro (lo que pasaba con `idioma === 'en' ? … : …`).
 */
export function segunIdioma<T>(idioma: FixedTextLanguage, textos: Record<FixedTextLanguage, T>): T {
  return textos[idioma];
}
