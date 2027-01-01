# Contrato de base de datos para SazónPOS (SPEC SP-04, SP-06, SP-07, SP-09, SP-11, SP-12b, SP-13 y SP-14)

El backend de SazónPOS comparte la base con la plataforma y se conecta con su propio rol, `sazonpos_app`. Ese rol solo puede ejecutar las 16 funciones del esquema `contrato_rest`: no lee ni escribe ninguna tabla de plataforma. Las firmas exactas están en `db/02z_contrato_rest.sql`, `db/03a_contrato_rest_organizacion.sql`, `db/03c_contrato_rest_accesos.sql`, `db/03e_contrato_rest_usuarios.sql` y `db/03g_contrato_rest_numeracion.sql`. `db/03d_contrato_rest_retiro_roles.sql` retiró `roles_usuario`, que había creado `03b`.

**Ninguna contraseña ni cadena de conexión va en este documento, en el repo ni en un chat** (regla 9 de `CLAUDE.md`).

## Qué va por SQL y qué por HTTP

| Necesidad del restaurante | Canal | Motivo |
| --- | --- | --- |
| Permisos, sucursales, parámetros, catálogos | SQL | Se leen en cada petición; una llamada HTTP suma latencia y un punto de falla |
| Correlativo interno, evento, auditoría | SQL | Se confirman o se revierten con la transacción de la venta |
| Acceso denegado | SQL | Lo escribe el guard, en su propia transacción |
| Emitir comprobantes, notas y bajas (TR-FE) | HTTP | Firma, envío a SUNAT y numeración viven en la API |
| Consultar RUC y DNI (TR-IDN) | HTTP | Cuota, caché y credenciales del proveedor viven en la API |
| Usuarios, roles, organización, series, valores de parámetros | `plataforma-admin` | Se administran con sus pantallas y reglas |

## Uso por transacción

Toda llamada va dentro de una transacción que empieza fijando el tenant. La única excepción es `contexto_sucursal`, que sirve para averiguarlo:

```ts
await dataSource.transaction(async (manager) => {
  await manager.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
  const [emitido] = await manager.query('SELECT * FROM contrato_rest.siguiente_numero($1, $2, $3)', [empresaId, 'TICKET', serie]);
  // ... guardar la venta ...
  await manager.query('SELECT contrato_rest.publicar_evento($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)', [
    eventId, sucursalId, 'PEDIDO', pedidoId, 'rest.pedido.registrado', version, 1, JSON.stringify(datos), usuarioId,
  ]);
});
```

- `tenantId` sale del token verificado. Nunca de una cabecera ni del cuerpo: el contrato confía en ese valor. Sin sesión, como en el pedido por QR, sale de `contexto_sucursal`.
- El tercer argumento de `set_config` es `true`: el valor dura solo esa transacción. Con `false` quedaría en una conexión del pooler que después usa otra petición.
- Las funciones no comprueban permisos. Antes de escribir, el guard del restaurante consulta `accesos_usuario`.
- `siguiente_numero` y `siguiente_numero_sucursal` bloquean la serie, y `registrar_auditoria` bloquea la cadena de auditoría del tenant, todas hasta el commit. Pida el número justo antes de guardar el documento, llame a la auditoría al final y no haga llamadas HTTP dentro de la transacción.

## Lecturas

Sin `app.tenant_id`, o con un tenant que no tiene suscripción REST, devuelven cero filas.

