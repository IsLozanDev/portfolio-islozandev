# SPEC SP-20 — SazónPOS: habilitación del emisor del piloto en SUNAT

> **Status:** Implementado
> **Depends on:** SPEC 48, SPEC 49, SPEC 50, SPEC 51c, SPEC 54, SPEC 62, SPEC SP-17, SPEC SP-18, SPEC SP-19, SPEC SP-19b
> **Date:** 2027-01-02
> **Objective:** Dejar al piloto listo para emitir en SUNAT: certificado obtenido, casos del restaurante aceptados en la beta y un pase a producción que no pueda mezclar comprobantes de prueba con reales.

## Por qué existe este spec

Cubre R2-14, la fila 20 de `docs/roadmap-sazonpos.md`. El pase real no se hace aquí: el ambiente de producción lo crea SP-29 y el tenant del piloto, SP-30. Este spec deja la guía con la que se ejecutará.

El código cambia solo en el monorepo. El restaurante se usa para el humo.

Estimado: 10 h (el roadmap decía 5). La diferencia son el bloqueo del pase y los catálogos de 2027. Si se alarga, el corte es la parte de catálogos (pasos 4 y 7), que no depende del resto. La espera de SUNAT no cuenta como horas.

Lo que se encontró al leer el código y la base de dev (2027-01-02):

- **El envío usa el ambiente actual del emisor.** El comprobante no guarda con cuál se emitió. Uno de prueba en `PENDIENTE_ENVIO` saldría a SUNAT real después del pase.
- **El pase no mira si hay comprobantes.** `HabilitarProduccion` comprueba el ambiente, el simulador, la prueba y el certificado. Las series seguirían la numeración de prueba.
- **Hay un solo emisor por empresa y los comprobantes no se borran.** Negar el pase sin impedir la emisión previa dejaría a la empresa en beta para siempre.
- **Cambiar la clave SOL en `VERIFICADO` invalida la prueba.** En `PRODUCCION` no. Como la beta usa `MODDATOS`, la clave real se carga después del pase.
- **SP-17 a SP-19b se probaron con el emisor `SIMULADO`.** A la beta solo fueron boletas y facturas armadas por script, sin caja, API ni nota de crédito del restaurante.
- **El emisor de `rincon-del-blady` en dev** está `VERIFICADO` con `SIMULADO` y tiene 19 comprobantes, todos `ACEPTADO`. Cambiar de proveedor no deja envíos a medias.
- **Dev tiene los catálogos 01, 10 y 51 anteriores a la RS 000048-2026**, vigente desde el 2027-01-01.

## Alcance

**Entra:**

- Donde `FE_PRODUCCION_PERMITIDA=true`, solo emite un emisor en `PRODUCCION`.
- El pase responde 409 si la empresa ya tiene comprobantes.
- Comando local que revisa un `.pfx`: si abre, de qué RUC es y cuándo vence.
- Trámite del piloto: certificado digital y usuario secundario SOL.
- Casos del restaurante en la beta de SUNAT, desde la caja, en dev.
- Catálogos 01, 10 y 51 con la RS 000048-2026, en los CSV y en dev.
- Guía del pase a producción, para SP-30 y SP-31.

**Fuera de alcance (otros specs):**

- Ejecutar el pase y emitir el primer comprobante real: SP-30 y SP-31.
- Crear el ambiente de producción: SP-29.
- Catálogos de 2027 en staging y producción: SP-27 y SP-29.
- Guardar el ambiente en cada comprobante.
- Volver de `PRODUCCION` a `BETA`.
- Comprobar que el certificado lo emitió una entidad acreditada. Lo valida SUNAT en producción.
- ICBPER y resumen diario desde el restaurante.
- Alcance por sucursal de `PLAT_CAJA`: SP-30.

## Modelo de datos

Sin tablas, migraciones, permisos, eventos ni variables nuevas. El manifiesto PLAT sigue en 1.55.0 y el REST en 1.7.0.

Los catálogos cambian por importación, no por migración:

| Catálogo | Archivo | Filas | Cambio | `version_oficial` |
|---|---|---|---|---|
| `TIPO_COMPROBANTE` (01) | `tipo_comprobante.csv` | 40 → 41 | Alta de `25` «Documento de atribución». `56` pasa a «Comprobante de pago SEAE / DAE-SEAE» | `RS-000048-2026` |
| `TIPO_NOTA_DEBITO` (10) | `tipo_nota_debito.csv` | 5 → 6 | `03` pasa a «Otros conceptos». Alta de `13` «Penalidades» | `RS-000048-2026` |
| `TIPO_OPERACION` (51) | `tipo_operacion.csv` | 30 | `0101` pasa a «Venta interna no sujeta a Detracción, Retención o Percepción» | `RS-000048-2026` |

