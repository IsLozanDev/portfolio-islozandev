# SPEC 132 — Agente local: enrolamiento con código de un solo uso y canal con la nube

> **Status:** Implementado
> **Depends on:** SPEC 03, SPEC 06, SPEC 11, SPEC 15b, SPEC 15c, SPEC 15d, SPEC 17a, SPEC 17c, SPEC 20a, SPEC 21, SPEC 72
> **Date:** 2027-01-02
> **Objective:** Que un equipo Windows de una sucursal se enrole con un código de un solo uso, mantenga un canal seguro con la nube y se vea «En línea» en `plataforma-admin`.

## Por qué existe este spec

Fila 132 de `docs/roadmap-specs.md` (TR-RF-134), adelantada por `docs/roadmap-sazonpos.md` (fase 5). Es la base de la impresión térmica: el 133 imprime por este canal y SP-22 lo usa en el restaurante. Contexto: `docs/spec-context/tr-edge/edge-enrolamiento-impresion.md`, parte A.

Estimado: 18 h (el roadmap decía 9-10). Pasa el tope de 10 h. El usuario decidió hacerlo en un solo spec.

Lo que hay en el código hoy (revisado al redactar):

- No existe nada de edge: ni lib, ni esquema, ni `apps/edge`. Tampoco hay Socket.IO en el monorepo.
- La API corre con 2 réplicas en staging. Quien consulta la lista puede caer en una réplica distinta de la que tiene la conexión del agente.
- Railway no facilita mTLS. El «certificado de cliente» del SRS se cumple con un par de llaves.
- `PermisoGuard` evalúa los permisos en la sucursal de `X-Sucursal-Id`, la activa en el shell.
- `LimiteTasaGuard` cuenta en memoria, por réplica. La API no configura `trust proxy`, así que detrás de Railway la IP puede ser la del proxy.
- `libs/shared/contracts` existe y está vacía.
- El manifiesto PLAT está en 1.55.0, con 75 permisos. La última migración es `03i`.
- El spec 07 (`@Permiso`) está implementado, pero no tiene archivo en `specs/`. Por eso no figura en las dependencias.

## Alcance

**Entra:**

- Lib `libs/plataforma/edge` (TR-EDGE) con el esquema `edge`.
- Generar un código de activación para la sucursal activa.
- Canjear el código desde el equipo, que registra su llave pública.
- Canal Socket.IO iniciado por el agente, autenticado con su llave y válido con varias réplicas.
- Estado del agente: En línea, Fuera de línea, Revocado o Sin datos.
- Revocar un agente y cortar su conexión al instante.
- App `apps/edge` para Windows: enrolar, conectarse, reconectar sola y correr como servicio.
- Paquete `.zip` con Node incluido y scripts para instalar y desinstalar.
- Pantalla «Agentes locales» en `plataforma-admin`.

**Fuera de alcance (otros specs):**

- Impresoras, destinos, trabajos de impresión y cajón: 133.
- Cómo pide una impresión un backend de producto fuera del monorepo: 133.
- Latido con métricas, alerta SIN_DATOS y vista del parque en `plataforma-consola`: 134.
- Serie offline, caché local y cola sin internet: 135, 136 y 137.
- Actualización remota y anillos: 138. Hasta entonces se reinstala a mano.
- Linux, instalador gráfico, firma de código y página de descarga.
- Renombrar un agente o moverlo de sucursal: se revoca y se enrola otra vez.

## Modelo de datos

Migración `db/03j_edge.sql` (letra tentativa: la siguiente libre al implementar), con inverso y prueba SQL:

