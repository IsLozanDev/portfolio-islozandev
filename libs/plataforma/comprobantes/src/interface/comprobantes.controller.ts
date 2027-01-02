import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Inject, Param, Post, Query, Res, StreamableFile, UseFilters } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiProduces,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Permiso } from '@vitrina/plataforma/seguridad';
import { z } from 'zod';
import { ConsultarComprobante } from '../application/consultar-comprobante.js';
import { EmitirComprobanteAuditado } from '../application/emitir-comprobante-auditado.js';
import { EmitirNota } from '../application/emitir-nota.js';
import { EntregarComprobante } from '../application/entregar-comprobante.js';
import { SolicitarBaja } from '../application/solicitar-baja.js';
import { ObtenerRepresentacion } from '../application/representacion/obtener-representacion.js';
import type { EmitirComprobanteComando, EmitirNotaComando, LineaComando } from '../application/ports/comprobante.port.js';
import {
  LARGO_MAXIMO_CORREO_ADQUIRENTE,
  LARGO_MAXIMO_NOMBRE_ADQUIRENTE,
  LARGO_MAXIMO_NUMERO_DOCUMENTO,
  LARGO_MAXIMO_TIPO_DOCUMENTO,
} from '../domain/comprobante/adquirente.js';
import { CODIGOS_LEYENDA } from '../domain/comprobante/leyendas.js';
import { FORMATO_TIPO_CAMBIO } from '../domain/comprobante/tipo-cambio.js';
import { FORMAS_PAGO, MODOS_ENVIO, MONEDAS, TIPOS_COMPROBANTE, type TipoNotaComprobante } from '../domain/comprobante/tipo-comprobante.js';
import { LARGO_MAXIMO_MOTIVO_BAJA, LARGO_MINIMO_MOTIVO_BAJA } from '../domain/baja/solicitud-baja.js';
import { LARGO_MAXIMO_MOTIVO, LARGO_MINIMO_MOTIVO } from '../domain/nota/referencia-nota.js';
import { FORMATOS_REPRESENTACION } from '../domain/representacion/formato-representacion.js';
import { PERMISOS_FE } from '../domain/permisos-fe.js';
import {
  ComprobanteDetalleDto,
  ComprobanteEmitidoDto,
  EmitirComprobanteDto,
  EmitirNotaDto,
  RepresentacionUrlDto,
  comprobanteDetalleDto,
  comprobanteEmitidoDto,
  representacionUrlDto,
  EntregaRegistradaDto,
  EntregarComprobanteDto,
  entregaRegistradaDto,
  BajaSolicitadaDto,
  SolicitarBajaDto,
  bajaSolicitadaDto,
} from './comprobantes.dto.js';
import { ErrorFeDto } from './emisores.dto.js';
import { ComprobantesFiltro, validar } from './emisores.http.js';

/** Cotas de entrada, iguales a las columnas de fe.comprobante y sus líneas; el contenido lo valida el dominio. */
const LINEAS_MAXIMAS = 500;
const CUOTAS_MAXIMAS = 60;
const LARGO_MAXIMO_CODIGO = 30;
const LARGO_MAXIMO_DESCRIPCION = 500;
const LARGO_MAXIMO_UNIDAD = 3;
const LARGO_AFECTACION = 2;
const LARGO_MAXIMO_SERIE = 4;
const LARGO_MAXIMO_PRODUCTO = 10;
const LARGO_MAXIMO_ORIGEN = 100;
const CABECERA_IDEMPOTENCIA = 'idempotency-key';

const monto = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/);
const unitario = z.string().regex(/^\d{1,10}(\.\d{1,4})?$/);
const tipoCambio = z.string().regex(FORMATO_TIPO_CAMBIO);
const texto = (largoMaximo: number) => z.string().trim().min(1).max(largoMaximo);
const EsquemaLinea = z
  .object({
    codigo: texto(LARGO_MAXIMO_CODIGO).optional(),
    descripcion: texto(LARGO_MAXIMO_DESCRIPCION),
    unidad: texto(LARGO_MAXIMO_UNIDAD),
    cantidad: unitario.refine((valor) => Number(valor) > 0),
    valor_unitario: unitario.optional(),
    precio_unitario: unitario.optional(),
    afectacion_igv: z.string().length(LARGO_AFECTACION),
  })
  .refine(({ valor_unitario: valor, precio_unitario: precio }) => (valor === undefined) !== (precio === undefined), {
    path: ['valor_unitario'],
  });

