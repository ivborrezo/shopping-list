# C4 — Nivel 2: Diagrama de Contenedores (ShoppingList)

> **Estado del documento:** Borrador (no definitivo). Sujeto a revisión
> a medida que se resuelvan decisiones pendientes (ver sección
> "Decisiones abiertas reflejadas en este diagrama").

## Propósito de este documento

Este diagrama representa el **Nivel 2 del modelo C4** (Containers) para
el sistema ShoppingList: descompone el sistema en los bloques de
ejecución de alto nivel (aplicaciones, servicios, bases de datos) y
muestra cómo se comunican entre sí y con los sistemas externos de los
que depende.

A diferencia del Nivel 1 (Contexto), que trata el sistema como una caja
negra, este nivel abre esa caja y expone su composición interna — pero
sin descender al detalle de clases, módulos o tablas (eso corresponde a
niveles inferiores y a la documentación específica de cada servicio en
`<servicio>/docs/`).

### Alcance: arquitectura objetivo, no solo lo ya implementado

Este diagrama representa la **arquitectura objetivo completa** del
sistema, tal como está definida en el roadmap por fases, no únicamente
los contenedores ya desplegados. Se ha tomado esta decisión de alcance
deliberadamente, en lugar de limitar el diagrama al estado actual de
implementación, por las siguientes razones:

- Permite comunicar de un vistazo la visión arquitectónica completa del
  sistema, algo especialmente valioso en un proyecto con propósito de
  portafolio técnico.
- Evita tener que mantener múltiples versiones del mismo diagrama a
  medida que avanza cada fase.

Para que esta decisión no comprometa la honestidad técnica del
documento, **cada contenedor está codificado por color según su estado
real de implementación** (ver leyenda). Ningún elemento del diagrama
debe interpretarse como "ya desplegado" salvo que su color indique
explícitamente lo contrario.

### Lo que este diagrama NO muestra

Por coherencia con el nivel de detalle de C4 Nivel 2, este documento
**excluye deliberadamente**:

- **Esquemas de tablas o relaciones entre tablas** de cada base de
  datos. Cada base de datos aparece como un único contenedor con su
  tecnología y responsabilidad a alto nivel; el detalle relacional
  vive en `<servicio>/docs/database-schema.md`.
- **El stack de observabilidad** (OpenTelemetry, Prometheus, Grafana,
  Grafana Loki). Se trata de infraestructura transversal (*cross-cutting
  concern*) que opera sobre todos los contenedores por igual. Incluirla
  aquí obligaría a trazar una arista de cada contenedor hacia cada
  componente de observabilidad, degradando la legibilidad del diagrama
  sin aportar información sobre el funcionamiento de negocio del
  sistema. Esta infraestructura se documentará en
  `docs/architecture/deployment-topology.md` (fase de observabilidad).
- **Distinción entre roles de usuario** (usuario estándar vs.
  administrador). Ambos perfiles acceden al sistema por el mismo canal
  y protocolo; la diferencia es una cuestión de autorización a nivel de
  rol que resuelve el proveedor de identidad, no de arquitectura de
  contenedores.

---

## Diagrama

> **Herramienta de generación:** este diagrama se ha producido con
> **draw.io** como imagen estática (`.svg`), tras descartar Mermaid por
> insuficiente calidad visual para un documento de portafolio. La
> decisión está formalizada en
> [ADR-004](../adr/ADR-004-estandares-de-desarrollo-y-gobernanza.md)
> (Decisión 1), junto con el resto de estándares de documentación del
> proyecto.
>
> **Trade-off asumido:** a diferencia de un diagrama en texto
> (Mermaid/PlantUML), los cambios sobre este `.svg` **no son legibles
> como diff de Git** — un cambio que actualice el diagrama mostrará un
> archivo binario/XML reemplazado, no un cambio de texto inspeccionable
> línea a línea. Se mitiga parcialmente conservando el archivo fuente
> editable (`c4-level2-containers.drawio.xml`) junto al `.svg` exportado,
> de forma que el diagrama siga siendo reproducible y versionado,
> aunque no diffable en el sentido estricto.

![C4 Nivel 2 — Diagrama de Contenedores de ShoppingList](img/c4-level2-containers.svg)

*Fuente editable: [`img/c4-level2-containers.drawio.xml`](img/c4-level2-containers.drawio.xml)*

### Matriz de Comunicaciones e Interacciones

> Esta tabla complementa al diagrama y es la **fuente de verdad textual**
> para el protocolo, el verbo y el tipo de cada relación. Mantenerla
> aparte del `.svg` tiene una ventaja adicional ahora que el diagrama es
> una imagen estática: esta tabla sigue siendo texto plano, por lo que
> **sí es diffable en Git**, y permite revisar cambios en el contrato de
> comunicaciones sin depender de abrir el archivo de imagen.

