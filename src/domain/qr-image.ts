import { toBuffer } from 'qrcode';
import { QR_ERROR_CORRECTION, QR_QUIET_ZONE_MODULES } from './qr-options.js';

/**
 * Lado del PNG en píxeles: a 300 ppp son ~8,5 cm, de sobra para imprimir y
 * pegar el QR junto al punto de control sin que se pixele.
 */
export const QR_IMAGE_SIZE_PX = 1024;

export interface QrImage {
  png: Buffer;
  /** Pie para el mensaje: nombre del checkpoint y el código tal cual va en el QR. */
  caption: string;
}

/**
 * Imagen del QR de un checkpoint (el texto `PT-XXXXXXXXXX` o una URL) lista para
 * imprimir, con el pie que la acompaña en el mensaje.
 *
 * Solo el QR: el nombre y el código van en el `caption` del mensaje. Si hacen
 * falta dentro del PNG, la hoja de QR (qr-sheet.ts) ya los escribe con su fuente
 * de mapa de bits, sin dependencias nativas: se puede componer aquí con ella sin
 * cambiar a los llamadores.
 */
export async function checkpointQrImage(input: { code: string; name: string }): Promise<QrImage> {
  const png = await toBuffer(input.code, {
    type: 'png',
    width: QR_IMAGE_SIZE_PX,
    margin: QR_QUIET_ZONE_MODULES,
    errorCorrectionLevel: QR_ERROR_CORRECTION,
  });
  return { png, caption: `${input.name}\n${input.code}` };
}