const EsquemaEmision = z.object({
  tipo: z.enum(TIPOS_COMPROBANTE),
  empresa_id: z.uuid(),
  sucursal_id: z.uuid(),
  serie: z.string().length(LARGO_MAXIMO_SERIE).optional(),
  moneda: z.enum(MONEDAS),
  tipo_cambio: tipoCambio.optional(),
  forma_pago: z.enum(FORMAS_PAGO),
  cuotas: z.array(z.object({ monto, fecha_vencimiento: z.iso.date() })).max(CUOTAS_MAXIMAS).optional(),
  adquirente: z
    .object({
      tipo_documento: texto(LARGO_MAXIMO_TIPO_DOCUMENTO),
      numero: texto(LARGO_MAXIMO_NUMERO_DOCUMENTO),
      nombre: texto(LARGO_MAXIMO_NOMBRE_ADQUIRENTE),
      correo: z.email().max(LARGO_MAXIMO_CORREO_ADQUIRENTE).optional(),
      persona_id: z.uuid().optional(),
    })
    .optional(),
  lineas: z.array(EsquemaLinea).min(1).max(LINEAS_MAXIMAS),
  leyendas: z
    .array(z.enum(CODIGOS_LEYENDA))
    .refine((codigos) => new Set(codigos).size === codigos.length)
    .optional(),
  total_esperado: monto.optional(),
  modo_envio: z.enum(MODOS_ENVIO).optional(),
  origen: z.object({ producto: texto(LARGO_MAXIMO_PRODUCTO), id: texto(LARGO_MAXIMO_ORIGEN) }).optional(),
});
const LARGO_TIPO_NOTA = 2;
/** Spec 54: sin `lineas` en las NC 01, 02 y 06, que copian las del origen. */
const EsquemaNota = z.object({
  tipo_nota: z.string().regex(/^\d{2}$/).length(LARGO_TIPO_NOTA),
  motivo: z.string().trim().min(LARGO_MINIMO_MOTIVO).max(LARGO_MAXIMO_MOTIVO),
  serie: z.string().length(LARGO_MAXIMO_SERIE).optional(),
  lineas: z.array(EsquemaLinea).min(1).max(LINEAS_MAXIMAS).optional(),
  tipo_cambio: tipoCambio.optional(),
});
const EsquemaBaja = z.object({ motivo: z.string().trim().min(LARGO_MINIMO_MOTIVO_BAJA).max(LARGO_MAXIMO_MOTIVO_BAJA) });
const EsquemaClave = z.uuid();
const EsquemaId = z.object({ id: z.uuid() });
const EsquemaRepresentacion = z.object({ formato: z.enum(FORMATOS_REPRESENTACION) });
const EsquemaEntrega = z.object({ correo: z.email().max(LARGO_MAXIMO_CORREO_ADQUIRENTE).optional() }).optional();
const TIPO_PDF = 'application/pdf';
const TIPO_JSON = 'application/json';

type CuerpoEmision = z.infer<typeof EsquemaEmision>;
type CuerpoLinea = z.infer<typeof EsquemaLinea>;
type CuerpoNota = z.infer<typeof EsquemaNota>;

interface RespuestaConEstado {
  status(codigo: number): unknown;
}

function lineaComandoDe(linea: CuerpoLinea): LineaComando {
  return {
    codigo: linea.codigo,
    descripcion: linea.descripcion,
    unidad: linea.unidad,
    cantidad: linea.cantidad,
    valorUnitario: linea.valor_unitario,
    precioUnitario: linea.precio_unitario,
    afectacionIgv: linea.afectacion_igv,
  };
}