| Origen | Destino | Tipo | Protocolo | Descripción |
|---|---|---|---|---|
| Usuario | React App | Síncrono | HTTPS | El usuario interactúa con la interfaz web. |
| React App | API Gateway | Síncrono | REST/HTTPS | Consumo de las APIs del backend. |
| React App | API Gateway | Síncrono | OIDC/HTTPS | La aplicación lleva el navegador al API Gateway para iniciar y cerrar sesión; el API Gateway redirige al proveedor de identidad ([ADR-020](../adr/ADR-020-redirecciones-de-inicio-y-cierre-de-sesion-en-el-borde.md)). |
| React App | Auth Service | Síncrono | OIDC/HTTPS | Enlaces directos desde la interfaz a las páginas de registro y recuperación gestionadas por el proveedor de identidad, con el `redirect_uri` apuntando al callback del API Gateway. |
| API Gateway | product-service | Síncrono | REST/HTTPS | Enrutamiento de peticiones. |
| API Gateway | list-service | Síncrono | REST/HTTPS | Enrutamiento de peticiones. |
| API Gateway | Auth Service | Síncrono | OIDC/HTTPS | Canal de sesión OAuth2/OIDC del navegador: redirige al proveedor de identidad para el inicio y el cierre de sesión y valida los tokens de acceso `Bearer`; cada servicio de dominio vuelve a validar el token en destino ([ADR-019](../adr/ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md), [ADR-020](../adr/ADR-020-redirecciones-de-inicio-y-cierre-de-sesion-en-el-borde.md)). |
| Auth Service | auth-db | Síncrono | JDBC/SQL | Lectura/escritura de usuarios, credenciales, roles y realms. |
| Auth Service | OAuth Provider | Síncrono | OIDC/HTTPS | Patrón de delegación de la autenticación en un proveedor externo (ej. Google) que Keycloak permite; el realm local actual no configura proveedores federados. |
| product-service | product-db | Síncrono | JDBC/SQL | Lectura/escritura del catálogo de productos y categorías. |
| list-service | list-db | Síncrono | JDBC/SQL | Lectura/escritura de listas e ítems de lista. |
| list-service | product-service | Síncrono | REST/HTTPS | Consulta puntual de producto referenciado (sin join entre BDs). |
| list-service | Message Broker | Asíncrono | AMQP / Kafka protocol | Publicación de eventos de dominio (lista creada, producto añadido). |
| Message Broker | product-service | Asíncrono | AMQP / Kafka protocol | Consumo de eventos (recientes, fase de mensajería y notificaciones). |
| Message Broker | Notification Service | Asíncrono | AMQP / Kafka protocol | Consumo de eventos para generar notificaciones. |
| Notification Service | Email Provider | Síncrono | SMTP / API | Envío de notificaciones por email. |

| Color | Significado |
|---|---|
| 🟢 Verde | **Implementado** — contenedor activo en el sistema actual (React App, product-service y list-service con sus bases de datos y api-gateway) |
| 🟣 Morado | **Implementado** — Seguridad (Auth Service con su base de datos: OAuth2/OIDC sobre Keycloak) |
| 🟠 Naranja | Roadmap — Mensajería y notificaciones (Message Broker, Notification Service) |
| ⚫ Gris (borde discontinuo) | Sistema externo, fuera del límite del sistema ShoppingList |
| ⬛ Pizarra | Actor humano |

Las líneas discontinuas en el diagrama indican relaciones de
**soporte o comunicación asíncrona** (ej. la publicación y el consumo de
eventos a través del Message Broker) en contraste con las líneas
continuas, que indican el **flujo síncrono principal de la petición**.

### Mapa de puertos expuestos

| Contenedor | Puerto interno | Publicación en el host | Acceso |
|---|---|---|---|
| API Gateway | `8080` | `8080` | Clientes externos; punto de entrada de la API de negocio |
| auth-service | `8080` | `127.0.0.1:8083` | Loopback, para las redirecciones OIDC del navegador |
| product-service | `8081` | Ninguna | Solo red interna de Compose |
| list-service | `8082` | Ninguna | Solo red interna de Compose |
| auth-db | `5432` | `127.0.0.1:5436` | Loopback, para depuración |
| product-db | `5432` | `127.0.0.1:5434` | Loopback, para depuración |
| list-db | `5432` | `127.0.0.1:5435` | Loopback, para depuración |
| React App (servidor de desarrollo) | `5173` | `localhost:5173` | Servidor de desarrollo local del frontend, fuera de Docker Compose |

El gateway es el único punto de entrada de la API de negocio. `auth-service`
publica su puerto HTTP en loopback (`127.0.0.1:8083`) para que el navegador
complete las redirecciones OIDC contra `localhost`, y las bases de datos
—incluida `auth-db`— se enlazan explícitamente a loopback para permitir la
depuración desde el host sin exponerlas en la red. Los servicios de dominio
se resuelven por su nombre DNS dentro de la red de Compose y no son
alcanzables desde el host. La aplicación React se sirve en desarrollo desde
`localhost:5173` con su servidor de desarrollo local, fuera de Compose.

---

## Notas por contenedor

### React App
Implementado. Aplicación web React con internacionalización en español,
inglés y euskera y sesión establecida a través del API Gateway. Es el único
punto de interacción directo del usuario con el sistema. En este nivel de
detalle no se distingue entre la SPA y su futura instalación como PWA, fuera
del alcance de la fase de frontend; ambas comparten el mismo contenedor
lógico.