```sql
CREATE SCHEMA edge;

CREATE TABLE edge.agente (
  id                  uuid         PRIMARY KEY,
  tenant_id           uuid         NOT NULL,
  sucursal_id         uuid         NOT NULL,
  nombre_equipo       varchar(60)  NOT NULL CHECK (char_length(nombre_equipo) >= 1),
  sistema_operativo   varchar(80)  NOT NULL,
  version_agente      varchar(20)  NOT NULL,
  llave_publica       jsonb        NOT NULL,         -- JWK EC P-256, sin la parte privada
  huella_llave        char(43)     NOT NULL UNIQUE,  -- huella JWK (RFC 7638) en base64url
  enrolado_en         timestamptz  NOT NULL,
  ultima_conexion_en  timestamptz  NULL,
  revocado_en         timestamptz  NULL,
  revocado_por        uuid         NULL,
  version             bigint       NOT NULL DEFAULT 0,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, sucursal_id) REFERENCES org.sucursal (tenant_id, id),
  CHECK ((revocado_en IS NULL) = (revocado_por IS NULL))
);
CREATE INDEX ix_agente_sucursal ON edge.agente (tenant_id, sucursal_id, enrolado_en DESC);

CREATE TABLE edge.codigo_activacion (
  id            uuid         PRIMARY KEY,
  tenant_id     uuid         NOT NULL,
  sucursal_id   uuid         NOT NULL,
  codigo_hash   char(64)     NOT NULL UNIQUE,        -- SHA-256 en hexadecimal
  generado_por  uuid         NOT NULL,
  generado_en   timestamptz  NOT NULL,
  vence_en      timestamptz  NOT NULL,
  usado_en      timestamptz  NULL,
  agente_id     uuid         NULL,
  anulado_en    timestamptz  NULL,
  FOREIGN KEY (tenant_id, sucursal_id) REFERENCES org.sucursal (tenant_id, id),
  FOREIGN KEY (tenant_id, agente_id) REFERENCES edge.agente (tenant_id, id),
  CHECK ((usado_en IS NULL) = (agente_id IS NULL)),
  CHECK (usado_en IS NULL OR anulado_en IS NULL)
);
-- Un solo código abierto por sucursal.
CREATE UNIQUE INDEX ux_codigo_abierto ON edge.codigo_activacion (tenant_id, sucursal_id)
  WHERE usado_en IS NULL AND anulado_en IS NULL;
```

- RLS forzada por `app.tenant_id` en las dos tablas, sin borrado, y sin acceso para `anon` ni `authenticated` (regla 8).
- Dos funciones `SECURITY DEFINER` con dueño `org_lector`, `search_path` vacío y `EXECUTE` solo para el rol de la API. Solo leen, porque quien llama todavía no tiene tenant:
  - `edge.codigo_por_hash(p_hash)`: id, tenant, sucursal y si el tenant y la sucursal operan.
  - `edge.agente_para_conexion(p_agente)`: tenant, sucursal, llave pública, si está revocado y si el tenant y la sucursal operan.
- Un tenant opera en `PRUEBA` o `ACTIVO`. Una sucursal opera si está activa.
- «En línea» no se guarda en la base. Vive en Redis y se calcula al consultar.

### Redis

| Clave o canal | Contenido | Vigencia |
|---|---|---|
| `edge:presencia:<agenteId>` | Id del socket vigente | 90 s, renovada cada 30 s |
| `edge:jti:<jti>` | Marca de token ya usado | 2 min |
| Canales del adaptador de Socket.IO | Mensajes entre réplicas | — |

### Permisos, eventos y auditoría

- **Manifiesto PLAT 1.55.0 → 1.56.0:** permiso `plat.edge.enrolar`, con alcance mínimo `SUCURSAL` y sensible. Lo recibe `PLAT_PROPIETARIO`. El tenant puede asignarlo a un encargado con un rol propio.
- **Opción de menú** `plat.organizacion.agentes`: «Agentes locales», ruta `/admin/agentes`, en Organización.
- **Eventos por outbox**, con su esquema registrado (spec 72):
  - `edge.agente.enrolado`: `agente_id`, `sucursal_id`, `version_agente`.
  - `edge.agente.revocado`: `agente_id`, `sucursal_id`.
- **Auditoría** con `AuditoriaPort`: generar código, enrolar y revocar. En el enrolamiento, el actor es quien generó el código.
- El nombre del equipo puede contener el de una persona. No va en eventos ni en logs.

## API

| Ruta | Acceso | Qué hace |
|---|---|---|
| `POST /v1/edge/codigos-activacion` | `plat.edge.enrolar` | Crea el código de la sucursal activa y anula el anterior sin usar |
| `GET /v1/edge/agentes` | `plat.edge.enrolar` | Agentes de la sucursal activa, los revocados al final |
| `POST /v1/edge/agentes/:id/revocar` | `plat.edge.enrolar` | Revoca y corta la conexión. Repetirlo no cambia nada |
| `POST /v1/edge/enrolamientos` | `@Publico`, 10 por minuto | Canjea el código |
| Socket.IO, path `/v1/edge/canal` | Token del agente | Canal con la nube, solo transporte WebSocket |

