# Deuda técnica

Catálogo de deudas técnicas aceptadas de forma consciente durante las fases
ya implementadas. Cada una indica el trigger que la reactiva: hasta que ese
trigger se produzca, la deuda no se retoma.

El alcance diferido (funcionalidad futura que no es una carencia del código
actual) no vive aquí: está en el [ROADMAP](./ROADMAP.md).

## Deudas técnicas

### Transacciones distribuidas y resiliencia entre `product-service` y `list-service`

La pérdida de transacciones ACID entre servicios es consecuencia directa
del patrón database-per-service ([ADR-002](./docs/adr/ADR-002-database-per-service-pattern.md)).
Una operación que requiera consistencia atómica entre ambos dominios
necesitará un patrón de coordinación explícito: Saga por coreografía u
orquestación, con o sin Transactional Outbox, y mecanismos de resiliencia
ante fallos de red (timeouts, retries, circuit breakers con
Resilience4j).

Trigger: cuando exista un side effect cross-service real (por ejemplo,
`product-service` consumiendo `list.item.added`) o un broker con requisito de
entrega. La integración del MVP entre ambos servicios es de solo lectura
(`list-service` resuelve el nombre del producto para su snapshot), no una
transacción distribuida, así que no activa por sí sola esta deuda. El ADR
pendiente (`ADR-XXFX-gestion-de-transacciones-distribuidas-con-saga`) la
resolverá.

### Soft mark en `list_item` al borrar un `user_product` referenciado

El borrado de un `user_product` referenciado desde `list_item` deja el
ítem sin resolución de nombre. La recomendación, no vinculante, es
marcar el ítem como "producto no disponible" y preservar el snapshot
`display_name` ([ADR-012](./docs/adr/ADR-012-modelo-productos-base-vs-usuario.md)).

Trigger: la relación de `list-service` con los productos por referencia ya
existe (el MVP); queda pendiente que `product-service` publique el evento
`product.deleted`.

### Clonado user-to-user de productos

No se implementa en el MVP. Cuando exista un modelo de amistad real se
añadirá de forma aditiva `based_on_user_id` nullable con FK a
`user_product.id` y un `CHECK` que lo haga mutuamente excluyente con
`based_on_base_id` ([ADR-012](./docs/adr/ADR-012-modelo-productos-base-vs-usuario.md)).

Trigger: cuando exista un modelo de amistad real (relaciones sociales entre
usuarios).

### Disparador de recientes limitado al toggle de favorito

Mientras no exista el consumo de eventos, el único disparador de
`last_used_at` en recientes es el toggle de favorito; no existe endpoint de
touch explícito
([ADR-013](./docs/adr/ADR-013-favoritos-y-recientes-detalle-de-implementacion.md)).

Trigger: cuando `product-service` **consuma** el evento `list.item.added` de
`list-service` (no basta con que se publique), que será el segundo disparador de
recientes. Ese futuro consumidor necesitará el identificador del actor como campo
aditivo en el payload, hoy no incluido.

### N+1 en la resolución de nombres localizados

La resolución del nombre (y la descripción) localizado se hace por fila en
capa de servicio, lo que genera una consulta adicional por elemento en los
listados paginados (N+1). Aceptado con el volumen actual del catálogo; si el
volumen de categorías/productos o de idiomas creciera hasta hacerlo medible,
se reevaluará con `@EntityGraph` o `JOIN FETCH`
([ADR-011](./docs/adr/ADR-011-estrategia-de-internacionalizacion-y-fallback.md)).

Trigger: el N+1 se vuelve medible con datos reales.

### Flags de compartición inertes

`share_with_list_members` y `share_with_friends` se persisten pero no tienen
enforcement todavía. Se activarán cuando exista un modelo real de
compartición (listas colaborativas, relaciones sociales)
([ADR-012](./docs/adr/ADR-012-modelo-productos-base-vs-usuario.md)).

Trigger: se diseña el modelo de compartición y su enforcement.

### Rate limiting en memoria por instancia

El rate limiting del borde usa un token bucket en memoria, con un cubo por
usuario autenticado (`user:<uuid>`) y, en tráfico sin identidad válida, por
IP de socket (`ip:<addr>`). El cupo no se comparte entre instancias ni
sobrevive a un reinicio: con más de una réplica el cupo efectivo se
multiplica, y para el tráfico anónimo detrás de un proxy la IP del socket
deja de identificar al cliente real. La limitación está aceptada en
[ADR-017](./docs/adr/ADR-017-api-gateway-propio-frente-a-gateway-gestionado.md).

Trigger: el despliegue pasa a tener más de una réplica del borde o coloca un
proxy delante; entonces se sustituye por un store compartido y una resolución
de IP de confianza.

### Ventana residual en la purga de cubos de rate limiting

La purga periódica de cubos inactivos revalida el estado del cubo antes de
eliminarlo. Entre esa revalidación y la eliminación, una petición concurrente
puede refrescar el cubo justo después y la purga lo borra igualmente; la
siguiente petición lo recrea con la capacidad completa y concede hasta un
cubo completo de tokens extra. El impacto está acotado a un evento por
cubo inactivo durante al menos dos ventanas. No se cierra con `compute` porque
el consumo actualiza el estado con CAS fuera del lock del mapa.

Trigger: se revisa el limitador al introducir un store compartido o si se
observa una ráfaga superior al cupo atribuible a la purga.

### Cookie de sesión sin flag `Secure`

