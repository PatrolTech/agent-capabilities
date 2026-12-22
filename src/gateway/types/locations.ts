/** `POST /api/locations`. */
export interface NewLocation {
  organizationId: string;
  name: string;
  address?: string;
  /** Va en la cabecera `X-Client-Name`, no en el cuerpo (ver `SessionContext.clientName`). */
  clientName?: string;
}

export interface LocationRef {
  id: string;
  name: string;
  /** Dirección postal (obligatoria en el backend); ausente o null si no se conoce. */
  address?: string | null;
}
