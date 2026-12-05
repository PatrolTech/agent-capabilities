import { describe, it, expect } from 'vitest';
import {
  baseLanguage,
  detectLanguage,
  explicitLanguageRequest,
  resolveReplyLanguage,
} from './language.js';

describe('baseLanguage', () => {
  it('reduce un locale de Meta a su idioma base', () => {
    expect(baseLanguage('es_MX')).toBe('es');
    expect(baseLanguage('en_US')).toBe('en');
    expect(baseLanguage('pt-BR')).toBe('pt');
  });

  it('deja intacto un idioma que ya es base', () => {
    expect(baseLanguage('es')).toBe('es');
    expect(baseLanguage('fr')).toBe('fr');
  });

  it('normaliza a minúsculas', () => {
    expect(baseLanguage('ES_mx')).toBe('es');
  });
});

describe('detectLanguage', () => {
  it('detecta inglés en frases cortas sin saludo', () => {
    for (const text of [
      'Sorry for the late answer',
      'I was only testing it',
      'Thanks for checking by the way',
      'The app is working now',
    ]) {
      expect(detectLanguage(text), text).toBe('en');
    }
  });

  it('«mes» y «has» no votan francés ni inglés', () => {
    expect(detectLanguage('precio por mes')).toBe('es');
  });

  it('detecta español', () => {
    expect(detectLanguage('Hola, no me funciona la app')).toBe('es');
    expect(detectLanguage('¿Cuánto cuesta?')).toBe('es');
    expect(detectLanguage('Buenos días, tengo un problema con los vigilantes')).toBe('es');
  });

  it('detecta francés', () => {
    expect(detectLanguage("Bonjour, j'ai un problème avec l'application")).toBe('fr');
    expect(detectLanguage('Merci beaucoup')).toBe('fr');
    expect(detectLanguage('Ça ne marche pas')).toBe('fr');
  });

  it('devuelve null si el texto es demasiado corto o no dice nada del idioma', () => {
    for (const text of ['ok', '👍', '12345', '', '   ', 'Gracias', 'QR']) {
      expect(detectLanguage(text), text).toBeNull();
    }
  });

  // Sin esto, «Hi» no decidía y ganaba el idioma guardado del contacto.
  it('un saludo inequívoco basta para decidir el idioma', () => {
    expect(detectLanguage('Hi')).toBe('en');
    expect(detectLanguage('Hello!')).toBe('en');
    expect(detectLanguage('Hola')).toBe('es');
    expect(detectLanguage('Bonjour')).toBe('fr');
    expect(detectLanguage('salut')).toBe('fr');
  });

  it('devuelve null si no hay un ganador claro', () => {
    // "de" y "la" son a la vez español y francés
    expect(detectLanguage('de la')).toBeNull();
  });

  it('no se deja arrastrar por las marcas de adjunto ni por la lectura de imágenes, que el sistema escribe en español', () => {
    expect(detectLanguage('[El usuario ha enviado una imagen]')).toBeNull();
    expect(
      detectLanguage(
        'Look at this\n<<adjunto_del_cliente>>\nContenido de la imagen: una pantalla con un mensaje de error en el panel\n<</adjunto_del_cliente>>'
      )
    ).toBe('en');
    // la transcripción de un audio SÍ son palabras del cliente
    expect(
      detectLanguage(
        '<<adjunto_del_cliente>>\nTranscripción del audio: «Hello, I cannot see the rounds in the app»\n<</adjunto_del_cliente>>'
      )
    ).toBe('en');
  });
});

