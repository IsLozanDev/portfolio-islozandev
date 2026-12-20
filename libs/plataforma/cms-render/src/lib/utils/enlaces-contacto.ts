/** WhatsApp guarda el celular peruano de nueve dígitos; wa.me lo pide con el código del país. */
const CODIGO_PAIS_WHATSAPP = '51';
const FUERA_DE_TELEFONO = /[^0-9+]/g;

export function enlaceTelefono(telefono: string): string {
  return `tel:${telefono.replace(FUERA_DE_TELEFONO, '')}`;
}

export function enlaceWhatsapp(celular: string): string {
  return `https://wa.me/${CODIGO_PAIS_WHATSAPP}${celular}`;
}

export function enlaceCorreo(correo: string): string {
  return `mailto:${correo}`;
}
