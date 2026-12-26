import {
  CODIGOS_AVISO,
  fechaDeCalendarioDiaMesAnio,
  instanteDiaMesAnio,
  instanteDiaMesAnioHora,
  variablesArcoPorVencer,
  variablesBajaRechazada,
  variablesEnvioPorVencer,
  variablesIncidentePorVencer,
  variablesIncidenteRegistrado,
  variablesResumenRechazado,
  variablesIntegridadRota,
  variablesSoporteSolicitado,
  variablesSuscripcionPorVencer,
  variablesTenantSuspendido,
} from '../src/domain/avisos-plataforma.js';
import { claveDeAviso } from '../src/domain/clave-aviso.js';
import { renderizar } from '../src/domain/renderizador-plantilla.js';
import { SaneadorHtmlSanitize } from '../src/infrastructure/sanitize-html/saneador-html.sanitize.js';
import { plantillasDeLaSemilla } from './support/plantillas-avisos.js';

const ZONA_LIMA = 'America/Lima';
const EVENTO = '0190c6f2-7a3b-7c4d-8e5f-1a2b3c4d5e6f';
const TENANT = '44000000-0000-7000-8000-00000000000a';
const INCIDENTE_REGISTRADO = { incidente_id: EVENTO, codigo: 'INC-2026-0001', estado: 'ABIERTO', tenants_afectados: [TENANT, EVENTO], vence_en: '2026-10-12T14:00:00.000Z' };
const UUID_V8 = /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('avisos de plataforma: variables de cada carga (spec 44)', () => {
  it('suscripcion.por_vencer: producto, vigente_hasta en dd/mm/aaaa y días', () => {
    expect(variablesSuscripcionPorVencer({ producto_codigo: 'REST', vigente_hasta: '2026-11-27', dias_antes: 3 }, 'El Buen Sabor')).toEqual({
      tenant: 'El Buen Sabor',
      producto: 'REST',
      vigente_hasta: '27/11/2026',
      dias: 3,
    });
  });

  it('tenant.suspendido: la fecha efectiva se lee en la zona de Lima', () => {
    // 03:00 UTC del 25 son las 22:00 del 24 en Lima.
    expect(variablesTenantSuspendido({ estado_anterior: 'ACTIVO', motivo: 'Fin de gracia', fecha_efectiva: '2026-11-25T03:00:00.000Z' }, 'El Buen Sabor', ZONA_LIMA)).toEqual({
      tenant: 'El Buen Sabor',
      motivo: 'Fin de gracia',
      fecha_efectiva: '24/11/2026',
    });
  });

  it('soporte.solicitado: ticket, modo y horas', () => {
    expect(variablesSoporteSolicitado({ ticket: 'SOP-1024', modo: 'LECTURA', horas_solicitadas: 4 }, 'El Buen Sabor')).toEqual({
      tenant: 'El Buen Sabor',
      ticket: 'SOP-1024',
      modo: 'LECTURA',
      horas: 4,
    });
  });

  it('aud.integridad.rota: tenant_id, número, motivo y modo, sin datos personales', () => {
    expect(variablesIntegridadRota({ numero_roto: '1532', motivo: 'HASH', modo: 'INCREMENTAL' }, TENANT)).toEqual({
      tenant_id: TENANT,
      numero_roto: '1532',
      motivo: 'HASH',
      modo: 'INCREMENTAL',
    });
  });

  it('un texto que no es fecha llega sin cambios', () => {
    expect(fechaDeCalendarioDiaMesAnio('mañana')).toBe('mañana');
    expect(instanteDiaMesAnio('no-es-instante', ZONA_LIMA)).toBe('no-es-instante');
  });
});

describe('claveDeAviso (TR-RNF-008)', () => {
  it('misma entrada, misma clave; con formato UUID v8', () => {
    const clave = claveDeAviso(EVENTO, 'ana@prueba.pe');
    expect(clave).toMatch(UUID_V8);
    expect(claveDeAviso(EVENTO, 'ana@prueba.pe')).toBe(clave);
    expect(claveDeAviso(EVENTO, ' Ana@Prueba.pe ')).toBe(clave);
  });

  it('destino o evento distinto, clave distinta', () => {
    const clave = claveDeAviso(EVENTO, 'ana@prueba.pe');
    expect(claveDeAviso(EVENTO, 'luis@prueba.pe')).not.toBe(clave);
    expect(claveDeAviso('0190c6f2-7a3b-7c4d-8e5f-1a2b3c4d5e70', 'ana@prueba.pe')).not.toBe(clave);
  });
});

