import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { esTipoEstatico, type TipoEstatico } from '@vitrina/plataforma/cms-render';
import { AccionesFormularioComponent, PanelLateralComponent } from '@vitrina/shared/ui';
import { CATALOGO_BLOQUES, nombresDeTipos, presentacionDe } from '../../models/catalogo-bloques';
import { MENSAJES_PANEL_BLOQUE } from '../../models/mensajes-pagina';
import type { TipoBloque } from '../../models/pagina';
import { ImagenesPaginaService } from '../../services/imagenes-pagina.service';
import { contenidoDesdeFormulario, crearFormularioEsquema, type FormularioEsquema } from '../../utils/formulario-esquema';
import { contenidoDeFormulario, crearFormularioBloque } from '../../utils/formularios-bloque';
import { crearControlAncla } from '../../utils/validar-ancla';
import { CampoAnclaComponent } from '../campo-ancla/campo-ancla.component';
import { FormularioCintaComponent } from '../formulario-cinta/formulario-cinta.component';
import { FormularioEsquemaComponent } from '../formulario-esquema/formulario-esquema.component';
import { FormularioGaleriaComponent } from '../formulario-galeria/formulario-galeria.component';
import { FormularioHeroComponent } from '../formulario-hero/formulario-hero.component';
import { FormularioLlamadaAccionComponent } from '../formulario-llamada-accion/formulario-llamada-accion.component';
import { FormularioMapaComponent } from '../formulario-mapa/formulario-mapa.component';
import { FormularioSecuenciaComponent } from '../formulario-secuencia/formulario-secuencia.component';
import { FormularioServiciosComponent } from '../formulario-servicios/formulario-servicios.component';
import { FormularioTestimoniosComponent } from '../formulario-testimonios/formulario-testimonios.component';
import { FormularioTextoComponent } from '../formulario-texto/formulario-texto.component';
import { SelectorTipoBloqueComponent } from '../selector-tipo-bloque/selector-tipo-bloque.component';

type Contenido = Record<string, unknown>;

export interface BloqueDelPanel {
  tipo: string;
  contenido: Contenido;
  ancla?: string;
}

export interface DatosPanelBloque {
  paginaId: string;
  tiposDinamicos: readonly TipoBloque[];
  /** El del editor: el panel se abre fuera de su inyector y lo necesita para las URL de lo que sube. */
  imagenes: ImagenesPaginaService;
  /** Las anclas de los demás bloques de la página (84d). */
  anclasOcupadas: readonly string[];
  /** Sin bloque, «Agregar bloque»: primero el selector de tipo. */
  bloque?: BloqueDelPanel;
}

type FormularioDelPanel =
  | { clase: 'estatico'; tipo: TipoEstatico; grupo: FormGroup }
  | { clase: 'dinamico'; formulario: FormularioEsquema; contenidoOriginal: Contenido };

const SIN_FORMULARIO = new FormGroup({});

/** Panel lateral de un bloque (spec 84b). «Aceptar» devuelve el contenido; «Cancelar» no cambia nada. */
@Component({
  selector: 'vit-panel-bloque',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    AccionesFormularioComponent,
    PanelLateralComponent,
    SelectorTipoBloqueComponent,
    FormularioHeroComponent,
    FormularioTextoComponent,
    FormularioGaleriaComponent,
    FormularioServiciosComponent,
    FormularioTestimoniosComponent,
    FormularioMapaComponent,
    FormularioLlamadaAccionComponent,
    FormularioSecuenciaComponent,
    FormularioCintaComponent,
    FormularioEsquemaComponent,
    CampoAnclaComponent,
  ],
  providers: [{ provide: ImagenesPaginaService, useFactory: () => inject<DatosPanelBloque>(MAT_DIALOG_DATA).imagenes }],
  templateUrl: './panel-bloque.component.html',
})
export class PanelBloqueComponent {
  private readonly referencia = inject<MatDialogRef<PanelBloqueComponent, BloqueDelPanel>>(MatDialogRef);
  private readonly datos = inject<DatosPanelBloque>(MAT_DIALOG_DATA);