### API Gateway
Implementado. Es el único punto de entrada del Frontend hacia el backend:
enruta las peticiones a `product-service` y `list-service` y concentra las
políticas transversales del borde —normalización de `X-Correlation-Id`,
contrato de error propio, CORS, rate limiting por usuario autenticado con
fallback a la IP de socket, tope de cuerpo y timeouts—. Los servicios de
dominio quedan en la red interna y no publican su puerto HTTP. Aplica el
patrón **API Gateway** y es el punto donde se resuelve la identidad de la
petición con dos canales: la sesión OAuth2/OIDC del navegador y la
cabecera `Authorization: Bearer` de los clientes API. Esa validación en el
borde no sustituye la de los servicios de dominio, que verifican de nuevo
firma y claims como OAuth2 Resource Server
([ADR-019](../adr/ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md)).

### Auth Service (Keycloak)
Implementado. Aplica el patrón **Identity Provider externalizado**. Aunque se
muestra con una única caja, internamente Keycloak gestiona su propio modelo de
roles y realms — ese detalle no corresponde a este nivel. Su
comunicación con el OAuth Provider externo (ej. Google) ilustra el
patrón de **Federated Identity / Social Login**.

Nótese que el inicio y el cierre de sesión no parten del **Usuario**
directamente ni de **React App** hacia el proveedor: la aplicación lleva el
navegador al **API Gateway**, que redirige al proveedor de identidad para
iniciar la sesión (y también para cerrarla). El registro y la recuperación de
la contraseña sí enlazan directamente con las páginas gestionadas por el
proveedor de identidad, que devuelven el navegador a la aplicación a través
del callback del API Gateway; el usuario solo percibe las pantallas del
proveedor dentro de la experiencia de la propia aplicación, y el canal de
sesión es responsabilidad del API Gateway
([ADR-019](../adr/ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md),
[ADR-020](../adr/ADR-020-redirecciones-de-inicio-y-cierre-de-sesion-en-el-borde.md)).

### product-service / list-service
Aplican **Database-per-Service** (ADR-002): cada uno posee su base de
datos exclusiva, sin joins directos entre ellas. La relación
`list-service → product-service` (consulta de producto referenciado) es
una llamada síncrona REST, coherente con la decisión documentada de usar
"REST síncrono para queries, eventos asíncronos para side effects".
`product-service` no publica eventos en el MVP; será el consumidor
previsto de `list.item.added` (recientes, fase de mensajería y
notificaciones), coherente con la
relación de consumo reflejada en la matriz de comunicaciones.

### Message Broker
Representado de forma genérica porque la elección final entre Kafka y
RabbitMQ está pendiente (ver `ADR-XXF6-eleccion-message-broker`). El
contrato de las relaciones de entrada/salida (publicación/consumo de
eventos) no cambia según cuál se elija, por lo que el diagrama es válido
independientemente del resultado de esa decisión.

### Notification Service
Único contenedor políglota del sistema (Node.js). Consume eventos del
Message Broker y los traduce en notificaciones multicanal. El evento
describe el hecho ocurrido y no incluye `locale` ni destinatarios:
`notification-service` resuelve el idioma de cada destinatario en el
momento del consumo, contra la fuente de identidad
([ADR-019](../adr/ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md)).
Ver
`docs/events/event-architecture.md`.

### Bases de datos (product-db, list-db, auth-db)
Cada una es una instancia PostgreSQL físicamente independiente,
coherente con Database-per-Service. `auth-db` es de uso interno de
Keycloak: el sistema ShoppingList no accede a ella directamente bajo
ninguna circunstancia.

---

## Decisiones abiertas reflejadas en este diagrama

Este diagrama refleja, a propósito, varias decisiones todavía no
cerradas formalmente en un ADR. Se documentan aquí para que el lector no
las confunda con decisiones firmes:

- **Elección de message broker** (Kafka vs. RabbitMQ) — pendiente en
  `ADR-XXF6-eleccion-message-broker`.
- **Gestión de transacciones distribuidas** entre `product-service` y
  `list-service` — actualmente sin Saga ni Resilience4j (deuda técnica
  aceptada en ADR-002). El diagrama no representa mecanismos de
  resiliencia ante fallos de red porque, a día de hoy, no existen.
- **Stack de observabilidad** — intencionadamente fuera de este
  diagrama (ver sección "Lo que este diagrama NO muestra").

---

## Relación con otros documentos

- `docs/architecture/deployment-topology.md` — Topología de despliegue
  en AWS (pendiente; nace en la fase de despliegue y se amplía con la
  infraestructura de observabilidad en la fase de observabilidad).
- `docs/events/event-architecture.md` — Detalle de los eventos
  publicados/consumidos a través del Message Broker.
- `<servicio>/docs/database-schema.md` — Esquema relacional detallado
  de cada base de datos representada aquí como caja única.
- `docs/adr/ADR-XXF6-eleccion-message-broker.md` — Decisión pendiente
  sobre Kafka vs. RabbitMQ.
