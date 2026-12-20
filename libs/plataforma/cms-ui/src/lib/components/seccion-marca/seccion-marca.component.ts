import { Component, computed, effect, inject, input, linkedSignal, output, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { AccionesFormularioComponent, AvisosService } from '@vitrina/shared/ui';
import { aErrorCms } from '../../models/error-cms';
import { CODIGOS_ERROR_CMS, MENSAJES_MARCA } from '../../models/mensajes-sitio';
import type { AdvertenciaMarca, Sitio } from '../../models/sitio';
import { TIPOGRAFIAS_SITIO } from '../../models/tipografias';
import { SitiosCliente } from '../../services/sitios.cliente';
import { FuentesGoogleService } from '../../services/fuentes-google.service';
import { contraste, contrasteInsuficiente, esColorValido, FONDO_SITIO } from '@vitrina/plataforma/cms-render';
import { aCargaMarca, cargarMarca, crearGrupoMarca } from '../../utils/formulario-marca';
import { CampoArchivoMarcaComponent } from '../campo-archivo-marca/campo-archivo-marca.component';
import { CampoColorComponent } from '../campo-color/campo-color.component';
import { VistaPreviaMarcaComponent } from '../vista-previa-marca/vista-previa-marca.component';

export const CATEGORIA_LOGO_SITIO = 'CMS_LOGO';
export const CATEGORIA_FAVICON_SITIO = 'CMS_FAVICON';

/** Cuerpo de la sección «Marca»: logo, favicon, colores, tipografía y vista previa (spec 83b, UI de TR-RF-119). */
@Component({
  selector: 'vit-seccion-marca',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatIconModule,
    MatSelectModule,
    AccionesFormularioComponent,
    CampoArchivoMarcaComponent,
    CampoColorComponent,
    VistaPreviaMarcaComponent,
  ],
  templateUrl: './seccion-marca.component.html',
})
export class SeccionMarcaComponent {
  private readonly sitiosCliente = inject(SitiosCliente);
  private readonly avisos = inject(AvisosService);

  readonly sitio = input.required<Sitio>();
  readonly editable = input<boolean>(false);
  /** El sitio como quedó tras guardar. */
  readonly guardado = output<Sitio>();
  /** 409: quien la usa vuelve a leer el sitio; el formulario se recarga con lo guardado por el otro usuario. */
  readonly recargar = output<void>();

  protected readonly mensajes = MENSAJES_MARCA;
  protected readonly tipografias = TIPOGRAFIAS_SITIO;
  protected readonly categoriaLogo = CATEGORIA_LOGO_SITIO;
  protected readonly categoriaFavicon = CATEGORIA_FAVICON_SITIO;
  protected readonly grupo = crearGrupoMarca();
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly versionObsoleta = signal(false);
  protected readonly advertenciasApi = signal<readonly AdvertenciaMarca[]>([]);
  protected readonly logoUrl = signal<string | null>(null);

  private readonly valor = toSignal(this.grupo.valueChanges, { initialValue: this.grupo.getRawValue() });
  private readonly colorPrimario = computed(() => this.valor().colorPrimario ?? '');
  private readonly colorSecundario = computed(() => this.valor().colorSecundario ?? '');
  /** La vista previa sigue con el último color válido mientras se escribe uno a medias. */
  protected readonly primarioPrevia = linkedSignal<string, string>({
    source: this.colorPrimario,
    computation: (color, anterior) => ultimoColorValido(color, anterior?.value ?? this.sitio().marca.colorPrimario),
  });
  protected readonly secundarioPrevia = linkedSignal<string, string>({
    source: this.colorSecundario,
    computation: (color, anterior) => ultimoColorValido(color, anterior?.value ?? this.sitio().marca.colorSecundario),
  });
  protected readonly tipografiaPrevia = computed(() => this.valor().tipografia || this.sitio().marca.tipografia);
  protected readonly contrasteBajo = computed(() => contrasteInsuficiente(this.colorPrimario()));
  protected readonly contrastePrimario = computed(() => contraste(this.primarioPrevia(), FONDO_SITIO));

  constructor() {
    inject(FuentesGoogleService).cargar();
    effect(() => {
      const sitio = this.sitio();
      const editable = this.editable();
      untracked(() => this.cargar(sitio, editable));
    });
  }

  tieneCambios(): boolean {
    return this.grupo.dirty && !this.guardando();
  }

  protected async guardar(): Promise<void> {
    if (this.guardando()) return;
    if (this.grupo.invalid) {
      this.grupo.markAllAsTouched();
      return;
    }
    this.guardando.set(true);
    this.limpiarAvisos();
    try {
      const { sitio, advertencias } = await this.sitiosCliente.cambiarMarca(this.sitio().id, aCargaMarca(this.grupo, this.sitio().version));
      this.advertenciasApi.set(advertencias);
      this.grupo.markAsPristine();
      this.avisos.toast('exito', MENSAJES_MARCA.marcaGuardada);
      this.guardado.emit(sitio);
    } catch (error) {
      this.mostrarError(error);
    } finally {
      this.guardando.set(false);
    }
  }

  protected descartar(): void {
    this.cargar(this.sitio(), this.editable());
  }

  protected pedirRecarga(): void {
    this.recargar.emit();
  }

  protected advertenciaDe(advertencia: AdvertenciaMarca): string {
    return MENSAJES_MARCA.advertenciaContraste(advertencia.contraste);
  }

  private cargar(sitio: Sitio, editable: boolean): void {
    cargarMarca(this.grupo, sitio.marca);
    if (editable) this.grupo.enable();
    else this.grupo.disable();
    this.limpiarAvisos();
  }

  private limpiarAvisos(): void {
    this.error.set(null);
    this.versionObsoleta.set(false);
  }

  private mostrarError(error: unknown): void {
    const errorCms = aErrorCms(error);
    this.versionObsoleta.set(errorCms.codigo === CODIGOS_ERROR_CMS.conflictoVersion);
    this.error.set(errorCms.message);
  }
}

function ultimoColorValido(color: string, anterior: string): string {
  return esColorValido(color) ? color.toLowerCase() : anterior;
}
