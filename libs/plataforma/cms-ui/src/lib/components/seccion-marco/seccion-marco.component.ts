import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { AccionesFormularioComponent, AvisosService } from '@vitrina/shared/ui';
import { aErrorCms } from '../../models/error-cms';
import { LIMITES_MARCO, type PaginaEnlazable } from '../../models/marco';
import { CODIGOS_ERROR_CMS, MENSAJES_MARCO } from '../../models/mensajes-sitio';
import type { Sitio } from '../../models/sitio';
import { MensajeMarcoPipe } from '../../pipes/mensaje-marco.pipe';
import { SitiosCliente } from '../../services/sitios.cliente';
import { aCargaMarco, cargarMarco, controlDeCampo, crearGrupoMarco, ERRORES_MARCO, marcoDePrevia } from '../../utils/formulario-marco';
import { CampoEnlaceLegalComponent } from '../campo-enlace-legal/campo-enlace-legal.component';
import { FilasHorarioComponent } from '../filas-horario/filas-horario.component';
import { ListaNavegacionComponent } from '../lista-navegacion/lista-navegacion.component';
import { VistaPreviaMarcoComponent } from '../vista-previa-marco/vista-previa-marco.component';

const CODIGO_MARCO_INVALIDO = 'MARCO_INVALIDO';

/** Cuerpo de la sección «Cabecera y pie» (84d): nombre, navegación, contacto, horario, redes, enlaces legales y vista previa. */
@Component({
  selector: 'vit-seccion-marco',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    AccionesFormularioComponent,
    MensajeMarcoPipe,
    CampoEnlaceLegalComponent,
    FilasHorarioComponent,
    ListaNavegacionComponent,
    VistaPreviaMarcoComponent,
  ],
  templateUrl: './seccion-marco.component.html',
})
export class SeccionMarcoComponent {
  private readonly sitiosCliente = inject(SitiosCliente);
  private readonly avisos = inject(AvisosService);

  readonly sitio = input.required<Sitio>();
  readonly editable = input<boolean>(false);
  /** El sitio como quedó tras guardar. */
  readonly guardado = output<Sitio>();
  /** 409: quien la usa vuelve a leer el sitio. */
  readonly recargar = output<void>();

  /** Las páginas se leen una vez por sitio, no cada vez que llega el sitio guardado o recargado. */
  private readonly sitioId = computed(() => this.sitio().id);
  protected readonly mensajes = MENSAJES_MARCO;
  protected readonly limites = LIMITES_MARCO;
  protected readonly grupo = crearGrupoMarco();
  protected readonly paginas = signal<readonly PaginaEnlazable[]>([]);
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly versionObsoleta = signal(false);

  private readonly valor = toSignal(this.grupo.valueChanges, { initialValue: this.grupo.getRawValue() });
  protected readonly marcoPrevia = computed(() => {
    this.valor();
    return marcoDePrevia(this.grupo, this.paginas());
  });
  protected readonly marcaPrevia = computed(() => {
    const { colorPrimario, colorSecundario, tipografia, logoUrl } = this.sitio().marca;
    return { colorPrimario, colorSecundario, tipografia, logoUrl };
  });

  constructor() {
    effect(() => {
      const sitio = this.sitio();
      const editable = this.editable();
      untracked(() => this.cargar(sitio, editable));
    });
    effect(() => {
      const sitioId = this.sitioId();
      untracked(() => void this.cargarPaginas(sitioId));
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
      const sitio = await this.sitiosCliente.guardarMarco(this.sitio().id, aCargaMarco(this.grupo, this.paginas(), this.sitio().version));
      this.grupo.markAsPristine();
      this.avisos.toast('exito', MENSAJES_MARCO.marcoGuardado);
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

  private async cargarPaginas(sitioId: string): Promise<void> {
    try {
      this.paginas.set(await this.sitiosCliente.paginasEnlazables(sitioId));
    } catch (error) {
      this.error.set(aErrorCms(error).message);
    }
  }

  private cargar(sitio: Sitio, editable: boolean): void {
    cargarMarco(this.grupo, sitio.marco);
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
    if (errorCms.codigo === CODIGO_MARCO_INVALIDO && errorCms.detalle.campo) this.marcarCampo(errorCms.detalle.campo);
  }

  private marcarCampo(campo: string): void {
    const control = controlDeCampo(this.grupo, campo);
    control?.setErrors({ [ERRORES_MARCO.servidor]: true });
    control?.markAsTouched();
  }
}
