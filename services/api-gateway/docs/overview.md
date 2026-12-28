# Overview de api-gateway

> Mapa de estado del componente `api-gateway`: qué hace, qué expone y qué
> tiene pendiente. Este fichero enlaza a los documentos de detalle en lugar
> de repetirlos; no es un volcado.

## Qué hace

API Gateway de ShoppingList: punto único de entrada al sistema y responsable
de las políticas transversales del borde. Enruta las peticiones hacia
`product-service` y `list-service`, autentica a los clientes con un modelo
dual —sesión OAuth2 para navegador y `Bearer` JWT para clientes API— y
concentra la correlación, el contrato de error, CORS, el rate limiting, el
tope de cuerpo y los timeouts, de modo que los servicios de dominio no
tengan que resolverlos por su cuenta. Propaga el token de acceso con
`TokenRelay` y publica el usuario autenticado en el MDC. No contiene lógica
de negocio ni accede a datos: su estado propio se limita al almacén acotado
de sesiones OAuth2, a los tickets efímeros del cierre de sesión y a los
contadores efímeros del rate limiting. Las
decisiones están registradas en
[ADR-017](../../../docs/adr/ADR-017-api-gateway-propio-frente-a-gateway-gestionado.md)
y [ADR-019](../../../docs/adr/ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md).

## Superficie expuesta

El borde no mantiene un contrato de dominio propio: la superficie de negocio
es la unión de los contratos de los servicios de dominio, publicados bajo un
único host y sin exponer la topología interna. Las rutas `/categories/**`,
`/base-products/**` y `/user-products/**` se enrutan a `product-service`; las
rutas `/lists/**`, a `list-service`.

- Contrato de [`product-service`](../../product-service/docs/api-contract.yaml).
- Contrato de [`list-service`](../../list-service/docs/api-contract.yaml).

Sobre esa unión, el borde resuelve por sí mismo las rutas de sesión y
autenticación:

- `GET /oauth2/authorization/{registrationId}` — inicia el login OIDC con el
  proveedor de identidad.
- `GET /login/oauth2/code/{registrationId}` — callback del proveedor y alta
  de la sesión. Redirige al origen configurado de la interfaz tanto si el
  inicio se completa como si se abandona o falla en el proveedor; no acepta
  direcciones de retorno del usuario.
- `GET /session` — datos de identidad de la sesión en `200` con
  `{ "user": { "id": "<uuid>", "name": "…", "email": "…" } }`; `name` y
  `email` se omiten si el proveedor no los aporta, la respuesta lleva
  `Cache-Control: no-store` y nunca incluye tokens. Sin sesión responde `401`
  con `UNAUTHENTICATED` y las cabeceras CORS del origen permitido.
- `POST /logout` — exige token anti-CSRF, cierra la sesión y responde `200`
  con `{ "continueUrl": "/logout/continue?ticket=<opaque>" }`.
- `GET /logout/continue?ticket=<opaque>` — no exige sesión; consume el ticket
  de un solo uso y redirige a la dirección de cierre del proveedor o, si el
  ticket no existe, ya se usó o ha caducado, al origen configurado de la
  interfaz.

Los contratos declaran el borde como servidor y describen las respuestas que
el propio gateway puede generar, de forma que un cliente generado desde ellos
entiende tanto un error de negocio como un rechazo del borde. Representan la
seguridad `Bearer` del canal de cliente API; la sesión OAuth2 del navegador es
propia del borde y no forma parte de los contratos. La ruta `GET /session`
tampoco se abre al tráfico anónimo: el `401` de una sesión ausente lo
interpreta la interfaz como visitante cuando lo recibe al arrancar.

En el despliegue, la superficie de diagnóstico se reduce a
`GET /actuator/health`, expuesto en todos los perfiles para el healthcheck de
Compose. El endpoint de rutas de Actuator (`/actuator/gateway/routes`) solo se
publica en el perfil `local` y en modo lectura, para inspeccionar el enrutado
durante el desarrollo.

## Topología y puertos

| Componente | Puerto interno | Publicación en el host |
|---|---|---|
| `api-gateway` | `8080` | `8080` |
| `auth-service` | `8080` | `127.0.0.1:8083` |
| `product-service` | `8081` | Ninguna; solo red interna |
| `list-service` | `8082` | Ninguna; solo red interna |
| `auth-db` | `5432` | `127.0.0.1:5436` |
| `product-db` | `5432` | `127.0.0.1:5434` |
| `list-db` | `5432` | `127.0.0.1:5435` |

