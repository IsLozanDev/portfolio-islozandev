import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule, type AbstractControl } from '@angular/forms';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router } from '@angular/router';
import { ArchivoCargaComponent, type ArchivoDisponible } from '@vitrina/plataforma/archivos-ui';
import { CONFIG_AUTH } from '@vitrina/shared/auth';
import { AccionesFormularioComponent, AvisosService, provideFechaPeru, type ConCambiosSinGuardar } from '@vitrina/shared/ui';
import {
  CANALES_ARCO,
  DERECHOS_ARCO,
  ETIQUETAS_CANAL_ARCO,
  ETIQUETAS_DERECHO_ARCO,
  ETIQUETAS_TIPO_DOCUMENTO,
  TIPOS_DOCUMENTO_TITULAR,
} from '../../models/derechos-arco';
import { aErrorArco, type CampoArco } from '../../models/error-arco';
import { LONGITUD_MAXIMA_DESCRIPCION } from '../../models/limites-arco';
import { MENSAJES_REGISTRO_ARCO, textoSolicitudRegistrada, textoVenceEl, TITULOS_ARCO } from '../../models/mensajes-arco';
import { CATEGORIA_DOCUMENTO_IDENTIDAD, ENTIDAD_SOLICITUD_ARCO } from '../../models/solicitud-arco';
import { ArcoCliente } from '../../services/arco.cliente';
import { formatearDia } from '../../utils/formato-arco';
import { crearGrupoRegistro, datosDeRegistro, ERROR_API, fechaDesdeDia } from '../../utils/formulario-registro';
import { hoyEnPeru } from '../../utils/hoy-en-peru';
import { mensajeDeCampoArco } from '../../utils/mensaje-campo-arco';

/** Ruta de la bandeja, relativa a la del registro (`arco/nueva`). */
const RUTA_BANDEJA = '..';

/**
 * Registro de una solicitud ARCO con documento de identidad (spec 67, pantalla tipo «formulario»). El id se genera al
 * abrir: con él se sube el documento a ARC antes de que la solicitud exista.
 */
@Component({
  selector: 'vit-arco-registro',
  imports: [
    ReactiveFormsModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    AccionesFormularioComponent,
    ArchivoCargaComponent,
  ],
  providers: [provideFechaPeru()],
  templateUrl: './arco-registro.page.html',
})
export class ArcoRegistroPage implements ConCambiosSinGuardar {
  private readonly arco = inject(ArcoCliente);
  private readonly avisos = inject(AvisosService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly rutaProhibido = inject(CONFIG_AUTH).rutas?.prohibido;

  protected readonly titulo = TITULOS_ARCO.registro;
  protected readonly mensajes = MENSAJES_REGISTRO_ARCO;
  protected readonly derechos = DERECHOS_ARCO.map((derecho) => ({ valor: derecho, etiqueta: ETIQUETAS_DERECHO_ARCO[derecho] }));
  protected readonly canales = CANALES_ARCO.map((canal) => ({ valor: canal, etiqueta: ETIQUETAS_CANAL_ARCO[canal] }));
  protected readonly tiposDocumento = TIPOS_DOCUMENTO_TITULAR.map((tipo) => ({ valor: tipo, etiqueta: ETIQUETAS_TIPO_DOCUMENTO[tipo] }));
  protected readonly maximoDescripcion = LONGITUD_MAXIMA_DESCRIPCION;
  protected readonly hoy = fechaDesdeDia(hoyEnPeru());
  protected readonly categoriaDocumento = CATEGORIA_DOCUMENTO_IDENTIDAD;
  protected readonly entidadDocumento = ENTIDAD_SOLICITUD_ARCO;
  protected readonly mensajeDe = mensajeDeCampoArco;

  /** UUID v4 del navegador: el mismo para el documento en ARC y para la solicitud. */
  protected readonly id = crypto.randomUUID();
  protected readonly grupo = crearGrupoRegistro();
  protected readonly canal = toSignal(this.grupo.controls.canal.valueChanges, { initialValue: this.grupo.controls.canal.value });
  protected readonly documentoArchivoId = signal<string | null>(null);
  protected readonly errorDocumento = signal<string | null>(null);
  protected readonly guardando = signal(false);
  protected readonly error = signal<string | null>(null);
  private registrada = false;

  tieneCambiosSinGuardar(): boolean {
    return !this.registrada && (this.grupo.dirty || this.documentoArchivoId() !== null);
  }

  protected alQuedarDisponible(archivo: ArchivoDisponible): void {
    this.documentoArchivoId.set(archivo.archivoId);
    this.errorDocumento.set(null);
  }

  /** Un archivo en cuarentena o rechazado no sirve: se sube otro con el mismo id de solicitud. */
  protected alRechazarse(): void {
    this.documentoArchivoId.set(null);
  }

  protected async registrar(): Promise<void> {
    const documentoArchivoId = this.documentoArchivoId();
    if (this.guardando() || !documentoArchivoId) return;
    if (this.grupo.invalid) {
      this.grupo.markAllAsTouched();
      return;
    }

    this.guardando.set(true);
    this.error.set(null);
    try {
      const registrada = await this.arco.registrar(datosDeRegistro(this.grupo, this.id, documentoArchivoId));
      this.registrada = true;
      void this.avisos.exito(textoSolicitudRegistrada(registrada.numero), textoVenceEl(formatearDia(registrada.venceEn)));
      await this.router.navigate([RUTA_BANDEJA, registrada.id], { relativeTo: this.ruta, replaceUrl: true });
    } catch (error) {
      await this.mostrarError(error);
    } finally {
      this.guardando.set(false);
    }
  }

  protected cancelar(): void {
    void this.router.navigate([RUTA_BANDEJA], { relativeTo: this.ruta });
  }

  private async mostrarError(error: unknown): Promise<void> {
    const errorArco = aErrorArco(error);
    if (errorArco.esProhibido && this.rutaProhibido) {
      await this.router.navigateByUrl(this.rutaProhibido);
      return;
    }
    const campo = errorArco.campo;
    if (campo === 'documento') this.errorDocumento.set(errorArco.message);
    else if (campo) this.marcarCampo(campo, errorArco.message);
    else this.error.set(errorArco.message);
  }

  private marcarCampo(campo: CampoArco, mensaje: string): void {
    const control = this.controlDe(campo);
    if (!control) {
      this.error.set(mensaje);
      return;
    }
    control.setErrors({ ...control.errors, [ERROR_API]: mensaje });
    control.markAsTouched();
  }

  private controlDe(campo: CampoArco): AbstractControl | null {
    if (campo === 'recibidaEn') return this.grupo.controls.recibidaEn;
    if (campo === 'correo') return this.grupo.controls.titular.controls.correo;
    return null;
  }
}
