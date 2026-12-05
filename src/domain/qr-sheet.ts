import { PNG } from 'pngjs';
import { create } from 'qrcode';
import { QR_ERROR_CORRECTION, QR_QUIET_ZONE_MODULES } from './qr-options.js';

/**
 * Hoja imprimible con los QR de varios checkpoints, como «Descargar todo» del
 * panel: A4 vertical a 150 ppp, 3 columnas × 4 filas, y bajo cada QR el nombre
 * del checkpoint y su código. Un lote de checkpoints recién creados se manda en
 * una imagen por hoja en vez de una imagen por checkpoint.
 */

/** QR por hoja (3 × 4). */
export const QR_SHEET_CAPACITY = 12;
/** A4 (210 × 297 mm) a 150 ppp: se imprime a tamaño real sin pixelarse. */
export const QR_SHEET_WIDTH_PX = 1240;
export const QR_SHEET_HEIGHT_PX = 1754;

export interface QrSheetItem {
  /** Lo que va dentro del QR (el `PT-XXXXXXXXXX` del checkpoint o una URL). */
  code: string;
  /** Nombre del checkpoint, impreso bajo el QR. */
  name: string;
}

const COLUMNAS = 3;
const FILAS = 4;
const MARGEN = 60; // ~1 cm de margen de página
const CELDA_W = Math.floor((QR_SHEET_WIDTH_PX - 2 * MARGEN) / COLUMNAS);
const CELDA_H = Math.floor((QR_SHEET_HEIGHT_PX - 2 * MARGEN) / FILAS);
const RELLENO = 12; // dentro de cada celda
const ZONA_SILENCIO = QR_QUIET_ZONE_MODULES;
/**
 * Lado mínimo de un módulo: 3 px a 150 ppp son ~0,5 mm, lo menos que lee la cámara
 * de un móvil en papel. Con menos, el QR se imprime pero no se escanea.
 */
const MODULO_MIN_PX = 3;

const GLIFO_W = 5;
const GLIFO_H = 8; // 7 filas + 1 para los rasgos descendentes (g, j, p, q, y)
const ESCALA = 2; // 10 × 14 px por carácter: legible impreso a 150 ppp
const AVANCE = (GLIFO_W + 1) * ESCALA;
const ALTO_LINEA = (GLIFO_H + 2) * ESCALA;
const LINEAS_NOMBRE = 2;
const ALTO_TEXTO = (LINEAS_NOMBRE + 1) * ALTO_LINEA;
const CARACTERES_LINEA = Math.floor((CELDA_W - 2 * RELLENO) / AVANCE);

const NEGRO = 0;
const GRIS_CORTE = 200;

/**
 * Fuente de mapa de bits 5×7 (la clásica de las pantallas LCD) para ASCII
 * imprimible 0x20–0x7E: 5 columnas por carácter, bit 0 = fila de arriba; g, j, p,
 * q e y bajan a una octava fila para que no se confundan con mayúsculas.
 */
const ASCII_5X7 = (
  '0000000000 00005f0000 0007000700 147f147f14 242a7f2a12 2313086462 3649552250 0005030000 ' +
  '001c224100 0041221c00 14083e0814 08083e0808 0050300000 0808080808 0060600000 2010080402 ' +
  '3e5149453e 00427f4000 4261514946 2141454b31 1814127f10 2745454539 3c4a494930 0171090503 ' +
  '3649494936 064949291e 0036360000 0056360000 0814224100 1414141414 0041221408 0201510906 ' +
  '324979413e 7e1111117e 7f49494936 3e41414122 7f4141221c 7f49494941 7f09090901 3e4149497a ' +
  '7f0808087f 00417f4100 2040413f01 7f08142241 7f40404040 7f020c027f 7f0408107f 3e4141413e ' +
  '7f09090906 3e4151215e 7f09192946 4649494931 01017f0101 3f4040403f 1f2040201f 3f4038403f ' +
  '6314081463 0708700807 6151494543 007f414100 0204081020 0041417f00 0402010204 4040404040 ' +
  '0001020400 2054545478 7f48444438 3844444420 384444487f 3854545418 087e090102 18a4a4a47c ' +
  '7f08040478 00447d4000 4080847d00 7f10284400 00417f4000 7c04180478 7c08040478 3844444438 ' +
  'fc24242418 18242424fc 7c08040408 4854545420 043f444020 3c4040207c 1c2040201c 3c4030403c ' +
  '4428102844 1ca0a0a07c 4464544c44 0008364100 00007f0000 0041360800 0804081008'
).split(' ');

const columnas = (hex: string): number[] => [...Buffer.from(hex, 'hex')];
const unir = (a: readonly number[], b: readonly number[]): number[] => a.map((c, i) => c | b[i]);

