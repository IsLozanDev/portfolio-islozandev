import type { RespuestaEnrolamiento, SolicitudEnrolamiento } from '@vitrina/shared/contracts';
import { LlaveYaUsadaError } from '../conexion/canjear-codigo.js';
import { urlDeApi } from '../conexion/url-api.js';
import type { AlmacenCredencial, DatosCredencial } from '../credencial/almacen-credencial.js';
import { crearParDeLlaves, type ParDeLlaves } from '../credencial/llaves.js';
import { nombreDeEquipo, sistemaOperativo, VERSION_AGENTE } from '../equipo.js';
import { ErrorAgente } from '../errores.js';

export interface OpcionesEnrolar {
  codigo: string;
  url: string;
  equipo?: string;
  reemplazar: boolean;
}

export interface DependenciasEnrolar {
  almacen: AlmacenCredencial;
  canjear(url: string, solicitud: SolicitudEnrolamiento): Promise<RespuestaEnrolamiento>;
}

export async function enrolar({ codigo, url: textoUrl, equipo, reemplazar }: OpcionesEnrolar, { almacen, canjear }: DependenciasEnrolar): Promise<DatosCredencial> {
  const url = urlDeApi(textoUrl);
  const actual = await almacen.datos();
  if (actual && !reemplazar) throw new ErrorAgente(`Este equipo ya está enrolado en ${actual.sucursalNombre}. Para enrolarlo otra vez usa --reemplazar.`);

  await almacen.preparar();
  const canjearCon = (llaves: ParDeLlaves) =>
    canjear(url, {
      codigo,
      nombre_equipo: nombreDeEquipo(equipo),
      sistema_operativo: sistemaOperativo(),
      version_agente: VERSION_AGENTE,
      llave_publica: llaves.publica,
    });

  const pendientes = await almacen.llavesPendientes();
  let llaves = pendientes ?? (await guardarLlavesNuevas(almacen));
  let respuesta: RespuestaEnrolamiento;
  try {
    respuesta = await canjearCon(llaves);
  } catch (error) {
    // Las llaves pendientes ya enrolaron con un código anterior cuya respuesta se perdió.
    if (!pendientes || !(error instanceof LlaveYaUsadaError)) throw error;
    llaves = await guardarLlavesNuevas(almacen);
    respuesta = await canjearCon(llaves);
  }

  const datos = { agenteId: respuesta.agente_id, sucursalNombre: respuesta.sucursal_nombre, url };
  await almacen.guardar({ ...datos, llavePrivada: llaves.privada });
  return datos;
}

/** Antes de enviar el código: si la respuesta se pierde, el canje se repite con las mismas. */
async function guardarLlavesNuevas(almacen: AlmacenCredencial): Promise<ParDeLlaves> {
  const llaves = crearParDeLlaves();
  await almacen.guardarPendientes(llaves);
  return llaves;
}