// Mensajes reales de un cliente inglés por WhatsApp (nombres de sitios cambiados). Con la
// lista corta de palabras, «Dashboard on computer» o «Still comes up in. Spanish» no
// decidían, y «[opción: opt-2]» (lo añade el canal) votaba español por su «ó».
const CLIENTE_INGLES = [
  'What is the price per month',
  'Yes',
  'Can I create sets of QR codes for multiple locations? And how do I assign sets to patrollers',
  'Can you add the 5 checkpoints to one location named Northgate',
  'Do I have to pay before the trial ends or everything saved will be deleted?',
  'I will give it a try to see how practical it is and then come back to you l',
  'I have an app as a director but the assigned patrollers will only be able to use it on web?',
  'I have this on my iPhone',
  'Anyone can select any guard name ?',
  'Without their own log in',
  'Yes please',
  'How do I extract a report',
  'North Gate today',
  'How to change location in the new route',
  'I want to create a different route for a different site Oakfield p',
  'Route name Oakfield P and the checkpoints order you mentioned for 16:30-06:30 every 120 minutes',
  'Mon-Friday 16:30-06:30 and Saturday 06:30 all the way to Monday 06:30',
  'Create if outside of Northgate',
  'Real site Oakfield P [opción: opt-2]',
  'Check if I’ve done it',
  'Oakfield T&W/P [opción: opt-1]',
  'Confirmar',
  'How many check ins do I have in total now',
  'How much do you charge per month per extra checkpoint and extra route',
  'And how much extra location',
  'Why 1 dollar per check point per month or 10 dollar per year',
  'I can’t download the QR codes in the app',
  'How many check points do I have now',
  'Where to find photos that guards take',
  'English',
  'Hi I don’t get any notification when guard scans',
  'How do guards report an incident with pictures',
  'English please',
  'I can’t find quick actions',
  'Dashboard on computer',
  'My apps- incidents is in Spanish I would like to be English',
  'Log it as request',
  'Some words in the app are in Spanish',
  'Dashboard',
  'They are inactive because I turned them off as it’s not English',
  'I will send you a screenshot, it says how many we codes a guard scanned, how can I see which ones they scanned',
  'I filtered and I got nothing',
  'Still nothing',
  'You sent me Csv in Spanish can I have it in English',
  'The website doesn’t allow proper use because of the bar at the bottom that doesn’t go away',
  'Can a patroller use the app on iPhone too?',
  'Is it new?',
  'The guard submitted an incident with photos but the photos didn’t upload',
  'It was in the app uploaded from gallery',
  'I took a picture with camera for incidents and still didn’t upload',
  'I can’t do it on iPhone browser because of the bar at the bottom I sent you earlier',
  'The category shows in Spanish to me on the QR code and I would like it in English',
  'Where does an archived checkpoint go and how do I bring it back',
  'Guide me in English',
  'I still have this page untranslated',
  'Still comes up in. Spanish',
  'How to add another location',
  '[El usuario ha enviado una imagen]\n<<adjunto_del_cliente>>\nContenido de la imagen: una pantalla del panel con una tabla de escaneos y un filtro por vigilante sin resultados.\n<</adjunto_del_cliente>>',
  'This one\n<<adjunto_del_cliente>>\nContenido de la imagen: la pantalla de incidencias de la app, con las categorías en español.\n<</adjunto_del_cliente>>',
];

const CLIENTE_ESPANOL = [
  'No me llegan las notificaciones cuando escanean',
  '¿Cómo descargo el informe de ayer?',
  'Quiero añadir otro vigilante',
  'El vigilante no puede escanear el QR',
  'Dónde veo las fotos de las incidencias',
  'Necesito cambiar la ruta de la noche',
  'No funciona la app en el móvil',
  'Hola, buenos días',
  'Ya lo he hecho',
  'Cuánto cuesta al mes',
  'Sale en inglés y lo quiero en español',
  'Vale, perfecto, muchas gracias',
  'Pon la ronda cada dos horas',
];

const CLIENTE_FRANCES = [
  "Bonjour, je n'arrive pas à scanner le QR",
  'Comment je télécharge le rapport ?',
  "Les photos ne s'affichent pas",
  'Je veux ajouter un agent',
  'Merci beaucoup',
  "Où sont les rondes d'hier soir",
  "Oui, c'est bon",
  "Ça ne marche pas sur l'iPhone",
  'Combien ça coûte par mois',
  "L'agent n'a pas reçu la notification",
  'Il faut changer la ronde de nuit',
];