Las filas finales se confirman contra el anexo IX de la resolución al regenerar.

## Comportamiento

### Quién puede emitir

Aplica a `POST /v1/fe/comprobantes` y a las notas.

| `FE_PRODUCCION_PERMITIDA` | Emisor `VERIFICADO` | Emisor `PRODUCCION` |
|---|---|---|
| `false` (dev, staging) | Emite a la beta, como hoy | Emite, como hoy |
| `true` (producción) | 409 `EMISOR_NO_HABILITADO` | Emite con validez |

- La prueba del emisor (`BP01`) no cambia: no crea un comprobante y se puede repetir.
- El worker no cambia. Un comprobante que ya existe se sigue enviando igual.
- En el restaurante no cambia nada. Ya trata `EMISOR_NO_HABILITADO`: la venta se cobra y el comprobante queda `POR_EMITIR`.

### Pase a producción

`POST /v1/fe/emisores/{empresaId}/produccion` suma una comprobación. El orden queda así:

1. El ambiente lo permite: `PRODUCCION_NO_PERMITIDA`.
2. No es el simulador: `PROVEEDOR_SIMULADO_EN_PRODUCCION`.
3. **Nuevo:** la empresa no tiene comprobantes, en ningún estado ni de ningún tipo: 409 `EMISOR_CON_COMPROBANTES`.
4. Prueba aceptada en las últimas 24 h: `PRUEBA_BETA_REQUERIDA`.
5. Certificado vigente: `CERTIFICADO_VENCIDO`.

La comprobación corre en la misma transacción que el pase. No hace falta bloquear la emisión: donde el pase se permite, un emisor sin pasar no emite.

La tarjeta «Producción» muestra el error con este texto: «Esta empresa ya emitió comprobantes de prueba y no puede pasar a producción.»

### Revisar un certificado

```
pnpm fe:certificado:revisar <ruta del .pfx> <RUC>
```

- Lee la clave de la variable de entorno `FE_CERTIFICADO_CLAVE`. No la acepta como argumento, para que no quede en el historial.
- Usa el mismo lector y las mismas reglas que la carga del emisor.
- Si sirve, imprime el RUC, la fecha de vencimiento, los días que le quedan y la huella SHA-256. Termina con código 0.
- Si no sirve, imprime el código del error, como `CERTIFICADO_OTRO_RUC`, y termina con 1.
- No se conecta a la base ni a la red y no escribe archivos. Nunca imprime la clave ni la ruta.

### Trámite del piloto

Lo hace el titular, o el usuario con su autorización, en SUNAT Operaciones en Línea. Claude no entra a SOL ni recibe la Clave SOL.

1. **Confirmar los requisitos vigentes** del Certificado Digital Tributario gratuito en `cpe.sunat.gob.pe/certificado-digital-tributario`. SUNAT puede emitirlo hasta el 2027-12-31. Una norma de 2020 pedía ventas de hasta 300 UIT: hay que ver si sigue.
2. **Pedir el certificado.** Si el piloto no cumple, se compra a una entidad acreditada.
3. **Revisar el archivo** con `fe:certificado:revisar`.
4. **Crear el usuario secundario SOL** con el perfil de envío de comprobantes por servicio web. Sin él, SUNAT responde 0111.
5. **Guardar** el `.pfx`, su clave y el usuario SOL en el gestor de contraseñas del usuario. No van al repo, a dev, a staging ni al chat.

El alta como emisor en el SEE-Del Contribuyente y el registro del certificado en SOL se hacen cerca del pase. La guía los incluye.

Con un contador se confirman tres puntos, que quedan anotados con su respuesta o como pendientes de SP-30:

- El régimen de IGV del piloto: general o reducido de restaurantes.
- Si debe usar OSE en lugar del SEE-Del Contribuyente.
- Si SazónPOS debe inscribirse como PSE.

### Casos en la beta

En dev, tenant `rincon-del-blady`, con API, worker, backend en modo `PERMISOS` y frontend locales. La empresa conserva su RUC. El emisor pasa a `SUNAT` con `MODDATOS` y un `.pfx` autofirmado para ese RUC, creado en el scratchpad.