/**
 * Las letras con acento (es, fr, pt…). Las minúsculas tienen libres las filas 0–1 y
 * el acento va ahí; las mayúsculas con acento se dibujan en 5 filas (2–6), como las
 * de las pantallas LCD, para dejarle sitio. La cedilla va en la octava fila.
 */
const BASE_ACENTUADA: Readonly<Record<string, string>> = {
  A: '7814141478',
  E: '7c54545444',
  I: '00447c4400',
  O: '3844444438',
  U: '3c4040403c',
  N: '7c0810207c',
  Y: '0408700804',
  i: '00447c4000', // sin el punto
};
const ACENTOS: Readonly<Record<string, readonly number[]>> = {
  '\u0301': [0, 0, 0x02, 0x01, 0], // agudo
  '\u0300': [0, 0x01, 0x02, 0, 0], // grave
  '\u0302': [0, 0x02, 0x01, 0x02, 0], // circunflejo
  '\u0303': [0, 0x02, 0x01, 0x02, 0x01], // tilde
  '\u0308': [0, 0x01, 0, 0x01, 0], // diéresis
};
const CEDILLA = '\u0327';

/** «?» y «!» del revés y una fila más abajo: «¿» y «¡» bajan de la línea como en imprenta. */
const delReves = (hex: string): number[] =>
  columnas(hex)
    .reverse()
    .map((col) => {
      let out = 0;
      for (let fila = 0; fila < 7; fila++) if ((col >> fila) & 1) out |= 1 << (7 - fila);
      return out;
    });

function fuente(): ReadonlyMap<string, readonly number[]> {
  const glifos = new Map<string, readonly number[]>();
  ASCII_5X7.forEach((hex, i) => glifos.set(String.fromCharCode(0x20 + i), columnas(hex)));
  const ascii = (c: string): number[] => [...glifos.get(c)!];
  for (const base of 'aeiouyncAEIOUYNC') {
    for (const marca of [...Object.keys(ACENTOS), CEDILLA]) {
      const letra = (base + marca).normalize('NFC');
      if ([...letra].length !== 1) continue; // sin forma precompuesta
      if (marca === CEDILLA) {
        if (base === 'c' || base === 'C')
          glifos.set(letra, unir(ascii(base), [0, 0, 0x80, 0x80, 0]));
        continue;
      }
      const forma = BASE_ACENTUADA[base];
      if (!forma && base !== base.toLowerCase()) continue; // mayúscula sin forma baja (Ć…)
      glifos.set(letra, unir(forma ? columnas(forma) : ascii(base), ACENTOS[marca]));
    }
  }
  glifos.set('¿', delReves('0201510906'));
  glifos.set('¡', delReves('00005f0000'));
  glifos.set('º', columnas('0017151700'));
  glifos.set('ª', columnas('0015151600'));
  glifos.set('°', columnas('0002050200'));
  glifos.set('«', columnas('1028542844'));
  glifos.set('»', columnas('4428542810'));
  glifos.set('·', columnas('0000080000'));
  return glifos;
}

/**
 * NOTE: sin dependencias nativas (canvas) no hay rasterizador de fuentes; esta fuente
 * cubre ASCII y el latín de es/fr/pt (á, ñ, ü, è, â, ç, ã, ¿, ¡, º, ª, « »…). El resto
 * del latín sale sin el diacrítico («ł» → «l») y otros alfabetos (cirílico, árabe,
 * CJK…) como un «?» por grafema. Si hace falta más, una fuente bitmap mayor o `@napi-rs/canvas`.
 */
const FUENTE: ReadonlyMap<string, readonly number[]> = fuente();
const INTERROGACION = FUENTE.get('?')!;

/**
 * Ligaduras y letras con trazo, que NFKD no separa de su base, y la puntuación tipográfica
 * que ponen los teclados del móvil («O’Brien», «Sala – 2»).
 */
const EQUIVALENTES: Readonly<Record<string, string>> = {
  ł: 'l',
  Ł: 'L',
  đ: 'd',
  Đ: 'D',
  ß: 'ss',
  æ: 'ae',
  Æ: 'AE',
  œ: 'oe',
  Œ: 'OE',
  ø: 'o',
  Ø: 'O',
  '‘': "'", // ‘
  '’': "'", // ’
  '‚': "'", // ‚
  '“': '"', // “
  '”': '"', // ”
  '„': '"', // „
  '‐': '-', // ‐
  '‒': '-', // ‒
  '–': '-', // –
  '—': '-', // —
  '―': '-', // ―
};