El gateway es el único punto de entrada de la API de negocio. `auth-service`
publica su puerto HTTP en loopback (`127.0.0.1:8083`) para que el navegador
complete las redirecciones OIDC contra `localhost`, y las bases de datos
—incluida `auth-db` en `5436`— se enlazan explícitamente a loopback para
depuración local. Los servicios de dominio se resuelven por su nombre DNS
dentro de la red de Compose (`product-service:8081` y `list-service:8082`) y
no son alcanzables desde el host.

El arranque del sistema está ordenado por salud: primero las bases de datos
—incluida `auth-db`—, después `auth-service`, a continuación los servicios de
dominio y por último el gateway. Un servicio caído al arrancar impide que el
gateway levante, de modo que un fallo de dependencia se ve en el primer
intento y no se enmascara con reinicios.

En el modo "servicios a mano" los servicios se arrancan en el host en `8081` y
`8082`, `auth-service` (y su base de datos) en `127.0.0.1:8083`, y el gateway
con el perfil `local` apunta a `localhost` para enrutar y validar los tokens.
Es un entorno de desarrollo: en el sistema desplegado con Compose esos
puertos no se publican, salvo el loopback de `auth-service`.

## Políticas de borde

### Autenticación y sesión OIDC

El borde autentica en dos canales con requisitos incompatibles
([ADR-019](../../../docs/adr/ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md)):

- **Sesión para navegador (BFF de seguridad).** Tras el login OIDC, el
  gateway conserva la sesión en un almacén en memoria acotado por tiempo de
  inactividad y por número máximo de sesiones concurrentes; el identificador
  viaja en una cookie `SESSION` `HttpOnly` y `SameSite=Lax`. La cota se
  configura en el fichero de configuración del borde y no se duplica aquí.
  Cuando el almacén está lleno, la petición responde `503 SERVICE_UNAVAILABLE`.
  Las mutaciones autenticadas por sesión exigen el token CSRF (cookie
  `XSRF-TOKEN` y cabecera `X-XSRF-TOKEN`), y el filtro `TokenRelay` propaga el
  token de acceso a los servicios de dominio.
- **`Bearer` JWT para clientes API.** Una cadena separada y *stateless* valida
  firma, expiración, emisor y que el sujeto sea un `UUID`, sin sesión ni CSRF.

En ambos canales el usuario autenticado se publica como `userId` en el MDC y
en el registro de acceso, y el rate limiting se resuelve por identidad. Los
rechazos de credenciales o permisos usan el contrato de error del borde con
`401 UNAUTHENTICATED` o `403 ACCESS_DENIED`.

La ruta `GET /session` lee los datos de identidad de los atributos del
principal OIDC que el borde ya guarda en la sesión y no consulta al proveedor
de identidad. El envoltorio `user` deja sitio a metadatos futuros sin romper
el contrato; `name` y `email` se omiten si el proveedor no los aporta y la
respuesta incluye `Cache-Control: no-store` por contener datos personales.
Sin sesión responde `401 UNAUTHENTICATED` con las cabeceras CORS del origen
permitido.

El callback del inicio de sesión redirige siempre al origen de la interfaz
configurado para el entorno (`gateway.frontend.base-url`), tanto si la
autenticación se completa como si se abandona o falla en el proveedor, y no
acepta direcciones de retorno del usuario. La URI de redirección del inicio de
sesión sigue siendo la del callback en el origen del API Gateway; la pantalla
interna que se hubiera pedido la recuerda la interfaz en el almacenamiento de
la pestaña.