| Función | Devuelve | Notas |
| --- | --- | --- |
| `sucursales_accesibles(usuario)` | `sucursal_id, empresa_id, codigo, nombre` | Las sucursales donde el usuario tiene alguna asignación |
| `permisos_efectivos(usuario, sucursal, unidad?)` | `permiso_codigo` | `rest.*` y `plat.*`. Con la suscripción vencida no devuelve los `rest.*` |
| `accesos_usuario(usuario)` | `sucursal_id, operativa, roles, permisos` | Una fila por sucursal con una asignación vigente, **también con la sucursal inactiva o la suscripción vencida**: entonces `operativa` es falso. `roles` trae los `REST_*` predefinidos; `permisos`, solo `rest.*`, también los de roles propios. Es la que usa el guard del restaurante |
| `usuarios_sucursal(sucursal)` | `usuario_id` | Los usuarios del tenant con algún rol `REST_*` predefinido en esa sucursal, con las reglas de `accesos_usuario`. Cero filas con una sucursal de otro tenant. Solo ids: el nombre y el correo están en la copia local del restaurante, que la usa sin caché para ofrecer a quién registrar como empleado |
| `contexto_sucursal(sucursal)` | `tenant_id, empresa_id, codigo, codigo_establecimiento_sunat, zona_horaria, activo` | **No usa `app.tenant_id`.** Cero filas si la sucursal no existe o su tenant no tiene suscripción REST |
| `cajas_sucursal(sucursal)` | `unidad_id, codigo, nombre, activo` | Solo unidades `CAJA` de esa sucursal. `activo` es falso si la caja o la sucursal están inactivas |
| `versiones()` | `seguridad_tenant, seguridad_catalogo, parametros_tenant, parametros_definiciones` | Una fila. Va en la clave de la caché |
| `parametro(codigo, sucursal?)` | `valor` (jsonb), `origen` | Primero sucursal, después empresa, tenant y defecto. Una sucursal ajena se ignora: responde el valor del tenant propio |
| `catalogo_items(codigo, fecha?)` | `item_id, codigo, codigo_externo, nombre, atributos, orden, propio, estado` | Sin fecha usa la de hoy en `America/Lima`. Trae también los ítems que no están vigentes: filtre por `estado = 'VISIBLE'` para ofrecerlos |
| `tasa_igv(sucursal, fecha?)` | `numeric` | La tasa que TR-FE pone en el comprobante, como fracción: `0.18` o `0.105`. Sale del régimen del emisor de la empresa, o `GENERAL` si no hay emisor. Sin fecha usa la de hoy en `America/Lima`. La reducida tiene un ítem por año (`REDUCIDO_RESTAURANTES_2027`, 15 %). `NULL` si no hay una vigente o la sucursal es de otro tenant |

**Caché.** Incluya en la clave el tenant y sus versiones: `seguridad_tenant` y `seguridad_catalogo` para permisos y sucursales, `parametros_tenant` y `parametros_definiciones` para parámetros. Si una versión sube, la clave cambia y lo guardado deja de usarse. Las versiones no suben cuando una asignación o la suscripción llega a su fecha de fin, se bloquea un usuario o se edita una sucursal: la caché necesita también una vigencia corta. El guard del restaurante guarda `accesos_usuario` 60 segundos como máximo y no lee las versiones. `catalogo_items` no tiene versión en este contrato; si guarda sus resultados, use solo la vigencia.

**Restaurante y sucursal.** Un restaurante tiene el mismo UUID que su sucursal (ADR-21), así que su id sirve de argumento para `contexto_sucursal` y `cajas_sucursal`. `contexto_sucursal` responde a cualquiera que conozca el UUID: no prueba que quien llama pertenezca a ese tenant. Con sesión, el tenant sale del token.

El repo `project-restaurant` tiene una copia mínima de estas dos funciones, de `accesos_usuario`, `usuarios_sucursal`, `permisos_efectivos`, `parametro`, `registrar_acceso_denegado`, las tres de numeración y tasa (`03g`), `publicar_evento` y `registrar_auditoria` para sus pruebas (`backend/test/plataforma-minima.sql`). Si cambia una firma aquí, se cambia también allá.

## Escrituras

Sin `app.tenant_id`, o con un tenant que no tiene suscripción REST, fallan con `TENANT_SIN_REST`. Con la suscripción vencida funcionan, para no cortar un cierre de caja en curso.