```ts
// POST /v1/edge/codigos-activacion → 201. El código se muestra una sola vez.
interface CodigoActivacion { codigo: string; vence_en: string }

// GET /v1/edge/agentes → 200
interface AgenteListado {
  id: string;
  nombre_equipo: string;
  sistema_operativo: string;
  version_agente: string;
  estado: 'EN_LINEA' | 'FUERA_DE_LINEA' | 'REVOCADO' | 'SIN_DATOS';
  enrolado_en: string;
  ultima_conexion_en: string | null;
  revocado_en: string | null;
}

// POST /v1/edge/enrolamientos
interface SolicitudEnrolamiento {
  codigo: string;
  nombre_equipo: string;
  sistema_operativo: string;
  version_agente: string;
  llave_publica: { kty: 'EC'; crv: 'P-256'; x: string; y: string };
}
interface RespuestaEnrolamiento { agente_id: string; sucursal_nombre: string; hora_servidor: string }

// Autenticación al abrir el canal (handshake.auth)
interface AutenticacionCanal {
  token: string;
  protocolo: 1;
  version_agente: string;
  sistema_operativo: string;
}
```

Los contratos que comparten la API y el agente van en `libs/shared/contracts/src/edge`.

### Errores

| Código | Dónde | Cuándo |
|---|---|---|
| `CODIGO_INVALIDO` | 422 al canjear | No existe, venció, se usó, se anuló, o su tenant o sucursal no opera. Mensaje: «Código inválido o usado» |
| `LLAVE_INVALIDA` | 422 al canjear | No es una llave pública P-256 válida, o trae la parte privada |
| `SUCURSAL_INACTIVA` | 422 al generar | La sucursal activa está desactivada |
| `DEMASIADAS_SOLICITUDES` | 429 al canjear | Pasó el límite |
| `TOKEN_INVALIDO` | Canal | Firma, destinatario o vigencia incorrectos, token repetido o agente inexistente. Incluye `hora_servidor` |
| `AGENTE_REVOCADO` | Canal | Revocado |
| `AGENTE_SUSPENDIDO` | Canal | El tenant o la sucursal no operan |
| `PROTOCOLO_NO_SOPORTADO` | Canal | La versión del protocolo no es la que espera la API |
| `NO_DISPONIBLE` | Canal | Falló Redis o la base |

Un agente de otra sucursal o de otro tenant responde 404. Un formato incorrecto responde 400. El canje no distingue por qué falla un código.

## Comportamiento

### Código de activación

- Tiene 8 caracteres de `23456789ABCDEFGHJKMNPQRSTUVWXYZ`, generados con `crypto`. No usa 0, 1, I, L ni O, que se confunden.
- Vence a los 30 minutos y sirve una vez. Se aceptan minúsculas, espacios y guiones.
- Solo se guarda su hash. Ni el código ni el hash se escriben en logs.

### Canje

1. El agente crea su par de llaves y lo guarda **antes** de enviar el código.
2. La API busca el código por su hash y abre una transacción en el tenant encontrado.
3. Marca el código como usado con una condición: sin usar, sin anular y sin vencer. Si no cambia ninguna fila, responde `CODIGO_INVALIDO`.
4. En la misma transacción crea el agente, el evento y la auditoría.

Si la respuesta se pierde, el agente repite el canje con la misma llave y recibe el mismo `agente_id`. Otro equipo con el mismo código recibe `CODIGO_INVALIDO`.

### Conexión

- El agente firma un token ES256 por cada intento: `sub` con su id, `aud` `plataforma-edge`, `jti` único y 60 s de vigencia.
- La API lo valida en un middleware de Socket.IO (`server.use`), antes de aceptar mensajes. NestJS no espera a `handleConnection`, así que ahí no sirve como barrera.
- **Reloj desajustado:** ante `TOKEN_INVALIDO`, el agente calcula la diferencia con `hora_servidor` y reintenta una vez en el acto.
- Al conectar se actualizan `ultima_conexion_en`, `version_agente` y `sistema_operativo`. Al desconectar, `ultima_conexion_en`.
- Si el mismo agente abre otra conexión, queda la nueva y se cierra la anterior. Cerrar la anterior no borra la presencia de la nueva.
- Mientras dura la conexión, la API revalida al agente cada 5 minutos. Un tenant suspendido o una sucursal desactivada se corta en ese plazo.
- El adaptador de Redis permite cerrar la conexión o enviar un mensaje desde cualquier réplica. El 133 lo usa para imprimir.