describe('cpe.envio_por_vencer (spec 56)', () => {
  const carga = {
    comprobante_id: '0193f3a0-0000-7000-8000-0000000000c1',
    tipo: '01',
    serie: 'F001',
    numero: 100,
    fecha_emision: '2026-11-25',
    vence_envio_en: '2026-11-29T04:59:59.999Z',
    intentos: 12,
    ultimo_resultado: 'ERROR_TECNICO',
  };

  it('tenant, tipo con su nombre, serie-número de 8 dígitos, fechas en Lima e intentos', () => {
    expect(variablesEnvioPorVencer(carga, 'Sabor', ZONA_LIMA)).toEqual({
      tenant: 'Sabor',
      tipo: 'Factura electrónica',
      serie_numero: 'F001-00000100',
      fecha_emision: '25/11/2026',
      vence_envio_en: '28/11/2026 23:59',
      intentos: 12,
    });
  });

  it('cada tipo del cat. 01 tiene su nombre; uno desconocido llega con su código', () => {
    const nombres = ['01', '03', '07', '08', '99'].map((tipo) => variablesEnvioPorVencer({ ...carga, tipo }, 'Sabor', ZONA_LIMA).tipo);
    expect(nombres).toEqual(['Factura electrónica', 'Boleta de venta electrónica', 'Nota de crédito electrónica', 'Nota de débito electrónica', '99']);
  });

  it('un instante que no es fecha llega sin cambios', () => {
    expect(instanteDiaMesAnioHora('mañana', ZONA_LIMA)).toBe('mañana');
  });
});

describe('avisos de incidentes de seguridad de datos (spec 63)', () => {
  it('el registro lleva el código, cuántos tenants y el vencimiento en hora de Perú; nada de la descripción', () => {
    expect(variablesIncidenteRegistrado(INCIDENTE_REGISTRADO, ZONA_LIMA)).toEqual({ codigo: 'INC-2026-0001', tenants_afectados: 2, vence_en: '12/10/2026 09:00' });
  });

  it('cada umbral tiene su texto; a las 40 h quedan 8 horas (TR-CA-224)', () => {
    const aviso = (umbral_horas: number) => variablesIncidentePorVencer({ ...INCIDENTE_REGISTRADO, umbral_horas }, ZONA_LIMA).aviso;
    expect([24, 40, 48, 12].map(aviso)).toEqual([
      'Quedan 24 horas para notificar a la ANPD',
      'Quedan 8 horas para notificar a la ANPD',
      'Venció el plazo para notificar a la ANPD',
      'Revisa el plazo para notificar a la ANPD',
    ]);
  });
});

describe('avisos de solicitudes ARCO (spec 64)', () => {
  it('TR-CA-220: número, días hábiles restantes y vencimiento en dd/mm/aaaa; nada del titular', () => {
    expect(variablesArcoPorVencer({ solicitud_id: EVENTO, numero: 'ARCO-2026-00012', umbral: 80, dias_restantes: 2, vence_en: '2026-10-24' })).toEqual({
      numero: 'ARCO-2026-00012',
      dias: 2,
      vence_en: '24/10/2026',
    });
  });
});