describe('detectLanguage con mensajes reales de soporte', () => {
  it('ningún mensaje del cliente inglés se lee como español ni francés', () => {
    for (const text of CLIENTE_INGLES) {
      expect([null, 'en'], text).toContain(detectLanguage(text));
    }
  });

  it('decide inglés en los mensajes cortos que antes no decidían', () => {
    for (const text of [
      'Dashboard on computer',
      'Still comes up in. Spanish',
      'It was in the app uploaded from gallery',
      'Log it as request',
      'Is it new?',
    ]) {
      expect(detectLanguage(text), text).toBe('en');
    }
  });

  it('detecta español en mensajes de soporte', () => {
    for (const text of CLIENTE_ESPANOL) expect(detectLanguage(text), text).toBe('es');
  });

  it('detecta francés en mensajes de soporte', () => {
    for (const text of CLIENTE_FRANCES) expect(detectLanguage(text), text).toBe('fr');
  });

  it('la opción pulsada que añade el canal («[opción: …]») no cuenta', () => {
    expect(detectLanguage('Real site Oakfield P [opción: opt-2]')).toBeNull();
    expect(detectLanguage('Yes, that one [option: opt-1]')).toBe('en');
  });
});

describe('explicitLanguageRequest', () => {
  it('reconoce la petición de un idioma', () => {
    const casos: [string, string][] = [
      ['English', 'en'],
      ['English please', 'en'],
      ['english.', 'en'],
      ['in English', 'en'],
      ['Guide me in English', 'en'],
      ['Can you speak English?', 'en'],
      ['en inglés', 'en'],
      ['En ingles por favor', 'en'],
      ['en anglais svp', 'en'],
      ['en español', 'es'],
      ['en castellano', 'es'],
      ['Francés', 'fr'],
      ['Français', 'fr'],
      ['French', 'fr'],
      ['Inglés', 'en'],
      ['Spanish please', 'es'],
      ['háblame en español', 'es'],
      ['en français', 'fr'],
      ["En français s'il vous plaît", 'fr'],
      ['in French', 'fr'],
    ];
    for (const [text, idioma] of casos) expect(explicitLanguageRequest(text), text).toBe(idioma);
  });

  it('reconoce la petición con contexto si apunta a un solo idioma de destino', () => {
    const casos: [string, string][] = [
      ["I don't speak Spanish, can we continue in English?", 'en'],
      ['Can you answer in English please', 'en'],
      ['could you write to me in English', 'en'],
      ['please switch to English', 'en'],
      ['Sorry, can you speak English? I am from London', 'en'],
      ['¿puedes escribirme en español?', 'es'],
      ['hablemos en español', 'es'],
      ['No entiendo, contéstame en español por favor', 'es'],
      ['pouvez-vous répondre en français ?', 'fr'],
      ['je ne parle pas espagnol, en français svp', 'fr'],
    ];
    for (const [text, idioma] of casos) expect(explicitLanguageRequest(text), text).toBe(idioma);
  });

  it('las quejas sobre la app o un fichero no son petición, ni dos idiomas a la vez', () => {
    for (const text of [
      'The category shows in Spanish to me on the QR code and I would like it in English',
      'The app keeps showing in Spanish',
      'sigue saliendo en inglés',
      "I don't speak Spanish",
      'Can you reply in English or in French?',
    ]) {
      expect(explicitLanguageRequest(text), text).toBeNull();
    }
  });

  it('una petición negada no es petición', () => {
    for (const text of [
      "Please don't answer in English",
      "Don't switch to English",
      "I don't want to speak English",
      'No me escribas en inglés',
      'No hablemos en inglés',
      'Ne me répondez pas en anglais',
    ]) {
      expect(explicitLanguageRequest(text), text).toBeNull();
    }
  });

  it('la negación de otra cláusula no anula la petición', () => {
    expect(explicitLanguageRequest('No, please answer in English')).toBe('en');
  });

  it('hablar de lo que habla otro no es petición', () => {
    for (const text of [
      'Does the app speak Spanish?',
      'do the guards speak Spanish',
      'The guards speak Spanish',
      'El vigilante habla en inglés',
      'mi cliente respondió en inglés',
      'il parle en anglais',
    ]) {
      expect(explicitLanguageRequest(text), text).toBeNull();
    }
  });

  it('reconoce la preferencia dicha por el cliente («prefiero…», «I prefer…», «je préfère…»)', () => {
    const casos: [string, string][] = [
      ['Prefiero que me escribas en inglés', 'en'],
      ['¿Puedes escribirme en inglés?', 'en'],
      ['prefiero el francés', 'fr'],
      ['Preferiría que me hables en español, por favor', 'es'],
      ["I'd prefer French", 'fr'],
      ['I would prefer English please', 'en'],
      ['I prefer to talk in Spanish', 'es'],
      ['we prefer English', 'en'],
      ['Je préfère en anglais', 'en'],
      ["je préfère l'espagnol", 'es'],
      ['Je préférerais que vous me répondiez en français', 'fr'],
    ];
    for (const [text, idioma] of casos) expect(explicitLanguageRequest(text), text).toBe(idioma);
  });

  it('no regresión: negadas, terceros y preferencias de otro no son petición', () => {
    for (const text of [
      'no me escribas en inglés',
      'Prefiero que no me escribas en inglés',
      'no prefiero inglés',
      'mi jefe habla inglés',
      'mi jefe prefiere inglés',
      'My boss prefers English',
      'He would prefer French',
      "I don't prefer English",
      'il préfère en anglais',
      'Je ne préfère pas en anglais',
      'Frances',
    ]) {
      expect(explicitLanguageRequest(text), text).toBeNull();
    }
  });

  it('una preferencia por algo descrito con un idioma no es petición (el idioma cierra la cláusula)', () => {
    for (const text of [
      'We prefer Spanish speaking guards for the night shift',
      'I prefer the Spanish version of the app, how do I change it?',
      'I would prefer English reports',
      'prefiero el inglés para la app',
      'Prefiero el francés que vino ayer',
      "Je préfère l'anglais pour les rapports",
    ]) {
      expect(explicitLanguageRequest(text), text).toBeNull();
    }
    // El idioma al final, con cortesía detrás o seguido de otra cláusula, sí lo es.
    const casos: [string, string][] = [
      ["I'd prefer English if possible", 'en'],
      ['I would prefer English, thanks', 'en'],
      ['I prefer English please.', 'en'],
      ['Prefiero el español, aunque el informe lo quiero así', 'es'],
      ['prefiero inglés por favor', 'en'],
      ['je préfère le français svp', 'fr'],
    ];
    for (const [text, idioma] of casos) expect(explicitLanguageRequest(text), text).toBe(idioma);
  });

  it('un nombre de idioma suelto sin tilde que también es nombre propio no es petición', () => {
    for (const text of ['Frances', 'Ingles', 'Castellano']) {
      expect(explicitLanguageRequest(text), text).toBeNull();
    }
  });

  it('el mismo texto con la tilde descompuesta (NFD) se lee igual', () => {
    expect(explicitLanguageRequest('en inglés'.normalize('NFD'))).toBe('en');
    expect(explicitLanguageRequest('Français'.normalize('NFD'))).toBe('fr');
  });

  it('no confunde con una petición la frase que solo menciona un idioma', () => {
    for (const text of [
      'Still comes up in. Spanish',
      'My apps- incidents is in Spanish I would like to be English',
      'Some words in the app are in Spanish',
      'You sent me Csv in Spanish can I have it in English',
      'Hello',
      'Gracias',
      '',
      'English or Spanish',
      'constructor',
      'toString please',
    ]) {
      expect(explicitLanguageRequest(text), text).toBeNull();
    }
  });
});