### Estado

| Estado | Cuándo |
|---|---|
| Revocado | Tiene `revocado_en` |
| En línea | Hay presencia en Redis |
| Fuera de línea | No hay presencia |
| Sin datos | Redis no responde. La lista se muestra igual |

Un equipo apagado de golpe pasa a «Fuera de línea» en 90 segundos como máximo.

### Revocar

- Es definitivo. Para volver, el equipo se enrola con un código nuevo y aparece como otro agente.
- La conexión se corta después de confirmar la transacción. Si ese corte falla, lo hace la revalidación de 5 minutos.

### Agente (`apps/edge`)

| Comando | Qué hace |
|---|---|
| `enrolar --codigo --url --nombre` | Crea las llaves, canjea el código y guarda la credencial. `--nombre` toma el del equipo por defecto |
| `ejecutar` | Abre el canal y lo mantiene. Es lo que corre el servicio |
| `estado` | Muestra agente, sucursal, URL y versión, sin la llave |

- **Credencial:** en `%ProgramData%\Vitrina\Edge`, cifrada con DPAPI de Windows a nivel de equipo. Solo la leen Administradores, SYSTEM y la cuenta del servicio.
- **Conexión:** exige `https`, salvo `localhost`. Siempre sale del local y no abre puertos.
- **Reconexión:** sin límite de intentos, con espera de 1 s hasta 60 s y variación aleatoria.
- **Revocado:** deja de conectarse, lo anota en el log y sigue en pie, para que Windows no lo reinicie en bucle.
- **Suspendido o protocolo no soportado:** reintenta cada 5 minutos.
- **Ya enrolado:** `enrolar` se niega, salvo con `--reemplazar`.
- **Logs:** JSON con rotación. Sin código, token ni llave.

### Instalación

- `nx run edge:empaquetar` arma `vitrina-edge-<versión>-win-x64.zip` con el agente, Node 24 y WinSW, que lo registra como servicio. Las versiones van fijas y se verifica su SHA-256 al descargarlas.
- `instalar.ps1`, como administrador: copia los archivos, pide el código, enrola y registra el servicio «Vitrina Edge» con la cuenta `LocalService`. Arranca con Windows y se reinicia si falla.
- Si el enrolamiento falla, no registra el servicio y muestra el motivo.
- `desinstalar.ps1` quita el servicio y los archivos. La credencial se borra solo con `-BorrarCredencial`. El agente se revoca desde la pantalla.

### Pantalla «Agentes locales»

Parte de la pantalla tipo **lista** del canvas. Cambia en que trabaja sobre la sucursal activa y se actualiza sola.

- Tabla `vit-tabla`: equipo, estado, sistema, versión y última conexión. En celular: equipo, estado y última conexión.
- Estado con `vit-chip-estado`: En línea `exito`, Fuera de línea `advertencia`, Revocado y Sin datos `neutro`.
- Bajo el título se lee de qué sucursal son. Al cambiarla en el shell, la lista se recarga.
- Se actualiza cada 15 segundos mientras la pestaña del navegador está visible.
- **«Generar código»** abre el panel lateral con el código en grande, «Copiar», el tiempo restante y los pasos de instalación. Al vencer ofrece generar otro. Si hay uno sin usar, avisa antes que quedará anulado.
- Con el panel abierto, cuando aparece un agente nuevo muestra «CAJA-PC quedó enrolado».
- **«Revocar»** pide confirmación con `AvisosService`, dice que el equipo dejará de funcionar y usa `vit-destructivo`.
- Sin agentes: `vit-estado-vacio` con «Generar código».
- Si falta el segundo factor, lo pide el flujo actual de permisos sensibles.

## Archivos

