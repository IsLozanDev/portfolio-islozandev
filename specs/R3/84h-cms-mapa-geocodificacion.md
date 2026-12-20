# SPEC 84h — CMS: ubicar en el mapa la dirección del bloque «Mapa»

> **Status:** Implementado
> **Depends on:** SPEC 84, SPEC 84g
> **Date:** 2026-12-20
> **Objective:** Agregar «Ubicar en el mapa» al panel del bloque «Mapa»: busca la dirección escrita en Nominatim, a través de la API y con caché, y pone el marcador en el resultado elegido.

## Por qué existe este spec

No hay historia en el plan. Lo pidió el usuario al cerrar el 84g: «cuando escriba la dirección, se pueda pintar la ubicación en el mapa».

El 84g dejó la geocodificación fuera de su alcance porque toca el back y una integración externa. Hoy el editor tiene que hacer clic en el mapa o escribir las coordenadas, aunque la dirección ya esté escrita en el campo de al lado.

Estimado: 9 h.

| Parte | Horas |
| --- | --- |
| Canvas | 1 |
| Puerto, adaptador de Nominatim, caché y turno en Redis | 3 |
| Caso de uso, endpoint, OpenAPI y parámetro | 1,5 |
| Botón, lista de resultados y estados en el editor | 2,5 |
| Verificación | 1 |

Diseño: canvas «Vitrina · Diseño UI», página «84b · Páginas», panel del bloque «Mapa» (84g).

## Alcance

**Entra:**

- **Puerto `Geocodificador` en `cms`:** `buscar(direccion, pais)` devuelve hasta 5 lugares con nombre, latitud y longitud. Sigue el patrón de `resolutor-dns` (regla 10).
- **Adaptador Nominatim** (`infrastructure/nominatim/geocodificador.nominatim.ts`):
  - **Pedido:** `GET {url}/search?q={direccion}&format=jsonv2&limit=5&countrycodes={pais}&accept-language=es`, con 5 s de espera máxima.
  - **URL base:** por defecto `https://nominatim.openstreetmap.org`. Se puede cambiar por las opciones del módulo (por ejemplo, para un Nominatim propio).
  - **User-Agent:** `Vitrina-CMS/1.0 (+{contacto})`. El contacto sale de la variable de entorno `GEOCODIFICACION_CONTACTO`, que solo se lee en `apps/api`. Si falta, el adaptador no se crea y la búsqueda responde «no disponible»; la API arranca igual.
  - **Respuesta:** de cada lugar se toman `display_name`, `lat` y `lon`. Las coordenadas se redondean a 6 decimales, como en el selector del 84g.
- **Caché en Redis, común a todos los tenants:**
  - **Clave:** `cms:geo:v1:{pais}:{sha256(direccion normalizada)}`. Normalizar es pasar a NFC y minúsculas, recortar y juntar espacios repetidos.
  - **Qué guarda:** la clave no lleva el texto, el tenant ni el usuario. El valor son los lugares encontrados, que son públicos.
  - **Vigencia:** 30 días para resultados y 1 día para «sin resultados». Los errores no se guardan.
  - Usa el cliente de `crearClienteRedis`, como la caché de `catalogos`.
- **Tope de 1 pedido por segundo a Nominatim para toda la plataforma:**
  - **Turno:** antes de cada pedido se toma un turno en Redis con `SET cms:geo:turno 1 NX PX 1000`. Si está ocupado, se reintenta cada 250 ms hasta 3 s y después se responde «ocupado».
  - **Límite por usuario:** 10 búsquedas por minuto, con `INCR` sobre `cms:geo:usuario:{usuarioId}`, que vence a los 60 s.
  - **Qué cuenta:** el límite por usuario cuenta todas las búsquedas. Una respuesta de la caché no toma turno.
  - **Sin Redis:** sin caché ni turno no se llama a Nominatim, y la búsqueda responde «no disponible».
- **Caso de uso `buscarUbicacion`** (`application/buscar-ubicacion.ts`):
  - Valida la dirección: de 5 a 200 caracteres después de recortar.
  - Lee el país del parámetro, aplica el límite por usuario, consulta la caché, toma el turno y llama al puerto.
  - Es solo lectura: no abre transacción, no escribe en el outbox y no audita.
