import { PNG } from 'pngjs';
import { create } from 'qrcode';
import { afterEach, describe, it, expect, vi } from 'vitest';
import {
  QR_SHEET_CAPACITY,
  QR_SHEET_HEIGHT_PX,
  QR_SHEET_WIDTH_PX,
  checkpointQrSheet,
  checkpointQrSheets,
  qrSheetText,
} from './qr-sheet.js';

// Componer y comprimir hojas A4 en PNG es lento en CI (varios segundos por test con 12 QR): el
// tope de 5 s por defecto cortaba tests que pasan.
vi.setConfig({ testTimeout: 30_000 });

const items = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    code: `PT-ABCDEF${String(i).padStart(4, '0')}`,
    name: `Punto ${i}`,
  }));

/** Gris (0–255) del píxel; el PNG se lee a RGBA. */
function gris(png: PNG, x: number, y: number): number {
  return png.data[(y * png.width + x) * 4];
}

describe('checkpointQrSheet', () => {
  it('una hoja A4 a 150 ppp en PNG', () => {
    const png = PNG.sync.read(checkpointQrSheet(items(12)));
    expect(png.width).toBe(QR_SHEET_WIDTH_PX);
    expect(png.height).toBe(QR_SHEET_HEIGHT_PX);
  });

  it('pinta el QR en la primera celda con módulos de píxeles enteros y deja en blanco las celdas sin QR', () => {
    const png = PNG.sync.read(checkpointQrSheet(items(1)));
    // Celda 0: margen de página 60, relleno 12 y luego el QR con su zona de silencio de 4
    // módulos. La esquina del patrón de posición (arriba a la izquierda) es negra.
    const { modules } = create('PT-ABCDEF0000', { errorCorrectionLevel: 'M' });
    const celdaW = Math.floor((QR_SHEET_WIDTH_PX - 120) / 3);
    const celdaH = Math.floor((QR_SHEET_HEIGHT_PX - 120) / 4);
    const hueco = Math.min(celdaW - 24, celdaH - 24 - 3 * 20);
    const modulo = Math.floor(hueco / (modules.size + 8));
    const qrX = 60 + Math.floor((celdaW - (modules.size + 8) * modulo) / 2);
    const qrY = 60 + 12;
    expect(gris(png, qrX + 4 * modulo, qrY + 4 * modulo)).toBe(0);
    expect(gris(png, qrX + 4 * modulo - 1, qrY + 4 * modulo)).toBe(255); // zona de silencio
    // La celda 1 (sin QR) solo tiene la línea de corte.
    const x1 = 60 + celdaW;
    for (let y = 60 + 5; y < 60 + celdaH - 5; y += 7) {
      for (let x = x1 + 5; x < x1 + celdaW - 5; x += 7) expect(gris(png, x, y)).toBe(255);
    }
  });

  it('el nombre bajo el QR cambia la imagen', () => {
    const a = checkpointQrSheet([{ code: 'PT-1', name: 'Entrada' }]);
    const b = checkpointQrSheet([{ code: 'PT-1', name: 'Salida' }]);
    expect(a.equals(b)).toBe(false);
  });

  it('una hoja lleva de 1 a 12 QR', () => {
    expect(() => checkpointQrSheet([])).toThrow(RangeError);
    expect(() => checkpointQrSheet(items(QR_SHEET_CAPACITY + 1))).toThrow(RangeError);
  });

  it('nombres largos, URLs y caracteres fuera de la fuente no rompen la hoja', () => {
    const png = checkpointQrSheet([
      {
        code: 'https://patroltech.online/c/PT-ABCDEFGHIJ?x=12345678901234567890',
        name: 'x'.repeat(200),
      },
      { code: 'PT-2', name: 'Almacén 東京 «Œuvre»' },
    ]);
    expect(PNG.sync.read(png).width).toBe(QR_SHEET_WIDTH_PX);
  });

  it('un código tan largo que su QR no se escanearía impreso (módulos < 3 px) lanza', () => {
    // 1200 caracteres: QR de 109 módulos, que en la celda quedan a 2 px.
    expect(() => checkpointQrSheet([{ code: 'A'.repeat(1200), name: 'Largo' }])).toThrow(
      /demasiado largo.*módulos de 2 px/
    );
  });
});

