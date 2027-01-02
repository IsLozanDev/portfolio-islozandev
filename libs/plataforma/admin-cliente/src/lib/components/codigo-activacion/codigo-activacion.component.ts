import { Component, computed, DestroyRef, inject, signal, type Signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { AvisosService, CargandoComponent, PanelLateralComponent } from '@vitrina/shared/ui';
import type { Agente } from '../../models/agente';
import { aErrorAdmin } from '../../models/error-admin';
import { MENSAJES_CODIGO_ACTIVACION } from '../../models/mensajes-agentes';
import { AgentesCliente } from '../../services/agentes.cliente';
import { agenteEnroladoCon, formatearRestante, segundosRestantes, type CodigoAbierto } from '../../utils/codigo-abierto';
import { copiarAlPortapapeles } from '../../utils/portapapeles';

const TIC_MS = 1_000;

export interface DatosCodigoActivacion {
  sucursal: { id: string; nombre: string };
  /** Los de la lista, que se sigue actualizando con el panel abierto. */
  agentes: Signal<readonly Agente[]>;
  alGenerar: (codigo: CodigoAbierto) => void;
}

/** Panel con el código en grande, el tiempo que le queda y los pasos; avisa cuando un equipo lo usó (spec 132). */
@Component({
  selector: 'vit-codigo-activacion',
  imports: [MatButtonModule, MatIconModule, CargandoComponent, PanelLateralComponent],
  templateUrl: './codigo-activacion.component.html',
})
export class CodigoActivacionComponent {
  private readonly referencia = inject(MatDialogRef);
  private readonly datos = inject<DatosCodigoActivacion>(MAT_DIALOG_DATA);
  private readonly agentesCliente = inject(AgentesCliente);
  private readonly avisos = inject(AvisosService);

  protected readonly mensajes = MENSAJES_CODIGO_ACTIVACION;
  protected readonly textoUso = MENSAJES_CODIGO_ACTIVACION.para(this.datos.sucursal.nombre);

  private readonly ahora = signal(new Date());
  protected readonly codigo = signal<CodigoAbierto | null>(null);
  protected readonly generando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly enrolado = computed(() => {
    const codigo = this.codigo();
    return codigo && agenteEnroladoCon(codigo, this.datos.agentes());
  });
  private readonly restantes = computed(() => {
    const codigo = this.codigo();
    return codigo ? segundosRestantes(codigo, this.ahora()) : 0;
  });
  protected readonly vencido = computed(() => this.restantes() === 0);
  protected readonly textoVence = computed(() => MENSAJES_CODIGO_ACTIVACION.venceEn(formatearRestante(this.restantes())));

  constructor() {
    const temporizador = setInterval(() => this.ahora.set(new Date()), TIC_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(temporizador));
    void this.generar();
  }

  protected async generar(): Promise<void> {
    if (this.generando()) return;
    this.generando.set(true);
    this.error.set(null);
    this.codigo.set(null);
    const agentesPrevios = new Set(this.datos.agentes().map((agente) => agente.id));
    try {
      const abierto = { ...(await this.agentesCliente.generarCodigo()), sucursalId: this.datos.sucursal.id, agentesPrevios };
      this.ahora.set(new Date());
      this.codigo.set(abierto);
      this.datos.alGenerar(abierto);
    } catch (error) {
      this.error.set(aErrorAdmin(error).message);
    } finally {
      this.generando.set(false);
    }
  }

  protected async copiar(codigo: string): Promise<void> {
    if (await copiarAlPortapapeles(codigo)) {
      this.avisos.toast('exito', this.mensajes.copiado);
      return;
    }
    this.avisos.toast('error', this.mensajes.noCopiado);
  }

  protected cerrar(): void {
    this.referencia.close();
  }
}
