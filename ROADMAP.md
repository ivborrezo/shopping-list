# Roadmap

> Este documento es la **única fuente numerada** de las fases del proyecto.
> El resto de la documentación (ADRs, overviews, eventos, CI/CD) se refiere a
> las fases de forma descriptiva, nunca por su número, para no acoplarse a una
> numeración que puede cambiar. Ver
> [`docs/contributing/documentation.md`](./docs/contributing/documentation.md).

## Fases

| Fase | Estado | Contenido |
|---|---|---|
| **Fase 0** | Completada | Estructura del monorepo, README inicial y documentación macro del sistema (arquitectura C4, ADRs, eventos, convenciones). |
| **Fase 1** | Completada | MVP Core completo: `product-service` (categories, base-products, user-products, favoritos y recientes) y `list-service` (listas, ítems, integración de solo lectura con `product-service` y publicación de eventos). Overviews: [product-service](./services/product-service/docs/overview.md), [list-service](./services/list-service/docs/overview.md). |
| **Fase 2** | Completada | Plataforma: `api-gateway` implementado (Spring Cloud Gateway: enrutamiento, correlación, contrato de error, CORS y rate limiting) y configuración externalizada nativa por entorno ([ADR-018](./docs/adr/ADR-018-configuracion-externalizada-nativa-y-descarte-de-config-server.md)). |
| **Fase 3** | Completada | Seguridad: identidad OAuth2/OIDC con [ADR-019](./docs/adr/ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md). `auth-service` (Keycloak) y `auth-db` en desarrollo local con portabilidad a un IdP gestionado; seguridad dual en `api-gateway` (sesión OAuth2 BFF —Backend for Frontend— y `Bearer` JWT) y validación OAuth2 Resource Server *stateless* con control de acceso por rol `ADMIN` y aislamiento por propietario en `product-service` y `list-service`; eliminación del placeholder `ownerId` de [ADR-006](./docs/adr/ADR-006-identificacion-propietario-sin-autenticacion.md), propagación de `Authorization: Bearer` entre servicios, *rate limiting* por usuario autenticado y `userId` en el MDC. |
| **Fase 4** | Completada | Frontend: `frontend/` en la raíz del repositorio con aplicación React (TypeScript y Vite), i18n de UI en español, inglés y euskera con react-i18next, sesión con el API Gateway, recorrido de compra completo y pruebas de componente y de extremo a extremo, construida contra el API Gateway y la seguridad ya existentes. La instalación como PWA queda fuera de esta fase; los extras del frontend quedan pendientes de una tarea aún sin crear (ver [Alcance diferido](#alcance-diferido)). |
| **Fase 5** | Sin empezar | Despliegue: puesta en producción de la arquitectura sobre infraestructura dentro del Free Tier. Alcance concreto abierto hasta que llegue la fase. |
| **Fase 6** | Sin empezar | Comunicación asíncrona y notificaciones: `notification-service` (Node.js, consumidor de eventos, email / web push / webhooks). |
| **Fase 7** | Sin empezar | Observabilidad: OpenTelemetry + Micrometer + Prometheus + Grafana + Loki, self-hosted en Docker Compose. |

## Alcance diferido

Funcionalidad futura que no es una carencia del código actual y que se añadirá
de forma aditiva cuando llegue su fase:

- **Colaboración y membresía de listas.** La compartición de listas entre
  colaboradores queda fuera del MVP, sin campos reservados en el contrato de
  `list-service`. Con el modelo real de identidad y propiedad por usuario ya
  establecido ([ADR-019](./docs/adr/ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md)),
  la compartición entre colaboradores y la activación de los flags de
  compartición se abordarán en su evolución de dominio correspondiente.
- **Extras del frontend.** Favoritos y recientes, inicio de sesión social,
  instalación como PWA y personalización del aspecto de las páginas del
  proveedor de identidad quedan fuera de la fase de frontend y pendientes de
  una tarea aún sin crear.

## Deuda técnica

La deuda técnica aceptada de forma consciente durante las fases ya
implementadas vive en [TECH_DEBT.md](./TECH_DEBT.md).

## ADRs pendientes

| Código | Decisión pendiente |
|---|---|
| `ADR-XXF6` | Elección de message broker (Kafka vs RabbitMQ). Define el canal físico de transporte de eventos; la publicación se mantiene desacoplada del broker vía Ports and Adapters ([event-architecture](./docs/events/event-architecture.md)). |
| `ADR-XXFX` | Gestión de transacciones distribuidas con Saga. Resolverá la deuda técnica aceptada explícitamente en [ADR-002](./docs/adr/ADR-002-database-per-service-pattern.md). |
| `ADR-XXXX-configuracion-cloud-map-ecs` | Configuración de Service Discovery en producción con AWS Cloud Map + ECS. Desarrolla el principio de DNS interno ya fijado en [ADR-003](./docs/adr/ADR-003-service-discovery-nativo-y-descarte-de-eureka.md). |
| `ADR-XXXX-gestion-configuracion-y-secretos-ecs` | Gestión e inyección de configuración y secretos en producción con AWS ECS (SSM Parameter Store / Secrets Manager). Desarrolla el principio de configuración externalizada nativa ya fijado en [ADR-018](./docs/adr/ADR-018-configuracion-externalizada-nativa-y-descarte-de-config-server.md). |
| `ADR-XXXX-idp-gestionado-en-produccion` | Elección y configuración del proveedor OIDC gestionado gratuito en producción cloud —AWS Cognito frente a Auth0/Okta—, que desarrolla la portabilidad OIDC establecida en [ADR-019](./docs/adr/ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md). |

## Servicios futuros (sin crear directorios aún)

Los siguientes servicios se referencian aquí, en el README y en los
diagramas de arquitectura, pero **no se crean sus directorios hasta que
llegue su fase correspondiente** (YAGNI): `notification-service`.

Crear el directorio de un servicio antes de su fase añadiría estructura
sin implementación que validar ni desplegar; cada servicio se incorpora
al monorepo cuando su fase lo requiera.