```
db/03j_edge.sql, db/rollback/03j_edge.sql, db/tests/03j_edge.test.sql     nuevos
libs/shared/contracts/src/edge/                                           nuevo: contratos del canje y del canal
libs/plataforma/edge/src/domain/          agente, codigo-activacion, llave-publica, estado-agente, errores, permisos-edge, eventos-edge
libs/plataforma/edge/src/application/     generar-codigo, enrolar-agente, listar-agentes, revocar-agente, autenticar-conexion, registrar-conexion
libs/plataforma/edge/src/application/ports/   repositorio-agentes, repositorio-codigos, lectura-sin-tenant, presencia-agentes, tokens-usados, canal-agentes
libs/plataforma/edge/src/infrastructure/  typeorm/, redis/, socket-io/, event-schemas
libs/plataforma/edge/src/interface/       agentes.controller, enrolamientos.controller, canal.gateway
apps/edge/src/                            cli/, conexion/, credencial/, main
apps/edge/paquete/                        instalar.ps1, desinstalar.ps1, servicio.xml, empaquetar.mjs, versiones.json
apps/api/src/{app.module,app.setup,main}.ts                               cambian
libs/plataforma/eventos-arranque/         cambia (declaraciones e instantánea)
libs/plataforma/seguridad/manifiesto/plat.manifiesto.json                 cambia (1.56.0), con sus pruebas
libs/plataforma/admin-cliente/src/lib/    pages/agentes-lista, components/codigo-activacion, services/agentes.cliente,
                                          models/{agente,mensajes-agentes,permisos-agentes,tonos-agente}, rutas
eslint.config.mjs, tools/boundaries-test, tsconfig.base.json, package.json    cambian
docs/ops/agente-local.md                                                  nuevo: instalar, revisar y desinstalar
docs/ops/supabase-ambientes.md, docs/roadmap-*.md, docs/spec-context/     cambian
```

Límites: `comp:edge` importa de `kernel`, `seg`, `org`, `aud` y `evt`. `apps/edge` solo importa de `libs/shared/contracts`.

Dependencias nuevas: `@nestjs/websockets` y `@nestjs/platform-socket.io` en la misma versión que NestJS (12.2.0), `socket.io`, `socket.io-client` y `@socket.io/redis-adapter`. Persistencia con TypeORM. El SQL crudo queda solo para las dos funciones `SECURITY DEFINER`, que el ORM no expresa.

## RF y RNF

| ID | Cobertura |
|---|---|
| TR-RF-134 | Completo, salvo la configuración que entrega: impresoras en el 133 y serie offline en el 135 |
| TR-RN-001 | El agente pertenece a un tenant y a una sucursal |
| REST-RF-136 | Solo el registro del agente. Las impresoras van en 133 y SP-22 |

Criterios del SRS: TR-CA-326 y 327. RNF propios: TR-RNF-010, 011, 012, 015, 025 y 026. TR-RN-046 y TR-RNF-108 (72 h sin internet) son del 135 al 137.

## Plan de implementación

Rama `spec-132-edge-enrolamiento`, desde `main`. Los commits y el PR van al final.

1. **Dependencias y límites.** Probar primero que el adaptador de Redis funciona con `ioredis` 6 y que Jest carga Socket.IO con NestJS 12. Crear la lib, los contratos, `comp:edge` y su caso en `boundaries-test`.
2. **Migración** con inverso y prueba SQL.
3. **Dominio** con sus pruebas: código, llave, agente y estado.
4. **Código, canje, lista y revocación:** casos de uso, repositorios, eventos, auditoría, rutas y manifiesto.
5. **Canal:** autenticación, presencia, revalidación y corte entre réplicas. Prueba de integración con dos instancias de la API y un Redis.
6. **Agente:** comandos, credencial, conexión y reconexión. DPAPI va detrás de un puerto, porque el CI corre en Linux.
7. **Paquete e instalación** en Windows, con la guía `docs/ops/agente-local.md`.
8. **Pantalla** «Agentes locales».
9. **Revisión local.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. `npx nx run-many -t lint test -p` con los proyectos tocados.
10. **Puesta en dev**, con autorización: migración, manifiesto y eventos registrados.
11. **Humo en dev**, con autorización: API local contra Supabase dev y el agente instalado desde el `.zip` en esta PC. Instalar el servicio pide permisos de administrador. Los agentes de prueba no se borran: quedan revocados.
12. **Cierre de documentos:** evidencia, horas reales, estado del spec y los dos roadmaps. Anotar en SP-27 la prueba del canal en staging y en SP-30 la instalación en el piloto.
13. **Commits y un PR**, con confirmación antes de `git push`. CI en verde.

## Criterios de aceptación

Código y canje (pruebas automáticas):