- **Parámetro `plat.cms.geocodificacion_pais`:**
  - Se declara en `plat.manifiesto.json`: tipo `TEXTO`, valor por defecto `"pe"`, alcance máximo `TENANT` y no editable (igual que `plat.cms.dominios_base`).
  - Su esquema es `^[a-z]{2}$`.
  - Se lee por `ParametroPort`, como `plat.cms.dominios_base`.
- **Endpoint `POST /v1/cms/ubicaciones/busquedas`:**
  - **Pedido:** cuerpo `{ "direccion": string }`. Va con `@Permiso('plat.pagina.editar')` y está documentado en OpenAPI.
  - **Respuesta `200`:** `{ "resultados": [{ "nombre", "latitud", "longitud" }] }`, una lista vacía si no hubo coincidencias.
  - **Errores:**

    | Código | `codigo` | Cuándo |
    | --- | --- | --- |
    | `400` | `DIRECCION_INVALIDA` | La dirección no cumple el largo |
    | `429` | `BUSQUEDA_LIMITADA` | El usuario pasó su límite, o el turno siguió ocupado 3 s |
    | `503` | `GEOCODIFICACION_NO_DISPONIBLE` | Nominatim falló o tardó más de 5 s, falta el contacto o no hay Redis |

  - Es `POST` y no `GET` para que la dirección no quede en la URL ni en los registros de acceso.
- **Editor (`cms-ui`, `campo-ubicacion` del 84g):**
  - **Botón:** «Ubicar en el mapa» (ícono `travel_explore`, botón de texto de 32 px), entre «Dirección» y el mapa. Está deshabilitado mientras la dirección tenga menos de 5 caracteres o haya una búsqueda en curso.
  - **Mientras busca:** el botón muestra «Buscando…» con un indicador de progreso.
  - **Un resultado:** el marcador va ahí y el mapa se centra con zoom 16 (`CONFIG_MAPA.zoomConUbicacion`). Se llenan «Latitud», «Longitud» y «Zoom», igual que con un clic en el mapa.
  - **Varios resultados:** aparece bajo el botón una lista de hasta 5 con el nombre completo de cada lugar, que se elige con clic o con teclado. Al elegir uno pasa lo mismo que con un solo resultado y la lista se cierra. La lista también se cierra con Escape o al editar la dirección.
  - **Sin resultados:** «No encontramos esa dirección. Pruebe con la calle y el distrito, o marque el local en el mapa.»
  - **`429`:** «Hay muchas búsquedas en este momento. Intente de nuevo en unos segundos.»
  - **`503` o error de red:** «La búsqueda no está disponible ahora. Marque el local en el mapa.»
  - **Avisos:** van en texto bajo el botón con `role="status"` y se borran en la siguiente búsqueda o al editar la dirección.
  - **Marcador ya puesto:** la búsqueda lo mueve sin preguntar. «Cancelar» en el panel deshace el cambio.
  - **Datos:** llegan por un cliente nuevo, `ubicaciones.cliente.ts`. Para las pruebas, un doble en `src/testing/`.
- **Canvas:** el panel del bloque «Mapa» suma estos estados: el botón, buscando, la lista con varios resultados, sin resultados y no disponible. Se dibujan en claro, oscuro y a 600 px antes de implementar.

**No entra:** ver «Lo que no entra en este spec».

## Base de código reutilizada

- **`cms`:**
  - `application/ports/resolutor-dns.ts` e `infrastructure/dns/` son el patrón de puerto y adaptador externo.
  - `infrastructure/parametros/dominios-base.parametros.ts` es el patrón de lectura de parámetros.
  - `PERMISOS_CMS.editarPaginas` ya existe.
  - `cms.filtro.ts` traduce los errores de dominio a problemas HTTP. Se le suman los tres nuevos.