describe('resolveReplyLanguage', () => {
  it('el cliente escribe en inglés aunque su contacto figure en español → inglés', () => {
    expect(
      resolveReplyLanguage(
        [
          'Sorry for the late answer',
          'I was only testing it',
          'Thanks for checking by the way',
          'The app is working now',
        ],
        'es'
      )
    ).toBe('en');
  });

  it('manda el último mensaje del cliente si se puede decidir', () => {
    expect(
      resolveReplyLanguage(['Hola, tengo un problema con la app', 'Thanks for your help'], 'es')
    ).toBe('en');
  });

  it('manda el idioma que el cliente pide en su último mensaje', () => {
    expect(resolveReplyLanguage(['Hola, tengo un problema', 'en inglés'], 'es')).toBe('en');
    expect(resolveReplyLanguage(['Where are the photos?', 'en castellano'], 'en')).toBe('es');
  });

  it('la petición de idioma de un mensaje anterior sigue valiendo si los últimos no deciden', () => {
    expect(resolveReplyLanguage(['English', 'ok'], 'es')).toBe('en');
    expect(resolveReplyLanguage(['en inglés', 'ok', '👍'], 'es')).toBe('en');
    expect(resolveReplyLanguage(['Bonjour', 'English', 'ok'], 'es')).toBe('en');
    // Un mensaje posterior que decide manda sobre la petición anterior.
    expect(resolveReplyLanguage(['English', 'Hola, tengo un problema', 'ok'], 'en')).toBe('es');
  });

  it('si el último no decide, usa sus últimos 3 mensajes juntos', () => {
    expect(resolveReplyLanguage(['Hola, tengo un problema con la app', 'ok'], 'en')).toBe('es');
    expect(resolveReplyLanguage(['Hello there', 'I need', 'help'], null)).toBe('en');
  });

  it('si los mensajes no deciden, usa el idioma (base) del contacto', () => {
    expect(resolveReplyLanguage(['ok'], 'en')).toBe('en');
    expect(resolveReplyLanguage(['👍'], 'fr_FR')).toBe('fr');
  });

  it('sin nada que decida, o con un idioma de contacto no soportado, español', () => {
    expect(resolveReplyLanguage(['ok'], null)).toBe('es');
    expect(resolveReplyLanguage(['Hi'], 'fr')).toBe('en');
    expect(resolveReplyLanguage([], null)).toBe('es');
    expect(resolveReplyLanguage(['ok'], 'pt')).toBe('es');
  });
});

describe('explicitLanguageRequest con idiomas no soportados (pt, it)', () => {
  // ReplyLanguage solo admite es/en/fr: pedir portugués o italiano no decide nada, y
  // tampoco se lee como otra petición (el «in» de «in italiano» no es inglés).
  it('pedir portugués o italiano devuelve null', () => {
    for (const text of [
      'em português',
      'Em português, por favor',
      'Pode responder em português?',
      'Fale comigo em português',
      'in italiano',
      'In italiano per favore',
      'Puoi rispondere in italiano?',
      'Parla in italiano',
      'Can you reply in Portuguese?',
      'Please answer in Italian',
      'en portugués',
      'Háblame en italiano',
      'Répondez en italien',
      'en portugais svp',
    ]) {
      expect(explicitLanguageRequest(text), text).toBeNull();
    }
  });

  it('y no se cuela el otro idioma de la frase', () => {
    expect(explicitLanguageRequest('Não falo espanhol, em português por favor')).toBeNull();
    expect(explicitLanguageRequest('Non parlo inglese, in italiano per favore')).toBeNull();
    expect(explicitLanguageRequest('Reply in Portuguese or English')).toBeNull();
  });
});
