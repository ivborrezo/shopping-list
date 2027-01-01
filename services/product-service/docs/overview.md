# Overview de product-service

> Mapa de estado del servicio `product-service`: qué hace, qué expone y qué
> tiene pendiente. Este fichero enlaza a los documentos de detalle en lugar
> de repetirlos; no es un volcado.

## Qué hace

Servicio de catálogo y productos de usuario de ShoppingList. Gestiona el
catálogo gestionado por el sistema —categorías y productos base localizados
(es/en/eu)— y el catálogo personal de cada usuario —productos monolingües con
snapshot copy-on-create desde un producto base, favoritos y recientes—.
Spring Boot + PostgreSQL, con base de datos propia siguiendo el patrón
database-per-service ([ADR-002](../../../docs/adr/ADR-002-database-per-service-pattern.md)).

## Endpoints implementados

- `GET /categories` — lista el catálogo de categorías, paginado y traducido según `Accept-Language`.
- `POST /categories` — crea una categoría con sus traducciones (requiere rol `ADMIN`).
- `GET /categories/{id}` — obtiene una categoría por id.
- `GET /base-products` — lista el catálogo de productos base, paginado, con nombre y descripción localizados (es/en/eu), búsqueda textual y filtro por categoría.
- `POST /base-products` — crea un producto base (requiere rol `ADMIN`).
- `GET /base-products/{id}` — obtiene un producto base por id.
- `PATCH /base-products/{id}` — edita un producto base (requiere rol `ADMIN`).
- `DELETE /base-products/{id}` — elimina un producto base (requiere rol `ADMIN`).
- `GET /user-products` — lista los productos del usuario autenticado, paginado.
- `POST /user-products` — crea un producto del usuario autenticado; con `basedOnBaseId` copia los valores del producto base (snapshot copy-on-create en el locale de la petición) y lo conserva como trazabilidad inmutable.
- `GET /user-products/{id}` — obtiene un producto de usuario por id; verifica la propiedad frente al JWT.
- `PATCH /user-products/{id}` — edita un producto de usuario (solo su propietario).
- `DELETE /user-products/{id}` — elimina un producto de usuario (solo su propietario).
- `POST /user-products/{id}/favorite` — toggle de favorito: marca o desmarca el producto del propietario.
- `GET /user-products/favorites` — lista los favoritos del usuario autenticado, paginado, con el nombre resuelto según el tipo de producto.
- `GET /user-products/recents` — top 10 de productos recientes del usuario autenticado por `last_used_at`.

> El detalle del contrato (parámetros, respuestas, errores) vive en
> [`api-contract.yaml`](./api-contract.yaml); aquí solo se lista qué hay
> implementado.

El contrato documenta la autenticación `Bearer` del canal de cliente API, tal
como declaran sus `securitySchemes`; la sesión OAuth2 del navegador es una
capacidad del `api-gateway` y queda fuera del contrato OpenAPI de dominio.

La identidad se valida como OAuth2 Resource Server *stateless*: el propietario
se deriva del sujeto del JWT y las operaciones sobre productos de usuario
comprueban la propiedad frente al token
([ADR-019](../../../docs/adr/ADR-019-oauth2-oidc-y-keycloak-como-proveedor-de-identidad.md)).

Los errores siguen un contrato único: RFC 9457 `ProblemDetail`
(`application/problem+json`) con extensión `code` y un catálogo estable de
códigos `ErrorCode` (con `VALIDATION_FAILED` para los errores de validación y
para los servicios que rechazan `null` en campos no anulables), sin localización
de mensajes en el backend (la localización es del frontend). Ver
[ADR-014](../../../docs/adr/ADR-014-estrategia-de-manejo-de-errores.md).

## Tablas y migraciones

Tablas: `category`, `category_translation`, `base_product`,
`base_product_translation`, `user_product`, `user_favorite_product` y
`user_recent_product`. El esquema se define exclusivamente mediante
migraciones Flyway V1-V11, incluidos los seeds de categorías y productos
base. El esquema detallado, las relaciones y el diagrama ER viven en
[`database-schema.md`](./database-schema.md).

Los identificadores expuestos por la API son UUID (id público): cada entidad
direccionable mantiene su `id` interno (BIGINT, PK) y un `public_id` UUID
único que se expone como `id` en el contrato HTTP (dual-key,
[ADR-016](../../../docs/adr/ADR-016-estrategia-de-identificadores-publicos.md)).

## Dependencias

- _Punto de entrada:_ los clientes externos acceden por el borde del sistema;
  las llamadas internas (por ejemplo, desde `list-service`) siguen directas
  por el DNS interno, sin pasar por el borde.
- Servicios: ninguno en el MVP.
- Infraestructura: PostgreSQL (`product-db`).

## Deudas abiertas

> El catálogo central de deudas técnicas diferidas vive en
> [TECH_DEBT.md](../../../TECH_DEBT.md); aquí se resumen las específicas del
> servicio.

- Disparador de recientes limitado al toggle de favorito y sin endpoint de
  touch: `last_used_at` solo se actualiza al marcar un favorito; no hay otro
  camino hacia la marca de reciente hasta que `product-service` consuma el
  evento `list.item.added` (fase de mensajería y notificaciones). Deuda consciente, documentada en
  [ADR-013](../../../docs/adr/ADR-013-favoritos-y-recientes-detalle-de-implementacion.md)
  (Decisiones 3 y 4).

## Fuera de alcance

- i18n de UI: la localización de mensajes de la interfaz es responsabilidad
  del frontend, no del backend.
- Mensajes de error localizados en el backend (ver ADR-014).

## Reglas de uso

- **`overview.md` es un mapa, no un volcado**: enlaza a los documentos de
  detalle en lugar de repetirlos. Si el detalle cambia, se actualiza en su
  documento de origen, no aquí.
- **Es la única fuente de verdad del estado del servicio**: el README raíz
  solo enlaza a este fichero; cualquier discrepancia se resuelve aquí.