| Función | Qué hace | Notas |
| --- | --- | --- |
| `siguiente_numero(empresa, tipo, serie)` | Devuelve `serie, numero, digitos` | Si la transacción se revierte, el número no se consume. No sirve para comprobantes SUNAT: los numera TR-FE. `numero` es `bigint`: node-postgres lo entrega como texto |
| `crear_series_sucursal(sucursal, usuario, ultimo_pedido?, ultima_compra?)` | Crea las series `PEDIDO` y `ORDEN_COMPRA` que le falten a la sucursal | Deja igual la que exista, aunque esté inactiva, y publica `serie.creada` por cada una nueva. Los dos últimos argumentos son el último número ya emitido, para una sucursal que venía numerando por su cuenta |
| `siguiente_numero_sucursal(sucursal, tipo)` | Devuelve `numero, digitos, fecha` | Solo `PEDIDO` y `ORDEN_COMPRA`. Busca la serie activa de la sucursal: no hace falta conocer su código. `fecha` es el día de la sucursal con el que se numeró; el documento arma su número con ella |
| `publicar_evento(event_id, sucursal, aggregate_type, aggregate_id, event_type, version, schema_version, payload, actor?, ip?, trace_id?)` | Deja el evento en el outbox | Solo tipos `rest.recurso.hecho`. No comprueba que el esquema del evento esté registrado. `schema_version` es `smallint`: páselo como parámetro (`$7`) o con `1::smallint`; el literal `1` da `42883` |
| `registrar_auditoria(id, accion, entidad_tipo, entidad_id, usuario, sucursal, antes, despues, motivo?, ip?, trace_id?)` | Agrega una fila a la cadena de auditoría | Solo acciones `rest.recurso.accion`. Guarda `***` en `clave`, `contrasena`, `password`, `token`, `secreto`, `secret`, `numero_documento` y `dni`, en cualquier nivel. Si `antes` o `despues` pasa de 64 KB, guarda solo `{"_truncado": true, "bytes": n}` |
| `registrar_acceso_denegado(usuario, permiso, sucursal, metodo, ruta, motivo, modo, ip?)` | Registra un `ACCESO_DENEGADO` | Va en su propia transacción, porque la petición denegada no confirma ninguna. `modo` es `SOMBRA` (se registró, pero se dejó pasar) o `PERMISOS` (se bloqueó). Acepta sucursales ajenas |

- El enmascarado depende del nombre de la clave. Otros datos personales (nombre, correo, teléfono) se guardan tal cual: no los envíe si no hacen falta.
- `payload` del evento, `motivo` y `ruta` no se enmascaran. En `ruta` va el patrón (`/payments/:id/cancel`), no la URL con sus valores.
- En `publicar_evento` y `registrar_auditoria`, `sucursal` es NULL o una sucursal del tenant.

## Eventos y auditoría del restaurante (SPEC SP-14)

Los eventos los publican triggers del restaurante (`1700000000005-eventos-a-la-plataforma.ts`), en la transacción de cada cambio. Sus esquemas están en la sección `eventos` de `rest.manifiesto.json`: se registran con `manifiesto:aplicar` **antes** de aplicar esa migración.

| Tipo | Cuándo se publica |
| --- | --- |
| `rest.pedido.registrado` | Se guarda un pedido, también por QR o en la caja |
| `rest.pedido.estado_cambiado` | Cambia el estado de un pedido, salvo si se anula |
| `rest.pedido.anulado` | Un pedido se anula, solo o al liberar su mesa |
| `rest.pago.registrado` | Se guarda un pago. Hasta SP-15 son solo los de pedidos web entregados |
| `rest.inventario.movimiento_registrado` | Se guarda un movimiento de stock: uno por insumo |

- El tenant sale de la sucursal de la fila. El usuario, de `app.usuario_id`, que el backend fija con `set_config('app.usuario_id', $1, true)`. Un pedido por QR no tiene usuario.
- Ningún evento lleva datos personales ni texto libre. Un tipo nuevo o un campo nuevo sigue la misma regla.
- La base no compara el payload con su esquema. Lo cubren las pruebas E2E del restaurante.

La auditoría la escribe el código, al final de la transacción de cada operación: `rest.pedido.anular`, `rest.atencion_mesa.anular`, `rest.caja.reembolsar`, `rest.caja.registrar_movimiento`, `rest.caja.anular_movimiento`, `rest.caja.cerrar` y `rest.inventario.ajustar_stock`. Si el evento o la auditoría fallan, la operación se revierte.

## Errores

El mensaje empieza por el código, seguido de dos puntos. Compare el código, no el texto que sigue.