const GRAFEMAS = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/**
 * Un grafema que la fuente no tiene, en los caracteres que sí: sin el diacrítico («ź» → «z»),
 * en su forma compatible («ﬁ» → «fi», «…» → «...»), con su equivalente («ß» → «ss», «’» → «'»)
 * o, si algo no se puede dibujar, un solo «?»: un emoji con modificadores, una bandera o una
 * sílaba coreana (que NFKD descompone en tres jamos) son un carácter para quien lo lee.
 */
function aLaFuente(grafema: string): string {
  if (/^\s+$/u.test(grafema)) return ' ';
  const base = [...grafema.normalize('NFKD').replace(/\p{M}/gu, '')]
    .map((c) => (Object.hasOwn(EQUIVALENTES, c) ? EQUIVALENTES[c] : c))
    .join('');
  // Solo marcas (un acento o un selector de variación sueltos): no se dibuja nada.
  if (base === '') return '';
  return [...base].every((c) => FUENTE.has(c)) ? base : '?';
}

/**
 * El texto en los caracteres que tiene la fuente: con sus tildes en es/fr/pt
 * («Recepción», «Entrée»), sin el diacrítico el resto del latín y «?» lo demás. Cada
 * grafema que no se puede dibujar (un emoji, también con tono de piel o de familia, un
 * ideograma, una sílaba coreana) es un solo «?».
 */
export function qrSheetText(text: string): string {
  return [...GRAFEMAS.segment(text.normalize('NFC'))]
    .map(({ segment }) => (FUENTE.has(segment) ? segment : aLaFuente(segment)))
    .join('')
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** Corta `text` en líneas de `max` caracteres por palabras; si no cabe, la última acaba en «...». */
function lineas(text: string, max: number, cuantas: number): string[] {
  const out: string[] = [];
  let resto = text;
  while (resto.length > 0 && out.length < cuantas) {
    if (resto.length <= max) {
      out.push(resto);
      break;
    }
    if (out.length === cuantas - 1) {
      out.push(`${resto.slice(0, max - 3).trimEnd()}...`);
      break;
    }
    const corte = resto.lastIndexOf(' ', max);
    const fin = corte > 0 ? corte : max;
    out.push(resto.slice(0, fin));
    resto = resto.slice(fin).trimStart();
  }
  return out;
}

class Lienzo {
  // Escala de grises (colorType 0) al comprimir: el PNG pesa una cuarta parte que en RGBA.
  readonly png = new PNG({ width: QR_SHEET_WIDTH_PX, height: QR_SHEET_HEIGHT_PX, colorType: 0 });

  constructor() {
    this.png.data.fill(255);
  }

  rect(x: number, y: number, w: number, h: number, gris: number): void {
    for (let yy = Math.max(0, y); yy < Math.min(QR_SHEET_HEIGHT_PX, y + h); yy++) {
      for (let xx = Math.max(0, x); xx < Math.min(QR_SHEET_WIDTH_PX, x + w); xx++) {
        const i = (yy * QR_SHEET_WIDTH_PX + xx) * 4;
        this.png.data[i] = gris;
        this.png.data[i + 1] = gris;
        this.png.data[i + 2] = gris;
      }
    }
  }

  marco(x: number, y: number, w: number, h: number, gris: number): void {
    this.rect(x, y, w, 1, gris);
    this.rect(x, y + h - 1, w, 1, gris);
    this.rect(x, y, 1, h, gris);
    this.rect(x + w - 1, y, 1, h, gris);
  }

  /** Una línea de texto centrada en `centroX`, con la parte de arriba en `y`. */
  texto(linea: string, centroX: number, y: number, escala: number): void {
    const avance = (GLIFO_W + 1) * escala;
    let x = Math.round(centroX - (linea.length * avance - escala) / 2);
    for (const c of linea) {
      const glifo = FUENTE.get(c) ?? INTERROGACION;
      for (let col = 0; col < GLIFO_W; col++) {
        for (let fila = 0; fila < GLIFO_H; fila++) {
          if ((glifo[col] >> fila) & 1) {
            this.rect(x + col * escala, y + fila * escala, escala, escala, NEGRO);
          }
        }
      }
      x += avance;
    }
  }
}

function dibujarCelda(lienzo: Lienzo, item: QrSheetItem, indice: number): void {
  const x0 = MARGEN + (indice % COLUMNAS) * CELDA_W;
  const y0 = MARGEN + Math.floor(indice / COLUMNAS) * CELDA_H;
  // Línea de corte gris clara para recortar cada QR.
  lienzo.marco(x0, y0, CELDA_W, CELDA_H, GRIS_CORTE);

  const { modules } = create(item.code, { errorCorrectionLevel: QR_ERROR_CORRECTION });
  const lado = modules.size + 2 * ZONA_SILENCIO;
  const hueco = Math.min(CELDA_W - 2 * RELLENO, CELDA_H - 2 * RELLENO - ALTO_TEXTO);
  // Módulos de un número entero de píxeles: escalados a medias se imprimen borrosos.
  const modulo = Math.floor(hueco / lado);
  if (modulo < MODULO_MIN_PX) {
    throw new RangeError(
      `El código de «${item.name}» (${item.code.length} caracteres) es demasiado largo para la hoja: ` +
        `su QR saldría con módulos de ${modulo} px y no se podría escanear impreso (mínimo ${MODULO_MIN_PX} px)`
    );
  }
  const qrPx = lado * modulo;
  const qrX = x0 + Math.floor((CELDA_W - qrPx) / 2);
  const qrY = y0 + RELLENO;
  for (let fila = 0; fila < modules.size; fila++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(fila, col)) {
        lienzo.rect(
          qrX + (col + ZONA_SILENCIO) * modulo,
          qrY + (fila + ZONA_SILENCIO) * modulo,
          modulo,
          modulo,
          NEGRO
        );
      }
    }
  }

  const centro = x0 + CELDA_W / 2;
  let y = qrY + qrPx;
  for (const linea of lineas(qrSheetText(item.name), CARACTERES_LINEA, LINEAS_NOMBRE)) {
    lienzo.texto(linea, centro, y, ESCALA);
    y += ALTO_LINEA;
  }
  // El código se teclea a mano si el QR no lee: entero; si es largo (una URL), a media escala.
  const codigo = qrSheetText(item.code);
  if (codigo.length <= CARACTERES_LINEA) lienzo.texto(codigo, centro, y, ESCALA);
  else {
    const max = CARACTERES_LINEA * 2;
    const corto = codigo.length <= max ? codigo : `${codigo.slice(0, max - 3)}...`;
    lienzo.texto(corto, centro, y + ESCALA * 2, 1);
  }
}