| # | Caso | Cómo |
|---|---|---|
| 1 | Boleta sin datos del cliente | Caja, como cajero |
| 2 | Boleta con DNI | Caja, como cajero |
| 3 | Factura a un RUC | Mesa, como cajero |
| 4 | Nota 07 de la boleta del caso 1, por un plato | Reembolso, como encargado |
| 5 | Nota 01 de la factura del caso 3, completa | Reembolso, como encargado |
| 6 | Boleta con el régimen reducido de restaurantes | Caja, con el régimen del emisor cambiado y devuelto al terminar |

Cada uno debe quedar `ACEPTADO` o `ACEPTADO_CON_OBSERVACIONES`, con su XML y su CDR. Las observaciones se anotan con su código.

Al terminar, y sin envíos pendientes, el emisor vuelve a `SIMULADO` y se repite su prueba. Así los siguientes specs no dependen de que la beta responda.

### Guía del pase

Sección 45 de `docs/ops/supabase-ambientes.md`. La ejecuta SP-30 o SP-31, en este orden:

1. **Antes:** catálogos de 2027 importados, empresa con domicilio fiscal y ubigeo, sucursal principal con anexo `0000`, `FE_PRODUCCION_PERMITIDA=true`, `FE_SIMULADO_PERMITIDO=false` y `rest.comprobante.emitir_al_cobrar` apagado.
2. Series `B001`, `F001`, `BC01` y `FC01` en 1. Si el piloto ya usó alguna con otro sistema, se eligen otras.
3. Alta como emisor en el SEE-Del Contribuyente y certificado registrado en SOL.
4. Emisor `SUNAT` con el régimen confirmado, `MODDATOS` y el certificado real. Prueba en beta aceptada.
5. Pase a producción desde `plataforma-admin`, con segundo factor.
6. **De inmediato**, usuario secundario y clave SOL reales. El emisor sigue en `PRODUCCION`.
7. Encender `emitir_al_cobrar` y cobrar una venta real pequeña con boleta. Debe quedar `ACEPTADO` con CDR.
8. Consultar esa boleta en el portal de SUNAT.

La guía también dice qué hacer si falla:

| Falla | Qué hacer |
|---|---|
| 0102 a 0106, 0111 a 0113 | Corregir el usuario, la clave o el perfil y reenviar desde el monitor. El comprobante conserva su número |
| SUNAT rechaza el certificado | Apagar `emitir_al_cobrar`, cargar otro certificado y reenviar |
| La primera boleta sale `RECHAZADO` | Apagar `emitir_al_cobrar` y revisar el código antes de seguir vendiendo con comprobante |

El pase no se revierte. Apagar `emitir_al_cobrar` detiene la emisión y la caja sigue cobrando.

## Archivos

`libs/plataforma/comprobantes/`:

```
src/domain/emisor.ts                                              cambia (emitir exige PRODUCCION según el ambiente)
src/domain/errores.ts                                             cambia (EMISOR_CON_COMPROBANTES)
src/application/{emitir-comprobante,emitir-nota}.ts               cambian (reciben las reglas del entorno)
src/application/habilitar-produccion.ts                           cambia
src/application/dependencias-fe.ts                                cambia
src/application/ports/comprobantes-de-empresa.ts                  nuevo: si la empresa tiene alguno
src/infrastructure/typeorm/comprobantes-de-empresa.repositorio.ts nuevo
src/interface/{emisores,comprobantes}.controller.ts               cambian (OpenAPI)
src/comprobantes.module.ts, src/index.ts                          cambian
test/                                                             dominio, casos de uso, HTTP e integración
```

Otros del monorepo:

```
libs/plataforma/comprobantes-ui/src/lib/models/mensajes-emisor.ts (y su prueba)   cambia
apps/api/src/cli/revisar-certificado.ts (y su prueba)                             nuevos
package.json                                                                      cambia (fe:certificado:revisar)
docs/datos-oficiales/{tipo_comprobante,tipo_nota_debito,tipo_operacion}.csv       cambian
docs/datos-oficiales/FUENTES.md                                                   cambia
docs/ops/supabase-ambientes.md                                                    cambia (secciones 17, 20 y 45, evidencia)
docs/roadmap-sazonpos.md, docs/spec-context/sazonpos/README.md                    cambian
specs/SazonPOS/SP-19b-cc09-reembolso-ui.md                                        cierre pendiente del CI
```

## RF y RNF

| ID | Cobertura |
|---|---|
| TR-RF-052 | Pasos 4 y 5: prueba y pase, con la comprobación nueva |
| TR-RF-053 | Quién puede emitir según el ambiente |
| REST-RF-067, 068 y 069 | Boleta, factura y nota de crédito aceptadas por la beta desde la caja |

