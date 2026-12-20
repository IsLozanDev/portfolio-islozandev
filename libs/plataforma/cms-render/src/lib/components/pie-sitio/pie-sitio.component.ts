import { Component, computed, input } from '@angular/core';
import { ENLACES_LEGALES, REDES_SITIO, type EnlaceLegal, type MarcoResuelto, type RedSitio } from '../../models/marco';
import { enlaceCorreo, enlaceTelefono, enlaceWhatsapp } from '../../utils/enlaces-contacto';
import { enlacesPublicados, esEnlaceExterno, hrefDeEnlace } from '../../utils/enlaces-navegacion';

const NOMBRES_RED: Readonly<Record<RedSitio, string>> = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok' };

const NOMBRES_LEGAL: Readonly<Record<EnlaceLegal, string>> = {
  libro_reclamaciones: 'Libro de reclamaciones',
  privacidad: 'Política de privacidad',
  terminos: 'Términos y condiciones',
};

/** El libro de reclamaciones se resalta en la franja legal. */
const LEGAL_DESTACADO: EnlaceLegal = 'libro_reclamaciones';
const VENTANA_NUEVA = '_blank';
const RELACION_EXTERNA = 'noopener noreferrer';

export interface EnlacePie {
  texto: string;
  href: string;
  externo: boolean;
}

/**
 * Cuatro columnas (marca y redes, contacto, horario, «El sitio»), la franja legal y el nombre en grande.
 * Una columna sin datos no se pinta; sin nombre el marco no está configurado y no hay pie.
 */
@Component({
  selector: 'cms-pie-sitio',
  templateUrl: './pie-sitio.component.html',
  styleUrl: './pie-sitio.component.css',
})
export class PieSitioComponent {
  readonly marco = input.required<MarcoResuelto>();
  readonly ruta = input<string | null>(null);

  protected readonly anio = new Date().getFullYear();
  protected readonly ventanaNueva = VENTANA_NUEVA;
  protected readonly relacionExterna = RELACION_EXTERNA;

  protected readonly redes = computed(() =>
    REDES_SITIO.flatMap((red) => {
      const url = this.marco().redes?.[red];
      return url ? [{ red, nombre: NOMBRES_RED[red], url }] : [];
    }),
  );

  protected readonly contacto = computed((): EnlacePie[] => {
    const { telefono, whatsapp, correo } = this.marco().contacto ?? {};
    return [
      ...(telefono ? [{ texto: telefono, href: enlaceTelefono(telefono), externo: false }] : []),
      ...(whatsapp ? [{ texto: `WhatsApp ${whatsapp}`, href: enlaceWhatsapp(whatsapp), externo: true }] : []),
      ...(correo ? [{ texto: correo, href: enlaceCorreo(correo), externo: false }] : []),
    ];
  });

  protected readonly horario = computed(() => this.marco().horario ?? []);

  protected readonly paginas = computed((): EnlacePie[] =>
    enlacesPublicados(this.marco()).map((enlace) => ({ texto: enlace.etiqueta, href: hrefDeEnlace(enlace, this.ruta()), externo: false })),
  );

  protected readonly legales = computed(() =>
    ENLACES_LEGALES.flatMap((tipo) => {
      const enlace = this.marco().legales[tipo];
      if (!enlace?.publicada) return [];
      return [{ tipo, texto: NOMBRES_LEGAL[tipo], href: enlace.href, externo: esEnlaceExterno(enlace.href), destacado: tipo === LEGAL_DESTACADO }];
    }),
  );

  protected readonly titular = computed(() => this.marco().razon_social ?? this.marco().nombre);
  protected readonly conMarca = computed(() => !!this.marco().frase || this.redes().length > 0);
  protected readonly conContacto = computed(() => !!this.marco().contacto?.direccion || this.contacto().length > 0);
}