/**
 * Una hoja PNG con hasta 12 QR (3 × 4, A4 a 150 ppp), con el nombre y el código
 * bajo cada uno y una línea de corte alrededor. Para más de 12, `checkpointQrSheets`.
 */
export function checkpointQrSheet(items: readonly QrSheetItem[]): Buffer {
  return PNG.sync.write(pintarHoja(items).png, { colorType: 0 });
}

function pintarHoja(items: readonly QrSheetItem[]): Lienzo {
  if (items.length === 0 || items.length > QR_SHEET_CAPACITY) {
    throw new RangeError(
      `Una hoja lleva de 1 a ${QR_SHEET_CAPACITY} QR (llegaron ${items.length})`
    );
  }
  const lienzo = new Lienzo();
  items.forEach((item, i) => dibujarCelda(lienzo, item, i));
  return lienzo;
}

/**
 * El PNG comprimido en stream: zlib trabaja fuera del hilo principal (el filtrado de las filas
 * sigue en él). Los píxeles son los de `PNG.sync.write`; los bytes no, porque el stream parte
 * los datos en varios IDAT. Los oyentes van antes de `pack()`: un error, también uno que se
 * emitiera en el acto, rechaza la promesa en vez de dejarla colgada.
 */
function comprimir(png: PNG): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const trozos: Buffer[] = [];
    png
      .on('data', (trozo: Buffer) => trozos.push(trozo))
      .on('end', () => resolve(Buffer.concat(trozos)))
      .on('error', (err: unknown) =>
        reject(err instanceof Error ? err : new Error(`PNG de la hoja de QR: ${String(err)}`))
      )
      .pack();
  });
}

const cederElHilo = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

/**
 * Las hojas de un lote: una cada 12 QR, en el mismo orden. Sin QR, ninguna.
 *
 * Asíncrona: cede el event loop antes de pintar cada hoja y la comprime en stream
 * (`PNG.pack`, con zlib fuera del hilo principal), así que un lote grande no bloquea
 * al resto de conversaciones. Cada hoja es un lienzo A4 de ~9 MB (RGBA) que se suelta
 * al comprimirla; las hojas se hacen de una en una. Un código que no cabe rechaza la
 * promesa con el `RangeError` de `checkpointQrSheet`. Para una sola hoja síncrona,
 * `checkpointQrSheet`.
 */
export async function checkpointQrSheets(items: readonly QrSheetItem[]): Promise<Buffer[]> {
  const hojas: Buffer[] = [];
  for (let i = 0; i < items.length; i += QR_SHEET_CAPACITY) {
    await cederElHilo();
    hojas.push(await comprimir(pintarHoja(items.slice(i, i + QR_SHEET_CAPACITY)).png));
  }
  return hojas;
}