describe('semilla 01s_not_avisos_plataforma', () => {
  const saneador = new SaneadorHtmlSanitize();

  it('trae las bases de los avisos (las cuatro de 01s y las de FE de 02g y 02k); sus cuerpos pasan el saneador sin cambios y se renderizan con las variables de su carga', async () => {
    const plantillas = await plantillasDeLaSemilla();
    expect(plantillas.map((plantilla) => plantilla.codigo).sort()).toEqual(Object.values(CODIGOS_AVISO).sort());
    const variablesPorCodigo = {
      [CODIGOS_AVISO.suscripcionPorVencer]: variablesSuscripcionPorVencer({ producto_codigo: 'REST', vigente_hasta: '2026-11-27', dias_antes: 3 }, 'Sabor'),
      [CODIGOS_AVISO.tenantSuspendido]: variablesTenantSuspendido({ estado_anterior: 'ACTIVO', motivo: 'Gracia', fecha_efectiva: '2026-11-24T15:00:00Z' }, 'Sabor', ZONA_LIMA),
      [CODIGOS_AVISO.soporteSolicitado]: variablesSoporteSolicitado({ ticket: 'SOP-1', modo: 'LECTURA', horas_solicitadas: 2 }, 'Sabor'),
      [CODIGOS_AVISO.integridadRota]: variablesIntegridadRota({ numero_roto: '7', motivo: 'HASH', modo: 'COMPLETA' }, TENANT),
      [CODIGOS_AVISO.cpeEnvioPorVencer]: variablesEnvioPorVencer(
        {
          comprobante_id: EVENTO,
          tipo: '03',
          serie: 'B001',
          numero: 7,
          fecha_emision: '2026-11-25',
          vence_envio_en: '2026-11-29T04:59:59.999Z',
          intentos: 3,
          ultimo_resultado: 'CREDENCIAL_INVALIDA',
        },
        'Sabor',
        ZONA_LIMA,
      ),
      [CODIGOS_AVISO.feResumenRechazado]: variablesResumenRechazado(
        { resumen_id: EVENTO, identificador: 'RC-20261209-1', fecha_emision: '2026-12-09', comprobantes: 3, codigo_respuesta: '2072', descripcion_respuesta: 'Versión' },
        'Sabor',
      ),
      [CODIGOS_AVISO.feBajaRechazada]: variablesBajaRechazada(
        { solicitud_id: EVENTO, tipo: '03', serie: 'B001', numero: 7, identificador: 'RC-20261209-2', codigo_respuesta: null, descripcion_respuesta: null },
        'Sabor',
      ),
      [CODIGOS_AVISO.incidenteRegistrado]: variablesIncidenteRegistrado(INCIDENTE_REGISTRADO, ZONA_LIMA),
      [CODIGOS_AVISO.incidentePorVencer]: variablesIncidentePorVencer({ ...INCIDENTE_REGISTRADO, umbral_horas: 40 }, ZONA_LIMA),
      // La arma aud (variablesConstanciaArco): NOT solo declara la plantilla.
      [CODIGOS_AVISO.arcoConstancia]: { numero: 'ARCO-2026-00012', derecho: 'acceso', recibida_en: '12/10/2026', vence_en: '09/11/2026' },
      [CODIGOS_AVISO.arcoPorVencer]: variablesArcoPorVencer({ solicitud_id: EVENTO, numero: 'ARCO-2026-00012', umbral: 80, dias_restantes: 2, vence_en: '2026-10-24' }),
      // Las arma aud (respuesta-arco.ts, spec 65).
      [CODIGOS_AVISO.arcoRespuesta]: { numero: 'ARCO-2026-00012', derecho: 'acceso', resultado: 'procede', fundamento: 'Se verificó tu identidad.', detalle: 'Adjuntamos el compilado.' },
      [CODIGOS_AVISO.arcoImprocedente]: { numero: 'ARCO-2026-00012', derecho: 'cancelación', fundamento: 'Los datos se conservan por obligación tributaria.' },
      [CODIGOS_AVISO.arcoProrroga]: { numero: 'ARCO-2026-00012', derecho: 'acceso', vence_original_en: '09/11/2026', vence_en: '07/12/2026' },
      // La arma aud al responder una cancelación ejecutada (spec 68).
      [CODIGOS_AVISO.arcoCancelacionEjecutada]: {
        numero: 'ARCO-2026-00012',
        resultado: 'procede',
        fundamento: 'Se verificó tu identidad.',
        sistemas: 'Personas: anonimizado. Facturación: 3 comprobantes conservados por obligación legal.',
      },
    };
    for (const plantilla of plantillas) {
      expect(saneador.sanear(plantilla.cuerpo)).toBe(plantilla.cuerpo);
      expect(plantilla.variables.every((variable) => variable.ejemplo !== undefined)).toBe(true);
      const variables = variablesPorCodigo[plantilla.codigo as keyof typeof variablesPorCodigo];
      expect(Object.keys(variables).sort()).toEqual(plantilla.variables.map((variable) => variable.nombre).sort());
      expect(() => renderizar(plantilla, variables)).not.toThrow();
    }
  });
});