- **`catalogos`:** `infrastructure/redis/cache-items.redis.ts` y `crearClienteRedis` de seg sirven para la caché, sin cola offline y con timeouts cortos.
- **`cms-ui`:**
  - `campo-ubicacion` (84g) ya mueve el marcador y llena los campos con `llevarMarcadorYCentroA`, y la búsqueda reutiliza ese camino.
  - `paginas.cliente.ts` es el patrón del cliente HTTP.
- **`cms-render`:** no cambia.

## Modelo de datos

No hay tablas ni migración. El parámetro va en el manifiesto.

```ts
// cms/application/ports/geocodificador.ts
export interface LugarEncontrado {
  nombre: string;    // display_name de Nominatim
  latitud: number;   // 6 decimales
  longitud: number;  // 6 decimales
}

export interface Geocodificador {
  buscar(direccion: string, pais: string): Promise<LugarEncontrado[]>; // como máximo 5
}

// cms/application/ports/cache-ubicaciones.ts
export interface CacheUbicaciones {
  leer(clave: string): Promise<LugarEncontrado[] | null>;
  guardar(clave: string, lugares: LugarEncontrado[], vigenciaSegundos: number): Promise<void>;
  tomarTurno(): Promise<boolean>;                       // SET NX PX 1000
  contarBusqueda(usuarioId: string): Promise<number>;   // INCR + EX 60
}

// cms-ui/models/ubicacion.ts
export interface RespuestaBusquedaUbicacion {
  resultados: { nombre: string; latitud: number; longitud: number }[];
}
```

Errores de dominio nuevos (`domain/errores.ts`): `DireccionInvalida`, `BusquedaLimitada` y `GeocodificacionNoDisponible`.

Constantes con nombre: `MAXIMO_RESULTADOS = 5`, `VIGENCIA_CON_RESULTADOS_S = 2_592_000`, `VIGENCIA_SIN_RESULTADOS_S = 86_400`, `BUSQUEDAS_POR_MINUTO = 10`, `ESPERA_TURNO_MS = 3_000`, `PAUSA_TURNO_MS = 250`, `ESPERA_PROVEEDOR_MS = 5_000`, `LARGO_MINIMO_DIRECCION = 5` y `LARGO_MAXIMO_DIRECCION = 200`.

## RF, reglas y RNF

- **RF:** ninguno del SRS. Es una extensión del bloque `mapa` (TR-RF-120, 84).
- **Regla 8:** no cambia. El navegador solo habla con la API, y Nominatim lo llama el back.
- **Regla 10:** Nominatim queda detrás del puerto `Geocodificador`.
- **RNF-011:** el contacto del User-Agent solo viene del entorno.
- **RNF-026:** los logs (`cms.geocodificacion.buscada`) llevan `desde_cache`, `resultados`, `duracion_ms` y los primeros 8 caracteres del hash. Nunca llevan el texto de la dirección.
- **RNF-001:** con la caché, la respuesta tarda menos de 50 ms. Sin caché depende de Nominatim, con un tope de 5 s más la espera del turno.
- **RNF-010:** la caché no lleva datos del tenant, y el límite por usuario usa el id del usuario autenticado.
- **No aplican:**
  - RNF-008, RNF-106 y la auditoría, porque es una consulta que no cambia nada.
  - Eventos.

## Permisos

`plat.pagina.editar` (ya existe). No cambian el manifiesto ni los roles.

## Plan de implementación

1. **Canvas.** Agregar al panel del bloque «Mapa» de la página «84b · Páginas» el botón y los estados buscando, varios resultados, sin resultados y no disponible, en claro, oscuro y a 600 px. Se espera la aprobación del usuario.
2. **Puerto, adaptador y caché.**
   - Crear `Geocodificador`, `CacheUbicaciones`, el adaptador Nominatim y la caché en Redis, con la normalización y el hash de la clave.
   - Pruebas: el adaptador con `fetch` falso (mapeo, redondeo, espera máxima, errores), y la normalización.
   - Prueba de integración de la caché y el turno contra Redis.
3. **Caso de uso, parámetro y endpoint.**
   - Crear `buscarUbicacion`, el parámetro en el manifiesto, el controlador con su DTO, OpenAPI y `@Permiso`, los errores en `cms.filtro.ts` y las opciones del módulo (`GEOCODIFICACION_CONTACTO` y la URL base) en `apps/api`.
   - Pruebas del caso de uso con dobles: caché, turno ocupado, límite, sin Redis y sin contacto.