function comandoNotaDe(comprobanteOrigenId: string, cuerpo: CuerpoNota, claveIdempotencia: string): EmitirNotaComando {
  return {
    comprobanteOrigenId,
    tipoNota: cuerpo.tipo_nota,
    motivo: cuerpo.motivo,
    serie: cuerpo.serie,
    lineas: cuerpo.lineas?.map(lineaComandoDe),
    tipoCambio: cuerpo.tipo_cambio,
    claveIdempotencia,
  };
}

function comandoDe(cuerpo: CuerpoEmision, claveIdempotencia: string): EmitirComprobanteComando {
  const { adquirente } = cuerpo;
  return {
    tipo: cuerpo.tipo,
    empresaId: cuerpo.empresa_id,
    sucursalId: cuerpo.sucursal_id,
    serie: cuerpo.serie,
    moneda: cuerpo.moneda,
    tipoCambio: cuerpo.tipo_cambio,
    formaPago: cuerpo.forma_pago,
    cuotas: cuerpo.cuotas?.map((cuota) => ({ monto: cuota.monto, fechaVencimiento: cuota.fecha_vencimiento })),
    adquirente: adquirente && {
      tipoDocumento: adquirente.tipo_documento,
      numero: adquirente.numero,
      nombre: adquirente.nombre,
      correo: adquirente.correo,
      personaId: adquirente.persona_id,
    },
    lineas: cuerpo.lineas.map(lineaComandoDe),
    leyendas: cuerpo.leyendas,
    totalEsperado: cuerpo.total_esperado,
    modoEnvio: cuerpo.modo_envio,
    origen: cuerpo.origen,
    claveIdempotencia,
  };
}

const EJEMPLO_FACTURA = {
  tipo: 'FACTURA',
  empresa_id: '0195f0a2-6c1e-7b3a-9d4e-1a2b3c4d5e6f',
  sucursal_id: '0195f0a2-6c1e-7b3a-9d4e-1a2b3c4d5e70',
  moneda: 'PEN',
  forma_pago: 'CONTADO',
  adquirente: { tipo_documento: 'RUC', numero: '20512345671', nombre: 'CLIENTE EJEMPLO SAC' },
  lineas: [
    { descripcion: 'Servicio de catering', unidad: 'ZZ', cantidad: '1', valor_unitario: '60.00', afectacion_igv: '10' },
    { descripcion: 'Bebidas', unidad: 'NIU', cantidad: '4', valor_unitario: '10.00', afectacion_igv: '10' },
  ],
  total_esperado: '118.00',
};
const EJEMPLO_BOLETA = {
  tipo: 'BOLETA',
  empresa_id: '0195f0a2-6c1e-7b3a-9d4e-1a2b3c4d5e6f',
  sucursal_id: '0195f0a2-6c1e-7b3a-9d4e-1a2b3c4d5e70',
  moneda: 'PEN',
  forma_pago: 'CONTADO',
  lineas: [{ descripcion: 'Menú ejecutivo', unidad: 'NIU', cantidad: '1', valor_unitario: '38.56', afectacion_igv: '10' }],
};

const EJEMPLO_NC_ANULACION = { tipo_nota: '01', motivo: 'Anulación de la operación' };
const EJEMPLO_NC_PARCIAL = {
  tipo_nota: '07',
  motivo: 'Devolución de 2 bebidas',
  lineas: [{ descripcion: 'Bebidas', unidad: 'NIU', cantidad: '2', valor_unitario: '10.00', afectacion_igv: '10' }],
};
const EJEMPLO_ND_INTERESES = {
  tipo_nota: '01',
  motivo: 'Intereses por mora de 30 días',
  lineas: [{ descripcion: 'Intereses por mora', unidad: 'ZZ', cantidad: '1', valor_unitario: '21.19', afectacion_igv: '10' }],
};
const ERRORES_NOTA_409 =
  'ORIGEN_NO_ACEPTADO («Solo se emiten notas sobre comprobantes aceptados»), EMISOR_NO_HABILITADO (como al emitir) o IDEMPOTENCIA_CONFLICTO';