| Código | SQLSTATE | Cuándo |
| --- | --- | --- |
| `TENANT_SIN_REST` | `42501` | Escritura sin `app.tenant_id` o con un tenant sin suscripción REST |
| `SUCURSAL_AJENA` | `22023` | La sucursal no es del tenant |
| `EVENTO_NO_PERMITIDO` | `22023` | El tipo de evento no tiene el formato `rest.recurso.hecho` |
| `ACCION_NO_PERMITIDA` | `22023` | La acción no tiene el formato `rest.recurso.accion` |
| `MODO_INVALIDO` | `22023` | `modo` no es `SOMBRA` ni `PERMISOS` |
| `SERIE_SUNAT_NO_PERMITIDA` | `22023` | Tipo `BOLETA`, `FACTURA`, `NOTA_CREDITO` o `NOTA_DEBITO` |
| `TIPO_NO_PERMITIDO` | `22023` | `siguiente_numero_sucursal` con un tipo distinto de `PEDIDO` y `ORDEN_COMPRA` |
| `SERIE_NO_DISPONIBLE` | `P0002` | La serie no existe, está inactiva o es de otro tenant |

- Un `event_id` o un `id` de auditoría repetido falla con `23505`: ya estaba registrado. En PostgreSQL ese error aborta toda la transacción. Para seguir después de él, haga la llamada dentro de un `SAVEPOINT`.
- `42501` sin `TENANT_SIN_REST` significa que se intentó algo fuera del contrato, por ejemplo leer una tabla de plataforma.

## Activar el rol en un ambiente

La migración crea `sazonpos_app` sin login. La activación es manual, una vez por ambiente, y la hace quien administra la base.

1. Aplicar las migraciones (`pnpm db:up:remoto`).
2. Generar una contraseña larga y aleatoria en el gestor de contraseñas, distinta en cada ambiente.
3. Conectarse con `psql` como `postgres` por la conexión de migraciones y ejecutar:

   ```
   \password sazonpos_app
   ALTER ROLE sazonpos_app LOGIN;
   ```

   `\password` la pide sin mostrarla y envía solo su hash. Evite `ALTER ROLE ... PASSWORD '...'` en el SQL Editor: el texto puede quedar en el historial y en los registros.
4. Guardar la cadena de conexión solo en el entorno del backend del restaurante:

   | Dato | Valor |
   | --- | --- |
   | Host y puerto | El del pooler del ambiente, puerto 6543 (modo transacción). El de dev está en `supabase-ambientes.md` |
   | Usuario | `sazonpos_app.<project_ref>` |
   | Base | `postgres` |
   | TLS | Obligatorio |

5. Comprobar, conectado como `sazonpos_app`:

   ```sql
   SELECT current_user;                  -- sazonpos_app
   SELECT email FROM seg.usuario;        -- debe fallar con 42501
   ```

**Rotar la contraseña:** repetir `\password sazonpos_app` y actualizar el entorno del backend. Las conexiones nuevas con la contraseña anterior fallan.

**Cortar el acceso:** `ALTER ROLE sazonpos_app NOLOGIN;`. Impide conexiones nuevas; las abiertas siguen hasta cerrarse.

**Revertir la migración:** el inverso borra `contrato_rest` y retira los privilegios del dueño, pero conserva los dos roles porque son de todo el clúster. Si el rol tenía login, lo sigue teniendo: córtelo antes.

## Qué lo protege

- `db/tests/02z_contrato_rest.test.sql`: comportamiento de las funciones y aislamiento entre tenants.
- `tools/migrar/test/db-esquemas.test.mjs`: recorre toda la base y falla si `sazonpos_app` alcanza algo más que las 16 funciones, aunque el permiso venga de `PUBLIC`.
- `db/tests/03c_contrato_rest_accesos.test.sql`: `accesos_usuario` repite condiciones de `seg`, y la prueba compara sus permisos con `permisos_efectivos`.
- `db/tests/03e_contrato_rest_usuarios.test.sql`: `usuarios_sucursal` por alcance y su aislamiento entre tenants.
- `db/tests/03g_contrato_rest_numeracion.test.sql`: series, reinicio por día de la sucursal, tasa de IGV y aislamiento entre tenants.
- `tools/migrar/test/contrato-rest-numeracion.test.mjs`: 50 transacciones simultáneas numeran sin duplicados ni huecos.
- `libs/plataforma/auditoria/test/contrato-rest.integracion.spec.ts`: el enmascarado y el tope de 64 KB son los mismos que en TR-AUD.

Una función nueva del contrato se agrega con otra migración y se suma a la lista esperada de `db-esquemas.test.mjs`.