La cookie `SESSION` del canal de navegador se emite con `HttpOnly` y
`SameSite=Lax`, pero sin `Secure`, porque el desarrollo local sirve HTTP y el
flag está pensado para transporte TLS. Es una decisión consciente mientras no
exista TLS: activar el flag forma parte del endurecimiento del canal de sesión
([ADR-019](./docs/adr/ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md)).

Trigger: primer perfil con TLS o despliegue en producción por HTTPS.

### Límite de cuerpo frente a `Transfer-Encoding: chunked`

`api-gateway.max-body-size` acota hoy la petición comparando el
`Content-Length`; un cuerpo enviado con `Transfer-Encoding: chunked` no declara
esa longitud y no queda cubierto por la comprobación. La política de tamaño se
acepta con esa limitación conocida, pendiente de verificar cómo aplicar el
límite a cuerpos chunked (por ejemplo, contando bytes durante el streaming)
([ADR-017](./docs/adr/ADR-017-api-gateway-propio-frente-a-gateway-gestionado.md)).

Trigger: revisión de la política de tamaño del borde o primer incidente
relacionado con el tamaño de una petición.

### Validación de `X-Correlation-Id` en los servicios de dominio

El borde normaliza `X-Correlation-Id` —UUID canónico o generación propia—,
pero los servicios de dominio reutilizan la cabecera recibida sin validar su
formato, tanto para el MDC como para las llamadas internas. Es consciente: los
servicios no publican su puerto y solo son alcanzables por la red de Compose y
a través del borde
([ADR-017](./docs/adr/ADR-017-api-gateway-propio-frente-a-gateway-gestionado.md)).

Trigger: primera exposición directa de un servicio de dominio fuera del
gateway.

### Inyección de `Clock` en favoritos y recientes

Las marcas `created_at` de favoritos y `last_used_at` de recientes se escriben
con `Instant.now()` en la capa de aplicación, sin un `Clock` inyectable. El
`DEFAULT` de la columna actúa como red de seguridad y la lógica actual no
necesita tiempo determinista; sustituirlo por un `Clock` es un cambio local
([ADR-013](./docs/adr/ADR-013-favoritos-y-recientes-detalle-de-implementacion.md)).

Trigger: necesidad de pruebas deterministas de expiración u orden temporal, o
el refactor rutinario que toque ese código.

### `DataIntegrityViolationException` acotada a la constraint de duplicado

El alta de un ítem traduce cualquier `DataIntegrityViolationException` a
`DUPLICATE_LIST_ITEM`, aunque la violación provenga de otra constraint. Con el
esquema actual, la única unicidad *aplicable* en esa operación es la del ítem
repetido (`uk_list_item_product`); la otra restricción única,
`uk_list_item_public_id`, solo podría violarse por una colisión de UUID,
despreciable. El mapeo acierta en la práctica; se acepta hasta que el esquema
añada otra restricción.

Trigger: primera migración que añada otra constraint de unicidad que deba
mapearse a un error distinto.

### `e2e-client` y `grant_type=password` limitados a desarrollo

El cliente público `e2e-client` del realm local habilita el grant de
contraseña para que el script de verificación del despliegue compuesto y las
comprobaciones manuales obtengan tokens sin navegador. Es una comodidad
exclusiva del entorno local: un despliegue real no debe habilitar ese grant ni
reutilizar ese cliente
([ADR-019](./docs/adr/ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md)).

Trigger: primer entorno desplegable fuera de local.

### Handler CSRF estándar frente a `XorServerCsrfTokenRequestAttributeHandler`

El canal de sesión usa `ServerCsrfTokenRequestAttributeHandler` con la cookie
`XSRF-TOKEN` legible por JavaScript. La variante XOR reduce la exposición del
token cuando se refleja en respuestas comprimidas; el borde no sirve HTML que
lo incruste, así que se mantiene el handler estándar y la valoración queda
abierta
([ADR-019](./docs/adr/ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md)).

Trigger: revisión de seguridad del canal de sesión; hasta entonces se mantiene
la decisión actual.

### Ruido de apagado del fork de Surefire/Failsafe

Al finalizar `mvn verify` puede aparecer `Surefire is going to kill self fork
JVM. The exit has elapsed 30 seconds after System.exit(0)`, incluso cuando el
build termina con exit 0 y los tests pasan. La causa está confirmada: cada
contexto Spring cacheado por los tests de integración registra su propio
shutdown hook de Netty, así que al cerrar el fork se ejecutan del orden de
quince hooks de unos dos segundos cada uno y el conjunto supera el margen de
30 segundos del plugin. Es ruido de apagado estructural, no un cuelgue, y no
afecta al resultado del build.

Trigger: solo si el ruido empieza a enmascarar fallos reales o si el tiempo de
la suite se vuelve un problema. Una mitigación posible, no aplicada, sería
limitar la cantidad de contextos cacheados o desactivar el apagado graceful en
los tests; la decisión no se ha tomado por ahora.

## Decisiones opcionales

Decisiones tomadas que admiten una alternativa razonable en el futuro, sin
ser carencias del código actual.

### `basedOnBaseId` ignorado en PATCH

El PATCH de un `user_product` declara `basedOnBaseId` como campo inmutable y
lo ignora en silencio (no aplica cambios, no devuelve error). Alternativa
abierta: devolver `409` si el body intenta modificar el campo
([ADR-012](./docs/adr/ADR-012-modelo-productos-base-vs-usuario.md)).

Trigger: cuando exista un motivo observable para exigir error en vez de
ignorar: feedback de uso, un test/contrato que lo requiera, o al revisar el
contrato Design-First de `user-products`.