const ERRORES_NOTA_422 =
  'TIPO_NOTA_NO_SOPORTADO, NOTA_SOBRE_NOTA, MONTO_SUPERA_SALDO («El monto supera el saldo disponible del comprobante (S/ 18,00)»), ' +
  'NOTA_TOTAL_CON_NOTAS_PREVIAS, SERIE_NOTA_NO_CONFIGURADA, SERIE_NO_CORRESPONDE, SERIE_AMBIGUA, CODIGO_SUNAT_INVALIDO o ' +
  'TIPO_CAMBIO_INVALIDO (en una nota en PEN o no mayor que 0). Ninguno consume número';
const EJEMPLO_BAJA = { motivo: 'RUC del adquirente errado' };
const ERRORES_NOTA_400 = 'SOLICITUD_INVALIDA (cuerpo, id o Idempotency-Key) o DATOS_COMPROBANTE_INVALIDOS (líneas que la forma de la nota no admite)';

/** TR-RF-053 y 054: boleta y factura para productos externos (los del monorepo usan COMPROBANTE_PORT en proceso). */
@ApiTags('facturacion-electronica')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Sucursal-Id', required: true })
@ApiExtraModels(EmitirComprobanteDto, EmitirNotaDto, SolicitarBajaDto)
@ApiUnauthorizedResponse({ description: 'TOKEN_INVALIDO' })
@ApiForbiddenResponse({
  description:
    'SIN_PERMISO (falta plat.fe.emitir, plat.fe.pdf en la representación, plat.fe.entregar en la entrega o plat.fe.baja en la baja) ' +
    'o SUCURSAL_NO_ASIGNADA',
})
@UseFilters(ComprobantesFiltro)
@Controller('fe/comprobantes')
export class ComprobantesController {
  constructor(
    @Inject(EmitirComprobanteAuditado) private readonly emitirComprobante: EmitirComprobanteAuditado,
    @Inject(ConsultarComprobante) private readonly consultarComprobante: ConsultarComprobante,
    @Inject(ObtenerRepresentacion) private readonly obtenerRepresentacion: ObtenerRepresentacion,
    @Inject(EmitirNota) private readonly emitirNota: EmitirNota,
    @Inject(EntregarComprobante) private readonly entregarComprobante: EntregarComprobante,
    @Inject(SolicitarBaja) private readonly solicitarBaja: SolicitarBaja,
  ) {}

