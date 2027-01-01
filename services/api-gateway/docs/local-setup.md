# `api-gateway` — Setup local

Guía operativa para levantar y probar el `api-gateway` en una máquina
recién clonada.

---

## Prerrequisitos

- **Java 21**
- **Docker** >= 24.x
- **Docker Compose** >= 2.x
- **curl** (verificaciones)
- **jq** (opcional; extracción del token en las verificaciones)

Maven se usa vía el wrapper incluido (`./mvnw`), sin instalación aparte.

El gateway no tiene base de datos propia: su configuración se resuelve por
perfil en los ficheros de la aplicación, con las variables `OIDC_*` y las de
los claims de seguridad (`SECURITY_JWT_PRINCIPAL_CLAIM` y
`SECURITY_JWT_ROLES_CLAIM`) como entradas de entorno (todas tienen valores por
defecto para el perfil `local`). Las variables `PRODUCT_DB_*` y `LIST_DB_*`
pertenecen a los servicios de dominio y a sus contenedores.

---

## Configuración por perfil

| Perfil | Cuándo se usa | Destinos |
|---|---|---|
| `local` | Arranque con el wrapper en el host (activo por defecto) | `product-service` en `localhost:8081` y `list-service` en `localhost:8082` |
| `docker` | Imagen de contenedor en Compose | `product-service:8081` y `list-service:8082` por DNS interno |

El perfil `local` publica también el endpoint de rutas de Actuator
(`/actuator/gateway/routes`) en modo lectura. Ambos perfiles exponen
`/actuator/health`; ninguno depende de un servidor de configuración
centralizado. En ambos perfiles el proveedor OIDC es `auth-service`:
`issuer-uri` y `authorization-uri` apuntan a `http://localhost:8083` para que
el navegador complete las redirecciones, y las llamadas de *backchannel* van a
`localhost:8083` en `local` y a `auth-service:8080` en `docker`.

---

## Escenario A — Gateway en el host con servicios en el host (CLI)

El gateway necesita los dos servicios de dominio levantados para enrutar y el
proveedor de identidad para validar credenciales. En este escenario los
servicios se arrancan en el host con su perfil `local`, tal como se describe
en sus guías:

```bash
# 1. Bases de datos y proveedor de identidad
docker compose up -d product-db list-db auth-db auth-service

# 2. En cada terminal, cargar variables de entorno
set -a; source .env; set +a

# 3. En terminales separadas, los dos servicios y el gateway
./services/product-service/mvnw -f services/product-service/pom.xml spring-boot:run
./services/list-service/mvnw -f services/list-service/pom.xml spring-boot:run
./services/api-gateway/mvnw -f services/api-gateway/pom.xml spring-boot:run
```

Cada terminal que arranque un servicio de dominio debe cargar el `.env` antes
de lanzar Maven. El gateway no lo necesita: sus valores OIDC por defecto ya
apuntan a `localhost:8083`.

El gateway arranca en `http://localhost:8080` y enruta hacia
`http://localhost:8081` y `http://localhost:8082`. Este escenario es el modo
"servicios a mano": se llama al borde en `8080` mientras los servicios siguen
escuchando en sus puertos de desarrollo y `auth-service` lo hace en
`127.0.0.1:8083`.

**Verificación:**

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

**Parar:**

`Ctrl+C` para cada proceso Maven. Las bases de datos se paran con
`docker compose down`.

---

## Escenario B — Ejecución en modo debug desde VSCode

Extensión requerida: **Extension Pack for Java** (redhat) o
**Spring Boot Extension Pack** (VMware).