describe('checkpointQrSheets', () => {
  it('una hoja cada 12 QR; sin QR, ninguna', async () => {
    expect(await checkpointQrSheets(items(25))).toHaveLength(3);
    expect(await checkpointQrSheets(items(12))).toHaveLength(1);
    expect(await checkpointQrSheets([])).toEqual([]);
  });

  it('cada hoja es la misma imagen que checkpointQrSheet, en escala de grises', async () => {
    const lote = items(14);
    const [primera, segunda] = await checkpointQrSheets(lote);
    const igual = (a: Buffer, b: Buffer) => PNG.sync.read(a).data.equals(PNG.sync.read(b).data);
    expect(igual(primera, checkpointQrSheet(lote.slice(0, 12)))).toBe(true);
    expect(igual(segunda, checkpointQrSheet(lote.slice(12)))).toBe(true);
    expect(primera[25]).toBe(0); // colorType del IHDR: 0 = escala de grises
  });

  it('no bloquea: otra tarea del event loop corre antes de que acabe el lote', async () => {
    let otraTarea = false;
    const hojas = checkpointQrSheets(items(36));
    setImmediate(() => (otraTarea = true));
    let antesDeAcabar = false;
    await hojas.then(() => (antesDeAcabar = otraTarea));
    expect(antesDeAcabar).toBe(true);
  });

  describe('errores del stream del PNG', () => {
    afterEach(() => vi.restoreAllMocks());

    it('un error de la compresión rechaza la promesa (no la deja colgada)', async () => {
      vi.spyOn(PNG.prototype, 'pack').mockImplementation(function (this: PNG) {
        setImmediate(() => this.emit('error', new Error('zlib roto')));
        return this;
      });
      await expect(checkpointQrSheets(items(1))).rejects.toThrow('zlib roto');
    });

    it('también uno emitido en el acto y sin Error (pngjs emite texto)', async () => {
      vi.spyOn(PNG.prototype, 'pack').mockImplementation(function (this: PNG) {
        this.emit('error', 'No data provided');
        return this;
      });
      await expect(checkpointQrSheets(items(1))).rejects.toThrow('No data provided');
    });
  });

  it('un código que no cabe rechaza la promesa', async () => {
    await expect(checkpointQrSheets([{ code: 'A'.repeat(1200), name: 'Largo' }])).rejects.toThrow(
      RangeError
    );
  });
});

describe('qrSheetText', () => {
  it('conserva las letras con tilde de es/fr/pt y los signos de apertura', () => {
    const latin1 = 'áéíóúñüÁÉÍÓÚÑÜàèìòùâêîôûçÀÈÌÒÙÂÊÎÔÛÇ¿¡ºª';
    expect(qrSheetText(latin1)).toBe(latin1);
    expect(qrSheetText('ãõÃÕëïÿËÏäöÄÖ «Entrée» 3º · 20°')).toBe('ãõÃÕëïÿËÏäöÄÖ «Entrée» 3º · 20°');
    expect(qrSheetText('Almacén Ñandú Château')).toBe('Almacén Ñandú Château');
  });

  it('la tilde descompuesta (NFD) se recompone: «Recepción» sale con su acento', () => {
    expect(qrSheetText('Recepción'.normalize('NFD'))).toBe('Recepción');
  });

  it('quita el diacrítico que la fuente no tiene, usa ligaduras y cambia por «?» lo demás', () => {
    expect(qrSheetText('Łódź Čapek')).toBe('Lódz Capek');
    expect(qrSheetText('Straße Œuvre')).toBe('Strasse OEuvre');
    expect(qrSheetText('東京 1')).toBe('?? 1');
    expect(qrSheetText('  a\n b ')).toBe('a b');
  });

  it('un emoji (fuera del plano básico) es un solo «?»', () => {
    expect(qrSheetText('Puerta \u{1F6AA} 1')).toBe('Puerta ? 1');
  });

  it('cada grafema que no se dibuja es un solo «?»: coreano, emoji compuestos, banderas', () => {
    // NFD descompone cada sílaba coreana en tres jamos: antes salían «??????».
    expect(qrSheetText('한국 1')).toBe('?? 1');
    expect(qrSheetText('Sala \u{1F468}\u200D\u{1F469}\u200D\u{1F467}')).toBe('Sala ?');
    expect(qrSheetText('\u{1F44D}\u{1F3FD} ok')).toBe('? ok');
    expect(qrSheetText('\u{1F1EA}\u{1F1F8} Madrid')).toBe('? Madrid');
    expect(qrSheetText('\u2764\uFE0F 1')).toBe('? 1');
  });

  it('la puntuación tipográfica del móvil y las formas compatibles salen en ASCII', () => {
    expect(qrSheetText('O’Brien – Sala “A” — ‘B’')).toBe(`O'Brien - Sala "A" - 'B'`);
    expect(qrSheetText('ﬁn… Ａ1')).toBe('fin... A1');
    // Marcas sueltas, sin letra a la que ir: no dibujan nada.
    expect(qrSheetText('a\u0301\u0323 \u0301b')).toBe('a b');
  });
});

describe('hoja con acentos', () => {
  it('«Recepción» y «Entrée» se dibujan con su acento: distinto que sin él', () => {
    for (const [con, sin] of [
      ['Recepción', 'Recepcion'],
      ['Entrée', 'Entree'],
      ['¿Ñandú?', '?Nandu?'],
    ]) {
      const a = checkpointQrSheet([{ code: 'PT-1', name: con }]);
      const b = checkpointQrSheet([{ code: 'PT-1', name: sin }]);
      expect(a.equals(b), con).toBe(false);
    }
  });
});