RNF propios: TR-RNF-010 (aislamiento), 011 y 113 (secretos), 017 (conformidad con SUNAT), 025 (cobertura) y 026 (logs sin datos personales).

UI: solo cambia un mensaje en la página del emisor del spec 62. No hay pantalla nueva ni pantalla tipo.

## Plan de implementación

Rama: `spec-SP-20-fe-habilitacion-emisor-piloto`. Los commits y el PR van al final.

1. **Iniciar el trámite.** El usuario confirma los requisitos y pide el certificado. Corre en paralelo con los demás pasos.
2. **Emisión según el ambiente.** Regla en el dominio, entorno en las dos emisiones y pruebas.
3. **Bloqueo del pase.** Puerto, repositorio, error, OpenAPI y mensaje de la UI, con prueba de integración entre dos tenants.
4. **Catálogos.** Regenerar los tres CSV desde el anexo IX, comprobar el SHA-256 del PDF con `FUENTES.md` y previsualizar sin filas inválidas.
5. **Comando del certificado**, con pruebas sobre `.pfx` de prueba.
6. **Revisión local.** `code-simplifier` sobre lo modificado y revisión de su diff. `npx nx run-many -t lint test -p` con los proyectos tocados.
7. **Importar en dev**, con autorización: los tres catálogos, por la API y con segundo factor.
8. **Casos en la beta**, con autorización: cambiar el emisor, correr los seis casos y devolverlo a `SIMULADO`. Los comprobantes, los reembolsos y las notas no se borran. Al cajero de prueba se le da `PLAT_SUPERVISOR_CAJA` para los casos 4 y 5 y se le quita al terminar.
9. **Mensaje del pase en el navegador** con Playwright y la respuesta 409 simulada, porque dev no permite el pase. En tema claro y oscuro, a 1280 y a 600 px.
10. **Certificado del piloto.** El usuario corre el comando en su equipo e informa solo el resultado y el vencimiento.
11. **Documentos.** Guía del pase, evidencia, horas reales, estado del spec y roadmap:
    - Poner en la fila 20 que el pase se ejecuta en SP-30 o SP-31.
    - Anotar en SP-27 y SP-29 los catálogos de 2027, y en SP-30 la guía y lo que diga el contador.
    - Marcar en SP-19b el criterio del CI: #26 del restaurante y #132 de este repo.
12. **Commits y PR.** Confirmación antes del `git push`. CI en verde.

## Criterios de aceptación

Emisión y pase (pruebas automáticas):

- [x] Con `FE_PRODUCCION_PERMITIDA=true`, un emisor `VERIFICADO` recibe 409 `EMISOR_NO_HABILITADO` al emitir una boleta, una factura o una nota, y no consume número.
- [x] Con `FE_PRODUCCION_PERMITIDA=true`, un emisor en `PRODUCCION` emite.
- [x] Con `FE_PRODUCCION_PERMITIDA=false`, un emisor `VERIFICADO` emite igual que antes.
- [x] Con `FE_PRODUCCION_PERMITIDA=true`, la prueba de un emisor `CONFIGURADO` lo deja `VERIFICADO`.
- [x] El pase de una empresa con un comprobante responde 409 `EMISOR_CON_COMPROBANTES`, sea cual sea su estado. El emisor no cambia y no se publica ningún evento.
- [x] El pase de una empresa sin comprobantes, con prueba y certificado vigentes, la deja en `PRODUCCION`.
- [x] Los comprobantes de otra empresa u otro tenant no impiden el pase.
- [x] Cambiar el usuario y la clave SOL de un emisor en `PRODUCCION` no cambia su estado.
- [x] La tarjeta «Producción» muestra el texto de `EMISOR_CON_COMPROBANTES`.

Comando del certificado (pruebas automáticas):

- [x] Un `.pfx` vigente del RUC indicado termina en 0 e imprime RUC, vencimiento, días y huella.
- [x] Uno de otro RUC, uno vencido, una clave incorrecta y un archivo que no es `.pfx` terminan en 1 con su código.
- [x] La salida no contiene la clave ni la ruta. Sin `FE_CERTIFICADO_CLAVE`, pide definirla y termina en 1.

Catálogos:

- [x] La previsualización de los tres CSV da 0 filas inválidas y 0 bajas.
- [x] En dev, las tres importaciones terminan `APLICADA` con `RS-000048-2026`, y los cambios coinciden con la tabla del modelo de datos.
- [x] `FUENTES.md` ya no los marca como pendientes.

