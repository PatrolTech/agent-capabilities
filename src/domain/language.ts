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
    precio precios
    vigilante vigilantes ronda rondas informe incidencia incidencias ubicación móvil
  `),
  en: palabras(`
    the an and or of to in on at for with from by about into than then as
    is are was were be been being am have had having do does did don't doesn't didn't isn't aren't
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
    ton ta votre vos notre nos ce cette ces cela ça mais pas ne oui non très aussi encore déjà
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

/**
 * El texto como se compara: NFC (una «é» tecleada como «e» + acento combinado es
 * la misma «é»), en minúsculas y con el apóstrofo tipográfico como «'».
 */
const normaliza = (text: string): string =>
  text.normalize('NFC').toLowerCase().replace(/[’`]/g, "'");

/** Las palabras del texto normalizado («don't», «l'agent» son una sola). */
const tokens = (text: string): string[] => normaliza(text).match(/\p{L}+(?:'\p{L}+)*/gu) ?? [];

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
  const clean = normaliza(customerWords(text));
  const scores: Record<ReplyLanguage, number> = { es: 0, en: 0, fr: 0 };
  for (const token of tokens(clean)) {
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
 * Solos no son petición: sin tilde también son nombres y apellidos («Frances»,
 * «Ingles», «Castellano»). Con tilde o en otro idioma sí («Francés», «English»).
 */
const NOMBRE_PROPIO_SUELTO: ReadonlySet<string> = new Set(['frances', 'ingles', 'castellano']);
/** Más largo que esto ya no es una petición de idioma, es otra conversación. */
const MAX_CONTEXT_WORDS = 40;

/** El idioma si `words` es SOLO la petición (un idioma y relleno); si no, `null`. */
function pureRequest(words: readonly string[]): ReplyLanguage | null {
  if (words.length === 0 || words.length > MAX_REQUEST_WORDS) return null;
  if (words.length === 1 && NOMBRE_PROPIO_SUELTO.has(words[0])) return null;
  const named = new Set<ReplyLanguage>();
  for (const word of words) {
    const language = LANGUAGE_NAMES.get(word);
    if (language) named.add(language);
    else if (!REQUEST_FILLER.has(word)) return null;
  }
  return named.size === 1 ? [...named][0] : null;
}

/** Alternancia regex de palabras exactas (sin raíces abiertas: «habl…» cazaba «el vigilante habla»). */
const formas = (lista: string): string => lista.trim().split(/\s+/).join('|');

const NOMBRE = `(${[...LANGUAGE_NAMES.keys()].join('|')})`;
const L = String.raw`(?<![\p{L}'])`;
const R = String.raw`(?![\p{L}'])`;
/** Hasta `max` palabras de este conjunto entre el verbo y «in/en <idioma>» («write to me in»). */
const hueco = (relleno: string, max = 4): string =>
  String.raw`(?:\s+(?:${formas(relleno)})){0,${max}}`;
/** `\s+(?:in|to)\s+<idioma>` o `\s+en\s+<idioma>`: el idioma de destino, capturado. */
const destino = (preposiciones: string): string =>
  String.raw`\s+(?:${preposiciones})\s+${NOMBRE}${R}`;

// Un verbo de RESPONDER o de SEGUIR LA CONVERSACIÓN y, tras unas pocas palabras de
// relleno, «in/en <idioma>»: el idioma de destino es ese. Los verbos de la interfaz
// («shows», «sent», «sale», «aparece») no están: «You sent me the CSV in Spanish» o
// «sigue saliendo en inglés» son quejas sobre la app o un fichero, no la conversación.
const ALTERNATIVA = new RegExp(
  String.raw`^\s*(?:or|o|ou|and|y|et)\s+(?:(?:in|en)\s+)?${NOMBRE}${R}`,
  'u'
);

interface PeticionConVerbo {
  re: RegExp;
  /**
   * El verbo pide el idioma solo si lo dice el cliente al bot: «Can you speak English?»,
   * «Please speak English», pero no «The guards speak Spanish».
   */
  sujetoDelCliente?: boolean;
  /**
   * El idioma tiene que cerrar su cláusula (solo cortesía detrás): «I'd prefer English, thanks»
   * sí, pero «We prefer Spanish speaking guards» o «prefiero el inglés para la app» describen otra
   * cosa con el idioma y no piden nada.
   */
  cierraClausula?: boolean;
}

/** Lo que puede ir tras el idioma de una preferencia sin que deje de ser petición. */
const COLA_PREFERENCIA: ReadonlySet<string> = new Set([
  ...REQUEST_FILLER,
  ...palabras('if possible instead rather gracias es posible plutôt possible'),
]);

/** El resto de la cláusula tras `fin` es solo cortesía («please», «si es posible», «svp»). */
function cierraSuClausula(normal: string, fin: number): boolean {
  const cola = normal.slice(fin).split(/[,;.!?¿¡]/)[0];
  return tokens(cola).every((w) => COLA_PREFERENCIA.has(w));
}

const PETICION_CON_VERBO: readonly PeticionConVerbo[] = [
  {
    re: new RegExp(
      String.raw`${L}(?:continue|carry on|go on|switch|change|answer|reply|respond|write|speak|talk|chat|guide me|help me)${R}` +
        hueco('to me us with please from now on all the rest only just back it conversation chat') +
        destino('in|to'),
      'gu'
    ),
  },
  // «Can you speak English?» dentro de una frase.
  {
    re: new RegExp(String.raw`${L}(?:speak|talk)\s+${NOMBRE}${R}`, 'gu'),
    sujetoDelCliente: true,
  },
  // Imperativo (con -me/-nos), infinitivo y «-emos»: «el vigilante habla en inglés» o
  // «mi cliente respondió en inglés» no piden nada.
  {
    re: new RegExp(
      String.raw`${L}(?:${formas(`
        escribir escribirme escribirnos escríbeme escribeme escríbenos escribenos escríbame escribame
        responder responderme respondernos respóndeme respondeme respóndenos respondenos respóndame
        respondame contestar contestarme contestarnos contéstame contestame contéstanos contestanos
        contésteme contesteme hablar hablarme hablarnos háblame hablame háblanos hablanos hábleme
        hableme hablemos seguir sigamos seguimos continuar continuemos cambia cambiemos pasa pasemos
      `)})${R}` +
        hueco('me nos conmigo por favor mejor a partir de ahora todo siempre el resto solo') +
        destino('en'),
      'gu'
    ),
  },
  {
    re: new RegExp(
      String.raw`${L}(?:${formas(`
        répondre repondre répondez repondez réponds-moi reponds-moi répondez-moi repondez-moi
        répondez-nous repondez-nous écrire ecrire écrivez ecrivez écris-moi ecris-moi écrivez-moi
        ecrivez-moi écrivez-nous ecrivez-nous parler parlez parlons parle-moi parlez-moi parlez-nous
        continuer continuez continuons passons passez
      `)})${R}` +
        hueco("me nous moi s'il vous plaît plait svp stp à partir de maintenant plutôt") +
        destino('en'),
      'gu'
    ),
  },
  // Una preferencia del cliente: el sujeto es él («I'd prefer French», «prefiero que me escribas
  // en inglés», «je préfère en anglais»), no un tercero («My boss prefers English», «mi jefe
  // prefiere inglés», «il préfère l'anglais»). «Que no me escribas» no casa: «no» no es relleno.
  {
    re: new RegExp(
      String.raw`${L}(?:i|we)(?:'d|\s+would)?(?:\s+really)?\s+prefer${R}` +
        hueco('it to be we you if could would speak talk write answer reply chat continue in the') +
        String.raw`\s+${NOMBRE}${R}`,
      'gu'
    ),
    cierraClausula: true,
  },
  {
    re: new RegExp(
      String.raw`${L}(?:prefiero|preferiría|preferiria)${R}` +
        hueco(`
          que me nos lo escribas escribieras hables hablaras contestes contestaras respondas
          respondieras sigamos siguiéramos sigas mejor en el por favor
        `) +
        String.raw`\s+${NOMBRE}${R}`,
      'gu'
    ),
    cierraClausula: true,
  },
  {
    re: new RegExp(
      String.raw`${L}je\s+(?:préfère|prefere|préférerais|prefererais)${R}` +
        hueco(
          'que vous tu me nous parliez répondiez repondiez écriviez ecriviez parles en le plutôt',
          5
        ) +
        String.raw`\s+(?:l')?${NOMBRE}${R}`,
      'gu'
    ),
    cierraClausula: true,
  },
];

/** Palabras que niegan lo que sigue: «Please don't answer in English», «ne me répondez pas en…». */
const NEGADORES: ReadonlySet<string> = palabras(`
  don't dont doesn't doesnt didn't didnt won't wont can't cant cannot never no not
  ne pas jamais sin nunca
`);
/** Cuántas palabras antes del verbo se miran (negación, sujeto). */
const VENTANA_ANTES = 4;
/** Auxiliares de una pregunta en inglés: el sujeto es la palabra que sigue. */
const AUXILIARES: ReadonlySet<string> = palabras('do does did can could will would');
/** Sujetos de una petición al bot («can you…», «can we…»). */
const SUJETO_CLIENTE: ReadonlySet<string> = palabras('you u we i');
/** Lo que puede ir justo antes de «speak <idioma>» cuando lo pide el cliente. */
const ANTES_DE_SPEAK: ReadonlySet<string> = palabras(
  "you u we please pls plz just only now so then and let's lets"
);

/** Hasta 4 palabras antes de `index`, sin salir de su cláusula. */
function palabrasAntes(normal: string, index: number): string[] {
  const antes = normal.slice(0, index);
  const clausula = antes.slice(Math.max(...[...',;.!?¿¡'].map((c) => antes.lastIndexOf(c))) + 1);
  return tokens(clausula).slice(-VENTANA_ANTES);
}

const negado = (antes: readonly string[]): boolean =>
  antes.some((w) => NEGADORES.has(w) || w.startsWith("n'"));

/** «Does the app speak Spanish?», «do the guards speak Spanish»: pregunta sobre otro. */
function sobreOtro(antes: readonly string[], sujetoDelCliente: boolean): boolean {
  const aux = antes.findLastIndex((w) => AUXILIARES.has(w));
  if (aux >= 0 && aux + 1 < antes.length && !SUJETO_CLIENTE.has(antes[aux + 1])) return true;
  if (!sujetoDelCliente) return false;
  const previa = antes.at(-1);
  return previa !== undefined && !ANTES_DE_SPEAK.has(previa);
}

/**
 * El idioma que el cliente PIDE explícitamente, o `null` si el mensaje no lo pide.
 * Manda sobre `detectLanguage`: «English» no lleva palabras funcionales y «en
 * inglés» se leería como español. Cuenta:
 * - el mensaje que es solo la petición (un idioma y relleno, hasta 8 palabras):
 *   «English», «English please», «Guide me in English», «en español», «en castellano»
 *   (un nombre suelto sin tilde que también es nombre propio, como «Frances», no);
 * - un verbo de responder o seguir la conversación + «in/en <idioma>»: «I don't speak
 *   Spanish, can we continue in English?», «please switch to English», «¿puedes
 *   escribirme en español?», «pouvez-vous répondre en français ?»;
 * - una cláusula que es solo «in/en <idioma>» con relleno: «je ne parle pas
 *   espagnol, en français svp».
 * Siempre que todo apunte a UN solo idioma y el verbo no vaya negado en su cláusula
 * («Please don't answer in English», «No hablemos en inglés») ni hable de otro
 * («Does the app speak Spanish?», «El vigilante habla en inglés»). Las quejas sobre la interfaz o un
 * fichero («The app is in Spanish», «You sent me the CSV in Spanish can I have it in
 * English», «Still comes up in. Spanish») no cuentan. También cuenta la preferencia del
 * propio cliente: «I'd prefer French», «Prefiero que me escribas en inglés», «Je préfère en
 * anglais». Techo: verbos y patrones fijos; una petición redactada de otra forma no se ve.
 */
export function explicitLanguageRequest(text: string): ReplyLanguage | null {
  const clean = customerWords(text);
  const words = tokens(clean);
  const pura = pureRequest(words);
  if (pura) return pura;
  if (words.length === 0 || words.length > MAX_CONTEXT_WORDS) return null;

  const pedidos = new Set<ReplyLanguage>();
  const normal = normaliza(clean).replace(/\s+/g, ' ');
  for (const { re, sujetoDelCliente = false, cierraClausula = false } of PETICION_CON_VERBO) {
    for (const m of normal.matchAll(re)) {
      const antes = palabrasAntes(normal, m.index);
      if (negado(antes) || sobreOtro(antes, sujetoDelCliente)) continue;
      if (cierraClausula && !cierraSuClausula(normal, m.index + m[0].length)) continue;
      const language = LANGUAGE_NAMES.get(m[1]);
      if (language) pedidos.add(language);
      // «reply in English or in French»: el segundo idioma también es destino → no decide.
      const otro = ALTERNATIVA.exec(normal.slice(m.index + m[0].length));
      const alternativa = otro ? LANGUAGE_NAMES.get(otro[1]) : undefined;
      if (alternativa) pedidos.add(alternativa);
    }
  }
  for (const clausula of normal.split(/[,;.!?¿¡]/)) {
    const w = tokens(clausula);
    if (w.includes('in') || w.includes('en')) {
      const language = pureRequest(w);
      if (language) pedidos.add(language);
    }
  }
  return pedidos.size === 1 ? [...pedidos][0] : null;
}

/**
 * Idioma en que debe ir la respuesta del bot. De sus últimos 3 mensajes, del más
 * reciente al más antiguo, el primero que decide: por el idioma que PIDE («en
 * inglés», que si no se leería como español) o, si no pide ninguno, por el idioma
 * en que está escrito. Así la petición persiste: «English» y luego «ok» sigue en
 * inglés. Si ninguno decide solo, el de esos 3 juntos; si tampoco, el idioma
 * (base) guardado del contacto; y, en último caso, español.
 */
export function resolveReplyLanguage(
  customerMessages: readonly string[],
  contactLanguage: string | null
): ReplyLanguage {
  const recent = customerMessages.slice(-3);
  for (const message of recent.toReversed()) {
    const language = explicitLanguageRequest(message) ?? detectLanguage(message);
    if (language) return language;
  }
  const fromRecent = detectLanguage(recent.join('\n'));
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

/**
 * El texto del idioma pedido. Con un `Record` el compilador exige los tres: un
 * idioma nuevo no cae en silencio al de otro (lo que pasaba con `idioma === 'en' ? … : …`).
 */
export function segunIdioma<T>(idioma: FixedTextLanguage, textos: Record<FixedTextLanguage, T>): T {
  return textos[idioma];
}