  @Post()
  @Permiso(PERMISOS_FE.emitir)
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'uuid. La misma clave con el mismo contenido devuelve el comprobante (200)' })
  @ApiBody({ type: EmitirComprobanteDto, examples: { factura: { value: EJEMPLO_FACTURA }, boleta: { value: EJEMPLO_BOLETA } } })
  @ApiCreatedResponse({ type: ComprobanteEmitidoDto, description: 'Numerado con SEQ y en PENDIENTE_ENVIO; el envío al PSE es asíncrono (spec 52)' })
  @ApiOkResponse({ type: ComprobanteEmitidoDto, description: 'repetido: la Idempotency-Key ya se usó con el mismo contenido; no consume otro número' })
  @ApiBadRequestResponse({
    type: ErrorFeDto,
    description: 'SOLICITUD_INVALIDA (cuerpo o Idempotency-Key ausente o sin formato uuid) o DATOS_COMPROBANTE_INVALIDOS',
  })
  @ApiNotFoundResponse({
    type: ErrorFeDto,
    description: 'EMISOR_NO_ENCONTRADO (empresa sin emisor o de otro tenant) o SUCURSAL_NO_ENCONTRADA (de otra empresa o tenant)',
  })
  @ApiConflictResponse({
    type: ErrorFeDto,
    description:
      'EMISOR_NO_HABILITADO (no está VERIFICADO ni en PRODUCCION; con FE_PRODUCCION_PERMITIDA=true, no está en PRODUCCION), IDEMPOTENCIA_CONFLICTO (la clave ya se usó con otro contenido) ' +
      'o TASA_IGV_NO_VIGENTE (catálogo sin tasa para el régimen)',
  })
  @ApiUnprocessableEntityResponse({
    type: ErrorFeDto,
    description:
      'FACTURA_REQUIERE_RUC, BOLETA_REQUIERE_ADQUIRENTE (sobre el umbral sin documento y nombre), SERIE_NO_CORRESPONDE, ' +
      'SERIE_AMBIGUA («Indique la serie»), CODIGO_SUNAT_INVALIDO (con el campo), CUOTAS_INVALIDAS, TOTAL_NO_COINCIDE, ' +
      'TIPO_CAMBIO_INVALIDO (falta en USD, viene en PEN o no es mayor que 0) o LEYENDA_NO_CORRESPONDE ' +
      '(ninguna línea exonerada). Ninguno consume número',
  })
  async emitir(
    @Body() cuerpo: unknown,
    @Headers(CABECERA_IDEMPOTENCIA) clave: unknown,
    @Res({ passthrough: true }) respuesta: RespuestaConEstado,
  ): Promise<ComprobanteEmitidoDto> {
    const datos = validar(EsquemaEmision, cuerpo);
    const claveIdempotencia = validar(EsquemaClave, clave);
    const emitido = await this.emitirComprobante.ejecutar(comandoDe(datos, claveIdempotencia));
    respuesta.status(emitido.repetido ? HttpStatus.OK : HttpStatus.CREATED);
    return comprobanteEmitidoDto(emitido);
  }

  @Post(':id/notas-credito')
  @Permiso(PERMISOS_FE.notaCredito)
  @ApiParam({ name: 'id', format: 'uuid', description: 'La factura o boleta aceptada que la nota modifica' })
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'uuid. La misma clave con el mismo contenido devuelve la nota (200)' })
  @ApiBody({ type: EmitirNotaDto, examples: { anulacion: { value: EJEMPLO_NC_ANULACION }, devolucion_por_item: { value: EJEMPLO_NC_PARCIAL } } })
  @ApiCreatedResponse({ type: ComprobanteEmitidoDto, description: 'TR-RF-055. NC 07 en PENDIENTE_ENVIO; plat.fe.nota_credito es sensible: exige aal2' })
  @ApiOkResponse({ type: ComprobanteEmitidoDto, description: 'repetido: la Idempotency-Key ya se usó con el mismo contenido' })
  @ApiBadRequestResponse({ type: ErrorFeDto, description: ERRORES_NOTA_400 })
  @ApiUnauthorizedResponse({ description: 'TOKEN_INVALIDO o MFA_REQUERIDA: `plat.fe.nota_credito` es sensible y exige aal2 (TR-RN-009)' })
  @ApiNotFoundResponse({ type: ErrorFeDto, description: 'COMPROBANTE_NO_ENCONTRADO (también de otro tenant) o EMISOR_NO_ENCONTRADO' })
  @ApiConflictResponse({ type: ErrorFeDto, description: ERRORES_NOTA_409 })
  @ApiUnprocessableEntityResponse({ type: ErrorFeDto, description: ERRORES_NOTA_422 })
  notaCredito(
    @Param() parametros: unknown,
    @Body() cuerpo: unknown,
    @Headers(CABECERA_IDEMPOTENCIA) clave: unknown,
    @Res({ passthrough: true }) respuesta: RespuestaConEstado,
  ): Promise<ComprobanteEmitidoDto> {
    return this.emitirNotaDe('NOTA_CREDITO', parametros, cuerpo, clave, respuesta);
  }

  @Post(':id/notas-debito')
  @Permiso(PERMISOS_FE.notaDebito)
  @ApiParam({ name: 'id', format: 'uuid', description: 'La factura o boleta aceptada que la nota modifica' })
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'uuid. La misma clave con el mismo contenido devuelve la nota (200)' })
  @ApiBody({ type: EmitirNotaDto, examples: { intereses: { value: EJEMPLO_ND_INTERESES } } })
  @ApiCreatedResponse({ type: ComprobanteEmitidoDto, description: 'TR-RF-056. ND 08 en PENDIENTE_ENVIO; sin step-up' })
  @ApiOkResponse({ type: ComprobanteEmitidoDto, description: 'repetido: la Idempotency-Key ya se usó con el mismo contenido' })
  @ApiBadRequestResponse({ type: ErrorFeDto, description: ERRORES_NOTA_400 })
  @ApiNotFoundResponse({ type: ErrorFeDto, description: 'COMPROBANTE_NO_ENCONTRADO (también de otro tenant) o EMISOR_NO_ENCONTRADO' })
  @ApiConflictResponse({ type: ErrorFeDto, description: ERRORES_NOTA_409 })
  @ApiUnprocessableEntityResponse({ type: ErrorFeDto, description: ERRORES_NOTA_422 })
  notaDebito(
    @Param() parametros: unknown,
    @Body() cuerpo: unknown,
    @Headers(CABECERA_IDEMPOTENCIA) clave: unknown,
    @Res({ passthrough: true }) respuesta: RespuestaConEstado,
  ): Promise<ComprobanteEmitidoDto> {
    return this.emitirNotaDe('NOTA_DEBITO', parametros, cuerpo, clave, respuesta);
  }

  @Get(':id')
  @Permiso(PERMISOS_FE.emitir)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ComprobanteDetalleDto, description: 'Con líneas, cuotas y advertencias; una nota trae su origen y una factura o boleta, su saldo' })
  @ApiBadRequestResponse({ description: 'SOLICITUD_INVALIDA (id no es uuid)' })
  @ApiNotFoundResponse({ type: ErrorFeDto, description: 'COMPROBANTE_NO_ENCONTRADO, también si es de otro tenant' })
  async consultar(@Param() parametros: unknown): Promise<ComprobanteDetalleDto> {
    const { id } = validar(EsquemaId, parametros);
    return comprobanteDetalleDto(await this.consultarComprobante.ejecutar(id));
  }

  @Get(':id/representacion')
  @Permiso(PERMISOS_FE.pdf)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiQuery({ name: 'formato', enum: FORMATOS_REPRESENTACION, required: true })
  @ApiProduces(TIPO_JSON, TIPO_PDF)
  @ApiOkResponse({
    description:
      'TR-RF-061. A4: `{ url, expira_en }`, URL firmada de 900 s que descarga `F001-00000123.pdf` (TR-RN-027). ' +
      'TICKET80: el PDF de 80 mm en línea (`inline; filename=B002-00000125.pdf`) para imprimir al instante. ' +
      'Antes de la respuesta de SUNAT el QR va sin hash; al llegar, el siguiente pedido regenera. ANULADO lleva marca de agua',
    content: {
      [TIPO_JSON]: { schema: { $ref: '#/components/schemas/RepresentacionUrlDto' } },
      [TIPO_PDF]: { schema: { type: 'string', format: 'binary' } },
    },
  })
  @ApiExtraModels(RepresentacionUrlDto)
  @ApiBadRequestResponse({ type: ErrorFeDto, description: 'SOLICITUD_INVALIDA (id no es uuid o formato no es A4 ni TICKET80)' })
  @ApiNotFoundResponse({ type: ErrorFeDto, description: 'COMPROBANTE_NO_ENCONTRADO, también si es de otro tenant' })
  @ApiConflictResponse({ type: ErrorFeDto, description: 'COMPROBANTE_RECHAZADO: un comprobante rechazado no vale ante SUNAT y no se imprime' })
  async representacion(@Param() parametros: unknown, @Query() consulta: unknown): Promise<RepresentacionUrlDto | StreamableFile> {
    const { id } = validar(EsquemaId, parametros);
    const { formato } = validar(EsquemaRepresentacion, consulta);
    const obtenida = await this.obtenerRepresentacion.ejecutar(id, formato);
    if (obtenida.formato === 'A4') return representacionUrlDto(obtenida.url, obtenida.expiraEn);
    return new StreamableFile(obtenida.pdf, { type: TIPO_PDF, disposition: `inline; filename="${obtenida.nombre}"` });
  }

  @Post(':id/entrega')
  @Permiso(PERMISOS_FE.entregar)
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'uuid. La misma clave sobre el mismo comprobante no manda otro correo' })
  @ApiBody({ type: EntregarComprobanteDto, required: false })
  @ApiAcceptedResponse({
    type: EntregaRegistradaDto,
    description:
      'TR-RF-062. Correo CPE_EMITIDO por TR-NOT con el PDF A4 y el XML firmado adjuntos; el envío es asíncrono. ' +
      'Con `correo` va a ese correo y el comprobante no cambia (TR-RN-022)',
  })
  @ApiBadRequestResponse({ type: ErrorFeDto, description: 'SOLICITUD_INVALIDA (id o Idempotency-Key sin formato uuid, o correo inválido)' })
  @ApiNotFoundResponse({ type: ErrorFeDto, description: 'COMPROBANTE_NO_ENCONTRADO, también si es de otro tenant' })
  @ApiConflictResponse({ type: ErrorFeDto, description: 'COMPROBANTE_NO_ENTREGABLE: solo se entrega un comprobante aceptado por SUNAT' })
  @ApiUnprocessableEntityResponse({
    type: ErrorFeDto,
    description: 'ENTREGA_SIN_DESTINATARIO: ni el cuerpo ni el comprobante traen correo o persona del adquirente con correo',
  })
  async entregar(@Param() parametros: unknown, @Body() cuerpo: unknown, @Headers(CABECERA_IDEMPOTENCIA) clave: unknown): Promise<EntregaRegistradaDto> {
    const { id } = validar(EsquemaId, parametros);
    const datos = validar(EsquemaEntrega, cuerpo);
    const claveIdempotencia = validar(EsquemaClave, clave);
    return entregaRegistradaDto(await this.entregarComprobante.manual(id, { correo: datos?.correo, claveIdempotencia }));
  }

  @Post(':id/baja')
  @Permiso(PERMISOS_FE.baja)
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiParam({ name: 'id', format: 'uuid', description: 'La factura, boleta o nota aceptada que se da de baja' })
  @ApiBody({ type: SolicitarBajaDto, examples: { baja: { value: EJEMPLO_BAJA } } })
  @ApiAcceptedResponse({
    type: BajaSolicitadaDto,
    description:
      'TR-RF-058. Serie F: comunicación de baja RA enviada por el worker; serie B: entra al siguiente resumen diario con ANULAR. ' +
      'Al aceptarse, el comprobante queda ANULADO (cpe.anulado); si SUNAT la rechaza, sigue aceptado (fe.baja.rechazada)',
  })
  @ApiBadRequestResponse({ type: ErrorFeDto, description: 'SOLICITUD_INVALIDA (id no es uuid o motivo fuera de 5 a 100 caracteres)' })
  @ApiUnauthorizedResponse({ description: 'TOKEN_INVALIDO o MFA_REQUERIDA: `plat.fe.baja` es sensible y exige aal2 (TR-RN-009)' })
  @ApiNotFoundResponse({ type: ErrorFeDto, description: 'COMPROBANTE_NO_ENCONTRADO, también si es de otro tenant' })
  @ApiConflictResponse({ type: ErrorFeDto, description: 'COMPROBANTE_NO_ACEPTADO (solo los aceptados por SUNAT) o BAJA_EN_CURSO (otra solicitud viva)' })
  @ApiUnprocessableEntityResponse({
    type: ErrorFeDto,
    description:
      'PLAZO_BAJA_VENCIDO («El plazo para dar de baja venció. Emita una nota de crédito tipo 01», TR-CA-149) o ' +
      'COMPROBANTE_CON_NOTAS (tiene notas no rechazadas, TR-RN-022)',
  })
  async baja(@Param() parametros: unknown, @Body() cuerpo: unknown): Promise<BajaSolicitadaDto> {
    const { id } = validar(EsquemaId, parametros);
    const { motivo } = validar(EsquemaBaja, cuerpo);
    return bajaSolicitadaDto(await this.solicitarBaja.ejecutar({ comprobanteId: id, motivo }));
  }

  private async emitirNotaDe(
    tipo: TipoNotaComprobante,
    parametros: unknown,
    cuerpo: unknown,
    clave: unknown,
    respuesta: RespuestaConEstado,
  ): Promise<ComprobanteEmitidoDto> {
    const { id } = validar(EsquemaId, parametros);
    const datos = validar(EsquemaNota, cuerpo);
    const claveIdempotencia = validar(EsquemaClave, clave);
    const emitida = await this.emitirNota.ejecutarConReintento(tipo, comandoNotaDe(id, datos, claveIdempotencia));
    respuesta.status(emitida.repetido ? HttpStatus.OK : HttpStatus.CREATED);
    return comprobanteEmitidoDto(emitida);
  }
}
