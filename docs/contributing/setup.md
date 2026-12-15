# Setup completo

Proceso de instalación y arranque del repositorio completo (monorepo).

## Requisitos previos

- [Docker](https://docs.docker.com/get-docker/) >= 24.x
- [Docker Compose](https://docs.docker.com/compose/) >= 2.x

## Clonar el repositorio

```bash
git clone https://github.com/ivborrezo/shopping-list.git
cd shopping-list
```

## Variables de entorno

```bash
cp .env.example .env
```

## Activar los hooks de git

```bash
git config core.hooksPath githooks
```

Los hooks validan el formato de los commits y ejecutan saneos básicos en
cada commit (ver [Estrategia de CI/CD](../cicd/cicd-strategy.md)).

## Arrancar el sistema

```bash
docker compose up -d
```

Una vez arrancado:

| Servicio | URL local |
|---|---|
| `api-gateway` (API REST pública) | `http://localhost:8080` |
| `auth-service` (Keycloak, Identity Provider) | `http://127.0.0.1:8083` |
| `product-service` (interno) | `http://product-service:8081` (red Docker) |
| `list-service` (interno) | `http://list-service:8082` (red Docker) |
| `auth-db` (PostgreSQL, loopback) | `127.0.0.1:5436` |
| `product-db` (PostgreSQL, loopback) | `127.0.0.1:5434` |
| `list-db` (PostgreSQL, loopback) | `127.0.0.1:5435` |

La API se consume siempre por `http://localhost:8080`. `product-service` y
`list-service` no publican su puerto HTTP en el host; solo son accesibles
desde la red interna de Compose. `auth-service` sí se enlaza a loopback
porque el navegador necesita resolver las redirecciones OIDC en
`localhost:8083`, y las bases de datos se enlazan explícitamente a
`127.0.0.1` para depuración local.

## Verificación

```bash
curl -s http://localhost:8080/actuator/health

TOKEN=$(curl -s -X POST \
  http://127.0.0.1:8083/realms/shopping-list/protocol/openid-connect/token \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -d 'grant_type=password' \
  -d 'client_id=e2e-client' \
  -d 'username=user@shopping-list.local' \
  -d 'password=user123' | jq -r .access_token)

curl -s -H "Authorization: Bearer $TOKEN" http://localhost:8080/categories | head -c 200
curl -s -H "Authorization: Bearer $TOKEN" http://localhost:8080/lists
```

El token se obtiene con el cliente público `e2e-client` y el usuario semilla
del realm local; `jq` extrae el `access_token` de la respuesta y, sin él,
puedes copiarlo a mano. Sin token, la API responde `401 UNAUTHENTICATED`. El
login de navegador se inicia en
`http://localhost:8080/oauth2/authorization/keycloak`.

El script [`verify-compose.sh`](../../scripts/verify-compose.sh) automatiza la
verificación del despliegue compuesto y cierra con este mismo smoke: obtiene un
token real con `e2e-client` y comprueba una lectura autenticada de `/lists`.

## Parar y limpiar

```bash
docker compose down -v
```

## Setup por servicio

Cada microservicio documenta su propio entorno de desarrollo aislado:

- [Setup local de api-gateway](../../services/api-gateway/docs/local-setup.md)
- [Setup local de product-service](../../services/product-service/docs/local-setup.md)
- [Setup local de list-service](../../services/list-service/docs/local-setup.md)

Referencias: [Convenciones del entorno local](local-environment.md) ·
[Estrategia de CI/CD](../cicd/cicd-strategy.md).