- [x] Un código recién generado enrola un equipo en su sucursal y queda usado (TR-CA-326).
- [x] El mismo código en otro equipo responde 422 «Código inválido o usado» y no crea un agente (TR-CA-327).
- [x] A los 29 minutos funciona. A los 31 responde `CODIGO_INVALIDO`.
- [x] Generar un código anula el anterior sin usar de esa sucursal, y no el de otra.
- [x] Dos canjes simultáneos del mismo código, con llaves distintas, crean un solo agente.
- [x] Repetir el canje con la misma llave devuelve el mismo `agente_id` y no crea otro agente ni otro evento.
- [x] `k7m2-q9xp` se acepta como `K7M2Q9XP`.
- [x] Una llave de otra curva o con la parte privada responde `LLAVE_INVALIDA`, y el código sigue sin usar.
- [x] El undécimo canje en un minuto responde 429.
- [x] La base guarda solo el hash del código. Ni código, ni token, ni nombre del equipo aparecen en los logs.
- [x] Enrolar y revocar publican su evento en la misma transacción. Las tres operaciones quedan en auditoría.

Canal (integración con dos instancias y Redis):

- [x] Con el agente en la instancia A, la lista pedida a la B lo muestra `EN_LINEA`.
- [x] Revocar desde la B corta la conexión de la A, y el agente no puede volver a conectarse.
- [x] Un token vencido, repetido, para otro destinatario o firmado con otra llave se rechaza.
- [x] Un equipo con el reloj 2 horas atrasado se conecta en el segundo intento.
- [x] Con el tenant suspendido no se conecta. Una conexión abierta se corta en la siguiente revalidación, y al reactivarlo vuelve sin enrolarse.
- [x] Lo mismo ocurre con la sucursal desactivada.
- [x] Una segunda conexión del mismo agente cierra la primera y el estado sigue `EN_LINEA`.
- [x] Sin renovar la presencia, a los 90 segundos pasa a `FUERA_DE_LINEA`.
- [x] Con Redis detenido, la lista responde 200 con `SIN_DATOS`.

Permisos y aislamiento:

- [x] Sin `plat.edge.enrolar` las tres rutas responden 403. Sin segundo factor piden verificarlo.
- [x] Un encargado con el permiso solo en una sucursal no ve, revoca ni genera códigos de otra.
- [x] Un agente de otro tenant responde 404 por la API, y la RLS no lo muestra (prueba SQL).
- [x] `anon` y `authenticated` no leen `edge` ni ejecutan sus funciones.

Agente:

- [x] Si el canje falla por red, repetirlo usa la misma llave.
- [x] Reconecta sin límite de intentos y la espera no pasa de 60 segundos.
- [x] Con `AGENTE_REVOCADO` deja de intentar y el proceso sigue vivo.
- [x] Rechaza una URL `http` que no sea `localhost`.

Humo en dev (Windows y navegador, consola sin errores nuevos):

- [x] Instalar desde el `.zip` en un equipo sin Node en el PATH enrola el agente, y la pantalla lo muestra «En línea».
- [x] Al reiniciar el servicio vuelve a «En línea» sin intervención. Se comprueba que su inicio es automático.
- [x] Con la API detenida y encendida otra vez, se reconecta solo.
- [x] Revocar desde la pantalla lo desconecta.
- [x] Un usuario de Windows sin permisos de administrador no puede leer la credencial.
- [x] `desinstalar.ps1` no deja el servicio registrado.
- [x] La pantalla funciona en tema claro y oscuro, y a 600 px de ancho.

Cierre:

- [ ] La migración sube, baja y vuelve a subir en el CI contra PostgreSQL 16.
- [x] La cobertura del dominio de `edge` es de 70 % o más.
- [x] Todas las rutas HTTP tienen OpenAPI.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.
- [ ] El CI del PR termina en verde.

### Cierre

Implementado el 2027-01-02. Horas reales: 10 h (estimado 9-10 h). Pruebas: 59 de `edge` (dominio al 100 %), 39 del agente, 837 del front, 95 de `worker` y 228 de `api`. Evidencia del humo: `docs/ops/supabase-ambientes.md`, sección 47.

Diferencias con lo escrito arriba:

- Sin segundo factor la API responde 401 `MFA_REQUERIDA`, como el resto de la plataforma.
- `Revocar` responde 204. Repetir la llave de otro agente con un código distinto responde `LLAVE_INVALIDA`.
- El adaptador de Redis se monta en el gateway: `app.setup.ts` no cambia.
- El proyecto Nx del agente es `edge-agente`, porque `edge` es la lib. El paquete se genera con `edge-agente:empaquetar`.
- La API no dice si hay un código sin usar: el aviso antes de anularlo solo cubre los generados en esa visita a la pantalla.
- El segundo factor vence a los 15 minutos. Con la pantalla abierta más tiempo, el refresco lleva a verificarlo otra vez.
- La tabla de agentes tiene un CHECK que rechaza una llave con su parte privada.
- La API no registra los eventos: van antes, con `eventos:registrar:remoto`.

## Decisiones

Del usuario (2027-01-02):

- **Sí:** un solo spec, aunque pase de 10 h. **No:** separar la pantalla o el agente en un 132b.
- **Sí:** par de llaves ES256 creado en el equipo. **No:** secreto opaco, que sirve a quien lo copie. **No:** mTLS, que exige autoridad certificadora y un proxy propios.
- **Sí:** Socket.IO desde este spec. **No:** consulta HTTP periódica, porque demora la comanda.
- **Sí:** Windows, con script y servicio. **No:** Linux por ahora, ni ejecutarlo a mano.
- **Sí:** varios agentes por sucursal. **No:** uno solo, que deja fuera una impresora USB en otro equipo.
- **Sí:** permiso por sucursal y con segundo factor. **No:** solo nivel empresa.
- **Sí:** el estado se ve solo en `plataforma-admin`. **No:** la consola del operador, que es del 134.
- **Sí:** suspender desconecta sin revocar. **No:** revocar, que obligaría a volver al local.

Propuestas al redactar, para revisar antes de aprobar:

- **Sí:** la pantalla trabaja sobre la sucursal activa del shell. Un encargado queda limitado a la suya sin reglas nuevas. El propietario cambia de sucursal para ver otra.
- **Sí:** un solo código abierto por sucursal. Generar otro anula el anterior.
- **Sí:** revocar es definitivo. **No:** reactivar, porque la llave pudo copiarse.
- **Sí:** no se comprueba que el producto contratado use agente local, aunque el SRS lo pide como precondición. Hoy ningún dato lo indica, y un agente sin trabajos no hace nada.
- **Sí:** «En línea» vive en Redis. **No:** guardarlo en la base, que quedaría falso si una réplica se cae.
- **Sí:** eventos `edge.agente.enrolado` y `edge.agente.revocado`, como `cms.sitio.creado`. El SRS no fija el nombre.
- **Sí:** el servicio corre como `LocalService`, con pocos permisos. Si una impresora USB pide más, lo decide el 133.
- **Sí:** el `.zip` se entrega a mano. El único destino cercano es el piloto.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El adaptador de Redis no funciona con `ioredis` 6, o Jest no carga Socket.IO | Se prueba en el paso 1. Alternativa: canal propio con pub/sub de Redis, como `CanalAnalisisRedis` |
| Windows SmartScreen o el antivirus bloquean el paquete sin firma | La guía explica cómo permitirlo. La firma de código va antes de vender a más locales |
| Alguien clona el disco o copia la credencial siendo administrador | Las dos copias se desconectan entre sí y se nota. Se revoca desde la pantalla |
| Alguien lee la base y descifra un código por fuerza bruta | Dura 30 minutos y sirve una vez. El agente falso aparece en la lista y en auditoría |
| El límite por minuto cuenta a todos juntos detrás del proxy | 10 canjes por minuto y réplica alcanzan para el piloto. Adivinar un código entre 852 mil millones sigue siendo inviable |
| El local bloquea WebSocket en su red | El agente lo anota en el log y sigue intentando. SP-22 conserva la impresión por navegador |
| Un despliegue de la API desconecta a todos los agentes a la vez | La espera con variación aleatoria reparte las reconexiones |
| El humo no reinicia la PC completa | Se reinicia el servicio y se comprueba su inicio automático. El reinicio real se prueba en SP-30 |

## Lo que **no** entra en este spec

- Impresión, destinos y cajón (133), y su uso en el restaurante (SP-22).
- Latido con métricas, alertas y vista del parque (134).
- Operación sin internet: serie offline, caché y cola (135, 136 y 137).
- Actualización remota (138).
- Linux, instalador gráfico, firma de código y página de descarga.
- Renombrar un agente o moverlo de sucursal.

Cada uno, si llega, va en su propio spec.
