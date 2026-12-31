# Entorno local

Convenciones del entorno de desarrollo local. El proceso completo de
instalación y arranque del repositorio se describe en el
[setup](setup.md).

## Puertos

- `api-gateway` publica su puerto HTTP en el host: `8080`.
- `auth-service` publica su puerto HTTP en loopback: `127.0.0.1:8083`.
  El navegador necesita resolver las redirecciones OIDC en `localhost:8083`.
- `product-service` y `list-service` quedan en la red interna de Compose;
  sus puertos `8081`/`8082` solo se usan en el modo "servicios a mano"
  (perfil `local` arrancado con `mvnw` en el host).
- Las bases de datos se exponen al host en puertos **no estándar** y
  enlazadas explícitamente a loopback:
  - `auth-db` → `127.0.0.1:5436`
  - `product-db` → `127.0.0.1:5434`
  - `list-db` → `127.0.0.1:5435`
- El puerto interno del contenedor es siempre `5432`. El binding
  `127.0.0.1` es una decisión operativa: permite depurar desde
  el host sin exponer las bases de datos en la red.
- El formato de publicación está fijado en `docker-compose.yml`; no se
  configura con `PRODUCT_DB_PORT_OUT`/`LIST_DB_PORT_OUT`. Esas variables
  siguen disponibles para el perfil `local` de los servicios cuando se
  arrancan contra una base de datos en el host.
- El frontend se ejecuta fuera de Docker Compose con su servidor de
  desarrollo en `http://localhost:5173`.
- `mailpit` expone su interfaz y API HTTP en `127.0.0.1:8025`. Su SMTP
  escucha en `mailpit:1025` dentro de la red de Compose y no se publica en
  el host. No guarda mensajes entre reinicios.

## Node y frontend

- La versión de Node está fijada en `frontend/.nvmrc` (LTS). Con nvm
  instalado, `nvm use` dentro de `frontend/` selecciona esa versión.
- Las dependencias se instalan con `npm ci` y el servidor de desarrollo se
  arranca con `npm run dev` en `http://localhost:5173`.
- Las direcciones base del API Gateway, del proveedor de identidad y de sus
  páginas de registro y recuperación viven en `frontend/.env.development`,
  versionado para desarrollo.
- El registro y la recuperación enlazan directamente con las páginas del
  proveedor de identidad. Tras completar el registro se vuelve a la bienvenida
  sin sesión de aplicación garantizada y hay que iniciar sesión (el proveedor
  puede conservar su sesión SSO).

## Nomenclatura

- Contenedores con prefijo `shopping-list-`: gateway
  (`shopping-list-api-gateway`), servicios
  (`shopping-list-auth-service`, `shopping-list-product-service`,
  `shopping-list-list-service`), bases de datos
  (`shopping-list-auth-db`, `shopping-list-product-db`,
  `shopping-list-list-db`) y correo de pruebas (`shopping-list-mailpit`).
- Red Docker: `shopping-list-net`.

## Variables de entorno

- Configuración de servicios en `.env` (plantilla `.env.example`):
  `AUTH_DB_*`, `PRODUCT_DB_*`, `LIST_DB_*` (`HOST`, `NAME`, `USER`,
  `PASSWORD`, `PORT_OUT`), credenciales de `KEYCLOAK_*` y `OIDC_*`.
- Configuración de construcción del frontend en `frontend/.env.development`
  (`VITE_API_BASE_URL`, `VITE_OIDC_*`).

## Reino local

Keycloak importa el reino de `services/auth-service/realm` al arrancar con
la base de datos de `auth-service` vacía. Para aplicar cambios en el reino
sin tocar las bases de productos ni de listas:

```bash
docker compose stop auth-service auth-db
docker compose rm -f auth-service auth-db
docker volume rm shopping-list_auth-db-data
docker compose up -d
```

`docker compose down -v` elimina todos los volúmenes, incluidos
`product-db-data` y `list-db-data`, y por tanto vacía también las bases de
productos y listas. Usa la recreación acotada cuando solo quieras recargar
el reino.

Referencias: [Setup local de product-service](../../services/product-service/docs/local-setup.md) ·
[Setup local de list-service](../../services/list-service/docs/local-setup.md) ·
[Estrategia de CI/CD](../cicd/cicd-strategy.md).