4. **Editor.**
   - Crear el cliente `ubicaciones.cliente.ts` y sumar a `campo-ubicacion` el botón, la lista y los avisos, con los textos en `mensajes-pagina.ts`.
   - Pruebas del cliente y del componente con el doble.
5. **Cierre.**
   - Pasar `code-simplifier` sobre los archivos tocados.
   - Verificar con Playwright, simulando `/v1/cms/ubicaciones/busquedas` con 1 resultado, varios, ninguno, `429` y `503`, en claro, oscuro y a 600 px, más axe y la consola.
   - Hacer una prueba de humo real contra Nominatim desde la API local, con una sola dirección.
   - Correr `npx nx run-many -t lint test -p cms cms-ui api`. No hay migración.

## Criterios de aceptación

- [ ] Dado el panel de un bloque «Mapa» con la dirección «Av. La Mar 1234, Miraflores», cuando se hace clic en «Ubicar en el mapa» y hay un solo resultado, entonces el marcador va a esas coordenadas, el mapa se centra con zoom 16 y «Latitud», «Longitud» y «Zoom» se llenan.
- [ ] Dada una búsqueda con varios resultados, cuando termina, entonces aparece una lista de hasta 5 con el nombre de cada lugar, y al elegir uno con clic o con teclado el marcador va ahí y la lista se cierra.
- [ ] Dada una búsqueda sin resultados, cuando termina, entonces se lee «No encontramos esa dirección. Pruebe con la calle y el distrito, o marque el local en el mapa.» y el marcador no se mueve.
- [ ] Dada una respuesta `429` o `503`, cuando termina la búsqueda, entonces se lee su aviso y el selector del mapa sigue funcionando.
- [ ] Dada una dirección de menos de 5 caracteres, cuando se muestra el panel, entonces «Ubicar en el mapa» está deshabilitado.
- [ ] Dado un bloque con el marcador ya puesto, cuando se ubica una dirección, entonces el marcador se mueve, y «Cancelar» en el panel deja el bloque como estaba.
- [ ] Dada la misma dirección buscada dos veces, con mayúsculas o espacios distintos, cuando se repite, entonces la segunda respuesta sale de la caché y no llama a Nominatim.
- [ ] Dados dos pedidos que no están en caché dentro del mismo segundo, cuando se procesan, entonces Nominatim recibe el segundo al menos 1 s después del primero.
- [ ] Dado un usuario que hizo 10 búsquedas en un minuto, cuando hace la undécima, entonces recibe `429` `BUSQUEDA_LIMITADA`.
- [ ] Dado el entorno sin `GEOCODIFICACION_CONTACTO`, o Redis caído, o Nominatim sin respuesta en 5 s, cuando se busca, entonces la API responde `503` `GEOCODIFICACION_NO_DISPONIBLE` y sigue en pie.
- [ ] Dado un usuario sin `plat.pagina.editar`, cuando llama al endpoint, entonces recibe `403`.
- [ ] Los pedidos a Nominatim llevan `countrycodes` del parámetro `plat.cms.geocodificacion_pais` (`pe` por defecto), `accept-language=es` y el User-Agent con el contacto.
- [ ] Ni los logs ni las claves de Redis contienen el texto de la dirección.
- [ ] El endpoint aparece en OpenAPI bajo `/v1` con sus respuestas `200`, `400`, `403`, `429` y `503`.
- [ ] El panel con sus estados se ve bien en tema claro y oscuro y a 600 px. axe no marca fallas en `campo-ubicacion` y la consola no tiene errores.
- [ ] El código nuevo sigue «Código limpio» de `CLAUDE.md`, la estructura hexagonal y la estructura de libs Angular.
- [ ] `npx nx run-many -t lint test -p cms cms-ui api` en verde.

## Decisiones

