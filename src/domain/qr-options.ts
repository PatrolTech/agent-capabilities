/**
 * Opciones comunes de los QR que se imprimen (imagen suelta y hoja): las mismas en
 * los dos para que un checkpoint lea igual venga de donde venga.
 */

/** Margen de 4 módulos alrededor del QR: el mínimo del estándar para que lea bien impreso. */
export const QR_QUIET_ZONE_MODULES = 4;

/** M (~15 % recuperable): aguanta una pegatina algo rayada sin engordar el QR. */
export const QR_ERROR_CORRECTION = 'M';