El cierre de sesión se hace en dos pasos. La interfaz llama a `POST /logout`
con la cabecera `X-XSRF-TOKEN`; el borde, mientras la sesión sigue activa,
calcula la dirección de cierre del proveedor, invalida su sesión y responde
`200` con `continueUrl`, una ruta relativa al origen del API Gateway con un
ticket opaco, aleatorio y de vida corta de unos segundos que no contiene
tokens ni la dirección del proveedor. Los tickets se guardan en memoria por
instancia y se consumen en el primer uso o se descartan al caducar. La ruta
`GET /logout/continue` no exige sesión: con un ticket válido redirige a la
dirección de cierre del proveedor, que cierra su sesión y devuelve el
navegador al origen de la interfaz; con un ticket inexistente, ya usado o
caducado redirige igualmente al origen de la interfaz. El cierre en el
proveedor se construye con las clases estándar OIDC de Spring Security, sin
depender de `org.keycloak`: toma el `end_session_endpoint` de la metadata del
cliente registrado si existe y, si no, lo compone a partir del emisor
configurado con la ruta estándar `/protocol/openid-connect/logout`. La
redirección lleva `client_id` y `post_logout_redirect_uri` sin
`id_token_hint`.

### Correlación

El gateway normaliza `X-Correlation-Id` en toda petición entrante. Conserva el
valor recibido solo si llega como valor único y es un UUID canónico; en
cualquier otro caso genera uno nuevo. El identificador definitivo viaja en la
petición reenviada, en el contexto reactivo y en el eco de la respuesta, y los
servicios reciben siempre un valor válido sin tener que validarlo. El detalle
del ciclo de vida vive en [`docs/logging.md`](../../../docs/logging.md).

### Contrato de error

Los fallos propios del borde se responden con RFC 9457 `ProblemDetail`
(`application/problem+json`), la extensión `code` y un título estable en
inglés: ruta no encontrada, credenciales ausentes o inválidas
(`401 UNAUTHENTICATED`), permisos insuficientes o CSRF inválido
(`403 ACCESS_DENIED`), servicio no disponible, saturación del almacén de
sesiones (`503 SERVICE_UNAVAILABLE`), límite de tasa excedido y error interno.
Las respuestas de los servicios de dominio se reenvían sin reescribir: el
borde solo traduce lo que nace en él. Un rechazo por límite de tasa incluye
`Retry-After` con la espera hasta el siguiente token. El vocabulario sigue el
contrato de errores del sistema
([ADR-014](../../../docs/adr/ADR-014-estrategia-de-manejo-de-errores.md)).

### CORS

La política CORS se declara una vez en el borde y cubre todas las rutas: una
whitelist exacta de orígenes de desarrollo del frontend, los métodos de la
API, las cabeceras `Authorization`, `Content-Type`, `Accept-Language`,
`X-Correlation-Id` y `X-XSRF-TOKEN`, y la exposición de `X-Correlation-Id` al
navegador. Se permiten credenciales (`allow-credentials: true`), necesarias
para la cookie de sesión, exclusivamente para esos orígenes. La misma política
se aplica a los errores del borde que se serializan con el contrato de error;
los rechazos de la capa HTTP que quedan fuera de ese contrato, como el `413`
por tamaño, no incluyen cabeceras CORS. Los patrones de origen no cuentan como
orígenes permitidos: la comparación es exacta.

### Rate limiting

El límite se agrupa por usuario autenticado (`user:<uuid>`) y recurre a la IP
del socket (`ip:<addr>`) en el tráfico no autenticado, incluidas las rutas
OAuth2 y las peticiones que se rechazan con `401`. Se aplica con un token
bucket en memoria por proceso y por cliente. Cada petición de API consume un
token; el preflight CORS y la superficie de actuator no consumen cupo. Cuando
el cubo se agota, la respuesta es un `429` con `RATE_LIMIT_EXCEEDED` y
`Retry-After`. El borde no interpreta `X-Forwarded-For`: sin una política de
confianza, esa cabecera haría el límite evitable. La capacidad y la ventana se
configuran por perfil.