  protected readonly mensajes = MENSAJES_PANEL_BLOQUE;
  protected readonly paginaId = this.datos.paginaId;
  protected readonly tiposDinamicos = this.datos.tiposDinamicos;
  protected readonly tipo = signal<string | null>(this.datos.bloque?.tipo ?? null);
  protected readonly formulario = computed(() => {
    const tipo = this.tipo();
    return tipo === null ? null : this.crearFormulario(tipo, this.datos.bloque?.contenido);
  });
  protected readonly grupo = computed(() => this.grupoDe(this.formulario()));
  protected readonly titulo = computed(() => {
    const tipo = this.tipo();
    return tipo === null ? this.mensajes.agregarTitulo : presentacionDe(tipo, nombresDeTipos(this.tiposDinamicos)).nombre;
  });
  /** Fuera del formulario del contenido: es del bloque, no de su contenido (84d). */
  protected readonly ancla: FormControl<string> = crearControlAncla(this.datos.bloque?.ancla ?? '', this.datos.anclasOcupadas);
  /** La validez de un formulario no es un signal: se sigue con `statusChanges` para «Aceptar». */
  protected readonly valido = signal(false);

  constructor() {
    effect((alLimpiar) => {
      const grupo = this.grupo();
      const actualizar = () => this.valido.set(grupo.valid && this.ancla.valid);
      actualizar();
      const suscripciones = [grupo.statusChanges.subscribe(actualizar), this.ancla.statusChanges.subscribe(actualizar)];
      alLimpiar(() => suscripciones.forEach((suscripcion) => suscripcion.unsubscribe()));
    });
  }

  protected elegir(tipo: string): void {
    this.tipo.set(tipo);
  }

  protected aceptar(): void {
    const tipo = this.tipo();
    const formulario = this.formulario();
    if (tipo === null || formulario === null) return;
    const grupo = this.grupo();
    grupo.markAllAsTouched();
    this.ancla.markAsTouched();
    if (grupo.invalid || this.ancla.invalid) return;
    const ancla = this.ancla.value.trim();
    this.referencia.close({ tipo, contenido: this.contenidoDe(formulario), ...(ancla ? { ancla } : {}) });
  }

  protected cerrar(): void {
    this.referencia.close();
  }

  /** Para el `@switch` del template, que no estrecha uniones. */
  protected grupoEstatico(formulario: FormularioDelPanel): FormGroup {
    return formulario.clase === 'estatico' ? formulario.grupo : SIN_FORMULARIO;
  }

  protected formularioDinamico(formulario: FormularioDelPanel): FormularioEsquema | null {
    return formulario.clase === 'dinamico' ? formulario.formulario : null;
  }

  private crearFormulario(tipo: string, contenido: Contenido | undefined): FormularioDelPanel {
    if (esTipoEstatico(tipo)) return { clase: 'estatico', tipo, grupo: crearFormularioBloque(tipo, contenido ?? CATALOGO_BLOQUES[tipo].contenidoInicial()) };
    const esquema = this.tiposDinamicos.find((tipoDinamico) => tipoDinamico.codigo === tipo)?.esquema ?? {};
    const contenidoOriginal = contenido ?? {};
    return { clase: 'dinamico', formulario: crearFormularioEsquema(esquema, contenidoOriginal), contenidoOriginal };
  }

  private grupoDe(formulario: FormularioDelPanel | null): FormGroup {
    if (formulario === null) return SIN_FORMULARIO;
    return formulario.clase === 'estatico' ? formulario.grupo : formulario.formulario.grupo;
  }

  private contenidoDe(formulario: FormularioDelPanel): Contenido {
    if (formulario.clase === 'estatico') return contenidoDeFormulario(formulario.grupo);
    return contenidoDesdeFormulario(formulario.formulario, formulario.contenidoOriginal);
  }
}