### Configuración de `.vscode/launch.json`

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "java",
      "name": "Debug ApiGatewayApplication",
      "request": "launch",
      "mainClass": "dev.ivborrezo.shoppinglist.gateway.ApiGatewayApplication",
      "projectName": "api-gateway"
    }
  ]
}
```

Este fichero es local y no se versiona (`.vscode/` está en `.gitignore`). El
gateway no necesita cargar variables de entorno para arrancar; si quieres
arrancar también los servicios en el mismo workspace, cada uno tiene su propia
configuración.

### Arranque

1. Levanta las bases de datos, `auth-service` y los dos servicios como en el
   escenario A.
2. En VSCode: **Run and Debug** → selecciona
   **Debug ApiGatewayApplication** → `F5`.
3. El gateway arranca en `localhost:8080`. Log esperado en Debug Console:
   `Started ApiGatewayApplication`.

---

## Escenario C — Sistema completo vía Docker Compose

```bash
cp .env.example .env   # solo la primera vez
docker compose up -d
```

Esto levanta los ocho contenedores del sistema: `auth-db` y `auth-service`
(el proveedor de identidad), `product-db`, `product-service`, `list-db`,
`list-service`, `api-gateway` y `mailpit` (correo de pruebas). La imagen del gateway fija el perfil
`docker`, resuelve los servicios por DNS interno y publica el `8080`; el
proveedor de identidad queda enlazado a `127.0.0.1:8083` para las
redirecciones OIDC del navegador.

El arranque está ordenado por salud: las bases de datos, después `auth-service`,
a continuación los dos servicios y por último el gateway (`depends_on:
condition: service_healthy`). Los tres servicios exponen `/actuator/health`
para ese healthcheck.

Tras cambios en el código, `docker compose up -d` no recompila la imagen por
sí solo. Usa `docker compose up -d --build api-gateway` para forzar el
rebuild.

**Verificación:**

```bash
docker compose ps                          # 8 contenedores healthy/Up
curl -s http://localhost:8080/actuator/health
curl -s http://localhost:8080/categories   # 401 UNAUTHENTICATED sin token
```

**Bases de datos en loopback.** `product-db` escucha en el host solo en
`127.0.0.1:5434`, `list-db` en `127.0.0.1:5435` y `auth-db` en
`127.0.0.1:5436`. Es una decisión operativa, no un incidente: permite conectar
un cliente de PostgreSQL desde la propia máquina para depurar sin exponer las
bases de datos en la red. No cambies ese binding a `0.0.0.0`.

**Parar y limpiar volúmenes:**

```bash
docker compose down -v
```

### Verificación del despliegue compuesto

El script [`verify-compose.sh`](../../../scripts/verify-compose.sh) levanta el
sistema, espera al proveedor de identidad, obtiene tokens reales del realm
local y recorre los escenarios de autenticación, aislamiento por propietario y
autorización por rol a través del `8080`. Comprueba además que el gateway es el
único punto de entrada de la API, que `auth-service` (`127.0.0.1:8083`) y las
bases de datos —incluida `auth-db`— quedan en loopback y que los servicios de
dominio no publican su puerto HTTP. El cierre añade un smoke con token real:
obtiene un token nuevo con `e2e-client` y comprueba que `GET /lists` responde
`200` con la lista creada por el usuario semilla. Necesita `docker`, `curl`,
`sed`, `tr` y `base64` en el `PATH`:

```bash
./scripts/verify-compose.sh
```

Deja el sistema arriba al terminar para poder inspeccionar los logs. Con
`KEEP=0` lo baja al final. El detalle de la topología y las políticas del borde
vive en el [`overview.md`](./overview.md).

---

## Ejecución de tests

```bash
./services/api-gateway/mvnw -f services/api-gateway/pom.xml clean verify
```

La suite del gateway usa WireMock para simular los servicios de dominio y no
necesita ni `docker compose` ni una base de datos en marcha. Es el mismo flujo
que ejecuta el pipeline de CI.

---

## Troubleshooting

| Síntoma | Causa / Solución |
|---|---|
| `port is already allocated` en `8080` u `8083` | Otro proceso ocupa el puerto del borde o el del proveedor de identidad. Identifícalo con `lsof -i :8080` o `lsof -i :8083`. |
| `/categories` o `/lists` responde `401 UNAUTHENTICATED` | La petición no lleva un token `Bearer` válido. Obtén uno con el cliente `e2e-client` y envía `-H "Authorization: Bearer $TOKEN"`. |
| Una mutación autenticada por sesión responde `403 ACCESS_DENIED` | Falta el token CSRF o la sesión ha caducado. Reenvía la cabecera `X-XSRF-TOKEN` con el valor de la cookie `XSRF-TOKEN` o vuelve a iniciar sesión. |
| `auth-service` no responde o todos los tokens se rechazan | Revisa `docker compose ps auth-db auth-service` y sus logs. El emisor esperado (`issuer-uri`) es `localhost:8083` en ambos perfiles, pero el JWKS se obtiene de `localhost:8083` en `local` y de `auth-service:8080` en `docker`; si el destino que toca no responde, no hay autenticación posible. |
| `/categories` o `/lists` responde `503 SERVICE_UNAVAILABLE` | Los servicios de dominio no están levantados o no son alcanzables en el destino del perfil. Revisa `docker compose ps` o que el arranque en el host esté en `8081`/`8082`. |
| Una ruta existente responde `404 ROUTE_NOT_FOUND` | La ruta no está declarada para ningún servicio o el prefijo no coincide. En el perfil `local` puedes inspeccionar el enrutado en `http://localhost:8080/actuator/gateway/routes`. |
| Las peticiones empiezan a responder `429 RATE_LIMIT_EXCEEDED` | El cubo del usuario o de la IP se ha agotado. Espera el valor de `Retry-After` o reinicia el gateway; el cupo es por proceso y no se comparte. |
| El navegador bloquea la petición por CORS | El origen no está en la whitelist exacta del borde. Añádelo en la configuración CORS si es un origen de desarrollo previsto; los patrones no se aceptan. |
| Una petición con cuerpo grande responde `413` | El `Content-Length` declarado supera el tope del borde. Reduce el cuerpo o revisa el límite configurado. |
| El health del gateway no responde `UP` | Revisa los logs en orden: `docker compose logs auth-db auth-service`, después `docker compose logs product-db product-service` y finalmente `docker compose logs api-gateway`. El gateway no arranca hasta que el proveedor de identidad y los dos servicios están sanos. |
| `docker compose port api-gateway 8080` devuelve `invalid IP:0` | El gateway no está levantado o no tiene el puerto publicado. Ejecuta `docker compose up -d` y revisa `docker compose ps`. |
| `curl http://localhost:8081` falla con Compose levantado | Esperado: `product-service` no publica su puerto HTTP. Usa `http://localhost:8080`. |