- **Sí: Nominatim.** Decisión del usuario. Es gratis y no pide clave. Lo que exige (1 pedido por segundo, User-Agent identificable, caché y nada de autocompletar) se cumple con el diseño de este spec.
- **No: Photon ni proveedores de pago (MapTiler, Google).** Photon no garantiza disponibilidad. Los de pago suman costo y clave secreta; si la precisión en Lima no alcanza, se cambia el adaptador.
- **Sí: botón «Ubicar en el mapa».** Decisión del usuario. Buscar es una acción explícita y gasta pocos pedidos.
- **No: autocompletar, ni buscar al salir del campo.** Nominatim no permite autocompletar, y buscar al salir del campo movería un marcador ya ajustado a mano.
- **Sí: lista para elegir cuando hay varios resultados, y búsqueda que mueve el marcador ya puesto.** Decisión del usuario. «Cancelar» del panel es la forma de deshacer.
- **Sí: el back llama a Nominatim.** Así se respeta la regla 8, el tope común de 1 pedido por segundo y la caché compartida. Desde el navegador, cada visitante pediría por su cuenta, sin control.
- **Sí: caché en Redis común a los tenants, por 30 días.** Decisión del usuario. Son lugares públicos, la clave es un hash sin el texto ni el tenant, y se repiten menos pedidos a Nominatim.
- **No: guardar la caché en PostgreSQL.** Pediría migración, RLS y una entidad para lo que solo es una caché.
- **Sí: turno en Redis más un límite por usuario.** Decisión del usuario. Cumple el tope aunque la API tenga varias instancias.
- **Sí: Perú por defecto, configurable.** Decisión del usuario. Lo controla el parámetro `plat.cms.geocodificacion_pais`, por CFG (RNF-119).
- **Sí: el código va en la lib `cms`, con el permiso `plat.pagina.editar`.** Decisión del usuario. Hoy hay un solo consumidor. Si SazónPOS lo necesita para sus sucursales, se mueve a su propia lib en otro spec.
- **Sí: el contacto viene de la variable de entorno `GEOCODIFICACION_CONTACTO`.** Decisión del usuario. Cambia por ambiente y no deja datos en el repo.
- **Sí: `POST` con la dirección en el cuerpo.** La dirección no queda en la URL ni en los registros de acceso.
- **Sí: sin Redis, no se llama a Nominatim.** Sin el turno no se puede garantizar el tope, y pasarse puede hacer que Nominatim bloquee la IP de la plataforma.
- **Sí: el canvas se actualiza antes de implementar.** Decisión del usuario, como del 84c al 84g.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Nominatim ubica la calle pero no el número en muchas direcciones de Lima | El marcador sigue editable. El aviso de «sin resultados» sugiere calle y distrito, y queda el clic en el mapa. |
| Nominatim bloquea la IP de la plataforma por exceso o por un User-Agent genérico | Turno común de 1 por segundo, caché de 30 días, límite por usuario y User-Agent con contacto. Si pasa, la búsqueda responde 503 y el editor sigue con el mapa. |
| El servicio público de Nominatim cambia sus condiciones o deja de servir | El adaptador está detrás de un puerto y la URL base se puede cambiar: se pasa a un Nominatim propio o a un proveedor de pago. |
| Varias búsquedas a la vez hacen esperar al editor | Se espera hasta 3 s por el turno y después llega un aviso claro. Las respuestas de la caché no esperan. |
| `cms-ui` tendría que mantener la búsqueda y la geolocalización del 84g en el mismo componente | Cada una va en su propio servicio. El componente solo une los resultados con `llevarMarcadorYCentroA`. |
| Se pasa de 10 h | Se recorta la prueba de integración del turno, que queda cubierta con dobles, y los ajustes finos de la lista a 600 px. |

## Lo que **no** entra en este spec

- Autocompletar mientras se escribe, o un proveedor que lo permita.
- Geocodificación inversa: llenar «Dirección» a partir del marcador.
- Una lib transversal de geocodificación, o usarla en otros productos (sucursales de SazónPOS).
- Nominatim propio o proveedores de pago.
- Guardar en el bloque el nombre devuelto por Nominatim: «Dirección» sigue siendo lo que escribe el editor.
- Cambios en `cms-render`, en el sitio público o en el esquema del bloque `mapa`.