El estado en memoria no se comparte entre instancias: el cupo efectivo se
multiplica con las réplicas y se pierde al reiniciar. La limitación y su
disparador de reevaluación están registrados en
[`TECH_DEBT.md`](../../../TECH_DEBT.md#rate-limiting-en-memoria-por-instancia).

### Tope de cuerpo y timeouts

El borde rechaza con `413` las peticiones cuyo `Content-Length` supera el tope
configurado, antes de consumir cupo de rate limiting. La comprobación no
bufferiza el cuerpo: se apoya en la longitud declarada, así que los cuerpos sin
`Content-Length` no se limitan en este punto. El transporte hacia los servicios
tiene tiempos de conexión y respuesta acotados y no reintenta automáticamente;
un fallo de conexión o un timeout se traducen a `503 SERVICE_UNAVAILABLE`.

## Configuración por perfil

| Aspecto | `local` | `docker` |
|---|---|---|
| Destino de `product-service` | `http://localhost:8081` | `http://product-service:8081` |
| Destino de `list-service` | `http://localhost:8082` | `http://list-service:8082` |
| Origen de la interfaz (`gateway.frontend.base-url`) | `http://localhost:5173` | `http://localhost:5173` |
| Proveedor OIDC | `issuer-uri` y `authorization-uri` en `http://localhost:8083/realms/shopping-list`; *backchannel* también en `localhost:8083` | `issuer-uri` y `authorization-uri` en `http://localhost:8083/realms/shopping-list`; *backchannel* en `http://auth-service:8080/realms/shopping-list` |
| Superficie de actuator | `health` y `gateway` (lectura) | `health` |
| Rate limiting | Capacidad de desarrollo | Capacidad del despliegue local |

El perfil `local` es el activo por defecto al arrancar con el wrapper; la
imagen de contenedor fija el perfil `docker`. Ambos perfiles resuelven la
configuración de forma nativa por entorno, sin un servidor de configuración
centralizado ([ADR-018](../../../docs/adr/ADR-018-configuracion-externalizada-nativa-y-descarte-de-config-server.md)).
El origen de la interfaz al que redirigen el callback del inicio de sesión y
el cierre en el proveedor se fija con `gateway.frontend.base-url`, que se
sobrescribe por entorno y apunta a `http://localhost:5173` en local.
La capacidad y la ventana del rate limiting viven en el fichero de
configuración del borde y sus overrides por perfil; no se duplican aquí.

## Cómo ejecutarlo

La guía operativa, con escenarios de arranque, verificación y resolución de
problemas, vive en [`local-setup.md`](./local-setup.md). Para levantar el
sistema completo basta con Docker Compose; para desarrollar el borde de forma
aislada se arranca con el wrapper Maven y el perfil `local`, que valida los
tokens contra `auth-service` en `127.0.0.1:8083` y, por tanto, requiere
`auth-db` y `auth-service` levantados junto a los servicios de dominio.

## Deudas abiertas

> El catálogo central de deudas técnicas diferidas vive en
> [TECH_DEBT.md](../../../TECH_DEBT.md); aquí se resumen las específicas del
> componente.

- **Rate limiting en memoria por instancia.** El cupo no se comparte entre
  réplicas y se pierde al reiniciar; la resolución pasa por un store
  compartido y una resolución de IP de confianza cuando el despliegue lo
  requiera.
- **Almacén de sesiones OAuth2 en memoria por instancia.** Las sesiones de
  navegador viven en el proceso del gateway: no se comparten entre réplicas y
  se pierden al reiniciar. Su reevaluación va ligada a la del rate limiting
  cuando exista más de una réplica.
- **Ventana residual en la purga de cubos.** Una petición concurrente puede
  refrescar un cubo justo después de la revalidación de la purga; la siguiente
  petición lo recrea con la capacidad completa. El impacto está acotado y la
  deuda queda registrada en `TECH_DEBT.md`.

## Fuera de alcance

- **Lógica de dominio y agregación de respuestas.** El gateway no conoce el
  modelo de negocio ni compone respuestas de varios servicios; si la agregación
  llegara a justificarse, su lugar sería un BFF.
- **Reintentos automáticos y circuit breaking.** El borde no reintenta
  operaciones: un fallo de transporte se traduce a `503` y el cliente decide.
- **Rate limiting distribuido y resolución de IP real detrás de un proxy.**
  Se abordan cuando el despliegue tenga más de una réplica o un proxy delante.
- **Puerto de management separado y cota de cuerpos sin `Content-Length`.**
  Decisiones de despliegue, no carencias de lo implementado.

## Reglas de uso

- **`overview.md` es un mapa, no un volcado**: enlaza a los documentos de
  detalle en lugar de repetirlos. Si el detalle cambia, se actualiza en su
  documento de origen, no aquí.
- **Es la única fuente de verdad del estado del componente**: el README raíz
  solo enlaza a este fichero; cualquier discrepancia se resuelve aquí.