Beta de SUNAT (dev):

- [x] Los seis casos quedan aceptados, con XML y CDR guardados.
- [x] La evidencia tiene el número, el código de respuesta y las observaciones de cada uno.
- [x] El emisor vuelve a `SIMULADO` y `VERIFICADO`, con su régimen anterior y sin comprobantes en `PENDIENTE_ENVIO`.

Piloto:

- [ ] `fe:certificado:revisar` termina en 0 con el certificado y el RUC del piloto.
- [ ] El usuario confirma que creó el usuario secundario SOL con su perfil de envío.
- [x] Los tres puntos del contador tienen respuesta o figuran como pendientes en SP-30.
- [ ] Ni el repo ni los ambientes de dev y staging contienen el `.pfx` real del piloto, su clave ni la Clave SOL. El RUC sí está: es el de la empresa registrada en dev desde SP-06.

Cierre:

- [x] La sección 45 tiene los ocho pasos del pase y qué hacer si falla.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.
- [ ] El CI del PR termina en verde.

## Decisiones

Del usuario (2027-01-02):

- **Sí:** dejar el pase preparado y ejecutarlo en SP-30 o SP-31. **No:** esperar a producción ni abrir un SP-20b.
- **Sí:** negar el pase si la empresa ya emitió. **No:** mirar solo los pendientes, porque la numeración real seguiría a la de prueba. **No:** dejarlo solo en la guía.
- **Sí:** en producción no se emite antes del pase. Evita que una venta deje a la empresa bloqueada en beta.
- **Sí:** casos desde la caja en dev. **No:** otra empresa ni solo el script.
- **Sí:** el RUC que ya tiene la empresa en dev. Es el real del piloto (confirmado al implementar). El certificado y la Clave SOL reales no llegan a dev.
- **Sí:** el cierre exige el certificado obtenido y revisado.
- **Sí:** los catálogos de 2027 entran aquí. **No:** dejarlos como tarea aparte.

Propuestas al redactar, para revisar antes de aprobar:

- **Sí:** reutilizar `EMISOR_NO_HABILITADO`. El restaurante ya lo trata.
- **Sí:** decidir por `FE_PRODUCCION_PERMITIDA`. **No:** una variable nueva, porque las dos dirían lo mismo.
- **Sí:** pasar con `MODDATOS` y cargar la clave real después. **No:** probar la clave real en la beta: SUNAT indica `MODDATOS` para ese servicio, y no encontré confirmación de que acepte otra.
- **Sí:** un caso con el régimen reducido. Es probable en un restaurante y no hay evidencia de que la beta lo haya aceptado.
- **Sí:** devolver el emisor de dev a `SIMULADO`. **No:** dejarlo en la beta, que es más lenta y puede no responder.
- **Sí:** la clave del certificado por variable de entorno. **No:** por argumento.
- **No:** guardar el ambiente en cada comprobante. Con las dos barreras no hace falta, y exige una migración.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| SUNAT demora el certificado | El trámite es el paso 1. El código y la beta avanzan sin él, y el spec queda abierto |
| El piloto no califica para el certificado gratuito | Se compra a una entidad acreditada. El costo lo decide el usuario |
| La beta no responde el día del humo | Los casos quedan pendientes y se dice así. No se reemplazan con el simulador |
| La beta rechaza la tasa del régimen reducido | Se anota el código y se resuelve antes de SP-30. Si el arreglo es grande, va en otro spec |
| La clave SOL real se prueba recién en producción | La primera venta es pequeña y controlada. Un error de credencial deja el comprobante pendiente, sin perder el número |
| Entre el pase y la clave real se emite con `MODDATOS` | `emitir_al_cobrar` sigue apagado hasta el paso 7 de la guía |
| El UAT de SP-30 necesita comprobantes antes del pase | En producción ya no se puede. Se prueban en staging, y se anota en SP-30 |
| El certificado vence sin que nadie lo note | Ya existe el aviso de certificados por vencer. La guía pide comprobar a quién le llega |

## Lo que **no** entra en este spec

- El pase real y el primer comprobante con validez (SP-30 y SP-31).
- El ambiente de producción (SP-29).
- Catálogos de 2027 en staging y producción (SP-27 y SP-29).
- El ambiente guardado en cada comprobante.
- Volver de producción a beta.
- Validar la entidad que emitió el certificado.
- ICBPER y resumen diario desde el restaurante.
- Alcance por sucursal de `PLAT_CAJA` (SP-30).

Cada uno, si llega, va en su propio spec.
