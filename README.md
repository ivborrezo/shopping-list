<div align="center">

# 🛒 ShoppingList

**Sistema de lista de la compra colaborativa construido como arquitectura de microservicios Cloud-Native.**

Java · Spring Boot · PostgreSQL · Docker · React · TypeScript

</div>

[![CI](https://github.com/ivborrezo/shopping-list/actions/workflows/product-service.yml/badge.svg)](https://github.com/ivborrezo/shopping-list/actions/workflows/product-service.yml)
[![CI](https://github.com/ivborrezo/shopping-list/actions/workflows/list-service.yml/badge.svg)](https://github.com/ivborrezo/shopping-list/actions/workflows/list-service.yml)
[![CI](https://github.com/ivborrezo/shopping-list/actions/workflows/api-gateway.yml/badge.svg)](https://github.com/ivborrezo/shopping-list/actions/workflows/api-gateway.yml)
[![CI](https://github.com/ivborrezo/shopping-list/actions/workflows/frontend.yml/badge.svg)](https://github.com/ivborrezo/shopping-list/actions/workflows/frontend.yml)

---

## Índice

- [Descripción del sistema](#descripción-del-sistema)
- [Arquitectura](#arquitectura)
- [Estructura del repositorio](#estructura-del-repositorio)
- [Inicio rápido](#inicio-rápido)
- [Documentación](#documentación)
  - [Diagramas de arquitectura](#diagramas-de-arquitectura)
  - [Arquitectura de eventos y convenciones](#arquitectura-de-eventos-y-convenciones)
  - [Contratos de API](#contratos-de-api-diseño-design-first)
  - [Fichas por servicio](#fichas-por-servicio)
  - [Guías de desarrollo](#guías-de-desarrollo)
  - [Estrategia de CI/CD](#estrategia-de-cicd)
  - [Architecture Decision Records (ADR)](#architecture-decision-records-adr)
- [Roadmap](#roadmap)
- [Deuda técnica](#deuda-técnica)
- [Autor](#autor)

---

## Descripción del sistema

ShoppingList permite crear y gestionar listas de la compra de forma
colaborativa. El sistema está diseñado siguiendo principios
**Cloud-Native**: cada dominio de negocio es un microservicio
independiente con su propia base de datos, y los servicios y las bases de
datos locales están definidos como código mediante Docker Compose.

> **Estado actual:** la plataforma incorpora el borde, la configuración
> externalizada nativa por entorno y la identidad OAuth2/OIDC
> ([ADR-019](./docs/adr/ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md)).
> `api-gateway` es el punto único de entrada y aplica correlación, contrato
> de error, CORS, rate limiting y autenticación dual —sesión para navegador
> y `Bearer` JWT para clientes API—; `auth-service` (Keycloak) emite la
> identidad en local, y `product-service` y `list-service` operan detrás, en
> la red interna, validando el token como OAuth2 Resource Server —
> [overview de `api-gateway`](./services/api-gateway/docs/overview.md),
> [overview de `product-service`](./services/product-service/docs/overview.md),
> [overview de `list-service`](./services/list-service/docs/overview.md).
> El frontend es una aplicación React en [`frontend/`](./frontend/)
> con internacionalización en español, inglés y euskera, sesión con el
> API Gateway, recorrido de compra completo y pruebas de componente y de
> extremo a extremo. El estado por fases y las decisiones pendientes viven
> en el [ROADMAP](./ROADMAP.md).

---

## Arquitectura

Cada microservicio tiene su propia base de datos PostgreSQL,
físicamente separada (instancia propia, no un esquema compartido), y
ningún servicio accede directamente a la base de datos de otro — toda
relación entre dominios se resolverá a través de la API correspondiente.
Esta decisión, sus consecuencias y las alternativas descartadas están
documentadas en
[ADR-002 — Database-per-Service Pattern](./docs/adr/ADR-002-database-per-service-pattern.md).

| Servicio | Contenedor | Puerto local |
|---|---|---|
| `api-gateway` | `shopping-list-api-gateway` | `8080` (punto único de entrada de la API) |
| `auth-service` | `shopping-list-auth-service` (Keycloak) | `127.0.0.1:8083` |
| `product-service` | `shopping-list-product-service` | `8081` (solo interno) |
| `list-service` | `shopping-list-list-service` | `8082` (solo interno) |
| `auth-db` | `shopping-list-auth-db` (PostgreSQL) | `127.0.0.1:5436` |
| `product-db` | `shopping-list-product-db` (PostgreSQL) | `127.0.0.1:5434` |
| `list-db` | `shopping-list-list-db` (PostgreSQL) | `127.0.0.1:5435` |
| `frontend` | Aplicación React (servidor de desarrollo, fuera de Compose) | `localhost:5173` |
| `mailpit` | `shopping-list-mailpit` (correo de pruebas) | `127.0.0.1:8025` (interfaz y API HTTP; SMTP interno `mailpit:1025`) |

---

## Estructura del repositorio

```
shopping-list/
├── docker-compose.yml
├── .env.example
├── .github/workflows/       # CI pipeline (api-gateway, product-service, list-service, frontend)
├── githooks/                # pre-commit + commit-msg
├── config/checkstyle/       # Google Java Style (compartido)
├── scripts/                 # Verificación del despliegue compuesto
├── frontend/                # Aplicación React + TypeScript + Vite
│   ├── src/                 # app, api, i18n, components, features, test
│   ├── e2e/                 # Pruebas Playwright
│   ├── package.json
│   ├── package-lock.json
│   ├── .nvmrc               # Versión de Node fijada
│   ├── eslint.config.js     # ESLint
│   ├── playwright.config.ts # Playwright
│   ├── tsconfig.json        # TypeScript
│   └── vite.config.ts       # Vite
├── docs/
│   ├── adr/                 # ADRs
│   ├── architecture/        # C4 Level 2
│   ├── cicd/                # Estrategia CI/CD
│   ├── contributing/        # Guías de contribución
│   ├── events/
│   └── logging.md           # Detalle de logging
├── services/
│   ├── api-gateway/           # Spring Cloud Gateway (WebFlux)
│   │   ├── Dockerfile (multi-stage)
│   │   ├── src/
│   │   └── docs/
│   │       ├── local-setup.md
│   │       └── overview.md
│   ├── auth-service/          # Keycloak (Identity Provider)
│   │   └── realm/
│   │       └── shopping-list-realm.json
│   ├── product-service/       # Spring Boot + PostgreSQL
│   │   ├── Dockerfile (multi-stage)
│   │   ├── src/
│   │   └── docs/
│   │       ├── api-contract.yaml
│   │       ├── database-schema.md
│   │       ├── local-setup.md
│   │       ├── overview.md
│   │       └── img/             # Diagrama ER (draw.io + SVG)
│   └── list-service/          # Spring Boot + PostgreSQL
│       ├── Dockerfile (multi-stage)
│       ├── src/
│       └── docs/
│           ├── api-contract.yaml
│           ├── database-schema.md
│           ├── local-setup.md
│           ├── overview.md
│           ├── event-contracts.md
│           ├── adr/             # ADR local del servicio
│           └── img/             # Diagrama ER (draw.io + SVG)
```

El borde y los dos servicios de dominio ya son operacionalmente
independientes: build Maven vía wrapper en el host, `Dockerfile` multi-stage
con el Maven de la imagen base y pipeline de CI propio. Los servicios usan
Testcontainers para sus tests de integración; el gateway simula los destinos
con WireMock. El frontend depende de Node (versión fijada en
[`frontend/.nvmrc`](./frontend/.nvmrc)) y npm, y se ejecuta fuera de Docker
Compose con su servidor de desarrollo.

---

## Inicio rápido

### Requisitos previos

- [Docker](https://docs.docker.com/get-docker/) >= 24.x
- [Docker Compose](https://docs.docker.com/compose/) >= 2.x
- [Node.js](https://nodejs.org/) en la versión fijada en
  [`frontend/.nvmrc`](./frontend/.nvmrc), con npm; con `nvm` instalado,
  `nvm use` dentro de `frontend/` selecciona esa versión.

### Levantar el entorno local

```bash
# 1. Clonar el repositorio
git clone https://github.com/ivborrezo/shopping-list.git
cd shopping-list

# 2. Preparar variables de entorno
cp .env.example .env

# 3. Levantar el sistema
docker compose up -d
```

El frontend se ejecuta fuera de Docker Compose en su propio servidor de
desarrollo:

```bash
cd frontend
nvm use
npm ci
npm run dev
```

Queda disponible en `http://localhost:5173`. Mailpit recoge el correo de
pruebas en `http://127.0.0.1:8025` (su SMTP escucha en `mailpit:1025` dentro
de la red de Compose).

Para el proceso completo (activación de hooks, verificación, setup por
servicio), consulta el [Setup completo](./docs/contributing/setup.md).

### Autenticación en local

`auth-service` (Keycloak) se levanta con el resto del sistema e importa el
realm `shopping-list` desde
[`shopping-list-realm.json`](./services/auth-service/realm/shopping-list-realm.json).
Las variables del proveedor y las del borde vienen en `.env.example`
(`AUTH_DB_*`, `KEYCLOAK_ADMIN`, `KEYCLOAK_ADMIN_PASSWORD`,
`AUTH_SERVICE_PORT_OUT`, `OIDC_ISSUER_URI`, `OIDC_CLIENT_ID` y
`OIDC_CLIENT_SECRET`).

El realm precarga tres usuarios de desarrollo:

| Usuario | Contraseña | Roles |
|---|---|---|
| `user@shopping-list.local` | `user123` | `USER` |
| `user2@shopping-list.local` | `user123` | `USER` |
| `admin@shopping-list.local` | `admin123` | `USER`, `ADMIN` |

Para una sesión de navegador, el login se inicia en
`http://localhost:8080/oauth2/authorization/keycloak`. Para clientes API y
pruebas manuales, solicita un token `Bearer` con el cliente público
`e2e-client`:

```bash
TOKEN=$(curl -s -X POST \
  http://127.0.0.1:8083/realms/shopping-list/protocol/openid-connect/token \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -d 'grant_type=password' \
  -d 'client_id=e2e-client' \
  -d 'username=user@shopping-list.local' \
  -d 'password=user123' | jq -r .access_token)

curl -s -H "Authorization: Bearer $TOKEN" http://localhost:8080/lists
```

`jq` extrae el token de la respuesta; sin él, copia a mano el valor de
`access_token`. El propietario de los recursos se deriva siempre del token
verificado y no se envía en la petición.

---

## Documentación

### Diagramas de arquitectura

| Documento | Descripción |
|---|---|
| [C4 Nivel 2 — Diagrama de Contenedores](./docs/architecture/c4-level2-containers.md) | Vista de contenedores del sistema completo (arquitectura objetivo por fases, codificada por color según estado de implementación) |
| [Diagrama ER de `product-service`](./services/product-service/docs/img/er-diagram.svg) | Esquema entidad-relación de `product-service` (snapshot a Flyway V11) |
| [Diagrama ER de `list-service`](./services/list-service/docs/img/er-diagram.svg) | Esquema entidad-relación de las tablas `list` y `list_item` (snapshot a Flyway V2) |

### Arquitectura de eventos y convenciones

| Documento | Descripción |
|---|---|
| [Arquitectura de eventos](./docs/events/event-architecture.md) | Qué eventos existen, cómo los emite el dominio, quién los consumirá y por qué. El dominio emite al puerto de publicación y el adapter vigente lo registra en logging; el transporte por broker queda pendiente de `ADR-XXF6`. Documento provisional |
| [Convenciones de logging](./docs/logging.md) | Detalle completo de logging: criterio MDC vs. structured key-value, formato de salida por perfil y ciclo de vida del `correlationId`. Documento provisional hasta la fase de observabilidad |

### Contratos de API (diseño, Design-First)

Los contratos OpenAPI de cada servicio se redactan y mantienen a mano:
el `api-contract.yaml` es la fuente de verdad del contrato (Design-First)
y el código se implementa contra él. El contrato no se genera desde el
código.

| Servicio | Contrato |
|---|---|
| `product-service` | [OpenAPI](./services/product-service/docs/api-contract.yaml) |
| `list-service` | [OpenAPI](./services/list-service/docs/api-contract.yaml) |

### Fichas por servicio

| Servicio | Ficha de estado |
|---|---|
| `api-gateway` | [overview](./services/api-gateway/docs/overview.md) |
| `product-service` | [overview](./services/product-service/docs/overview.md) |
| `list-service` | [overview](./services/list-service/docs/overview.md) |

### Guías de desarrollo

| Documento | Descripción |
|---|---|
| [Contribuir a ShoppingList](./CONTRIBUTING.md) | Índice de guías de contribución: setup completo, commits, ramas, estilo de código, testing, logging y entorno local |
| [Setup local de `api-gateway`](./services/api-gateway/docs/local-setup.md) | Prerrequisitos, perfiles, escenarios de ejecución (CLI, VSCode, Docker Compose), verificación y troubleshooting |
| [Setup local de `product-service`](./services/product-service/docs/local-setup.md) | Prerrequisitos, variables de entorno, escenarios de ejecución (CLI, VSCode, Docker Compose), tests y troubleshooting |
| [Esquema de BD de `product-service`](./services/product-service/docs/database-schema.md) | Tablas `category`, `category_translation`, `base_product`, `base_product_translation`, `user_product`, `user_favorite_product` y `user_recent_product` con migraciones Flyway |
| [Setup local de `list-service`](./services/list-service/docs/local-setup.md) | Prerrequisitos, variables de entorno, escenarios de ejecución (CLI, VSCode, Docker Compose), tests y troubleshooting |
| [Esquema de BD de `list-service`](./services/list-service/docs/database-schema.md) | Tablas `list` y `list_item` con migraciones Flyway V1-V2 |

### Estrategia de CI/CD

| Documento | Descripción |
|---|---|
| [Estrategia de CI/CD del monorepo](./docs/cicd/cicd-strategy.md) | Documento operativo derivado de ADR-009 |

### Architecture Decision Records (ADR)

Las decisiones de arquitectura del proyecto se documentan como
Architecture Decision Records (ADR) en [`docs/adr/`](./docs/adr/).

| ADR | Decisión | Estado |
|---|---|---|
| [ADR-001 — Monorepo vs. Polyrepo](./docs/adr/ADR-001-monorepo-vs-polyrepo.md) | Estrategia de repositorio único para todo el sistema | ✅ Aceptado |
| [ADR-002 — Database-per-Service Pattern](./docs/adr/ADR-002-database-per-service-pattern.md) | Base de datos independiente y físicamente aislada por servicio | ✅ Aceptado |
| [ADR-003 — Service Discovery nativo y descarte de Eureka](./docs/adr/ADR-003-service-discovery-nativo-y-descarte-de-eureka.md) | DNS interno (Docker Compose / AWS Cloud Map) en lugar de un Service Registry como Netflix Eureka | ✅ Aceptado |
| [ADR-004 — Estándares de Desarrollo y Gobernanza](./docs/adr/ADR-004-estandares-de-desarrollo-y-gobernanza.md) | Documentación de arquitectura (Markdown; Mermaid no se usa por el momento), Conventional Commits y Checkstyle (Google Java Style) | ✅ Aceptado |
| [ADR-005 — Convención de nombrado de eventos](./docs/adr/ADR-005-convencion-nombrado-eventos.md) | `<aggregate>.<past_tense_action>` en snake_case, agnóstica al lenguaje (proyecto políglota) | ✅ Aceptado |
| [ADR-006 — Identificación de propietario sin autenticación](./docs/adr/ADR-006-identificacion-propietario-sin-autenticacion.md) | `ownerId` como placeholder mientras no existe autenticación real: en el body en las escrituras del recurso y por query en los borrados y mutaciones de ítems, validado solo en formato, sin registro compartido entre servicios ni plan de migración al modelo real de identidad | Superseded by [ADR-019](./docs/adr/ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md) |
| [ADR-007 — Flyway como herramienta de migraciones](./docs/adr/ADR-007-flyway-como-herramienta-de-migraciones.md) | Flyway (edición Community) como gestor único del esquema de cada base de datos por servicio; `ddl-auto: none`, migraciones versionadas en SQL | ✅ Aceptado |
| [ADR-008 — Testcontainers para testing de integración](./docs/adr/ADR-008-testcontainers-para-testing-de-integracion.md) | Tests de integración contra PostgreSQL real vía contenedores efímeros; descarte de H2 por discrepancias de comportamiento | ✅ Aceptado |
| [ADR-009 — Estrategia de CI y Git Hooks](./docs/adr/ADR-009-estrategia-de-ci-y-git-hooks.md) | Estrategia de CI (sin CD) en dos capas (pre-commit local + GitHub Actions remoto) para el monorepo políglota: hook nativo vía `core.hooksPath` con tres capas y dispatch por servicio, gate híbrido advisory→hard, Testcontainers en `ubuntu-latest` hosted con paridad local↔CI, caching Maven + BuildKit `type=gha`. Cierra delegaciones pendientes de ADR-004 y ADR-008 | ✅ Aceptado |
| [ADR-010 — Política de Testing (TDD vs. test-after)](./docs/adr/ADR-010-politica-de-testing-tdd-vs-test-after.md) | TDD como política por defecto; tests unitarios (Mockito) para lógica aislada e integración (Testcontainers) para flujos E2E, con excepciones legítimas documentadas | ✅ Aceptado |
| [ADR-011 — Estrategia de internacionalización y fallback](./docs/adr/ADR-011-estrategia-de-internacionalizacion-y-fallback.md) | Resolución de `Accept-Language` vía `AcceptHeaderLocaleResolver`, fallback exacto → inglés → primer disponible, resolución del nombre en capa de servicio (no JPQL), validación de `locale` en dos capas (Bean Validation + servicio) | ✅ Aceptado |
| [ADR-012 — Modelo de productos base vs usuario](./docs/adr/ADR-012-modelo-productos-base-vs-usuario.md) | Dos agregados/tablas separados (`base_product` con i18n Table, `user_product` texto libre monolingüe). `based_on_base_id` como snapshot copy-on-create + trazabilidad inmutable. PK externa compuesta `(productId, productType)`. Flags de compartición inertes hasta que exista el modelo de compartición. Detalle de favoritos/recientes diferido a ADR-013 | ✅ Aceptado |
| [ADR-013 — Favoritos y recientes (detalle de implementación)](./docs/adr/ADR-013-favoritos-y-recientes-detalle-de-implementacion.md) | PK surrogate `id` + clave natural `(user_id, product_type, product_public_id)` y referencia por `product_public_id` sin FK física (validación en capa de aplicación, precedente de `list_item` en `list-service`), `last_used_at` como criterio de ordenación de recientes, disparador de recientes solo en el toggle de favorito mientras `product-service` no consuma `list.item.added`, sin endpoint de touch explícito | ✅ Aceptado |
| [ADR-014 — Estrategia de manejo de errores](./docs/adr/ADR-014-estrategia-de-manejo-de-errores.md) | RFC 9457 `ProblemDetail` con extensión `code` y content-type `application/problem+json`, mensajes en inglés sin i18n en el backend, catálogo `ErrorCode` (con `VALIDATION_FAILED` para errores de validación y para `null` en campos no anulables), `BusinessException` con un único `GlobalExceptionHandler`, validación con `errors` por campo y fallback 500 con `INTERNAL_ERROR` | ✅ Aceptado |
| [ADR-015 — Estrategia de nulabilidad con JSpecify](./docs/adr/ADR-015-estrategia-de-nulabilidad-con-jspecify.md) | JSpecify como set único de anotaciones, `@NullMarked` por paquete (non-null por defecto), `@Nullable` en la superficie nulable; alcance solo `main` y sin enforcement de build (evolución opcional) | ✅ Aceptado |
| [ADR-016 — Estrategia de identificadores públicos](./docs/adr/ADR-016-estrategia-de-identificadores-publicos.md) | Dual-key: `id` interno + `public_id` UUID único/inmutable expuesto como `id` en HTTP; generación v7 en aplicación (`uuid-creator`); referencias cross-service por `(productType, publicId)`; FKs internas siguen en Long | ✅ Aceptado |
| [ADR-017 — API Gateway propio frente a gateway gestionado](./docs/adr/ADR-017-api-gateway-propio-frente-a-gateway-gestionado.md) | API Gateway como componente propio del sistema, con punto único de entrada y ocultación de topología, correlación, CORS y contrato de error en el borde; implementado con Spring Cloud Gateway autoalojado en lugar de un gateway gestionado del proveedor cloud | ✅ Aceptado |
| [ADR-018 — Configuración externalizada nativa y descarte de Config Server](./docs/adr/ADR-018-configuracion-externalizada-nativa-y-descarte-de-config-server.md) | Configuración por entorno mediante perfiles de Spring (`local`, `docker`) y variables de entorno nativas (Docker Compose / AWS ECS) en lugar de Spring Cloud Config Server; detalle de inyección en ECS diferido a la fase de despliegue | ✅ Aceptado |
| [ADR-019 — OAuth2/OIDC y Keycloak como proveedor de identidad](./docs/adr/ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md) | Identidad verificada con OAuth2/OIDC: Keycloak autoalojado en local portable a un IdP gestionado en cloud, borde con canal de sesión (BFF de seguridad) y canal `Bearer` *stateless*, Resource Server en los servicios de dominio, roles `USER`/`ADMIN` en claim plano y retirada del placeholder `ownerId` de ADR-006 | ✅ Aceptado |
| [ADR-020 — Redirecciones de inicio y cierre de sesión en el borde](./docs/adr/ADR-020-redirecciones-de-inicio-y-cierre-de-sesion-en-el-borde.md) | El callback de inicio de sesión redirige al origen configurado de la interfaz, que recuerda en la pestaña la pantalla interna pedida; el cierre de sesión se hace en dos pasos con un ticket opaco de un solo uso antes de redirigir al proveedor de identidad | ✅ Aceptado |

Los ADRs se redactan a medida que se toman decisiones de arquitectura
en cada fase; la tabla refleja el estado actual de las mismas.

---

## Roadmap

El roadmap del proyecto (fases y ADRs pendientes) vive en
[ROADMAP.md](./ROADMAP.md).

## Deuda técnica

Las deudas técnicas aceptadas de forma consciente durante las fases ya
implementadas viven en [TECH_DEBT.md](./TECH_DEBT.md).

---

## Autor

**iv.borrezo** — [iv.borrezo@gmail.com](mailto:iv.borrezo@gmail.com)
